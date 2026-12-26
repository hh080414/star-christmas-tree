/**
 * Lightweight 2D atmosphere layer drawn on top of the WebGL scene:
 * snow, bokeh, twinkles, shooting stars, pull progress ring, bursts and
 * the little comet that carries a freshly written letter into the tree.
 */
export class FX {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.w = 1;
    this.h = 1;
    this.dpr = 1;
    this.time = 0;
    this.reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.mobile = window.matchMedia('(pointer: coarse)').matches;
    this.star = null;
    this.pull = 0;
    this.dragging = false;
    this.state = 'sky';
    this.bursts = [];
    this.flies = [];
    this.snow = [];
    this.sparkles = [];
    this.bokeh = [];
    this.shooting = [];
    this.nextShoot = 3.5;
    this.sprites = {};
    this._makeSprites();
    this.resize();
  }

  _makeSprites() {
    const make = (color) => {
      const size = 64;
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const ctx = c.getContext('2d');
      const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      const [r, gg, b] = color;
      g.addColorStop(0, `rgba(${r},${gg},${b},1)`);
      g.addColorStop(0.22, `rgba(${r},${gg},${b},0.82)`);
      g.addColorStop(0.55, `rgba(${r},${gg},${b},0.24)`);
      g.addColorStop(1, `rgba(${r},${gg},${b},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
      return c;
    };
    this.sprites = {
      white: make([255, 250, 244]),
      blue: make([154, 208, 255]),
      gold: make([255, 214, 140]),
      pink: make([255, 142, 196]),
      cyan: make([122, 228, 255]),
      violet: make([178, 150, 255]),
    };
  }

  resize() {
    this.w = Math.max(320, window.innerWidth);
    this.h = Math.max(480, window.innerHeight);
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this._seed();
  }

  _seed() {
    const rand = (a, b) => a + Math.random() * (b - a);
    const area = this.w * this.h;
    const density = this.mobile ? 0.55 : 1;
    const snowCount = this.reduced ? 24 : Math.round(Math.min(170, area / 9000) * density);
    this.snow = [];
    for (let i = 0; i < snowCount; i++) {
      const depth = Math.random();
      this.snow.push({
        x: Math.random() * this.w,
        y: Math.random() * this.h,
        r: (0.6 + depth * 1.9) * (this.mobile ? 0.85 : 1),
        speed: 12 + depth * 46,
        drift: 6 + Math.random() * 22,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.25 + depth * 0.55,
        depth,
      });
    }
    const sparkleCount = this.reduced ? 24 : this.mobile ? 76 : 138;
    this.sparkles = [];
    for (let i = 0; i < sparkleCount; i++) {
      this.sparkles.push({
        x: Math.random() * this.w,
        y: Math.pow(Math.random(), 0.85) * this.h * 0.82,
        size: 0.55 + Math.pow(Math.random(), 2.0) * 2.7,
        phase: Math.random() * Math.PI * 2,
        speed: 0.4 + Math.random() * 1.2,
        color: Math.random() > 0.78 ? 'gold' : Math.random() > 0.5 ? 'blue' : 'white',
      });
    }
    const bokehCount = this.reduced ? 8 : this.mobile ? 22 : 36;
    this.bokeh = [];
    const cols = ['gold', 'blue', 'pink', 'cyan', 'violet'];
    for (let i = 0; i < bokehCount; i++) {
      this.bokeh.push({
        x: Math.random() * this.w,
        y: Math.random() * this.h,
        r: 5 + Math.pow(Math.random(), 1.6) * 24,
        vx: rand(-4, 4),
        vy: rand(-12, -2),
        alpha: 0.025 + Math.random() * 0.075,
        color: cols[Math.floor(Math.random() * cols.length)],
        phase: Math.random() * 6.28,
      });
    }
  }

  setStarScreen(info, pull, dragging, state) {
    this.star = info;
    this.pull = pull;
    this.dragging = dragging;
    this.state = state;
  }

  burst(x, y, opts = {}) {
    const {
      count = 60,
      power = 280,
      colors = ['gold', 'white', 'cyan', 'pink'],
      gravity = 70,
      lifetime = 1.2,
      spread = Math.PI * 2,
      angle = 0,
      size = 1,
    } = opts;
    for (let i = 0; i < count; i++) {
      const a = angle + (Math.random() - 0.5) * spread;
      const sp = power * (0.25 + Math.pow(Math.random(), 1.7) * 0.85);
      this.bursts.push({
        x,
        y,
        vx: Math.cos(a) * sp + (opts.vx || 0),
        vy: Math.sin(a) * sp + (opts.vy || 0),
        life: 0,
        max: lifetime * (0.55 + Math.random() * 0.6),
        size: (0.6 + Math.random() * 2.5) * size,
        color: colors[Math.floor(Math.random() * colors.length)],
        gravity,
        drag: 0.88 + Math.random() * 0.08,
        twinkle: Math.random() * 6.28,
      });
    }
  }

  flyStar(from, to, opts = {}) {
    const { color = 'gold', duration = 0.85, onArrive = null, arc = 0.22 } = opts;
    const mx = (from.x + to.x) / 2;
    const my = (from.y + to.y) / 2 - Math.min(220, Math.abs(to.x - from.x) * arc + 80);
    this.flies.push({
      from,
      ctrl: { x: mx, y: my },
      to,
      color,
      t: 0,
      duration,
      onArrive,
      done: false,
      trail: [],
      lastSample: 0,
    });
  }

  _path(fl, t) {
    const u = 1 - t;
    return {
      x: u * u * fl.from.x + 2 * u * t * fl.ctrl.x + t * t * fl.to.x,
      y: u * u * fl.from.y + 2 * u * t * fl.ctrl.y + t * t * fl.to.y,
    };
  }

  update(dt, time) {
    this.time = time;
    const ctx = this.ctx;
    const w = this.w;
    const h = this.h;
    ctx.clearRect(0, 0, w, h);

    // ------- soft colored bokeh behind the snow -------
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const b of this.bokeh) {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.y < -b.r * 2) {
        b.y = h + b.r * 2;
        b.x = Math.random() * w;
      }
      if (b.x < -b.r * 2) b.x = w + b.r * 2;
      if (b.x > w + b.r * 2) b.x = -b.r * 2;
      const a = b.alpha * (0.72 + 0.28 * Math.sin(time * 0.5 + b.phase));
      ctx.globalAlpha = a;
      ctx.drawImage(this.sprites[b.color], b.x - b.r * 2, b.y - b.r * 2, b.r * 4, b.r * 4);
    }
    ctx.restore();

    // ------- twinkling stars -------
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const s of this.sparkles) {
      const tw = 0.5 + 0.5 * Math.sin(time * s.speed + s.phase);
      const a = 0.14 + tw * 0.76;
      ctx.globalAlpha = a;
      const r = s.size * (1 + tw * 0.25);
      const spr = this.sprites[s.color];
      ctx.drawImage(spr, s.x - r * 2.4, s.y - r * 2.4, r * 4.8, r * 4.8);
      if (tw > 0.72) {
        ctx.strokeStyle = s.color === 'gold' ? 'rgba(255,227,172,0.55)' : 'rgba(190,225,255,0.5)';
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.moveTo(s.x - r * 3.2, s.y);
        ctx.lineTo(s.x + r * 3.2, s.y);
        ctx.moveTo(s.x, s.y - r * 3.2);
        ctx.lineTo(s.x, s.y + r * 3.2);
        ctx.stroke();
      }
    }
    ctx.restore();

    // ------- snow -------
    ctx.save();
    for (const f of this.snow) {
      f.y += f.speed * dt;
      f.x += Math.sin(time * 0.55 + f.phase) * f.drift * dt + 4 * dt * f.depth;
      if (f.y > h + 20) {
        f.y = -20;
        f.x = Math.random() * w;
      }
      if (f.x > w + 20) f.x = -20;
      if (f.x < -20) f.x = w + 20;
      ctx.globalAlpha = f.alpha * (0.7 + 0.3 * Math.sin(time * 0.9 + f.phase));
      const r = f.r;
      ctx.drawImage(this.sprites.white, f.x - r * 3.2, f.y - r * 3.2, r * 6.4, r * 6.4);
    }
    ctx.restore();

    // ------- shooting stars -------
    if (!this.reduced) {
      this.nextShoot -= dt;
      if (this.nextShoot <= 0) {
        this.nextShoot = 5.5 + Math.random() * 7;
        this.shooting.push({
          x: w * (0.45 + Math.random() * 0.5),
          y: h * (0.06 + Math.random() * 0.3),
          vx: -(420 + Math.random() * 260),
          vy: 160 + Math.random() * 130,
          life: 0,
          max: 0.85 + Math.random() * 0.35,
          len: 150 + Math.random() * 140,
        });
      }
    }
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = this.shooting.length - 1; i >= 0; i--) {
      const s = this.shooting[i];
      s.life += dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      const k = s.life / s.max;
      if (k >= 1) {
        this.shooting.splice(i, 1);
        continue;
      }
      const fade = Math.sin(k * Math.PI);
      const dx = s.vx;
      const dy = s.vy;
      const mag = Math.hypot(dx, dy) || 1;
      const tx = s.x - (dx / mag) * s.len * (0.3 + k * 0.8);
      const ty = s.y - (dy / mag) * s.len * (0.3 + k * 0.8);
      const grad = ctx.createLinearGradient(s.x, s.y, tx, ty);
      grad.addColorStop(0, `rgba(255,248,230,${0.85 * fade})`);
      grad.addColorStop(0.3, `rgba(190,220,255,${0.35 * fade})`);
      grad.addColorStop(1, 'rgba(150,190,255,0)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.globalAlpha = fade * 0.95;
      ctx.drawImage(this.sprites.white, s.x - 14, s.y - 14, 28, 28);
    }
    ctx.restore();

    // ------- ghostly guide ring around the hanging star -------
    if (this.state === 'sky' && this.star) {
      const s = this.star;
      const radius = s.radius * 1.22;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = 'rgba(255,236,200,0.16)';
      ctx.beginPath();
      ctx.arc(s.x, s.y, radius, 0, Math.PI * 2);
      ctx.stroke();
      if (this.pull > 0.005) {
        const a = this.pull;
        const start = -Math.PI / 2;
        ctx.lineWidth = 2.2;
        ctx.strokeStyle = `rgba(255,223,166,${0.35 + a * 0.55})`;
        ctx.shadowColor = 'rgba(255,205,120,0.9)';
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(s.x, s.y, radius, start, start + Math.PI * 2 * a);
        ctx.stroke();
        ctx.shadowBlur = 0;
        const ex = s.x + Math.cos(start + Math.PI * 2 * a) * radius;
        const ey = s.y + Math.sin(start + Math.PI * 2 * a) * radius;
        ctx.globalAlpha = 0.9;
        ctx.drawImage(this.sprites.gold, ex - 7, ey - 7, 14, 14);
        // soft halo around star grows with pull
        const halo = radius * (1.1 + a * 0.5);
        ctx.globalAlpha = 0.06 + a * 0.1;
        ctx.drawImage(this.sprites.gold, s.x - halo, s.y - halo, halo * 2, halo * 2);
      }
      ctx.restore();
    }

    // ------- bursts -------
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const p = this.bursts[i];
      p.life += dt;
      const k = p.life / p.max;
      if (k >= 1) {
        this.bursts.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.vx *= Math.pow(p.drag, dt * 60);
      p.vy *= Math.pow(p.drag, dt * 60);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const fade = Math.sin(Math.min(1, k) * Math.PI) * (0.65 + 0.35 * Math.sin(p.life * 16 + p.twinkle));
      ctx.globalAlpha = Math.max(0, fade);
      const r = p.size * (1 + k * 0.5) * 3.2;
      ctx.drawImage(this.sprites[p.color], p.x - r, p.y - r, r * 2, r * 2);
    }
    ctx.restore();

    // ------- flying letter-star -------
    for (let i = this.flies.length - 1; i >= 0; i--) {
      const fl = this.flies[i];
      fl.t += dt / fl.duration;
      const t = Math.min(1, fl.t);
      const pt = this._path(fl, t);
      if (fl.t - fl.lastSample > 0.025 || fl.trail.length === 0) {
        fl.trail.push({ x: pt.x, y: pt.y, t });
        fl.lastSample = fl.t;
        if (fl.trail.length > 18) fl.trail.shift();
      }
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let j = 0; j < fl.trail.length - 1; j++) {
        const a = (j / fl.trail.length) * 0.5;
        ctx.strokeStyle =
          fl.color === 'blue'
            ? `rgba(150,205,255,${a})`
            : fl.color === 'pink'
              ? `rgba(255,160,205,${a})`
              : `rgba(255,225,165,${a})`;
        ctx.lineWidth = 1 + (j / fl.trail.length) * 2.4;
        ctx.beginPath();
        ctx.moveTo(fl.trail[j].x, fl.trail[j].y);
        ctx.lineTo(fl.trail[j + 1].x, fl.trail[j + 1].y);
        ctx.stroke();
      }
      ctx.globalAlpha = 0.85;
      const spr = this.sprites[fl.color] || this.sprites.gold;
      ctx.drawImage(spr, pt.x - 22, pt.y - 22, 44, 44);
      ctx.globalAlpha = 1;
      ctx.fillStyle = 'rgba(255,252,240,0.9)';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      if (t >= 1 && !fl.done) {
        fl.done = true;
        fl.onArrive?.();
      }
      if (fl.done) this.flies.splice(i, 1);
    }
  }
}
