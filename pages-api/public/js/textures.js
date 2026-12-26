import * as THREE from 'three';

export const TAU = Math.PI * 2;

/* ------------------------------------------------------------------ */
/*  Deterministic randomness & math helpers                            */
/* ------------------------------------------------------------------ */

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;
const mixRGB = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

export function makeCanvas(width, height) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(width));
  c.height = Math.max(1, Math.round(height));
  return c;
}

/* ------------------------------------------------------------------ */
/*  Seeded 2D simplex noise                                            */
/* ------------------------------------------------------------------ */

export function makeNoise2D(seed = 1) {
  const rnd = mulberry32(seed);
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    const tmp = p[i];
    p[i] = p[j];
    p[j] = tmp;
  }
  const perm = new Uint8Array(512);
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  const grad = [
    [1, 1], [-1, 1], [1, -1], [-1, -1], [1, 0], [-1, 0],
    [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1],
  ];
  const F2 = 0.5 * (Math.sqrt(3) - 1);
  const G2 = (3 - Math.sqrt(3)) / 6;

  return function noise2(xin, yin) {
    let n0 = 0, n1 = 0, n2 = 0;
    const s = (xin + yin) * F2;
    const i = Math.floor(xin + s);
    const j = Math.floor(yin + s);
    const t = (i + j) * G2;
    const x0 = xin - (i - t);
    const y0 = yin - (j - t);
    let i1, j1;
    if (x0 > y0) { i1 = 1; j1 = 0; } else { i1 = 0; j1 = 1; }
    const x1 = x0 - i1 + G2;
    const y1 = y0 - j1 + G2;
    const x2 = x0 - 1 + 2 * G2;
    const y2 = y0 - 1 + 2 * G2;
    const ii = i & 255;
    const jj = j & 255;
    const gi0 = perm[ii + perm[jj]] % 12;
    const gi1 = perm[ii + i1 + perm[jj + j1]] % 12;
    const gi2 = perm[ii + 1 + perm[jj + 1]] % 12;
    let t0 = 0.5 - x0 * x0 - y0 * y0;
    if (t0 > 0) {
      t0 *= t0;
      n0 = t0 * t0 * (grad[gi0][0] * x0 + grad[gi0][1] * y0);
    }
    let t1 = 0.5 - x1 * x1 - y1 * y1;
    if (t1 > 0) {
      t1 *= t1;
      n1 = t1 * t1 * (grad[gi1][0] * x1 + grad[gi1][1] * y1);
    }
    let t2 = 0.5 - x2 * x2 - y2 * y2;
    if (t2 > 0) {
      t2 *= t2;
      n2 = t2 * t2 * (grad[gi2][0] * x2 + grad[gi2][1] * y2);
    }
    return 70 * (n0 + n1 + n2);
  };
}

export function makeFbm(noise, octaves = 4, lacunarity = 2.02, gain = 0.5) {
  return function fbm(x, y) {
    let amp = 1;
    let freq = 1;
    let sum = 0;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += amp * noise(x * freq, y * freq);
      norm += amp;
      amp *= gain;
      freq *= lacunarity;
    }
    return sum / norm;
  };
}

/* ------------------------------------------------------------------ */
/*  Palette used by tree lights & letter stars                         */
/* ------------------------------------------------------------------ */

export const LIGHT_PALETTE = [
  [0.96, 0.98, 1.0],
  [0.86, 0.93, 1.0],
  [1.0, 0.86, 0.62],
  [1.0, 0.72, 0.36],
  [0.5, 0.78, 1.0],
  [0.72, 0.58, 1.0],
  [1.0, 0.55, 0.76],
  [0.72, 0.95, 1.0],
];

/* ------------------------------------------------------------------ */
/*  Backdrop: nebula, spiral galaxy, aurora, snowy mountains, lake      */
/* ------------------------------------------------------------------ */

function hexToRgb(hex) {
  const v = hex.replace('#', '');
  const n = parseInt(v.length === 3 ? v.split('').map((c) => c + c).join('') : v, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function cssRgb(c, a = 1) {
  return `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a})`;
}

function ridgePoints(seed, W, H, horizonY, { count, height, sideStart, sideEnd, baseHeight, sharpness }) {
  const rnd = mulberry32(seed);
  const noise = makeNoise2D(seed * 7 + 3);
  const fbm = makeFbm(noise, 4);
  const phase = rnd() * 20;
  const pts = [];
  for (let i = 0; i <= count; i++) {
    const u = i / count;
    const side = smoothstep(sideStart, sideEnd, Math.abs(u - 0.5));
    const n1 = 0.5 + 0.5 * fbm(u * 5.2 + phase, seed * 3.17 + 1.3);
    const ridge = Math.abs(((u * (count * 0.52) + phase) % 2) - 1);
    const peak = Math.pow(1 - ridge, sharpness);
    const detail = 0.5 + 0.5 * fbm(u * 21 + 5.1, seed * 1.7 + 7.4);
    const h = (baseHeight + height * side * (0.28 + 0.52 * n1 + 0.28 * peak * (0.6 + 0.4 * detail))) * H;
    const x = u * W + (rnd() - 0.5) * (W / count) * 0.35;
    pts.push({ x, y: horizonY - h, u, h });
  }
  return pts;
}

function drawMountainLayer(ctx, W, H, horizonY, opts) {
  const pts = ridgePoints(opts.seed, W, H, horizonY, opts);
  const { colors, snow, pines, clipToHorizon = true } = opts;
  const capColors = opts.capColors || ['rgba(222,238,255,0.88)', 'rgba(120,160,214,0.12)'];
  const rnd = mulberry32(opts.seed * 11 + 5);

  ctx.save();
  if (clipToHorizon) {
    ctx.beginPath();
    ctx.rect(0, 0, W, horizonY + H * 0.006);
    ctx.clip();
  }

  // soft halo rising above the ridge (moonlit mist)
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = opts.haze || 'rgba(80,125,200,0.16)';
  ctx.lineWidth = Math.max(6, H * 0.012);
  ctx.filter = `blur(${Math.max(6, H * 0.012)}px)`;
  ctx.beginPath();
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.stroke();
  ctx.restore();

  // mountain body
  const grad = ctx.createLinearGradient(0, horizonY - H * opts.height, 0, horizonY + H * 0.02);
  grad.addColorStop(0, colors[0]);
  grad.addColorStop(0.55, colors[1]);
  grad.addColorStop(1, colors[2]);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(-4, horizonY + H * 0.02);
  pts.forEach((p) => ctx.lineTo(p.x, p.y));
  ctx.lineTo(W + 4, horizonY + H * 0.02);
  ctx.closePath();
  ctx.fill();

  // snow caps on local peaks
  if (snow > 0) {
    ctx.save();
    for (let i = 2; i < pts.length - 2; i++) {
      const p = pts[i];
      if (p.h < opts.height * H * 0.28) continue;
      if (!(p.h >= pts[i - 1].h && p.h >= pts[i + 1].h)) continue;
      if (rnd() > snow) continue;
      const capDepth = p.h * (0.24 + rnd() * 0.22);
      const spanL = Math.max(1, Math.round(1 + rnd() * 1.5));
      const spanR = Math.max(1, Math.round(1 + rnd() * 1.5));
      const L = Math.max(0, i - spanL);
      const R = Math.min(pts.length - 1, i + spanR);
      const g = ctx.createLinearGradient(0, p.y, 0, p.y + capDepth * 1.5);
      g.addColorStop(0, capColors[0]);
      g.addColorStop(0.55, capColors[1]);
      g.addColorStop(1, 'rgba(80,110,160,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      for (let j = L; j <= R; j++) {
        if (j === L) ctx.moveTo(pts[j].x, pts[j].y);
        else ctx.lineTo(pts[j].x, pts[j].y);
      }
      for (let j = R; j >= L; j--) {
        const jag = 0.55 + 0.45 * rnd();
        ctx.lineTo(pts[j].x + (rnd() - 0.5) * 6, pts[j].y + capDepth * jag);
      }
      ctx.closePath();
      ctx.fill();
      // rock veins
      ctx.strokeStyle = 'rgba(8,16,34,0.18)';
      ctx.lineWidth = Math.max(0.6, H * 0.0012);
      for (let k = 0; k < 3; k++) {
        const vx = p.x + (rnd() - 0.5) * capDepth * 0.7;
        ctx.beginPath();
        ctx.moveTo(vx, p.y + H * 0.004);
        ctx.lineTo(vx + (rnd() - 0.5) * capDepth * 0.4, p.y + capDepth * (0.4 + rnd() * 0.5));
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // softened lower body gradient for depth
  const bottom = ctx.createLinearGradient(0, horizonY - H * opts.height * 0.55, 0, horizonY);
  bottom.addColorStop(0, 'rgba(2,6,16,0)');
  bottom.addColorStop(1, `rgba(2,6,16,${opts.bottomFade ?? 0.75})`);
  ctx.fillStyle = bottom;
  ctx.beginPath();
  ctx.moveTo(-4, horizonY + H * 0.02);
  pts.forEach((p) => ctx.lineTo(p.x, p.y));
  ctx.lineTo(W + 4, horizonY + H * 0.02);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  return pts;
}

function drawPine(ctx, x, baseY, height, color, snowAlpha = 0.12) {
  const tiers = height > 128 ? 9 : height > 74 ? 6 : height > 30 ? 4 : 3;
  const half = height * 0.5;
  ctx.save();
  // trunk
  ctx.fillStyle = 'rgba(2, 5, 10, 0.96)';
  ctx.fillRect(x - Math.max(0.6, height * 0.024), baseY - height * 0.16, Math.max(1.2, height * 0.048), height * 0.16);

  // layered boughs, bottom tier first
  for (let k = tiers - 1; k >= 0; k--) {
    const f = tiers === 1 ? 1 : k / (tiers - 1);
    const apexY = baseY - height + height * 0.84 * f;
    const tierH = height * (0.3 + 0.12 * (1 - f));
    const bottomY = Math.min(baseY, apexY + tierH);
    const w = half * (0.18 + 0.82 * Math.pow(f, 0.86));
    ctx.beginPath();
    ctx.moveTo(x, apexY);
    ctx.lineTo(x + w * 0.54, apexY + (bottomY - apexY) * 0.44);
    ctx.lineTo(x + w, bottomY);
    ctx.lineTo(x + w * 0.6, bottomY - tierH * 0.12);
    ctx.lineTo(x + w * 0.37, bottomY + tierH * 0.025);
    ctx.lineTo(x + w * 0.17, bottomY - tierH * 0.07);
    ctx.lineTo(x, bottomY + tierH * 0.035);
    ctx.lineTo(x - w * 0.17, bottomY - tierH * 0.07);
    ctx.lineTo(x - w * 0.37, bottomY + tierH * 0.025);
    ctx.lineTo(x - w * 0.6, bottomY - tierH * 0.12);
    ctx.lineTo(x - w, bottomY);
    ctx.lineTo(x - w * 0.54, apexY + (bottomY - apexY) * 0.44);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    if (snowAlpha > 0) {
      ctx.strokeStyle = `rgba(170, 205, 250, ${snowAlpha * (0.56 + 0.44 * f)})`;
      ctx.lineWidth = Math.max(0.55, height * 0.012);
      ctx.beginPath();
      ctx.moveTo(x - w * 0.06, apexY + tierH * 0.1);
      ctx.lineTo(x - w * 0.54, apexY + (bottomY - apexY) * 0.44);
      ctx.moveTo(x - w * 0.24, apexY + (bottomY - apexY) * 0.57);
      ctx.lineTo(x - w * 0.96, bottomY - tierH * 0.03);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawGalaxy(ctx, W, H, cx, cy, R, rotation) {
  const G = 576;
  const gc = makeCanvas(G, G);
  const gctx = gc.getContext('2d');
  const img = gctx.createImageData(G, G);
  const data = img.data;
  const noise = makeNoise2D(90210);
  const fbm = makeFbm(noise, 3, 2.05, 0.55);
  const blue = [0.38, 0.58, 1.0];
  const violet = [0.62, 0.38, 1.0];
  const pink = [1.0, 0.44, 0.78];
  const warm = [1.0, 0.9, 0.7];
  const teal = [0.28, 0.78, 1.0];

  for (let y = 0; y < G; y++) {
    const ny = (y / (G - 1)) * 2 - 1;
    for (let x = 0; x < G; x++) {
      const nx = (x / (G - 1)) * 2 - 1;
      const qx = nx;
      const qy = ny * 1.42;
      const rr = Math.sqrt(qx * qx + qy * qy);
      if (rr > 1.14) continue;
      const ang = Math.atan2(qy, qx);
      const warp = fbm(qx * 1.25 + 5.2, qy * 1.25 + 2.4) * 1.25;
      const swirl = rr * 7.4 - warp;
      const armRaw = 0.5 + 0.5 * Math.cos(2 * ang - swirl);
      const arm = Math.pow(armRaw, 3.15);
      const feather = Math.pow(0.5 + 0.5 * Math.cos(4 * ang - swirl * 1.85 + 1.2), 5.0) * 0.2;
      const fine = fbm(qx * 7.2 + 9.1, qy * 7.2 + 1.7, 3) * 0.5 + 0.5;
      const dust = 0.42 + 0.58 * smoothstep(0.2, 0.82, fine);
      const disk = Math.exp(-rr * 2.05);
      const core = Math.exp(-rr * rr * 62);
      let b = (disk * (0.055 + arm * 1.65 + feather) + core * 0.7) * dust;
      b *= 0.86;
      if (b < 0.005) continue;

      const t = clamp(rr);
      let col = mixRGB(blue, violet, smoothstep(0.08, 0.62, t));
      col = mixRGB(col, pink, smoothstep(0.38, 0.95, t) * arm * 0.68);
      col = mixRGB(col, teal, smoothstep(0.3, 0.9, t) * (1 - arm) * 0.3);
      // warm, luminous core
      const coreAmount = Math.exp(-rr * rr * 70) * 0.82;
      col = mixRGB(col, warm, coreAmount);
      // small bright knots along the arms
      const knot = smoothstep(0.72, 0.95, armRaw) * smoothstep(0.05, 0.18, fine);
      const gain = 1 + knot * 0.95;
      const r = clamp(col[0] * b * gain * 1.25) * 255;
      const g = clamp(col[1] * b * gain * 1.25) * 255;
      const bl = clamp(col[2] * b * gain * 1.25) * 255;
      const a = clamp(b * 1.15) * 255;
      const i = (y * G + x) * 4;
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = bl;
      data[i + 3] = a;
    }
  }
  gctx.putImageData(img, 0, 0);

  // broad glow behind the galaxy
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const halo = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 1.15);
  halo.addColorStop(0, 'rgba(110,150,255,0.13)');
  halo.addColorStop(0.35, 'rgba(90,90,220,0.07)');
  halo.addColorStop(0.7, 'rgba(80,60,160,0.024)');
  halo.addColorStop(1, 'rgba(20,20,60,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(cx - R * 1.2, cy - R * 1.2, R * 2.4, R * 2.4);
  ctx.translate(cx, cy);
  ctx.rotate(rotation);
  ctx.globalAlpha = 0.34;
  ctx.drawImage(gc, -R, -R, R * 2, R * 2);

  // sparkling star clusters following the arms
  const rnd = mulberry32(4411);
  for (let k = 0; k < 1550; k++) {
    const armIndex = k % 2;
    const rad = Math.pow(rnd(), 0.72) * 0.98;
    const theta = armIndex * Math.PI + rad * 3.7 + (rnd() - 0.5) * 0.42;
    const px = Math.cos(theta) * rad * R;
    const py = Math.sin(theta) * rad * R * 0.74;
    const spread = 2 + rad * 10;
    const sx = px + (rnd() - 0.5) * spread;
    const sy = py + (rnd() - 0.5) * spread * 0.7;
    const size = (0.35 + Math.pow(rnd(), 2.2) * 1.35) * Math.max(0.75, R / 420);
    const al = 0.18 + rnd() * 0.72;
    const palette = rnd() > 0.35 ? [220, 236, 255] : [255, 220, 232];
    ctx.fillStyle = `rgba(${palette[0]},${palette[1]},${palette[2]},${al})`;
    ctx.beginPath();
    ctx.arc(sx, sy, size, 0, TAU);
    ctx.fill();
    if (rnd() > 0.93) {
      const gr = ctx.createRadialGradient(sx, sy, 0, sx, sy, size * 6);
      gr.addColorStop(0, 'rgba(190,220,255,0.55)');
      gr.addColorStop(1, 'rgba(120,160,255,0)');
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.arc(sx, sy, size * 6, 0, TAU);
      ctx.fill();
    }
    if (rnd() > 0.985) {
      ctx.strokeStyle = 'rgba(225,240,255,0.5)';
      ctx.lineWidth = 0.8;
      const len = 7 + rad * 22;
      ctx.beginPath();
      ctx.moveTo(sx - len, sy);
      ctx.lineTo(sx + len, sy);
      ctx.moveTo(sx, sy - len);
      ctx.lineTo(sx, sy + len);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function wxNoise(x, y, fbm) {
  return (fbm(x * 1.3 + 3.9, y * 1.3 + 8.2) - 0.5) * 1.1;
}

function drawAurora(ctx, W, H, horizonY) {
  const rnd = mulberry32(771);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  const bands = [
    { x0: -0.06, x1: 0.6, y: 0.115, amp: 0.055, thick: 0.11, c1: [68, 255, 190], c2: [86, 136, 255], drift: 0.2 },
    { x0: 0.34, x1: 1.06, y: 0.085, amp: 0.05, thick: 0.095, c1: [132, 108, 255], c2: [255, 98, 198], drift: 1.1 },
    { x0: 0.44, x1: 1.08, y: 0.255, amp: 0.04, thick: 0.07, c1: [62, 240, 205], c2: [108, 92, 255], drift: 2.4 },
    { x0: -0.05, x1: 0.36, y: 0.31, amp: 0.035, thick: 0.095, c1: [60, 224, 170], c2: [74, 92, 220], drift: 3.2 },
    { x0: 0.12, x1: 0.86, y: 0.36, amp: 0.03, thick: 0.065, c1: [76, 250, 208], c2: [188, 92, 255], drift: 4.1 },
  ];
  const maxY = horizonY * 0.94;
  for (const b of bands) {
    ctx.save();
    ctx.filter = `blur(${H * 0.013}px)`;
    const path = (offset, yScale, xShift = 0) => {
      ctx.beginPath();
      const steps = 70;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const u = mix(b.x0, b.x1, t) + xShift;
        const x = u * W;
        const wave = Math.sin(t * 7.5 + b.drift + offset) * 0.55 + Math.sin(t * 17 + b.drift * 2) * 0.25 + Math.sin(t * 3.4) * 0.2;
        const y = (b.y + wave * b.amp * yScale) * H;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, Math.min(y + t * H * 0.02, maxY));
      }
    };
    for (let pass = 0; pass < 2; pass++) {
      const top = (b.y - b.amp) * H;
      const gr = ctx.createLinearGradient(0, top - H * 0.02, 0, top + b.thick * H);
      gr.addColorStop(0, cssRgb(b.c1, 0.0));
      gr.addColorStop(0.25, cssRgb(b.c1, 0.42));
      gr.addColorStop(0.55, cssRgb(b.c2, 0.25));
      gr.addColorStop(1, cssRgb(b.c2, 0));
      ctx.strokeStyle = gr;
      ctx.lineWidth = H * b.thick * (pass === 0 ? 1 : 0.42);
      ctx.globalAlpha = pass === 0 ? 0.82 : 0.66;
      path(pass * 0.8, pass === 0 ? 1 : 1.45, pass === 0 ? 0 : (rnd() - 0.5) * 0.01);
      ctx.stroke();
    }
    ctx.restore();
    // soft vertical curtain shafts
    ctx.save();
    ctx.filter = `blur(${Math.max(3, H * 0.006)}px)`;
    for (let k = 0; k < 26; k++) {
      const t = (k + rnd() * 0.6) / 26;
      const u = mix(b.x0, b.x1, t);
      const wave = Math.sin(t * 7.5 + b.drift) * 0.55 + Math.sin(t * 17 + b.drift * 2) * 0.25;
      const yTop = (b.y + wave * b.amp) * H;
      const len = H * (0.035 + rnd() * 0.06);
      const gr = ctx.createLinearGradient(0, yTop - len * 0.6, 0, yTop + len);
      gr.addColorStop(0, cssRgb(b.c1, 0));
      gr.addColorStop(0.45, cssRgb(b.c1, 0.22));
      gr.addColorStop(0.8, cssRgb(b.c2, 0.1));
      gr.addColorStop(1, cssRgb(b.c2, 0));
      ctx.strokeStyle = gr;
      ctx.lineWidth = Math.max(2, W * 0.0035);
      ctx.beginPath();
      ctx.moveTo(u * W, yTop - len * 0.6);
      ctx.lineTo(u * W + (rnd() - 0.5) * 18, yTop + len);
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
}

function drawStars(ctx, W, H, horizonY, scale, seed = 1234) {
  const rnd = mulberry32(seed);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const sizeUnit = Math.max(0.55, scale);
  const upperLimit = horizonY / H + 0.02;
  const palette = [
    [244, 248, 255], [222, 236, 255], [184, 214, 255], [150, 190, 255],
    [255, 238, 207], [255, 218, 172], [255, 184, 220], [196, 178, 255],
  ];
  const pickColor = () => palette[Math.floor(Math.pow(rnd(), 1.25) * palette.length)];
  const glow = (x, y, radius, col, alpha) => {
    const gr = ctx.createRadialGradient(x, y, 0, x, y, radius);
    gr.addColorStop(0, `rgba(${col[0]},${col[1]},${col[2]},${alpha})`);
    gr.addColorStop(0.25, `rgba(${col[0]},${col[1]},${col[2]},${alpha * 0.34})`);
    gr.addColorStop(1, `rgba(${col[0]},${col[1]},${col[2]},0)`);
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TAU);
    ctx.fill();
  };
  const cross = (x, y, len, col, alpha, width) => {
    const gr = ctx.createLinearGradient(x - len, y, x + len, y);
    gr.addColorStop(0, `rgba(${col[0]},${col[1]},${col[2]},0)`);
    gr.addColorStop(0.5, `rgba(${col[0]},${col[1]},${col[2]},${alpha})`);
    gr.addColorStop(1, `rgba(${col[0]},${col[1]},${col[2]},0)`);
    ctx.strokeStyle = gr;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x - len, y);
    ctx.lineTo(x + len, y);
    ctx.moveTo(x, y - len);
    ctx.lineTo(x, y + len);
    ctx.stroke();
    // short diagonal rays
    if (len > 14 * sizeUnit) {
      const d = len * 0.35;
      ctx.strokeStyle = `rgba(${col[0]},${col[1]},${col[2]},${alpha * 0.55})`;
      ctx.lineWidth = width * 0.72;
      ctx.beginPath();
      ctx.moveTo(x - d, y - d);
      ctx.lineTo(x + d, y + d);
      ctx.moveTo(x - d, y + d);
      ctx.lineTo(x + d, y - d);
      ctx.stroke();
    }
  };

  // ---------- dense field of small stars ----------
  const fieldCount = Math.round((W * H) / 620);
  for (let i = 0; i < fieldCount; i++) {
    const x = rnd() * W;
    const y = rnd() * upperLimit * H;
    const mag = Math.pow(rnd(), 1.85);
    const r = (0.24 + mag * 1.1) * sizeUnit;
    const col = pickColor();
    ctx.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},${0.16 + mag * 0.78})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
    if (mag > 0.66 && rnd() > 0.55) glow(x, y, (4 + mag * 12) * sizeUnit, col, 0.1 + mag * 0.16);
  }

  // ---------- a soft diagonal river of tiny stars ----------
  const bandCount = Math.round((W * H) / 2700);
  const x0 = -0.05 * W;
  const y0 = 0.04 * H;
  const x1 = 1.05 * W;
  const y1 = horizonY * 0.88;
  const dx = x1 - x0;
  const dy = y1 - y0;
  const bandLen = Math.hypot(dx, dy) || 1;
  const nx = -dy / bandLen;
  const ny = dx / bandLen;
  for (let i = 0; i < bandCount; i++) {
    const t = rnd();
    const off = (rnd() + rnd() + rnd() - 1.5) * H * 0.09;
    const x = x0 + dx * t + nx * off;
    const y = y0 + dy * t + ny * off;
    if (x < -6 || x > W + 6 || y < -6 || y > horizonY) continue;
    const col = palette[Math.floor(rnd() * palette.length)];
    const mag = Math.pow(rnd(), 2.0);
    const r = (0.2 + mag * 0.8) * sizeUnit;
    ctx.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},${0.12 + mag * 0.58})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }

  // ---------- medium bright stars ----------
  const brightCount = Math.round((W * H) / 5200);
  for (let i = 0; i < brightCount; i++) {
    const x = rnd() * W;
    const y = rnd() * upperLimit * H;
    const mag = Math.pow(rnd(), 1.55);
    const col = pickColor();
    const r = (0.75 + mag * 1.4) * sizeUnit;
    glow(x, y, (7 + mag * 16) * sizeUnit, col, 0.16 + mag * 0.2);
    ctx.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},${0.58 + mag * 0.4})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
    if (mag > 0.72) cross(x, y, (8 + mag * 22) * sizeUnit, col, 0.15 + mag * 0.25, Math.max(0.6, sizeUnit * 0.68));
  }

  // ---------- hand-placed-feeling hero stars ----------
  const heroCount = Math.round((W * H) / 620000) + 3;
  for (let i = 0; i < heroCount; i++) {
    const x = (0.06 + rnd() * 0.88) * W;
    const y = (0.04 + rnd() * 0.62) * H;
    if (y > horizonY * 0.92) continue;
    const col = pickColor();
    const big = 1 + rnd() * 1.6;
    glow(x, y, 55 * big * sizeUnit, col, 0.28);
    glow(x, y, 18 * big * sizeUnit, [255, 255, 255], 0.58);
    cross(x, y, 40 * big * sizeUnit, col, 0.3, Math.max(0.9, sizeUnit * 0.9));
    ctx.fillStyle = 'rgba(255,253,248,0.96)';
    ctx.beginPath();
    ctx.arc(x, y, 2.4 * big * sizeUnit, 0, TAU);
    ctx.fill();
  }

  ctx.restore();
}

function drawPlanet(ctx, x, y, r) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const halo = ctx.createRadialGradient(x, y, r * 0.7, x, y, r * 2.7);
  halo.addColorStop(0, 'rgba(100,160,255,0.26)');
  halo.addColorStop(0.5, 'rgba(70,110,220,0.08)');
  halo.addColorStop(1, 'rgba(50,80,180,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(x, y, r * 2.7, 0, TAU);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.clip();
  const g = ctx.createRadialGradient(x - r * 0.45, y - r * 0.5, r * 0.1, x, y, r * 1.35);
  g.addColorStop(0, '#d9e9ff');
  g.addColorStop(0.22, '#92b9ff');
  g.addColorStop(0.55, '#3d5ca9');
  g.addColorStop(0.82, '#192956');
  g.addColorStop(1, '#060b1c');
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  // subtle bands
  ctx.globalAlpha = 0.16;
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = i % 2 ? '#d6e8ff' : '#13234f';
    ctx.beginPath();
    ctx.ellipse(x + (i - 2.5) * r * 0.16, y + (i - 2.5) * r * 0.3, r * 0.95, r * 0.14, -0.35, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  const shadow = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
  shadow.addColorStop(0, 'rgba(0,0,0,0)');
  shadow.addColorStop(0.45, 'rgba(2,6,18,0.16)');
  shadow.addColorStop(1, 'rgba(1,3,10,0.82)');
  ctx.fillStyle = shadow;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = 'rgba(175,210,255,0.5)';
  ctx.lineWidth = Math.max(1, r * 0.035);
  ctx.beginPath();
  ctx.arc(x, y, r * 0.985, Math.PI * 1.02, Math.PI * 1.66);
  ctx.stroke();
  ctx.restore();
}

/**
 * Builds the complete night scene behind the interactive 3D tree.
 * Everything is drawn procedurally with Canvas 2D.
 */
export function createBackdropTexture({ width, height, horizonRatio = 0.7 }) {
  const W = Math.max(640, Math.round(width));
  const H = Math.max(640, Math.round(height));
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  const horizonY = H * horizonRatio;
  const unit = Math.min(W, H) / 900;
  const aspect = W / H;

  // ---------- deep night sky ----------
  const sky = ctx.createLinearGradient(0, 0, 0, horizonY);
  sky.addColorStop(0, '#01030a');
  sky.addColorStop(0.22, '#030919');
  sky.addColorStop(0.5, '#07142e');
  sky.addColorStop(0.78, '#0b1d3f');
  sky.addColorStop(1, '#122a50');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, horizonY + 2);

  // ---------- colourful nebula clouds ----------
  {
    const nw = Math.round(Math.min(430, Math.max(250, W * 0.33)));
    const nh = Math.round(nw * (H / W));
    const nc = makeCanvas(nw, nh);
    const nctx = nc.getContext('2d');
    const id = nctx.createImageData(nw, nh);
    const data = id.data;
    const noise = makeNoise2D(20241225);
    const fbm = makeFbm(noise, 4, 2.03, 0.52);
    const fbm2 = makeFbm(noise, 3, 2.11, 0.55);
    const blue = [20, 46, 170];
    const violet = [118, 58, 255];
    const teal = [18, 200, 188];
    const rose = [255, 64, 158];
    const deep = [8, 22, 70];
    for (let y = 0; y < nh; y++) {
      const v = y / (nh - 1);
      const mask = 1 - smoothstep(horizonRatio - 0.16, horizonRatio + 0.005, v);
      if (mask <= 0.001) continue;
      for (let x = 0; x < nw; x++) {
        const u = x / (nw - 1);
        const wx = fbm(u * 2.8 + 12.3, v * 2.2 + 4.7);
        const wy = fbm(u * 2.8 - 7.1, v * 2.2 + 9.2);
        let d1 = fbm(u * 2.0 + wx * 1.15, v * 3.2 + wy * 1.15);
        d1 = smoothstep(0.34, 0.82, d1);
        let d2 = fbm2(u * 3.7 - wy * 1.7 + 20.4, v * 4.4 + wx * 1.7);
        d2 = smoothstep(0.48, 0.86, d2);
        const toneA = 0.5 + 0.5 * fbm2(u * 1.1 + 2.4, v * 1.6 + 8.9);
        const toneB = 0.5 + 0.5 * fbm2(u * 1.9 + 17.0, v * 1.3 + 1.2);
        const c1 = mixRGB(mixRGB(deep, blue, smoothstep(0.2, 0.8, toneA)), violet, smoothstep(0.48, 0.95, toneA));
        const c2 = mixRGB(teal, rose, smoothstep(0.35, 0.8, toneB));
        const alpha = clamp(d1 * 0.78 + d2 * 0.38) * mask;
        if (alpha < 0.008) continue;
        const i = (y * nw + x) * 4;
        data[i] = clamp((c1[0] * d1 * 0.72 + c2[0] * d2 * 0.42) / 255) * 255;
        data[i + 1] = clamp((c1[1] * d1 * 0.72 + c2[1] * d2 * 0.42) / 255) * 255;
        data[i + 2] = clamp((c1[2] * d1 * 0.72 + c2[2] * d2 * 0.42) / 255) * 255;
        data[i + 3] = alpha * 255;
      }
    }
    nctx.putImageData(id, 0, 0);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(nc, 0, 0, W, H);
    ctx.restore();
  }

  // ---------- distant galaxy ----------
  const gx = W * (aspect > 1.05 ? 0.68 : 0.63);
  const gy = H * (aspect > 1.05 ? 0.33 : 0.26);
  const gr = Math.min(W, H) * (aspect > 1.05 ? 0.6 : 0.55);
  drawGalaxy(ctx, W, H, gx, gy, gr, aspect > 1.05 ? -0.2 : -0.31);

  // ---------- aurora ----------
  drawAurora(ctx, W, H, horizonY);

  // ---------- starfield ----------
  drawStars(ctx, W, H, horizonY, unit, 31415);

  // ---------- deep space behind the tree ----------
  // A soft, dark nebula keeps the all-star tree readable against the galaxy.
  ctx.save();
  const veil = ctx.createRadialGradient(W * 0.5, H * 0.45, 0, W * 0.5, H * 0.45, Math.max(W * 0.32, H * 0.5));
  veil.addColorStop(0, 'rgba(0, 2, 14, 0.5)');
  veil.addColorStop(0.52, 'rgba(0, 2, 14, 0.3)');
  veil.addColorStop(1, 'rgba(0, 2, 14, 0)');
  ctx.fillStyle = veil;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();

  // ---------- lake base ----------
  const lake = ctx.createLinearGradient(0, horizonY, 0, H);
  lake.addColorStop(0, '#11264a');
  lake.addColorStop(0.18, '#0a1a36');
  lake.addColorStop(0.55, '#050d1e');
  lake.addColorStop(1, '#01040c');
  ctx.fillStyle = lake;
  ctx.fillRect(0, horizonY, W, H - horizonY);
  // lake shimmer & galaxy reflection
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, horizonY, W, H - horizonY);
  ctx.clip();
  ctx.globalCompositeOperation = 'lighter';
  const refl = ctx.createRadialGradient(gx, horizonY + H * 0.04, 0, gx, horizonY + H * 0.04, W * 0.45);
  refl.addColorStop(0, 'rgba(95,130,255,0.18)');
  refl.addColorStop(0.45, 'rgba(60,80,200,0.07)');
  refl.addColorStop(1, 'rgba(20,30,90,0)');
  ctx.fillStyle = refl;
  ctx.fillRect(0, horizonY, W, H - horizonY);
  const rnd = mulberry32(808);
  for (let i = 0; i < 150; i++) {
    const y = horizonY + Math.pow(rnd(), 1.6) * (H - horizonY);
    const x = rnd() * W;
    const len = (8 + rnd() * 80) * unit;
    const a = 0.015 + rnd() * 0.075;
    ctx.strokeStyle = rnd() > 0.5 ? `rgba(170,205,255,${a})` : `rgba(255,220,170,${a})`;
    ctx.lineWidth = Math.max(0.5, rnd() * 1.4 * unit);
    ctx.beginPath();
    ctx.moveTo(x - len, y);
    ctx.quadraticCurveTo(x, y + (rnd() - 0.5) * 5, x + len, y);
    ctx.stroke();
  }
  // soft mist bands above the ice
  for (let i = 0; i < 4; i++) {
    const my = horizonY + H * (0.02 + i * 0.045);
    const mist = ctx.createLinearGradient(0, my - H * 0.018, 0, my + H * 0.018);
    mist.addColorStop(0, 'rgba(140,185,255,0)');
    mist.addColorStop(0.5, `rgba(140,185,255,${0.035 + i * 0.008})`);
    mist.addColorStop(1, 'rgba(140,185,255,0)');
    ctx.fillStyle = mist;
    ctx.fillRect(0, my - H * 0.02, W, H * 0.04);
  }
  ctx.restore();

  // ---------- far mountain range ----------
  drawMountainLayer(ctx, W, H, horizonY, {
    seed: 17,
    count: 64,
    height: 0.22,
    baseHeight: 0.018,
    sideStart: 0.06,
    sideEnd: 0.4,
    sharpness: 1.18,
    colors: ['#1b3157', '#122544', '#0a1429'],
    snow: 0.9,
    snowAlpha: 0.8,
    capColors: ['rgba(206,228,255,0.52)', 'rgba(120,158,215,0.1)'],
    bottomFade: 0.5,
    haze: 'rgba(90,135,215,0.15)',
  });

  // ---------- near mountain range with pine forest ----------
  const nearPts = drawMountainLayer(ctx, W, H, horizonY, {
    seed: 51,
    count: 76,
    height: 0.1,
    baseHeight: 0.008,
    sideStart: 0.03,
    sideEnd: 0.34,
    sharpness: 1.55,
    colors: ['#0e2038', '#091528', '#040914'],
    snow: 0.72,
    snowAlpha: 0.55,
    capColors: ['rgba(160,194,235,0.34)', 'rgba(80,112,166,0.08)'],
    bottomFade: 0.8,
    haze: 'rgba(50,90,160,0.12)',
  });

  // tiny pines along the far shore
  {
    const rnd = mulberry32(1188);
    for (let i = 0; i < 280; i++) {
      const x = rnd() * W;
      const h = H * (0.007 + Math.pow(rnd(), 2.2) * 0.032);
      const shade = Math.floor(4 + rnd() * 8);
      drawPine(ctx, x, horizonY + H * 0.004, h, `rgb(${3 + shade * 0.4},${8 + shade},${18 + shade * 1.7})`, 0.08 + rnd() * 0.08);
    }
  }

  // framing pines at the left and right edges
  {
    const rnd = mulberry32(2244);
    const groups = [
      { side: 0, count: 5, max: 0.19 },
      { side: 1, count: 5, max: 0.19 },
    ];
    for (const g of groups) {
      for (let i = 0; i < g.count; i++) {
        const depth = rnd();
        const u = g.side === 0 ? depth * 0.105 : 1 - depth * 0.105;
        const h = H * (0.065 + depth * g.max * (0.55 + 0.45 * rnd()));
        const x = u * W + (rnd() - 0.5) * W * 0.012;
        const baseY = horizonY + H * (0.008 + depth * 0.055);
        const c = `rgb(${2 + Math.floor(depth * 5)},${7 + Math.floor(depth * 10)},${15 + Math.floor(depth * 20)})`;
        drawPine(ctx, x, baseY, h, c, 0.09 + depth * 0.08);
      }
    }
  }

  // ---------- horizon mist ----------
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const mist = ctx.createLinearGradient(0, horizonY - H * 0.07, 0, horizonY + H * 0.05);
  mist.addColorStop(0, 'rgba(110,150,220,0)');
  mist.addColorStop(0.55, 'rgba(120,165,235,0.22)');
  mist.addColorStop(1, 'rgba(110,150,220,0)');
  ctx.fillStyle = mist;
  ctx.fillRect(0, horizonY - H * 0.08, W, H * 0.14);
  ctx.restore();

  // ---------- vignette baked lightly ----------
  const vg = ctx.createRadialGradient(W / 2, H * 0.48, Math.min(W, H) * 0.35, W / 2, H * 0.52, Math.max(W, H) * 0.82);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(0.72, 'rgba(0,0,0,0.08)');
  vg.addColorStop(1, 'rgba(0,0,0,0.42)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return { texture: tex, canvas: c, width: W, height: H };
}

/* ------------------------------------------------------------------ */
/*  Procedural pine bough texture                                      */
/* ------------------------------------------------------------------ */

export function createBranchTexture() {
  const W = 512;
  const H = 224;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  const rnd = mulberry32(9031);
  ctx.clearRect(0, 0, W, H);
  ctx.lineCap = 'round';

  const stemY = H * 0.52;
  const stem = (x) => stemY + Math.sin(x * 0.024 + 0.6) * 5 - x * 0.006;
  const greens = [
    [22, 62, 49], [28, 78, 58], [36, 96, 72], [46, 112, 83],
    [20, 52, 46], [62, 128, 96], [16, 44, 41],
  ];
  const snowCols = [
    'rgba(214,233,255,', 'rgba(180,210,248,', 'rgba(246,252,255,',
  ];

  // main twig
  ctx.strokeStyle = 'rgba(52,58,44,0.95)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  for (let x = 8; x <= W - 8; x += 8) {
    const y = stem(x);
    if (x === 8) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // side twigs
  const twigs = [];
  for (let i = 0; i < 9; i++) {
    const x = 54 + i * 46 + rnd() * 18;
    const dir = i % 2 === 0 ? -1 : 1;
    const len = 55 + rnd() * 55 - i * 2;
    const angle = dir * (0.42 + rnd() * 0.25);
    const y0 = stem(x);
    const x1 = x + Math.cos(angle) * len;
    const y1 = y0 + Math.sin(angle) * len;
    twigs.push({ x0: x, y0, x1, y1, dir });
  }

  // helper to draw one needle
  const needle = (x, y, angle, len, width, alpha, color) => {
    const bend = (rnd() - 0.5) * 0.3;
    const x1 = x + Math.cos(angle) * len;
    const y1 = y + Math.sin(angle) * len;
    const mx = x + Math.cos(angle + bend) * len * 0.55;
    const my = y + Math.sin(angle + bend) * len * 0.55;
    ctx.strokeStyle = `rgba(${color[0]},${color[1]},${color[2]},${alpha})`;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(mx, my, x1, y1);
    ctx.stroke();
  };

  // side twig stems first
  for (const tw of twigs) {
    ctx.strokeStyle = 'rgba(44,52,40,0.85)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(tw.x0, tw.y0);
    ctx.quadraticCurveTo((tw.x0 + tw.x1) / 2, (tw.y0 + tw.y1) / 2 - 7 * tw.dir, tw.x1, tw.y1);
    ctx.stroke();
  }

  // needles on main stem
  for (let i = 0; i < 460; i++) {
    const x = 26 + Math.pow(rnd(), 0.92) * (W - 44);
    const y = stem(x) + (rnd() - 0.5) * 6;
    const dir = rnd() > 0.5 ? 1 : -1;
    const lengthScale = 0.5 + 1.05 * Math.sin((x / W) * Math.PI * 0.85 + 0.12);
    const len = (26 + rnd() * 44) * lengthScale;
    const angle = dir * (0.56 + rnd() * 0.38) + Math.sin(x * 0.02) * 0.12;
    const col = greens[Math.floor(rnd() * greens.length)];
    needle(x, y, angle, len, 1.1 + rnd() * 1.7, 0.55 + rnd() * 0.38, col);
  }
  // needles on side twigs
  for (const tw of twigs) {
    for (let i = 0; i < 78; i++) {
      const t = Math.pow(rnd(), 0.85);
      const x = mix(tw.x0, tw.x1, t);
      const y = mix(tw.y0, tw.y1, t) - Math.sin(t * Math.PI) * 6 * tw.dir;
      const side = rnd() > 0.5 ? 1 : -1;
      const baseAngle = Math.atan2(tw.y1 - tw.y0, tw.x1 - tw.x0);
      const angle = baseAngle + side * (0.62 + rnd() * 0.4);
      const len = (20 + rnd() * 34) * (0.7 + (1 - t) * 0.55);
      const col = greens[Math.floor(rnd() * greens.length)];
      needle(x, y, angle, len, 1 + rnd() * 1.5, 0.5 + rnd() * 0.37, col);
    }
  }

  // warm / blue rim light from the ornaments
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 120; i++) {
    const x = rnd() * W;
    const y = stem(x) + (rnd() > 0.5 ? -1 : 1) * (rnd() * 50 + 8);
    const col = rnd() > 0.55 ? [150, 205, 255] : [255, 212, 150];
    const a = 0.06 + rnd() * 0.14;
    const len = 10 + rnd() * 26;
    const angle = (rnd() > 0.5 ? 1 : -1) * (0.6 + rnd() * 0.4);
    needle(x, y, angle, len, 1 + rnd(), a, col);
  }
  ctx.restore();

  // snow resting on top of the bough
  ctx.save();
  for (let i = 0; i < 74; i++) {
    const x = 24 + rnd() * (W - 50);
    const y = stem(x) - (6 + Math.pow(rnd(), 1.4) * 62);
    const sc = snowCols[Math.floor(rnd() * snowCols.length)];
    const len = 16 + rnd() * 46;
    const angle = Math.PI * 0.55 + (rnd() - 0.5) * 1.3;
    const x1 = x + Math.cos(angle) * len;
    const y1 = y + Math.sin(angle) * len;
    ctx.strokeStyle = `${sc}${0.16 + rnd() * 0.38})`;
    ctx.lineWidth = 0.8 + rnd() * 1.8;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + (rnd() - 0.5) * 20, y + len * 0.4, x1, y1);
    ctx.stroke();
  }
  // frosty speckles
  for (let i = 0; i < 210; i++) {
    const x = rnd() * W;
    const y = stem(x) + (rnd() - 0.5) * 115;
    ctx.fillStyle = `rgba(225,240,255,${0.14 + rnd() * 0.46})`;
    ctx.beginPath();
    ctx.arc(x, y, 0.6 + rnd() * 1.7, 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  // brighter needle tips for sparkle
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 140; i++) {
    const x = 25 + rnd() * (W - 50);
    const dir = rnd() > 0.5 ? 1 : -1;
    const angle = dir * (0.6 + rnd() * 0.35);
    const len = (26 + rnd() * 38) * (0.55 + Math.sin((x / W) * Math.PI * 0.85 + 0.12) * 0.95);
    const ex = x + Math.cos(angle) * len;
    const ey = stem(x) + Math.sin(angle) * len;
    ctx.fillStyle = `rgba(170,235,215,${0.25 + rnd() * 0.4})`;
    ctx.beginPath();
    ctx.arc(ex, ey, 0.8 + rnd() * 1.1, 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/* ------------------------------------------------------------------ */
/*  Sprite / point textures                                            */
/* ------------------------------------------------------------------ */

export function createGlowTexture(size = 128) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.14, 'rgba(255,255,255,0.96)');
  g.addColorStop(0.32, 'rgba(255,255,255,0.52)');
  g.addColorStop(0.62, 'rgba(255,255,255,0.12)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createStarFlareTexture(size = 256) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;
  ctx.globalCompositeOperation = 'lighter';
  // soft halo
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, size * 0.5);
  g.addColorStop(0, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.12, 'rgba(255,255,255,0.42)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.13)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  const ray = (angle, length, width, alpha) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    const lg = ctx.createLinearGradient(-length, 0, length, 0);
    lg.addColorStop(0, 'rgba(255,255,255,0)');
    lg.addColorStop(0.38, `rgba(255,255,255,${alpha * 0.5})`);
    lg.addColorStop(0.5, `rgba(255,255,255,${alpha})`);
    lg.addColorStop(0.62, `rgba(255,255,255,${alpha * 0.5})`);
    lg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.moveTo(-length, 0);
    ctx.lineTo(0, -width);
    ctx.lineTo(length, 0);
    ctx.lineTo(0, width);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  // long primary rays
  ray(Math.PI / 4, size * 0.48, size * 0.016, 0.65);
  ray(-Math.PI / 4, size * 0.48, size * 0.016, 0.65);
  ray(0, size * 0.49, size * 0.01, 0.46);
  ray(Math.PI / 2, size * 0.49, size * 0.01, 0.46);
  // short secondary rays
  for (let i = 0; i < 8; i++) {
    ray((i / 8) * TAU + Math.PI / 8, size * 0.3, size * 0.008, 0.28);
  }

  // central core
  const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, size * 0.16);
  core.addColorStop(0, 'rgba(255,255,255,1)');
  core.addColorStop(0.35, 'rgba(255,250,235,0.8)');
  core.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.16, 0, TAU);
  ctx.fill();

  // eight-point star silhouette
  const drawStar = (points, outer, inner, alpha) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-Math.PI / 2);
    ctx.beginPath();
    for (let i = 0; i < points * 2; i++) {
      const r = i % 2 === 0 ? outer : inner;
      const a = (i / (points * 2)) * TAU;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = `rgba(255,255,255,${alpha})`;
    ctx.fill();
    ctx.restore();
  };
  ctx.shadowColor = 'rgba(255,255,255,0.9)';
  ctx.shadowBlur = size * 0.04;
  drawStar(8, size * 0.16, size * 0.035, 0.95);
  ctx.shadowBlur = 0;
  drawStar(5, size * 0.21, size * 0.07, 0.22);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createLetterStarTexture(size = 192) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;
  ctx.globalCompositeOperation = 'lighter';
  const halo = ctx.createRadialGradient(cx, cy, 0, cx, cy, size * 0.48);
  halo.addColorStop(0, 'rgba(255,255,255,0.95)');
  halo.addColorStop(0.16, 'rgba(255,248,225,0.5)');
  halo.addColorStop(0.42, 'rgba(255,235,200,0.14)');
  halo.addColorStop(1, 'rgba(255,230,190,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, size, size);
  // rays
  const ray = (angle, len, width, alpha) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    const lg = ctx.createLinearGradient(-len, 0, len, 0);
    lg.addColorStop(0, 'rgba(255,255,255,0)');
    lg.addColorStop(0.5, `rgba(255,255,255,${alpha})`);
    lg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.moveTo(-len, 0);
    ctx.lineTo(0, -width);
    ctx.lineTo(len, 0);
    ctx.lineTo(0, width);
    ctx.fill();
    ctx.restore();
  };
  ray(Math.PI / 4, size * 0.46, size * 0.014, 0.7);
  ray(-Math.PI / 4, size * 0.46, size * 0.014, 0.7);
  ray(0, size * 0.47, size * 0.007, 0.3);
  ray(Math.PI / 2, size * 0.47, size * 0.007, 0.3);
  // star body
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-Math.PI / 2);
  ctx.beginPath();
  for (let i = 0; i < 16; i++) {
    const r = i % 2 === 0 ? size * 0.26 : size * 0.085;
    const a = (i / 16) * TAU;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.shadowColor = 'rgba(255,250,230,1)';
  ctx.shadowBlur = size * 0.08;
  ctx.fillStyle = 'rgba(255,252,244,1)';
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.06, 0, TAU);
  ctx.fill();
  ctx.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createSoftDotTexture(size = 64) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.85)');
  g.addColorStop(0.7, 'rgba(255,255,255,0.25)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/* A tileable cloud noise texture used by the ice shader */
export function createNoiseTexture(size = 256, seed = 42) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const id = ctx.createImageData(size, size);
  const noise = makeNoise2D(seed);
  const fbm = makeFbm(noise, 4, 2.0, 0.55);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // periodic-ish sampling keeps it visually seamless enough when repeated
      const u = x / size;
      const v = y / size;
      const n = fbm(u * 4.0, v * 4.0) * 0.5 + 0.5;
      const i = (y * size + x) * 4;
      const val = Math.round(clamp(n) * 255);
      id.data[i] = val;
      id.data[i + 1] = val;
      id.data[i + 2] = val;
      id.data[i + 3] = 255;
    }
  }
  ctx.putImageData(id, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/* Soft, irregular snow drift that sits under the tree and blends into the ice */
export function createSnowPatchTexture(size = 512) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const id = ctx.createImageData(size, size);
  const noise = makeNoise2D(404);
  const fbm = makeFbm(noise, 4, 2.05, 0.52);
  const fbmFine = makeFbm(noise, 3, 2.2, 0.55);
  for (let y = 0; y < size; y++) {
    const ny = (y / (size - 1)) * 2 - 1;
    for (let x = 0; x < size; x++) {
      const nx = (x / (size - 1)) * 2 - 1;
      const r = Math.hypot(nx, ny);
      if (r > 1.06) continue;
      const warp = fbm(nx * 1.8 + 3.1, ny * 1.8 + 7.7) * 0.3;
      const rr = r + warp;
      const falloff = 1 - smoothstep(0.4, 0.98, rr);
      const broad = 0.5 + 0.5 * fbm(nx * 2.9 + 12.1, ny * 2.9 + 4.4);
      const fine = 0.5 + 0.5 * fbmFine(nx * 11, ny * 11 + 2.2);
      const mound = Math.exp(-rr * rr * 3.2);
      const alpha = clamp(falloff * (0.45 + 0.55 * broad) + fine * falloff * 0.08);
      if (alpha < 0.006) continue;
      const shade = clamp(0.28 + mound * 0.5 + broad * 0.3);
      const col = mixRGB([30, 61, 112], [214, 234, 255], shade);
      const i = (y * size + x) * 4;
      id.data[i] = col[0];
      id.data[i + 1] = col[1];
      id.data[i + 2] = col[2];
      id.data[i + 3] = clamp(alpha * 0.96) * 255;
    }
  }
  ctx.putImageData(id, 0, 0);
  // a few tiny crystalline flecks
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 170; i++) {
    const a = Math.random() * TAU;
    const rr = Math.pow(Math.random(), 0.8) * size * 0.44;
    const x = size / 2 + Math.cos(a) * rr;
    const y = size / 2 + Math.sin(a) * rr;
    ctx.fillStyle = `rgba(230,243,255,${0.12 + Math.random() * 0.38})`;
    ctx.beginPath();
    ctx.arc(x, y, 0.5 + Math.random() * 1.4, 0, TAU);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/* ------------------------------------------------------------------ */
/*  Flowing river of stars (two parallel layers)                       */
/* ------------------------------------------------------------------ */

/**
 * Two transparent, horizontally tileable textures that scroll behind the
 * scene. "dust" adds deep blue dust lanes and soft galactic glow with normal
 * blending, "stars" adds thousands of tiny stars and a few glints with adding.
 * Both are periodic in x so they can drift forever without a seam.
 */
export function createStarRiverTextures({ width, height, horizonRatio = 0.7, seed = 20251224 }) {
  const W = Math.max(640, Math.round(width));
  const H = Math.max(640, Math.round(height));
  const unit = Math.min(W, H) / 900;
  const rnd = mulberry32(seed);
  const horizonY = H * horizonRatio;
  const rndGauss = () => {
    let u = 0;
    let v = 0;
    while (u === 0) u = rnd();
    while (v === 0) v = rnd();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v);
  };
  const bandY = (u) =>
    H * (0.32 + 0.055 * Math.sin(TAU * 2 * u + 0.45) + 0.028 * Math.sin(TAU * 5 * u + 1.35) + 0.012 * Math.sin(TAU * 7 * u + 2.1));
  const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

  const starColor = () => {
    const r = rnd();
    if (r < 0.56) return [232, 240, 255];
    if (r < 0.78) return [170, 205, 255];
    if (r < 0.89) return [255, 228, 196];
    if (r < 0.95) return [255, 185, 222];
    if (r < 0.985) return [200, 178, 255];
    return [255, 158, 112];
  };

  const drawWrapped = (ctx, x, y, radius, fn) => {
    const offsets = [0];
    if (x - radius < 0) offsets.push(W);
    if (x + radius > W) offsets.push(-W);
    for (const dx of offsets) {
      ctx.save();
      ctx.translate(x + dx, y);
      fn(ctx);
      ctx.restore();
    }
  };

  const maskHorizon = (ctx) => {
    ctx.save();
    ctx.globalCompositeOperation = 'destination-in';
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, 'rgba(0,0,0,1)');
    g.addColorStop(clamp(horizonRatio * 0.94), 'rgba(0,0,0,1)');
    g.addColorStop(clamp(horizonRatio + 0.005), 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  };

  const cloudColors = [
    [72, 112, 242],
    [116, 72, 238],
    [44, 176, 206],
    [236, 92, 172],
    [194, 208, 255],
  ];

  // ---------- dust / cloud layer (normal blending) ----------
  const dustCanvas = makeCanvas(W, H);
  const dctx = dustCanvas.getContext('2d');
  dctx.clearRect(0, 0, W, H);

  for (let i = 0; i < 54; i++) {
    const u = rnd();
    const cy = bandY(u) + rndGauss() * H * 0.03;
    const rx = W * (0.022 + rnd() * 0.075);
    const ry = H * (0.01 + rnd() * 0.03);
    const a = 0.08 + rnd() * 0.22;
    const rot = (rnd() - 0.5) * 0.55;
    drawWrapped(dctx, u * W, cy, rx, (c) => {
      c.rotate(rot);
      c.scale(1, ry / rx);
      const g = c.createRadialGradient(0, 0, 0, 0, 0, rx);
      g.addColorStop(0, `rgba(2,3,13,${a})`);
      g.addColorStop(0.5, `rgba(3,5,18,${a * 0.55})`);
      g.addColorStop(1, 'rgba(2,3,13,0)');
      c.fillStyle = g;
      c.beginPath();
      c.arc(0, 0, rx, 0, TAU);
      c.fill();
    });
  }

  dctx.save();
  dctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 40; i++) {
    const u = rnd();
    const cy = bandY(u) + rndGauss() * H * 0.055;
    const rx = W * (0.04 + rnd() * 0.095);
    const ry = H * (0.016 + rnd() * 0.045);
    const col = cloudColors[Math.floor(rnd() * cloudColors.length)];
    const a = 0.03 + rnd() * 0.075;
    const rot = (rnd() - 0.5) * 0.6;
    drawWrapped(dctx, u * W, cy, rx, (c) => {
      c.rotate(rot);
      c.scale(1, ry / rx);
      const g = c.createRadialGradient(0, 0, 0, 0, 0, rx);
      g.addColorStop(0, rgba(col, a));
      g.addColorStop(0.55, rgba(col, a * 0.45));
      g.addColorStop(1, rgba(col, 0));
      c.fillStyle = g;
      c.beginPath();
      c.arc(0, 0, rx, 0, TAU);
      c.fill();
    });
  }
  dctx.restore();
  maskHorizon(dctx);

  // ---------- star layer (additive) ----------
  const starsCanvas = makeCanvas(W, H);
  const sctx = starsCanvas.getContext('2d');
  sctx.clearRect(0, 0, W, H);
  sctx.save();
  sctx.globalCompositeOperation = 'lighter';

  // broad luminous clouds along the river
  for (let i = 0; i < 30; i++) {
    const u = rnd();
    const cy = bandY(u) + rndGauss() * H * 0.05;
    const R = H * (0.05 + rnd() * 0.14);
    const col = cloudColors[Math.floor(rnd() * cloudColors.length)];
    const a = 0.016 + rnd() * 0.05;
    drawWrapped(sctx, u * W, cy, R, (c) => {
      const g = c.createRadialGradient(0, 0, 0, 0, 0, R);
      g.addColorStop(0, rgba(col, a));
      g.addColorStop(0.4, rgba(col, a * 0.42));
      g.addColorStop(1, rgba(col, 0));
      c.fillStyle = g;
      c.beginPath();
      c.arc(0, 0, R, 0, TAU);
      c.fill();
    });
  }

  const paintDot = (x, y, r, col, a) => {
    const offsets = [0];
    if (x - r < 0) offsets.push(W);
    if (x + r > W) offsets.push(-W);
    sctx.fillStyle = rgba(col, a);
    for (const dx of offsets) {
      sctx.beginPath();
      sctx.arc(x + dx, y, r, 0, TAU);
      sctx.fill();
    }
  };

  const paintGlint = (x, y, r, col, a) => {
    const offsets = [0];
    if (x - r * 7 < 0) offsets.push(W);
    if (x + r * 7 > W) offsets.push(-W);
    for (const dx of offsets) {
      const gx = x + dx;
      const halo = sctx.createRadialGradient(gx, y, 0, gx, y, r * 5.5);
      halo.addColorStop(0, rgba(col, a));
      halo.addColorStop(0.25, rgba(col, a * 0.32));
      halo.addColorStop(1, rgba(col, 0));
      sctx.fillStyle = halo;
      sctx.beginPath();
      sctx.arc(gx, y, r * 5.5, 0, TAU);
      sctx.fill();
      sctx.strokeStyle = rgba(col, a * 0.55);
      sctx.lineWidth = Math.max(0.6, r * 0.35);
      sctx.beginPath();
      sctx.moveTo(gx - r * 4.4, y);
      sctx.lineTo(gx + r * 4.4, y);
      sctx.moveTo(gx, y - r * 3.8);
      sctx.lineTo(gx, y + r * 3.8);
      sctx.stroke();
    }
  };

  // a wide field of stars so the whole sky feels alive
  const fieldCount = Math.round((W * H) / 900);
  for (let i = 0; i < fieldCount; i++) {
    const x = rnd() * W;
    const y = rnd() * horizonY * 0.93;
    const big = rnd() < 0.07;
    const r = (big ? 1.1 + rnd() * 1.0 : 0.3 + Math.pow(rnd(), 2.4) * 0.9) * unit;
    const col = starColor();
    const a = 0.18 + Math.pow(rnd(), 1.5) * (big ? 0.55 : 0.45);
    paintDot(x, y, Math.max(0.4, r), col, a);
  }

  // dense stars following the river
  const riverCount = Math.round((W * H) / 350);
  for (let i = 0; i < riverCount; i++) {
    const u = rnd();
    const y = bandY(u) + rndGauss() * H * (0.05 + rnd() * 0.035);
    if (y < H * 0.015 || y > horizonY * 0.98) continue;
    const x = u * W;
    const bright = rnd() < 0.045;
    const r = (bright ? 1.0 + rnd() * 1.0 : 0.28 + Math.pow(rnd(), 2.5) * 0.9) * unit;
    const col = starColor();
    const a = 0.2 + Math.pow(rnd(), 1.6) * 0.58;
    paintDot(x, y, Math.max(0.38, r), col, a);
  }

  // bright glints
  for (let i = 0; i < 36; i++) {
    const u = rnd();
    const y = bandY(u) + rndGauss() * H * 0.045;
    if (y < H * 0.04 || y > horizonY * 0.94) continue;
    const x = u * W;
    const r = (1.1 + rnd() * 1.7) * unit;
    const col = starColor();
    const a = 0.5 + rnd() * 0.32;
    paintGlint(x, y, r, col, a);
  }
  sctx.restore();
  maskHorizon(sctx);

  const finish = (canvas) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    return tex;
  };
  return { dust: finish(dustCanvas), stars: finish(starsCanvas) };
}
