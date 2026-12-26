import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  TAU,
  clamp,
  lerp,
  smoothstep,
  mulberry32,
  hashString,
  makeNoise2D,
  makeCanvas,
  createBackdropTexture,
  createStarRiverTextures,
  createGlowTexture,
  createStarFlareTexture,
  createLetterStarTexture,
  createSoftDotTexture,
  createNoiseTexture,
  LIGHT_PALETTE,
} from './textures.js';

const DEG = Math.PI / 180;
export const CFG = {
  fov: 42,
  lookY: 0.78,
  fitHeight: 9.15,
  fitWidth: 5.5,
  groundY: -2.76,
  treeTop: 3.95,
  treeHeight: 6.55,
  baseRadius: 2.3,
  topperY: 4.37,
  topperRadius: 0.62,
  pullDistance: 2.5,
  starRestY: 1.86,
  starDepth: 6.3,
  riverLettersEvery: 5,
  maxFeatured: 140,
  reflectionScale: 0.15,
};

const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t), 3);
const easeInOutCubic = (t) => {
  const x = clamp(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};
const easeOutQuart = (t) => 1 - Math.pow(1 - clamp(t), 4);
const easeOutBack = (t) => {
  const x = clamp(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};

export function treeRadiusAt(t) {
  return 0.12 + CFG.baseRadius * Math.pow(clamp(t), 0.82);
}

function makePointMaterial({ map, timeUniform, dprUniform, focalUniform, brightness = 1 }) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: map },
      uTime: timeUniform,
      uDpr: dprUniform,
      uFocal: focalUniform,
      uBrightness: { value: brightness },
    },
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute vec3 aColor;
      attribute float aPhase;
      attribute float aSpeed;
      uniform float uTime;
      uniform float uDpr;
      uniform float uFocal;
      varying vec3 vColor;

      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        float twinkle = 0.72 + 0.28 * sin(uTime * aSpeed + aPhase);
        vColor = aColor * twinkle;
        float size = aSize * uDpr * uFocal / max(0.25, -mv.z);
        gl_PointSize = clamp(size, 1.0, 420.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform float uBrightness;
      varying vec3 vColor;

      void main() {
        vec4 tex = texture2D(uMap, gl_PointCoord);
        float i = tex.r * tex.a;
        gl_FragColor = vec4(vColor * i * uBrightness, 1.0);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

/**
 * The whole interactive WebGL world.
 * Art is generated at runtime; no external images are required.
 */
export class StarScene {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    this.state = 'sky';
    this.time = 0;
    this.pull = 0;
    this.dragging = false;
    this.dragPointerId = null;
    this.formTime = 0;
    this.reveal = 0;
    this.skyScalar = 0.78;
    this.skyTarget = 0.78;
    this.cssW = 1;
    this.cssH = 1;
    this.dpr = 1;
    this.quality = 1;
    this.focal = 900;
    this.baseDistance = 12;
    this.horizonRatio = 0.7;
    this.starZ = 5.7;
    this.starRestY = CFG.starRestY;
    this.starDist = CFG.starDepth;
    this.debug = false;

    this._tmpV = new THREE.Vector3();
    this._tmpV2 = new THREE.Vector3();
    this._tmpQ = new THREE.Quaternion();
    this._up = new THREE.Vector3(0, 1, 0);
    this._pointer = { x: 0, y: 0 };
    this._hoverEntry = null;
    this._frame = this._frame.bind(this);
    this._lastFrame = 0;
    this._elapsedFrames = 0;
    this._frameCost = 0;
    this._slowFrames = 0;
    this._qualityChecked = false;
    this._bgTimer = null;
    this._bgAspect = 0;
    this._bgWidth = 0;
    this._bgHeight = 0;

    this.sharedUniforms = {
      uTime: { value: 0 },
      uDpr: { value: 1 },
      uFocal: { value: 900 },
    };

    this.letterEntries = new Map();
    this._letters = [];

    this._initRenderer();
    this._loadTextures();
    this._buildScene();
    this._buildTree();
    this._buildHangingStar();
    this._buildRiver();
    this._buildSnowMound();
    this._buildAtmospherePoints();
    this._bindPointerEvents();
  }

  /* ------------------------------------------------------------------ */
  /*  Renderer & post-processing                                         */
  /* ------------------------------------------------------------------ */

  _initRenderer() {
    const renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: false,
      alpha: false,
      stencil: false,
      powerPreference: 'high-performance',
    });
    renderer.setClearColor(0x01030a, 1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.06;
    this.renderer = renderer;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x040b18, 0.012);
    this.camera = new THREE.PerspectiveCamera(CFG.fov, 1, 0.1, 120);
    this.camera.position.set(0, 1.05, 12);
    this.camera.lookAt(0, CFG.lookY, 0);
    this.scene.add(this.camera);

    const coarsePointer = window.matchMedia?.('(pointer: coarse)')?.matches;
    const lowerPower = coarsePointer || window.innerWidth < 760;
    const rt = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      samples: lowerPower ? 2 : 4,
      depthBuffer: true,
    });
    rt.texture.name = 'StarChristmas';
    this.composer = new EffectComposer(renderer, rt);
    this.composer.setPixelRatio(1);
    this.composer.setSize(1, 1);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.46, 0.55, 1.15);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
  }

  _loadTextures() {
    this.tex = {
      glow: createGlowTexture(128),
      starFlare: createStarFlareTexture(256),
      letterStar: createLetterStarTexture(192),
      noise: createNoiseTexture(256, 7),
      dot: createSoftDotTexture(64),
    };
  }

  _buildScene() {
    // background plane, always glued in front of the camera
    this.skyMatrix = new THREE.MeshBasicMaterial({
      map: null,
      depthTest: false,
      depthWrite: false,
      fog: false,
      color: 0xffffff,
    });
    this.skyMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.skyMatrix);
    this.skyMesh.position.set(0, 0, -40);
    this.skyMesh.renderOrder = -100;
    this.skyMesh.frustumCulled = false;
    this.camera.add(this.skyMesh);

    // A dust lane and a star layer slowly drift across the sky, making the
    // whole background feel like a river of stars. Both are attached to the
    // camera just like the sky plane, so they follow every aspect ratio.
    this.flowDustMaterial = new THREE.MeshBasicMaterial({
      map: null,
      transparent: true,
      opacity: 0.92,
      depthTest: true,
      depthWrite: false,
      fog: false,
      blending: THREE.NormalBlending,
    });
    this.flowDustMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.flowDustMaterial);
    this.flowDustMesh.position.set(0, 0, -39.95);
    this.flowDustMesh.renderOrder = -99;
    this.flowDustMesh.frustumCulled = false;
    this.camera.add(this.flowDustMesh);

    this.flowStarsMaterial = new THREE.MeshBasicMaterial({
      map: null,
      transparent: true,
      opacity: 1,
      depthTest: true,
      depthWrite: false,
      fog: false,
      blending: THREE.AdditiveBlending,
    });
    this.flowStarsMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.flowStarsMaterial);
    this.flowStarsMesh.position.set(0, 0, -39.9);
    this.flowStarsMesh.renderOrder = -98;
    this.flowStarsMesh.frustumCulled = false;
    this.camera.add(this.flowStarsMesh);

    // lights
    this.scene.add(new THREE.HemisphereLight(0x9bbfff, 0x061424, 0.55));
    const moon = new THREE.DirectionalLight(0xd3e4ff, 1.0);
    moon.position.set(-4, 7, 6);
    this.scene.add(moon);
    const warm = new THREE.PointLight(0xffb45e, 3, 9, 2);
    warm.position.set(0.3, 0.3, 1.4);
    this.scene.add(warm);
    const cool = new THREE.PointLight(0x6aa9ff, 8.5, 10, 2);
    cool.position.set(-0.2, 2.7, 1.0);
    this.scene.add(cool);
    const rose = new THREE.PointLight(0xff6ab8, 1.6, 6, 2);
    rose.position.set(-1.4, -0.6, 1.1);
    this.scene.add(rose);
    this._warmLight = warm;
    this._coolLight = cool;

    this.treeRoot = new THREE.Group();
    this.treeRoot.visible = false;
    this.scene.add(this.treeRoot);

    this.treeContent = new THREE.Group();
    this.treeRoot.add(this.treeContent);

    this.letterGroup = new THREE.Group();
    this.letterGroup.visible = false;
    this.treeRoot.add(this.letterGroup);

    this.reflectionRoot = new THREE.Group();
    this.reflectionRoot.visible = false;
    this.scene.add(this.reflectionRoot);

    this._buildIce();
    this._buildBackdrop();
  }

  _buildBackdrop() {
    const m = this.skyMatrix;
    m.color.setScalar(this.skyScalar);
  }

  _buildIce() {
    const geo = new THREE.PlaneGeometry(64, 32, 1, 1);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uNoise: { value: this.tex.noise },
        uTime: this.sharedUniforms.uTime,
      },
      vertexShader: /* glsl */ `
        varying vec2 vXZ;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vXZ = wp.xz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uNoise;
        uniform float uTime;
        varying vec2 vXZ;

        void main() {
          vec2 p = vXZ;
          float r = length(vec2(p.x * 0.15, (p.y + 1.2) * 0.095));
          float edge = 1.0 - smoothstep(0.78, 1.06, r);
          float farFade = smoothstep(-15.0, -6.5, p.y);
          float mask = edge * farFade;
          if (mask < 0.004) discard;

          float n = texture2D(uNoise, p * 0.042 + vec2(uTime * 0.0021, 0.0)).r;
          float n2 = texture2D(uNoise, p * 0.115 - vec2(0.0, uTime * 0.0034)).r;
          vec3 deep = vec3(0.008, 0.025, 0.064);
          vec3 ice = vec3(0.07, 0.16, 0.34);
          vec3 col = mix(deep, ice, smoothstep(0.28, 0.82, n) * 0.6);

          vec2 q = vec2(p.x * 0.21, (p.y + 1.0) * 0.15);
          float pool = exp(-dot(q, q) * 1.15);
          col += vec3(0.16, 0.24, 0.5) * pool * 0.7;
          col += vec3(0.30, 0.18, 0.07) * pool * 0.24;

          float shimmer = smoothstep(0.80, 0.98, n2) * (0.5 + 0.5 * sin(p.y * 2.7 + uTime * 0.35 + n * 5.0));
          col += vec3(0.33, 0.48, 0.8) * shimmer * 0.5;
          // bright central path, like moonlight on ice
          float path = exp(-pow(p.x * 0.55, 2.0) - pow((p.y + 0.5) * 0.18, 2.0));
          col += vec3(0.14, 0.22, 0.4) * path * 0.5;

          gl_FragColor = vec4(col, clamp(mask * (0.45 + 0.18 * n), 0.0, 1.0));
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.iceMat = mat;
    this.iceMesh = new THREE.Mesh(geo, mat);
    this.iceMesh.position.set(0, CFG.groundY + 0.015, -2.5);
    this.iceMesh.renderOrder = 4;
    this.iceMesh.frustumCulled = false;
    this.scene.add(this.iceMesh);
  }

  /* ------------------------------------------------------------------ */
  /*  Helpers for point clouds                                           */
  /* ------------------------------------------------------------------ */

  _pointCloudFromArrays(positions, colors, sizes, phases, speeds, texture, brightness = 1) {
    const geom = new THREE.BufferGeometry();
    const n = positions.length / 3;
    geom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
    geom.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(colors), 3));
    geom.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(sizes), 1));
    geom.setAttribute('aPhase', new THREE.BufferAttribute(new Float32Array(phases), 1));
    geom.setAttribute('aSpeed', new THREE.BufferAttribute(new Float32Array(speeds), 1));
    const mat = makePointMaterial({
      map: texture,
      timeUniform: this.sharedUniforms.uTime,
      dprUniform: this.sharedUniforms.uDpr,
      focalUniform: this.sharedUniforms.uFocal,
      brightness,
    });
    const pts = new THREE.Points(geom, mat);
    pts.frustumCulled = false;
    pts.userData.pointCount = n;
    return pts;
  }

  _paletteColor(rnd, index = null) {
    const p = LIGHT_PALETTE[index == null ? Math.floor(rnd() * LIGHT_PALETTE.length) : index % LIGHT_PALETTE.length];
    return p;
  }

  _addPoint(arrs, x, y, z, color, size, phase, speed) {
    arrs.pos.push(x, y, z);
    arrs.col.push(color[0], color[1], color[2]);
    arrs.size.push(size);
    arrs.phase.push(phase);
    arrs.speed.push(speed);
  }

  /* ------------------------------------------------------------------ */
  /*  The Christmas tree                                                 */
  /* ------------------------------------------------------------------ */

  _buildTree() {
    const rnd = mulberry32(20241224);
    const content = this.treeContent;
    const top = CFG.treeTop;
    const height = CFG.treeHeight;
    const ground = CFG.groundY;
    const glowArrs = { pos: [], col: [], size: [], phase: [], speed: [] };
    const starArrs = { pos: [], col: [], size: [], phase: [], speed: [] };

    const pickStarColor = (whiteChance = 0.72) => {
      let idx;
      if (rnd() < whiteChance) idx = Math.floor(rnd() * 2);
      else idx = 2 + Math.floor(rnd() * (LIGHT_PALETTE.length - 2));
      return LIGHT_PALETTE[idx];
    };
    const addStar = (arr, x, y, z, col, size, brightness, speedA = 0.8, speedB = 3.8) => {
      this._addPoint(
        arr,
        x,
        y,
        z,
        [col[0] * brightness, col[1] * brightness, col[2] * brightness],
        size,
        rnd() * TAU,
        speedA + rnd() * (speedB - speedA)
      );
    };

    // The fir has no solid branches: every bough is a cluster of stars.
    // Fourteen tiers of boughs give the silhouette its familiar fir shape.
    const tierCount = 9;
    for (let tier = 0; tier < tierCount; tier++) {
      const tt = (tier + 0.5) / tierCount;
      const t = Math.pow(tt, 0.96) * 0.985;
      const yTier = top - t * height;
      const radius = treeRadiusAt(t);
      const branchCount = Math.max(5, Math.round(lerp(5, 14, Math.pow(t, 0.8))));
      const phase = tier * 2.31 + rnd() * 1.4;
      for (let bi = 0; bi < branchCount; bi++) {
        const angle = (bi / branchCount) * TAU + phase + (rnd() - 0.5) * 0.32;
        const length = radius * (0.9 + rnd() * 0.24) + 0.045;
        const droop = 0.2 + rnd() * 0.18 + t * 0.24;
        const yBase = yTier - rnd() * 0.1;
        const mainStars = Math.max(4, Math.round(length * 6.2 + 2));
        for (let k = 0; k < mainStars; k++) {
          const s = Math.pow((k + rnd()) / mainStars, 0.96);
          const r = s * length * Math.cos(droop);
          const a = angle + (rnd() - 0.5) * (0.04 + s * 0.18);
          const x = Math.cos(a) * r;
          const z = Math.sin(a) * r;
          const y = yBase - Math.sin(droop) * s * length + (rnd() - 0.5) * 0.12;
          const col = pickStarColor(0.8);
          const size = (0.03 + Math.pow(rnd(), 1.6) * 0.055) * (0.8 + s * 0.5);
          const b = 0.85 + Math.pow(rnd(), 1.2) * 0.9;
          addStar(glowArrs, x, y, z, col, size, b, 1.2, 4.4);
          if (rnd() < 0.5) addStar(starArrs, x, y, z, col, size * 1.15, b * 1.05, 1.0, 2.8);
        }
        // side twigs make each bough feathery
        const twigs = 1 + (rnd() < 0.55 ? 1 : 0);
        for (let w = 0; w < twigs; w++) {
          const s0 = 0.35 + rnd() * 0.55;
          const side = rnd() < 0.5 ? -1 : 1;
          const twigLen = length * (0.16 + rnd() * 0.18);
          const twigAngle = angle + side * (0.3 + rnd() * 0.26);
          const bx = Math.cos(angle) * s0 * length * Math.cos(droop);
          const bz = Math.sin(angle) * s0 * length * Math.cos(droop);
          const by = yBase - Math.sin(droop) * s0 * length;
          const twigStars = Math.max(2, Math.round(twigLen * 12));
          for (let k = 0; k < twigStars; k++) {
            const q = (k + rnd()) / twigStars;
            const rr = q * twigLen;
            const x = bx + Math.cos(twigAngle) * rr * Math.cos(droop) + (rnd() - 0.5) * 0.04;
            const z = bz + Math.sin(twigAngle) * rr * Math.cos(droop) + (rnd() - 0.5) * 0.04;
            const y = by - Math.sin(droop * 0.8) * rr + (rnd() - 0.5) * 0.06;
            const col = pickStarColor(0.88);
            addStar(glowArrs, x, y, z, col, 0.022 + Math.pow(rnd(), 2) * 0.04, 0.7 + rnd() * 0.9, 1.3, 4.4);
          }
        }
        // a brighter star marks each bough's tip
        if (rnd() < 0.82) {
          const tipR = length * Math.cos(droop);
          const tx = Math.cos(angle) * tipR;
          const tz = Math.sin(angle) * tipR;
          const ty = yBase - Math.sin(droop) * length;
          const col = pickStarColor(0.86);
          addStar(starArrs, tx, ty, tz, col, 0.075 + rnd() * 0.09, 1.15 + rnd() * 1.1, 0.8, 2.4);
          addStar(glowArrs, tx, ty, tz, [col[0] * 0.6, col[1] * 0.6, col[2] * 0.6], 0.22 + rnd() * 0.22, 0.45, 0.7, 1.8);
        }
      }
    }

    // inner stardust gives the crown volume and softness
    for (let i = 0; i < 130; i++) {
      const t = 0.025 + Math.pow(rnd(), 0.82) * 0.95;
      const a = rnd() * TAU;
      const rr = treeRadiusAt(t) * (0.18 + rnd() * 0.8);
      const y = top - t * height + (rnd() - 0.5) * 0.3;
      const col = pickStarColor(0.84);
      addStar(glowArrs, Math.cos(a) * rr, y, Math.sin(a) * rr, col, 0.02 + Math.pow(rnd(), 2) * 0.03, 0.4 + rnd() * 0.75, 1.0, 3.8);
    }

    // a trunk and roots, still made only of warm little stars
    for (let i = 0; i < 70; i++) {
      const y = ground + 0.08 + Math.pow(rnd(), 0.9) * (height * 0.36);
      const q = (y - ground) / (height * 0.36);
      const r = (0.07 + q * 0.23) * (0.35 + rnd() * 0.65);
      const a = rnd() * TAU;
      const col = pickStarColor(0.42);
      addStar(glowArrs, Math.cos(a) * r, y, Math.sin(a) * r, col, 0.018 + rnd() * 0.04, 0.38 + rnd() * 0.7, 0.8, 2.6);
    }
    for (let i = 0; i < 40; i++) {
      const a = rnd() * TAU;
      const r = 0.2 + Math.pow(rnd(), 1.6) * 0.7;
      const col = pickStarColor(0.55);
      addStar(glowArrs, Math.cos(a) * r, ground + 0.03 + rnd() * 0.18, Math.sin(a) * r, col, 0.014 + rnd() * 0.03, 0.3 + rnd() * 0.55, 0.7, 2.4);
    }

    // jewel-like bright stars scattered through the crown
    for (let i = 0; i < 100; i++) {
      const t = 0.12 + Math.pow(rnd(), 0.9) * 0.83;
      const a = rnd() * TAU;
      const r = treeRadiusAt(t) * (0.88 + rnd() * 0.16) + 0.04;
      const y = top - t * height - rnd() * 0.16;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const col = pickStarColor(0.45);
      const size = 0.1 + Math.pow(rnd(), 1.5) * 0.18;
      const b = 1.05 + rnd() * 1.1;
      addStar(starArrs, x, y, z, col, size, b, 0.6, 1.8);
      addStar(glowArrs, x, y, z, [col[0] * 0.45, col[1] * 0.45, col[2] * 0.45], size * 2.6, 0.32, 0.6, 1.5);
    }

    // an outer drift of dim snow-stars for depth
    for (let i = 0; i < 70; i++) {
      const t = rnd() * 1.02;
      const a = rnd() * TAU;
      const r = treeRadiusAt(clamp(t)) * (1.0 + rnd() * 0.42);
      const col = pickStarColor(0.8);
      const b = 0.22 + rnd() * 0.42;
      addStar(glowArrs, Math.cos(a) * r, top - t * height + (rnd() - 0.5) * 0.5, Math.sin(a) * r, col, 0.02 + rnd() * 0.06, b, 0.8, 2.4);
    }

    const glowPoints = this._pointCloudFromArrays(glowArrs.pos, glowArrs.col, glowArrs.size, glowArrs.phase, glowArrs.speed, this.tex.glow, 1.0);
    const starPoints = this._pointCloudFromArrays(starArrs.pos, starArrs.col, starArrs.size, starArrs.phase, starArrs.speed, this.tex.starFlare, 1.15);
    this.treeGlowPoints = glowPoints;
    this.treeStarPoints = starPoints;
    content.add(glowPoints, starPoints);

    // ----- glowing ribbon garlands -----
    // The first one is a bright silver-white spiral that wraps the tree
    // several times, giving the "drawn with starlight" look of the reference.
    const ribbonStyles = [
      { color: [0.94, 0.97, 1.0], turns: 4.4, phase: 0.35, dir: 1, hdr: 1.3, opacity: 0.8, radius: 0.011, glowOpacity: 0.1, glowRadius: 0.058, lights: 130, lightSize: 0.034 },
      { color: [0.45, 0.8, 1.0], turns: 2.6, phase: 1.7, dir: -1, hdr: 1.05, opacity: 0.6, radius: 0.009, glowOpacity: 0.08, glowRadius: 0.045, lights: 62, lightSize: 0.028 },
      { color: [0.74, 0.6, 1.0], turns: 3.1, phase: 2.9, dir: 1, hdr: 1.05, opacity: 0.56, radius: 0.009, glowOpacity: 0.08, glowRadius: 0.045, lights: 62, lightSize: 0.028 },
      { color: [1.0, 0.8, 0.5], turns: 2.2, phase: 4.1, dir: -1, hdr: 1.0, opacity: 0.5, radius: 0.008, glowOpacity: 0.07, glowRadius: 0.04, lights: 52, lightSize: 0.026 },
      { color: [1.0, 0.55, 0.78], turns: 2.4, phase: 5.3, dir: 1, hdr: 1.0, opacity: 0.46, radius: 0.008, glowOpacity: 0.06, glowRadius: 0.04, lights: 46, lightSize: 0.026 },
    ];
    this.ribbonCurves = [];
    ribbonStyles.forEach((style) => {
      const rc = style.color;
      const points = [];
      const segs = style.lights > 100 ? 220 : 150;
      for (let i = 0; i <= segs; i++) {
        const t = 0.045 + (i / segs) * 0.915;
        const a = style.phase + style.dir * style.turns * TAU * t;
        const r = treeRadiusAt(t) * 1.045 + 0.06;
        points.push(new THREE.Vector3(Math.cos(a) * r, top - t * height, Math.sin(a) * r));
      }
      const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
      this.ribbonCurves.push(curve);
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(rc[0] * style.hdr, rc[1] * style.hdr, rc[2] * style.hdr),
        transparent: true,
        opacity: style.opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, style.lights > 100 ? 320 : 180, style.radius, 6, false), mat);
      tube.frustumCulled = false;
      content.add(tube);
      const glowMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(rc[0] * 0.8, rc[1] * 0.8, rc[2] * 0.8),
        transparent: true,
        opacity: style.glowOpacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const glowTube = new THREE.Mesh(new THREE.TubeGeometry(curve, 110, style.glowRadius, 5, false), glowMat);
      glowTube.frustumCulled = false;
      content.add(glowTube);
      // fairy lights following the ribbon
      const tmp = new THREE.Vector3();
      for (let k = 0; k < style.lights; k++) {
        const u = (k + rnd() * 0.85) / style.lights;
        curve.getPointAt(clamp(u), tmp);
        const c = [Math.min(1.3, rc[0] * 1.18 + 0.16), Math.min(1.3, rc[1] * 1.18 + 0.16), Math.min(1.3, rc[2] * 1.18 + 0.16)];
        this._addPoint(glowArrs, tmp.x + (rnd() - 0.5) * 0.05, tmp.y + (rnd() - 0.5) * 0.05, tmp.z + (rnd() - 0.5) * 0.05, c, 0.008 + rnd() * style.lightSize, rnd() * TAU, 2.0 + rnd() * 3.2);
      }
    });

    // a second, larger star-dust layer for depth
    const dust = { pos: [], col: [], size: [], phase: [], speed: [] };
    for (let i = 0; i < 0; i++) {
      const t = rnd() * 1.05;
      const a = rnd() * TAU;
      const r = treeRadiusAt(clamp(t)) * (1.0 + rnd() * 0.5);
      const col = this._paletteColor(rnd);
      const b = 0.24 + rnd() * 0.46;
      this._addPoint(dust, Math.cos(a) * r, top - t * height + (rnd() - 0.5) * 0.5, Math.sin(a) * r, [col[0] * b, col[1] * b, col[2] * b], 0.015 + rnd() * 0.045, rnd() * TAU, 0.8 + rnd() * 2.4);
    }
    const dustPoints = this._pointCloudFromArrays(dust.pos, dust.col, dust.size, dust.phase, dust.speed, this.tex.glow, 0.42);
    content.add(dustPoints);

    // ----- star topper -----
    this.topper = new THREE.Group();
    const spikes = [0.8, 0.36, 0.6, 0.36, 0.8, 0.36, 0.6, 0.36];
    const starGeo = makeStarGeometry(spikes, 0.2, 0.14);
    const starMat = new THREE.MeshPhongMaterial({
      color: 0xe2ebff,
      specular: 0xffffff,
      shininess: 112,
      emissive: 0x2a3f63,
    });
    this.topperStarMat = starMat;
    const starMesh = new THREE.Mesh(starGeo, starMat);
    starMesh.scale.setScalar(CFG.topperRadius / 0.8);
    this.topper.add(starMesh);
    const topperInner = new THREE.Mesh(
      makeStarGeometry(spikes.map((v) => v * 0.72), 0.16, 0.055),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, 1.24, 1.4) })
    );
    topperInner.scale.setScalar(CFG.topperRadius / 0.8);
    topperInner.position.z = 0.105;
    this.topper.add(topperInner);
    this.topperInner = topperInner;
    for (let i = 0; i < 3; i++) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.tex.starFlare,
          color: i === 1 ? 0xffffff : 0xbed8ff,
          transparent: true,
          opacity: 0.82,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      const a = i * 2.1 + 0.4;
      sp.position.set(Math.cos(a) * 0.34, Math.sin(a) * 0.28, 0.16);
      sp.scale.setScalar(0.32 + i * 0.05);
      this.topper.add(sp);
    }
    const haloMat = new THREE.SpriteMaterial({
      map: this.tex.starFlare,
      color: 0xcfe2ff,
      transparent: true,
      opacity: 0.36,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.topperHaloMat = haloMat;
    const halo = new THREE.Sprite(haloMat);
    halo.scale.setScalar(2.8);
    this.topper.add(halo);
    this.topperHalo = halo;
    this.topper.position.set(0, CFG.topperY, 0);
    this.topper.visible = false;
    content.add(this.topper);
    this.topperStarMesh = starMesh;

    // ----- clone for the ice reflection -----
    const clone = content.clone(true);
    clone.traverse((obj) => {
      obj.frustumCulled = false;
      if (!obj.material) return;
      const old = obj.material;
      const m = old.clone();
      if (m.isShaderMaterial) {
        // ShaderMaterial.clone() deep-clones uniforms; point them back at shared time uniforms
        if (m.uniforms.uTime) m.uniforms.uTime = this.sharedUniforms.uTime;
        if (m.uniforms.uDpr) m.uniforms.uDpr = this.sharedUniforms.uDpr;
        if (m.uniforms.uFocal) m.uniforms.uFocal = this.sharedUniforms.uFocal;
        if (m.uniforms.uBrightness) m.uniforms.uBrightness.value = 1.0;
        m.blending = THREE.AdditiveBlending;
        m.transparent = true;
        m.depthWrite = false;
      } else if (m.isSpriteMaterial) {
        m.opacity = 0.5;
        m.depthWrite = false;
      } else if (m.isMeshStandardMaterial || m.isMeshBasicMaterial) {
        m.transparent = true;
        m.depthWrite = false;
        m.opacity = (m.opacity ?? 1) * (old.map ? 0.5 : 0.7);
        if (m.blending === THREE.AdditiveBlending) m.opacity *= 0.9;
      }
      obj.material = m;
      obj.renderOrder = 3;
    });
    this.reflectionRoot.add(clone);
    this.reflectionRoot.position.y = CFG.groundY * (1 + CFG.reflectionScale);
    this.reflectionClone = clone;
  }

  _buildSnowMound() {
    // A luminous snow drift / light pool under the tree. Additive blending
    // keeps it visible on top of the dark frozen lake.
    const patchGeo = new THREE.PlaneGeometry(9.2, 6.8);
    patchGeo.rotateX(-Math.PI / 2);
    const patchMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: this.sharedUniforms.uTime,
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          vec2 p = vUv * 2.0 - 1.0;
          float r = length(p * vec2(1.0, 0.8));
          float n = 0.5 + 0.5 * sin(p.x * 11.0 + uTime * 0.32 + sin(p.y * 7.0) * 2.0)
                                * sin(p.y * 13.0 - uTime * 0.24 + p.x * 2.0);
          float rr = r + (n - 0.5) * 0.13;
          float fall = 1.0 - smoothstep(0.22, 1.0, rr);
          if (fall <= 0.003) discard;
          vec3 base = mix(vec3(0.1, 0.22, 0.48), vec3(0.58, 0.78, 1.0), smoothstep(0.1, 0.9, fall));
          float spark = smoothstep(0.86, 1.0, n) * smoothstep(0.2, 0.75, fall);
          float ripples = smoothstep(0.74, 0.97, 0.5 + 0.5 * sin(rr * 22.0 - uTime * 0.55 + n * 2.2));
          ripples *= smoothstep(0.35, 0.8, fall) * (1.0 - smoothstep(0.84, 1.03, rr));
          vec3 col = base * (0.5 + fall * 0.7) + vec3(0.72, 0.86, 1.0) * spark;
          col += vec3(0.55, 0.74, 1.0) * ripples * 0.55;
          gl_FragColor = vec4(col, fall);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const patch = new THREE.Mesh(patchGeo, patchMat);
    patch.position.set(0, CFG.groundY + 0.045, 0.18);
    patch.renderOrder = 4.5;
    patch.frustumCulled = false;
    this.treeRoot.add(patch);
    this.snowPatch = patch;

    this.snowGlints = null;
  }

  _buildAtmospherePoints() {
    // big soft bokeh in front of the tree
    const arrs = { pos: [], col: [], size: [], phase: [], speed: [] };
    const rnd = mulberry32(779);
    for (let i = 0; i < 46; i++) {
      const x = (rnd() - 0.5) * 7.2;
      const y = -2.3 + rnd() * 7.2;
      const z = 1.2 + rnd() * 2.1;
      const col = LIGHT_PALETTE[Math.floor(rnd() * LIGHT_PALETTE.length)];
      const b = 0.1 + rnd() * 0.22;
      this._addPoint(arrs, x, y, z, [col[0] * b, col[1] * b, col[2] * b], 0.18 + rnd() * 0.38, rnd() * TAU, 0.25 + rnd() * 0.6);
    }
    const bokeh = this._pointCloudFromArrays(arrs.pos, arrs.col, arrs.size, arrs.phase, arrs.speed, this.tex.glow, 0.34);
    bokeh.renderOrder = 8;
    this.scene.add(bokeh);
    this.bokehPoints = bokeh;

    // soft dust around the tree
    const dust = { pos: [], col: [], size: [], phase: [], speed: [] };
    for (let i = 0; i < 260; i++) {
      const a = rnd() * TAU;
      const rr = 2.4 + rnd() * 4.2;
      const y = -2.5 + rnd() * 7.2;
      const col = LIGHT_PALETTE[Math.floor(rnd() * LIGHT_PALETTE.length)];
      const b = 0.14 + rnd() * 0.26;
      this._addPoint(dust, Math.cos(a) * rr, y, -2.5 + Math.sin(a) * rr, [col[0] * b, col[1] * b, col[2] * b], 0.012 + rnd() * 0.028, rnd() * TAU, 0.4 + rnd() * 1.6);
    }
    const dustPoints = this._pointCloudFromArrays(dust.pos, dust.col, dust.size, dust.phase, dust.speed, this.tex.glow, 0.35);
    this.scene.add(dustPoints);
    this.farDust = dustPoints;
  }

  /* ------------------------------------------------------------------ */
  /*  Hanging star & rope                                                */
  /* ------------------------------------------------------------------ */

  _buildHangingStar() {
    this.hangGroup = new THREE.Group();
    this.scene.add(this.hangGroup);

    const starGroup = new THREE.Group();
    this.hangStarVisual = starGroup;
    this.hangGroup.add(starGroup);

    const fivePoints = [0.56, 0.24, 0.56, 0.24, 0.56];
    const geo = makeStarGeometry(fivePoints, 0.24, 0.085);
    const mat = new THREE.MeshPhongMaterial({
      color: 0xffc14b,
      specular: 0xfff5d8,
      shininess: 96,
      emissive: 0x5c2b00,
    });
    this.hangStarMat = mat;
    const mesh = new THREE.Mesh(geo, mat);
    starGroup.add(mesh);
    this.hangStarMesh = mesh;

    const inner = new THREE.Mesh(
      makeStarGeometry(fivePoints.map((v) => v * 0.72), 0.17, 0.05),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.45, 1.02, 0.42) })
    );
    inner.position.z = 0.078;
    starGroup.add(inner);
    this.hangInner = inner;
    for (let i = 0; i < 3; i++) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.tex.starFlare,
          color: i === 1 ? 0xfff4da : 0xffca70,
          transparent: true,
          opacity: 0.8,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      const a = i * 2.1 + 0.7;
      sp.position.set(Math.cos(a) * 0.25, Math.sin(a) * 0.2, 0.13);
      sp.scale.setScalar(0.26 + i * 0.04);
      starGroup.add(sp);
    }

    this.hangHaloMat = new THREE.SpriteMaterial({
      map: this.tex.starFlare,
      color: 0xffbf5a,
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.hangHalo = new THREE.Sprite(this.hangHaloMat);
    this.hangHalo.scale.setScalar(2.1);
    this.hangHalo.position.z = -0.02;
    starGroup.add(this.hangHalo);

    // rope (cylinder gets re-oriented every frame)
    const ropeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.25, 0.96, 0.58) });
    this.rope = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 6, 1, true), ropeMat);
    this.rope.frustumCulled = false;
    this.scene.add(this.rope);

    // orbiting sparkles that awaken while pulling
    const arrs = { pos: [], col: [], size: [], phase: [], speed: [] };
    const rnd = mulberry32(73);
    for (let i = 0; i < 220; i++) {
      const a = rnd() * TAU;
      const rr = 0.35 + Math.pow(rnd(), 0.7) * 1.5;
      const y = (rnd() - 0.5) * 0.9;
      const col = LIGHT_PALETTE[Math.floor(rnd() * LIGHT_PALETTE.length)];
      const b = 0.9 + rnd() * 1.5;
      this._addPoint(arrs, Math.cos(a) * rr, y, Math.sin(a) * rr, [col[0] * b, col[1] * b, col[2] * b], 0.018 + rnd() * 0.065, rnd() * TAU, 1.0 + rnd() * 3.0);
    }
    const swirl = this._pointCloudFromArrays(arrs.pos, arrs.col, arrs.size, arrs.phase, arrs.speed, this.tex.starFlare, 0.0);
    swirl.position.set(0, 0, 0);
    this.pullSwirl = swirl;
    this.scene.add(swirl);
  }

  _updateRope() {
    const pos = this.hangGroup.position;
    const anchor = this._tmpV.set(0, 7.3, pos.z);
    const top = this._tmpV2.set(pos.x, pos.y + 0.55 * this.hangGroup.scale.y, pos.z);
    const dir = top.clone().sub(anchor);
    const len = Math.max(0.2, dir.length());
    this.rope.position.copy(anchor).addScaledVector(dir, 0.5);
    this.rope.quaternion.copy(this._tmpQ.setFromUnitVectors(this._up, dir.normalize()));
    this.rope.scale.set(1, len, 1);
  }

  /* ------------------------------------------------------------------ */
  /*  Flowing river of stars + letter stars                              */
  /* ------------------------------------------------------------------ */

  _buildRiver() {
    const pts = [
      new THREE.Vector3(-5.2, -1.35, -5.2),
      new THREE.Vector3(-3.1, -0.35, -4.5),
      new THREE.Vector3(-1.1, 0.55, -4.15),
      new THREE.Vector3(0.7, 1.45, -4.35),
      new THREE.Vector3(2.4, 2.25, -4.8),
      new THREE.Vector3(5.1, 3.15, -5.8),
    ];
    this.riverCurve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    this.riverGroup = new THREE.Group();
    this.scene.add(this.riverGroup);
    this.riverLetterGroup = new THREE.Group();
    this.scene.add(this.riverLetterGroup);

    const SAMPLES = 520;
    const samples = this.riverCurve.getSpacedPoints(SAMPLES);
    this._riverSamples = samples;
    this._riverSummary = [];
    for (let i = 0; i <= SAMPLES; i++) {
      const p = samples[i];
      const pn = samples[Math.min(SAMPLES, i + 1)];
      const pp = samples[Math.max(0, i - 1)];
      const tan = pn.clone().sub(pp).normalize();
      const side = new THREE.Vector3(-tan.y, tan.x, 0).normalize();
      this._riverSummary.push({ p, tan, side });
    }

    const rnd = mulberry32(3141);
    const count = this.cssW < 760 ? 620 : 980;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const speeds = new Float32Array(count);
    this._riverParticles = { count, positions, colors, sizes, phases, speeds, baseU: new Float32Array(count), lat: new Float32Array(count), vert: new Float32Array(count), flow: new Float32Array(count) };
    const riverPalette = [
      [0.45, 0.68, 1.0], [0.35, 0.9, 1.0], [0.7, 0.55, 1.0],
      [1.0, 0.8, 0.62], [0.9, 0.95, 1.0], [1.0, 0.55, 0.82],
    ];
    for (let i = 0; i < count; i++) {
      const baseU = rnd();
      const lat = (rnd() + rnd() + rnd() - 1.5) * 0.9;
      const vert = (rnd() + rnd() - 1.0) * 0.6;
      const col = riverPalette[Math.floor(rnd() * riverPalette.length)];
      const b = 0.35 + Math.pow(rnd(), 2.0) * 1.4;
      colors[i * 3] = col[0] * b;
      colors[i * 3 + 1] = col[1] * b;
      colors[i * 3 + 2] = col[2] * b;
      sizes[i] = 0.014 + Math.pow(rnd(), 2.2) * 0.065;
      phases[i] = rnd() * TAU;
      speeds[i] = 0.7 + rnd() * 2.0;
      this._riverParticles.baseU[i] = baseU;
      this._riverParticles.lat[i] = lat;
      this._riverParticles.vert[i] = vert;
      this._riverParticles.flow[i] = 0.004 + rnd() * 0.012;
    }
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geom.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geom.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geom.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    const mat = makePointMaterial({
      map: this.tex.glow,
      timeUniform: this.sharedUniforms.uTime,
      dprUniform: this.sharedUniforms.uDpr,
      focalUniform: this.sharedUniforms.uFocal,
      brightness: 0.62,
    });
    this.riverPoints = new THREE.Points(geom, mat);
    this.riverPoints.frustumCulled = false;
    this.riverGroup.add(this.riverPoints);
    this._riverTime = 0;
    this._updateRiver(0);
  }

  _riverAt(u) {
    const n = this._riverSamples.length - 1;
    const f = clamp(u) * n;
    const i = Math.floor(f);
    const frac = f - i;
    const a = this._riverSummary[i];
    const b = this._riverSummary[Math.min(n, i + 1)];
    this._riverSamplePoint = this._riverSamplePoint || new THREE.Vector3();
    this._riverSampleSide = this._riverSampleSide || new THREE.Vector3();
    this._riverSamplePoint.lerpVectors(a.p, b.p, frac);
    this._riverSampleSide.lerpVectors(a.side, b.side, frac).normalize();
    return { p: this._riverSamplePoint, side: this._riverSampleSide };
  }

  _updateRiver(dt) {
    this._riverTime += dt;
    const P = this._riverParticles;
    if (!P) return;
    const t = this._riverTime;
    for (let i = 0; i < P.count; i++) {
      const u = (P.baseU[i] + t * P.flow[i]) % 1;
      const s = this._riverAt(u);
      const wobble = Math.sin(t * 0.35 + P.phases[i]) * 0.12;
      const lat = P.lat[i] + wobble;
      P.positions[i * 3] = s.p.x + s.side.x * lat;
      P.positions[i * 3 + 1] = s.p.y + s.side.y * lat + P.vert[i] + Math.sin(t * 0.5 + P.phases[i] * 1.7) * 0.04;
      P.positions[i * 3 + 2] = s.p.z + s.side.z * lat + Math.sin(P.baseU[i] * 11.0) * 0.25;
    }
    const attr = this.riverPoints.geometry.attributes.position;
    attr.needsUpdate = true;
  }

  _setEntryPosition(entry, time) {
    if (entry.kind === 'tree') {
      entry.sprite.position.copy(entry.localPos);
    } else {
      const u = clamp(entry.u + Math.sin(time * 0.055 + entry.phase) * 0.026);
      const lat = entry.lateral + Math.sin(time * 0.09 + entry.phase * 1.7) * 0.18;
      const s = this._riverAt(u);
      entry.sprite.position.set(
        s.p.x + s.side.x * lat,
        s.p.y + s.side.y * lat + Math.sin(time * 0.17 + entry.phase) * 0.07,
        s.p.z + 0.22 + Math.sin(time * 0.08 + entry.phase * 0.7) * 0.12
      );
    }
  }

  _makeLetterEntry(letter, initialDelay = 0) {
    const id = String(letter.id);
    const h = hashString(id + '|' + (letter.name || ''));
    const kind = h % 5 === 0 ? 'river' : 'tree';
    const palette = [
      [1.0, 0.82, 0.55], [0.55, 0.86, 1.0], [1.0, 0.58, 0.82],
      [0.76, 0.62, 1.0], [0.58, 1.0, 0.84], [1.0, 0.92, 0.72],
    ];
    let rgb = palette[(h >>> 12) % palette.length];
    if (letter.isPublic === false) rgb = [0.74, 0.84, 1.0];
    const gain = letter.isPublic === false ? 1.15 : 1.46;
    const color = new THREE.Color(rgb[0] * gain, rgb[1] * gain, rgb[2] * gain);
    let size = (kind === 'tree' ? 0.39 : 0.42) + ((h >>> 24) % 100) / 100 * 0.12;
    if (letter.isPublic === false) size *= 0.9;

    const mat = new THREE.SpriteMaterial({
      map: this.tex.letterStar,
      color,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: kind === 'tree',
    });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.setScalar(0.001);
    const entry = {
      id,
      data: letter,
      kind,
      sprite,
      size,
      appear: initialDelay > 0 ? -initialDelay : 0,
      appearDur: 1.05,
      phase: ((h >>> 4) % 628) / 100,
      localPos: new THREE.Vector3(),
      u: 0.27 + (((h >>> 8) & 1023) / 1023) * 0.46,
      lateral: (((h >>> 18) & 255) / 255 - 0.5) * 0.72,
      visualPhase: ((h >>> 20) & 255) / 255 * TAU,
    };
    if (kind === 'tree') {
      const t = 0.13 + (((h >>> 8) & 1023) / 1023) * 0.8;
      // keep letter stars on the camera-facing side of the tree
      const a = Math.PI / 2 + (((h >>> 18) & 1023) / 1023 - 0.5) * 2.3;
      const r = treeRadiusAt(t) * 1.04 + 0.095;
      entry.localPos.set(Math.cos(a) * r, CFG.treeTop - t * CFG.treeHeight + 0.02, Math.sin(a) * r);
      entry.sprite.position.copy(entry.localPos);
      this.letterGroup.add(sprite);
    } else {
      entry.sprite.material.depthTest = false;
      entry.sprite.renderOrder = 9;
      this.riverLetterGroup.add(sprite);
      this._setEntryPosition(entry, this.time);
    }
    this._setEntryPosition(entry, this.time);
    return entry;
  }

  setLetters(list) {
    const sorted = (Array.isArray(list) ? list : []).slice(-CFG.maxFeatured);
    const seen = new Set();
    const newOnes = [];
    for (const letter of sorted) {
      const id = String(letter.id);
      seen.add(id);
      let entry = this.letterEntries.get(id);
      if (!entry) {
        entry = this._makeLetterEntry(letter);
        this.letterEntries.set(id, entry);
        newOnes.push(letter);
      } else {
        entry.data = letter;
      }
    }
    for (const [id, entry] of this.letterEntries) {
      if (seen.has(id)) continue;
      this._removeEntry(entry);
      this.letterEntries.delete(id);
    }
    this._letters = sorted;
    return newOnes;
  }

  _removeEntry(entry) {
    if (this._hoverEntry === entry) {
      this._hoverEntry = null;
      this.callbacks.onLetterHover?.(null, null);
    }
    if (entry.sprite.parent) entry.sprite.parent.remove(entry.sprite);
    if (entry.sprite.material) entry.sprite.material.dispose();
  }

  replaceLetters(list) {
    for (const entry of this.letterEntries.values()) this._removeEntry(entry);
    this.letterEntries.clear();
    this._letters = [];
    return this.setLetters(list);
  }

  delayLetter(id, seconds) {
    const entry = this.letterEntries.get(String(id));
    if (!entry) return;
    entry.appear = -Math.abs(seconds);
    entry.sprite.scale.setScalar(0.001);
    entry.sprite.material.opacity = 0;
  }

  getLetterScreen(id) {
    const entry = this.letterEntries.get(String(id));
    if (!entry) return null;
    this.scene.updateMatrixWorld(true);
    const wp = entry.sprite.getWorldPosition(this._tmpV);
    const ndc = wp.clone().project(this.camera);
    if (ndc.z < -1 || ndc.z > 1) return null;
    return {
      x: (ndc.x * 0.5 + 0.5) * this.cssW,
      y: (-ndc.y * 0.5 + 0.5) * this.cssH,
      color: entry.sprite.material.color.getHexString(),
    };
  }

  getTreeLetterCount() {
    let n = 0;
    for (const entry of this.letterEntries.values()) if (entry.kind === 'tree') n++;
    return n;
  }

  /* ------------------------------------------------------------------ */
  /*  Resize / backdrop generation                                       */
  /* ------------------------------------------------------------------ */

  resize(forceBackdrop = false) {
    const w = Math.max(320, window.innerWidth);
    const h = Math.max(480, window.innerHeight);
    this.cssW = w;
    this.cssH = h;
    const mobile = w < 760 || h > w * 1.2;
    const rawDpr = Math.min(window.devicePixelRatio || 1, 2);
    this.dpr = Math.max(1, rawDpr * this.quality);
    const renderer = this.renderer;
    renderer.setPixelRatio(this.dpr);
    renderer.setSize(w, h, false);
    this.composer.setPixelRatio(this.dpr);
    this.composer.setSize(w, h);
    this.sharedUniforms.uDpr.value = this.dpr;

    const aspect = w / h;
    const tan = Math.tan((CFG.fov * DEG) / 2);
    this.focal = (h / 2) / tan;
    this.sharedUniforms.uFocal.value = this.focal;
    this.baseDistance = Math.max((CFG.fitHeight / 2) / tan, (CFG.fitWidth / 2) / (tan * aspect));
    this.camera.aspect = aspect;
    this.camera.position.set(0, 1.05, this.baseDistance);
    this.camera.lookAt(0, CFG.lookY, 0);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld(true);

    // hanging star depth: always the same distance from the camera
    const starDist = CFG.starDepth;
    this.starDist = starDist;
    this.starZ = this.camera.position.z - starDist;
    this.starRestY = CFG.starRestY;
    if (this.state === 'sky' && !this.dragging) {
      this.hangGroup.position.set(0, this.starRestY, this.starZ);
      this.hangGroup.scale.setScalar(1);
    }
    this.pullSwirl.position.z = this.starZ;

    const skyH = 2 * tan * 40 * 1.045;
    const skyW = skyH * aspect * 1.045;
    this.skyMesh.scale.set(skyW, skyH, 1);
    this.skyMesh.position.set(0, 0, -40);
    this.skyMesh.updateMatrix();
    for (const mesh of [this.flowDustMesh, this.flowStarsMesh]) {
      if (!mesh) continue;
      mesh.scale.set(skyW, skyH, 1);
      mesh.updateMatrix();
    }

    // horizon from the projection of a far-away ice point
    const horizonNdc = new THREE.Vector3(0, CFG.groundY, -30).project(this.camera);
    this.horizonRatio = clamp(1 - (horizonNdc.y * 0.5 + 0.5), 0.48, 0.86);

    if (forceBackdrop || Math.abs(aspect - this._bgAspect) > 0.012) {
      this._generateBackdrop();
    }
    if (!this.formationPoints) this._buildFormationParticles();
    this._appliedMobile = mobile;
  }

  _generateBackdrop() {
    const maxSide = Math.min(1920, Math.max(1024, Math.round(Math.max(this.cssW, this.cssH) * Math.min(this.dpr, 2))));
    const aspect = this.cssW / this.cssH;
    let W, H;
    if (aspect >= 1) {
      W = maxSide;
      H = Math.max(640, Math.round(maxSide / aspect));
    } else {
      H = maxSide;
      W = Math.max(640, Math.round(maxSide * aspect));
    }
    if (this._bgWidth === W && this._bgHeight === H && this._bgAspect === aspect && this.skyMatrix.map) return;
    const result = createBackdropTexture({ width: W, height: H, horizonRatio: this.horizonRatio });
    if (this.skyMatrix.map) this.skyMatrix.map.dispose();
    this.skyMatrix.map = result.texture;
    this.skyMatrix.needsUpdate = true;
    if (this.flowStarsMaterial && this.flowDustMaterial) {
      const flowMax = Math.min(1600, Math.max(768, maxSide));
      const flowW = aspect >= 1 ? flowMax : Math.max(420, Math.round(flowMax * aspect));
      const flowH = aspect >= 1 ? Math.max(420, Math.round(flowMax / aspect)) : flowMax;
      const flow = createStarRiverTextures({
        width: flowW,
        height: flowH,
        horizonRatio: this.horizonRatio,
      });
      if (this.flowDustMaterial.map) this.flowDustMaterial.map.dispose();
      if (this.flowStarsMaterial.map) this.flowStarsMaterial.map.dispose();
      this.flowDustMaterial.map = flow.dust;
      this.flowStarsMaterial.map = flow.stars;
      this.flowDustMaterial.needsUpdate = true;
      this.flowStarsMaterial.needsUpdate = true;
    }
    this._bgWidth = W;
    this._bgHeight = H;
    this._bgAspect = aspect;
  }

  /* ------------------------------------------------------------------ */
  /*  Coarse star geometry helpers                                       */
  /* ------------------------------------------------------------------ */

  _buildFormationParticles() {
    const rnd = mulberry32(6688);
    const count = 760;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const speeds = new Float32Array(count);
    const starts = [];
    const targets = [];
    const delays = [];
    for (let i = 0; i < count; i++) {
      const angle = rnd() * TAU;
      const radius = 0.7 + rnd() * 2.7;
      starts.push(new THREE.Vector3(Math.cos(angle) * radius, this.starRestY + (rnd() - 0.5) * 2.5 + 0.7, this.starZ - rnd() * 0.8));
      const t = 0.06 + rnd() * 0.93;
      const a = rnd() * TAU;
      const rr = treeRadiusAt(t) * (0.72 + rnd() * 0.4) + 0.02;
      targets.push(new THREE.Vector3(Math.cos(a) * rr, CFG.treeTop - t * CFG.treeHeight, Math.sin(a) * rr));
      delays.push(rnd() * 0.55);
      const col = LIGHT_PALETTE[Math.floor(rnd() * LIGHT_PALETTE.length)];
      const b = 1.0 + rnd() * 1.8;
      colors[i * 3] = col[0] * b;
      colors[i * 3 + 1] = col[1] * b;
      colors[i * 3 + 2] = col[2] * b;
      sizes[i] = 0.025 + Math.pow(rnd(), 2.2) * 0.08;
      phases[i] = rnd() * TAU;
      speeds[i] = 1.2 + rnd() * 3.2;
      positions[i * 3] = starts[i].x;
      positions[i * 3 + 1] = starts[i].y;
      positions[i * 3 + 2] = starts[i].z;
    }
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geom.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geom.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geom.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    const mat = makePointMaterial({
      map: this.tex.starFlare,
      timeUniform: this.sharedUniforms.uTime,
      dprUniform: this.sharedUniforms.uDpr,
      focalUniform: this.sharedUniforms.uFocal,
      brightness: 1.0,
    });
    const pts = new THREE.Points(geom, mat);
    pts.frustumCulled = false;
    pts.visible = false;
    this.scene.add(pts);
    this.formationPoints = pts;
    this._formation = { count, starts, targets, delays, positions };
  }

  _updateFormation(time) {
    const F = this._formation;
    if (!F || !this.formationPoints.visible) return;
    const dur = 1.65;
    for (let i = 0; i < F.count; i++) {
      const delay = F.delays[i] * 0.55;
      const p = clamp((time - 0.2 - delay) / dur);
      const e = easeInOutCubic(p);
      const s = F.starts[i];
      const tg = F.targets[i];
      const swirl = (1 - e) * (1.7 + (i % 7) * 0.23);
      const cx = Math.cos(swirl);
      const sx = Math.sin(swirl);
      const dx = s.x - tg.x;
      const dz = s.z - tg.z;
      const ox = dx * cx - dz * sx;
      const oz = dx * sx + dz * cx;
      const arc = Math.sin(e * Math.PI) * 0.75 * ((i % 5) / 5 + 0.3);
      F.positions[i * 3] = lerp(tg.x + ox, tg.x, e);
      F.positions[i * 3 + 1] = lerp(s.y, tg.y, e) + arc;
      F.positions[i * 3 + 2] = lerp(tg.z + oz, tg.z, e) + 0.4 * (1 - e);
    }
    this.formationPoints.geometry.attributes.position.needsUpdate = true;
  }

  /* ------------------------------------------------------------------ */
  /*  Pointer input                                                      */
  /* ------------------------------------------------------------------ */

  _bindPointerEvents() {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => this._onPointerDown(e));
    c.addEventListener('pointermove', (e) => this._onPointerMove(e));
    c.addEventListener('pointerup', (e) => this._onPointerUp(e));
    c.addEventListener('pointercancel', (e) => this._onPointerUp(e));
    c.addEventListener('pointerleave', () => this._clearHover());
    window.addEventListener('pointermove', (e) => {
      if (e.target !== c) this._clearHover();
    });
  }

  _onPointerDown(e) {
    if (e.button !== undefined && e.button !== 0) return;
    if (this.state === 'sky') {
      const s = this.getStarScreen();
      if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) <= s.radius) {
        e.preventDefault();
        this.dragging = true;
        this.dragPointerId = e.pointerId;
        this.dragStart = { x: e.clientX, y: e.clientY, wx: this.hangGroup.position.x, wy: this.hangGroup.position.y };
        try {
          this.canvas.setPointerCapture(e.pointerId);
        } catch (_) {
          /* ignore */
        }
        this.canvas.style.cursor = 'grabbing';
        this.callbacks.onStarGrab?.();
        this.callbacks.onPull?.(this.pull, true);
      }
      return;
    }
    if (this.state === 'tree') {
      const hit = this.pickLetter(e.clientX, e.clientY);
      if (hit) {
        e.preventDefault();
        this.callbacks.onLetterClick?.(hit.data);
      }
    }
  }

  _onPointerMove(e) {
    this._pointer.x = e.clientX;
    this._pointer.y = e.clientY;
    if (this.dragging && e.pointerId === this.dragPointerId) {
      e.preventDefault();
      const worldPerPx = (2 * this.starDist * Math.tan((CFG.fov * DEG) / 2)) / this.cssH;
      const dy = e.clientY - this.dragStart.y;
      const dx = e.clientX - this.dragStart.x;
      let y = this.dragStart.wy - dy * worldPerPx;
      y = clamp(y, this.starRestY - CFG.pullDistance, this.starRestY + 0.08);
      let x = this.dragStart.wx + dx * worldPerPx * 0.35;
      x = clamp(x, -1.25, 1.25);
      this.hangGroup.position.x = x;
      this.hangGroup.position.y = y;
      this.pull = clamp((this.starRestY - y) / CFG.pullDistance);
      this.callbacks.onPull?.(this.pull, true);
      if (this.pull >= 0.92) {
        this._endDrag(false);
        this.triggerReveal();
        return;
      }
      return;
    }
    if (this.state === 'sky') {
      const s = this.getStarScreen();
      const over = s && Math.hypot(e.clientX - s.x, e.clientY - s.y) <= s.radius;
      this.canvas.style.cursor = over ? 'grab' : 'default';
      if (this._hoverEntry) this._clearHover();
      return;
    }
    if (this.state === 'tree') {
      const hit = this.pickLetter(e.clientX, e.clientY);
      if (hit !== this._hoverEntry) {
        this._hoverEntry = hit;
        this.canvas.style.cursor = hit ? 'pointer' : 'default';
        if (hit) {
          const sc = this.getLetterScreen(hit.id);
          this.callbacks.onLetterHover?.(hit.data, sc);
        } else {
          this.callbacks.onLetterHover?.(null, null);
        }
      }
    }
  }

  _onPointerUp(e) {
    if (!this.dragging) return;
    if (e.pointerId !== this.dragPointerId) return;
    this._endDrag(true);
  }

  _endDrag(springBack) {
    const id = this.dragPointerId;
    this.dragging = false;
    this.dragPointerId = null;
    if (id != null) {
      try {
        this.canvas.releasePointerCapture(id);
      } catch (_) {
        /* ignore */
      }
    }
    this.canvas.style.cursor = 'grab';
    this.callbacks.onPull?.(this.pull, false);
    this.callbacks.onStarRelease?.(this.pull);
  }

  _clearHover() {
    if (!this._hoverEntry) return;
    this._hoverEntry = null;
    this.canvas.style.cursor = 'default';
    this.callbacks.onLetterHover?.(null, null);
  }

  clearHover() {
    this._clearHover();
  }

  pickLetter(clientX, clientY) {
    let best = null;
    let bestD = Infinity;
    this.scene.updateMatrixWorld(true);
    for (const entry of this.letterEntries.values()) {
      if (entry.kind === 'tree' && !this.letterGroup.visible) continue;
      if (entry.appear <= 0.25) continue;
      entry.sprite.getWorldPosition(this._tmpV);
      const ndc = this._tmpV.clone().project(this.camera);
      if (ndc.z < -1 || ndc.z > 1) continue;
      const sx = (ndc.x * 0.5 + 0.5) * this.cssW;
      const sy = (-ndc.y * 0.5 + 0.5) * this.cssH;
      const dist = Math.hypot(clientX - sx, clientY - sy);
      const worldSize = entry.size * clamp(entry.appear, 0, 1);
      const hit = Math.max(15, (worldSize * 0.42 * this.focal) / Math.max(1, this.baseDistance + 0.5));
      if (dist <= hit && dist < bestD) {
        best = entry;
        bestD = dist;
      }
    }
    return best;
  }

  getStarScreen() {
    const wp = this.hangGroup.localToWorld(this._tmpV.set(0, 0, 0));
    const ndc = wp.clone().project(this.camera);
    if (ndc.z < -1 || ndc.z > 1) return null;
    const x = (ndc.x * 0.5 + 0.5) * this.cssW;
    const y = (-ndc.y * 0.5 + 0.5) * this.cssH;
    const dist = Math.max(0.5, this.camera.position.distanceTo(wp));
    const radius = Math.max(44, (0.58 * this.hangGroup.scale.x * this.focal) / dist);
    return { x, y, radius };
  }

  /* ------------------------------------------------------------------ */
  /*  Reveal sequence                                                    */
  /* ------------------------------------------------------------------ */

  triggerReveal() {
    if (this.state !== 'sky') return;
    this.state = 'forming';
    this.formTime = 0;
    this.dragging = false;
    this.dragPointerId = null;
    this.pull = 1;
    this.formStartPos = this.hangGroup.position.clone();
    this.formStartScale = this.hangGroup.scale.x;
    this.formationPoints.visible = true;
    this.treeRoot.visible = false;
    this.letterGroup.visible = false;
    this.topper.visible = false;
    this.reflectionRoot.visible = false;
    this.canvas.style.cursor = 'default';
    this.quote = null;
    try {
      if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    } catch (_) {
      /* ignore */
    }
    this.callbacks.onRevealStart?.();
  }

  skipToTree() {
    if (this.state === 'tree' || this.state === 'forming') return;
    this.triggerReveal();
  }

  instantTree(silent = false) {
    this.state = 'tree';
    this.formTime = 4;
    this.pull = 1;
    this.reveal = 1;
    this.dragging = false;
    this.hangGroup.visible = false;
    this.rope.visible = false;
    this.pullSwirl.visible = false;
    this.formationPoints.visible = false;
    this.treeRoot.visible = true;
    this.treeRoot.scale.setScalar(1);
    this.treeRoot.rotation.y = 0;
    this.letterGroup.visible = true;
    this.topper.visible = true;
    this.reflectionRoot.visible = true;
    this.reflectionRoot.scale.set(1, -CFG.reflectionScale, 1);
    this.reflectionRoot.position.y = CFG.groundY * (1 + CFG.reflectionScale);
    this.reflectionRoot.rotation.y = 0;
    this.skyTarget = 1;
    this.skyScalar = 1;
    this.skyMatrix.color.setScalar(1);
    if (!silent) this.callbacks.onRevealStart?.();
    this.callbacks.onTreeReady?.();
  }

  setLettersVisibleForTree() {
    for (const entry of this.letterEntries.values()) {
      if (entry.kind === 'tree') {
        entry.appear = 0;
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Frame update                                                       */
  /* ------------------------------------------------------------------ */

  start() {
    this._lastFrame = performance.now();
    this._raf = requestAnimationFrame(this._frame);
  }

  stop() {
    if (this._raf) cancelAnimationFrame(this._raf);
    this._raf = null;
  }

  _frame(now) {
    const dt = Math.min(0.05, Math.max(0.0001, (now - this._lastFrame) / 1000));
    this._lastFrame = now;
    this.time += dt;
    this.sharedUniforms.uTime.value = this.time;
    this.update(dt);
    this.composer.render();
    this.callbacks.onFrame?.(dt, this.time, this);

    // adaptive quality for weaker devices
    this._elapsedFrames++;
    if (this._elapsedFrames > 80 && !this._qualityChecked) {
      if (dt > 0.031) this._slowFrames++;
      if (this._elapsedFrames > 220) {
        this._qualityChecked = true;
        if (this._slowFrames > 70) {
          this.quality = Math.max(0.68, this.quality * 0.82);
          this.resize(false);
        }
      }
    }
    this._raf = requestAnimationFrame(this._frame);
  }

  update(dt) {
    const t = this.time;
    const sky = this.skyMatrix;
    this.skyScalar += (this.skyTarget - this.skyScalar) * (1 - Math.exp(-dt * 3.2));
    sky.color.setScalar(this.skyScalar);

    if (this.flowDustMaterial) {
      this.flowDustMaterial.color.setScalar(this.skyScalar);
      this.flowStarsMaterial.color.setScalar(this.skyScalar);
      if (this.flowDustMaterial.map) {
        this.flowDustMaterial.map.offset.x = (t * 0.0035) % 1;
        this.flowStarsMaterial.map.offset.x = (t * 0.011) % 1;
        this.flowStarsMaterial.map.offset.y = Math.sin(t * 0.07) * 0.0025;
      }
    }

    this._updateRiver(dt);

    if (this.state === 'sky') {
      if (!this.dragging) {
        const targetX = Math.sin(t * 0.7) * 0.055;
        const k = 1 - Math.exp(-dt * 2.7);
        this.hangGroup.position.x += (targetX - this.hangGroup.position.x) * k;
        this.hangGroup.position.y += (this.starRestY - this.hangGroup.position.y) * (1 - Math.exp(-dt * 3.4));
        this.hangGroup.position.z = this.starZ;
      }
      this.pull = clamp((this.starRestY - this.hangGroup.position.y) / CFG.pullDistance);
      const pull = this.pull;
      this.skyTarget = 0.78 + pull * 0.22;
      this.hangStarVisual.rotation.z = Math.sin(t * 1.15) * 0.11 + this.hangGroup.position.x * -0.4;
      this.hangStarVisual.rotation.y = Math.sin(t * 0.6) * 0.1;
      const s = 1 + pull * 0.1;
      this.hangGroup.scale.setScalar(s);
      this.hangHaloMat.opacity = 0.4 + 0.14 * Math.sin(t * 2.0) + pull * 0.3;
      this.hangHaloMat.rotation = t * 0.08;
      this.hangStarMat.emissive.setRGB(0.36 + pull * 0.55, 0.17 + pull * 0.3, 0.0);
      this.rope.visible = true;
      this._updateRope();
      this.pullSwirl.visible = true;
      this.pullSwirl.position.set(this.hangGroup.position.x, this.hangGroup.position.y, this.starZ);
      this.pullSwirl.rotation.z = t * 0.55;
      this.pullSwirl.scale.setScalar(0.55 + pull * 0.75 + Math.sin(t * 1.8) * 0.03);
      this.pullSwirl.material.uniforms.uBrightness.value = 0.04 + pull * 1.25;
      this.pullSwirl.rotation.x = Math.sin(t * 0.32) * 0.4;
    } else if (this.state === 'forming') {
      this.formTime += dt;
      const ft = this.formTime;
      this.skyTarget = 1;
      this.rope.visible = false;
      this.pullSwirl.visible = false;

      // star flies to the top of the tree
      const flyDur = 1.65;
      const k = clamp(ft / flyDur);
      const e = easeInOutCubic(k);
      const topperTarget = this._tmpV.set(0, CFG.topperY, 0);
      const start = this.formStartPos;
      this.hangGroup.position.lerpVectors(start, topperTarget, e);
      this.hangGroup.position.y += Math.sin(k * Math.PI) * 0.55;
      this.hangGroup.position.x += Math.sin(k * Math.PI) * 0.45;
      this.hangGroup.scale.setScalar(lerp(this.formStartScale, 0.75, e));
      this.hangStarVisual.rotation.z += dt * (3 + k * 5);
      this.hangHalo.visible = k < 0.95;
      this.hangGroup.visible = k < 0.99;

      // tree grows out of the light
      const treeP = clamp((ft - 0.28) / 2.25);
      const te = easeOutQuart(treeP);
      this.reveal = te;
      this.treeRoot.visible = treeP > 0.001;
      this.treeRoot.scale.setScalar(Math.max(0.001, 0.04 + te * 0.96));
      this.treeRoot.rotation.y = 0;
      this.topper.visible = k >= 0.96;
      this.reflectionRoot.visible = treeP > 0.001;
      this.reflectionRoot.scale.set(this.reveal, -CFG.reflectionScale * this.reveal, this.reveal);
      this.reflectionRoot.position.y = CFG.groundY * (1 + CFG.reflectionScale * this.reveal);
      this.reflectionRoot.rotation.y = 0;
      this.formationPoints.visible = ft < 2.45;
      this._updateFormation(ft);

      if (ft >= 3.15) {
        this.state = 'tree';
        this.hangGroup.visible = false;
        this.topper.visible = true;
        this.treeRoot.visible = true;
        this.treeRoot.scale.setScalar(1);
        this.reflectionRoot.visible = true;
        this.reveal = 1;
        this.reflectionRoot.scale.set(1, -CFG.reflectionScale, 1);
        this.reflectionRoot.position.y = CFG.groundY * (1 + CFG.reflectionScale);
        this.letterGroup.visible = true;
        this.formationPoints.visible = false;
        this.setLettersVisibleForTree();
        this.callbacks.onTreeReady?.();
      }
    } else if (this.state === 'tree') {
      this.skyTarget = 1;
      this.treeRoot.rotation.y = Math.sin(t * 0.22) * 0.09;
      this.reflectionRoot.rotation.y = this.treeRoot.rotation.y;
      this.reflectionRoot.scale.set(this.reveal, -CFG.reflectionScale * this.reveal, this.reveal);
      this.reflectionRoot.position.y = CFG.groundY * (1 + CFG.reflectionScale * this.reveal);
      this.topper.visible = true;
      this.topperStarMesh.rotation.z = Math.sin(t * 0.32) * 0.12;
      this.topperHaloMat.rotation = t * 0.1;
      this.topperHaloMat.opacity = 0.36 + 0.1 * Math.sin(t * 1.7);
      const pulse = 1 + Math.sin(t * 1.9) * 0.06;
      this.topperHalo.scale.setScalar(2.8 * pulse);
    }

    // letter-star animation
    let hoverId = null;
    if (this.state === 'tree') {
      // don't calculate hover here; pointermove handles it. Just read it.
      hoverId = this._hoverEntry ? this._hoverEntry.id : null;
    }
    for (const entry of this.letterEntries.values()) {
      if (entry.appear < 1) entry.appear = Math.min(1, entry.appear + dt / entry.appearDur);
      const vis = clamp(entry.appear);
      const scale = vis <= 0 ? 0.001 : entry.size * easeOutBack(vis);
      const hovered = entry.id === hoverId;
      entry.sprite.scale.setScalar(scale * (hovered ? 1.2 : 1));
      const isPrivate = entry.data.isPublic === false;
      const baseOpacity = entry.kind === 'river' ? 0.94 : 0.98;
      entry.sprite.material.opacity = clamp(vis * 1.2) * baseOpacity;
      if (entry.kind === 'river' && this.state !== 'forming') this._setEntryPosition(entry, t);
      if (entry.kind === 'tree' && hovered) {
        entry.sprite.material.opacity = 1;
      }
    }

    // ice plane slight shimmer, and star twinkles happen in shaders
    if (this.formationPoints.visible) this._updateFormation(this.formTime);

    // subtle breathing camera
    this.camera.position.y = 1.05 + Math.sin(t * 0.17) * 0.035;
    this.camera.lookAt(0, CFG.lookY, 0);
  }
}

/* Build an extruded n-pointed star. spikes = outer radius for each arm */
export function makeStarGeometry(spikes, innerRadius = 0.28, depth = 0.12) {
  const n = spikes.length;
  const shape = new THREE.Shape();
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 === 0 ? spikes[i / 2] : innerRadius;
    const a = (i / (n * 2)) * TAU + Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: Math.max(0.02, depth * 0.28),
    bevelThickness: Math.max(0.02, depth * 0.3),
    curveSegments: 4,
  });
  geo.translate(0, 0, -depth / 2);
  geo.computeVertexNormals();
  return geo;
}
