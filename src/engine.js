import { WORLD_W, WORLD_H, PERIMETER_WALLS, biomeForLevel, BIOMES } from './levels.js';
import { sound } from './audio.js';

const PLAYER_R = 11.5;
const GUARD_R = 14.5;
const MOVE_SPEED = 285;
const DASH_SPEED = 640;
const DASH_DURATION = 0.13;
const DASH_COOLDOWN = 0.55;
const FIXED_DT = 1 / 60;

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function dist(x1, y1, x2, y2) {
  return Math.hypot(x2 - x1, y2 - y1);
}

function angleDiff(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function circleRectResolve(cx, cy, r, rect) {
  const nearestX = clamp(cx, rect.x, rect.x + rect.w);
  const nearestY = clamp(cy, rect.y, rect.y + rect.h);
  const dx = cx - nearestX;
  const dy = cy - nearestY;
  const d2 = dx * dx + dy * dy;
  if (d2 >= r * r) return { x: cx, y: cy, hit: false };

  if (d2 > 0.0001) {
    const d = Math.sqrt(d2);
    const push = r - d;
    return { x: cx + (dx / d) * push, y: cy + (dy / d) * push, hit: true };
  }
  const left = cx - rect.x;
  const right = rect.x + rect.w - cx;
  const top = cy - rect.y;
  const bottom = rect.y + rect.h - cy;
  const m = Math.min(left, right, top, bottom);
  if (m === left) return { x: rect.x - r, y: cy, hit: true };
  if (m === right) return { x: rect.x + rect.w + r, y: cy, hit: true };
  if (m === top) return { x: cx, y: rect.y - r, hit: true };
  return { x: cx, y: rect.y + rect.h + r, hit: true };
}

function rayIntersectSegment(ox, oy, dx, dy, x1, y1, x2, y2) {
  const sx = x2 - x1;
  const sy = y2 - y1;
  const denom = dx * sy - dy * sx;
  if (Math.abs(denom) < 1e-7) return null;
  const qpx = x1 - ox;
  const qpy = y1 - oy;
  const t = (qpx * sy - qpy * sx) / denom;
  const u = (qpx * dy - qpy * dx) / denom;
  if (t >= 0 && u >= 0 && u <= 1) return t;
  return null;
}

function rayIntersectRect(ox, oy, dx, dy, rect) {
  let best = Infinity;
  const t1 = rayIntersectSegment(ox, oy, dx, dy, rect.x, rect.y, rect.x + rect.w, rect.y);
  if (t1 !== null && t1 < best) best = t1;
  const t2 = rayIntersectSegment(ox, oy, dx, dy, rect.x + rect.w, rect.y, rect.x + rect.w, rect.y + rect.h);
  if (t2 !== null && t2 < best) best = t2;
  const t3 = rayIntersectSegment(ox, oy, dx, dy, rect.x + rect.w, rect.y + rect.h, rect.x, rect.y + rect.h);
  if (t3 !== null && t3 < best) best = t3;
  const t4 = rayIntersectSegment(ox, oy, dx, dy, rect.x, rect.y + rect.h, rect.x, rect.y);
  if (t4 !== null && t4 < best) best = t4;
  return best === Infinity ? null : best;
}

function rayIntersectCircle(ox, oy, dx, dy, cx, cy, r) {
  const fx = ox - cx;
  const fy = oy - cy;
  const b = 2 * (fx * dx + fy * dy);
  const c = fx * fx + fy * fy - r * r;
  const disc = b * b - 4 * c;
  if (disc < 0) return null;
  const sq = Math.sqrt(disc);
  const t1 = (-b - sq) / 2;
  if (t1 >= 0) return t1;
  const t2 = (-b + sq) / 2;
  if (t2 >= 0) return t2;
  return null;
}

function pointToSegmentDist(px, py, x1, y1, x2, y2) {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const len2 = vx * vx + vy * vy;
  if (len2 < 1e-6) return Math.hypot(px - x1, py - y1);
  const t = clamp(((px - x1) * vx + (py - y1) * vy) / len2, 0, 1);
  return Math.hypot(px - (x1 + t * vx), py - (y1 + t * vy));
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export class GameEngine {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cb = callbacks;

    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.viewW = 1;
    this.viewH = 1;
    this.scale = 1;
    this.offsetX = 0;
    this.offsetY = 0;

    this.mode = 'title'; // 'title' | 'playing' | 'paused' | 'won' | 'failed'
    this.level = null;
    this.skin = {
      agentColor: '#f8fafc',
      agentRing: '#cbd5e1',
      echoColor: '#22d3ee',
      trailColor: 'rgba(34, 211, 238, 0.35)',
    };

    // Simulation state
    this.accumulator = 0;
    this.lastFrameTime = 0;
    this.worldTime = 0;
    this.loopElapsed = 0;
    this.loopDuration = 14;
    this.bonusTime = 0;
    this.extraEchoes = 0;
    this.lastTickSec = -1;

    this.player = this._createPlayer(110, 280);
    this.currentRecording = [];
    this.echoes = [];
    this.plateStates = {};
    this.doorStates = [];
    this.guards = [];
    this.hasCore = false;
    this.chipsCollected = [];
    this.showHint = false;

    this.input = { x: 0, y: 0, dashBuffer: 0 };

    // FX
    this.particles = [];
    this.popups = [];
    this.dustMotes = this._createDustMotes(34);
    this.shake = 0;
    this.rewindFlash = 0;
    this.alertFlash = 0;
    this.hitstop = 0;
    this.stepDustTimer = 0;

    this.demoTime = 0;
    this.biome = BIOMES[0];
    this.threeActive = false; // Three.js layer renders world; 2D keeps minimap/flashes

    // Cached procedural textures & pre-baked 120 FPS glow sprites (ZERO shadowBlur in game loop!)
    this._floorPattern = null;
    this._wallCapPattern = null;
    this._hazardPattern = null;
    this._glowSprites = {};
    this._initProceduralTextures();
    this._initGlowSprites();

    this._raf = null;
    this._bindResize();
  }

  _initGlowSprites() {
    const defs = {
      cyan: [34, 211, 238],
      gold: [251, 191, 36],
      emerald: [16, 185, 129],
      red: [239, 68, 68],
      amber: [245, 158, 11],
      orange: [251, 146, 60],
      white: [248, 250, 252],
    };
    const size = 96;
    const half = size * 0.5;
    for (const [name, [r, g, b]] of Object.entries(defs)) {
      const c = document.createElement('canvas');
      c.width = size;
      c.height = size;
      const gx = c.getContext('2d');
      const grad = gx.createRadialGradient(half, half, 0, half, half, half);
      grad.addColorStop(0, `rgba(${r},${g},${b},0.85)`);
      grad.addColorStop(0.28, `rgba(${r},${g},${b},0.42)`);
      grad.addColorStop(0.62, `rgba(${r},${g},${b},0.12)`);
      grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
      gx.fillStyle = grad;
      gx.fillRect(0, 0, size, size);
      this._glowSprites[name] = c;
    }
  }

  _drawGlow(ctx, name, x, y, radius, alpha = 1) {
    const sp = this._glowSprites[name];
    if (!sp || alpha <= 0.01) return;
    const prev = ctx.globalAlpha;
    ctx.globalAlpha = prev * alpha;
    ctx.drawImage(sp, x - radius, y - radius, radius * 2, radius * 2);
    ctx.globalAlpha = prev;
  }

  _initProceduralTextures(palette = this.biome) {
    // 1. Polished dark architectural slate / terrazzo floor tiles (160x160 seamless)
    const f = document.createElement('canvas');
    f.width = 160;
    f.height = 160;
    const fx = f.getContext('2d');

    fx.fillStyle = palette.grout;
    fx.fillRect(0, 0, 160, 160);

    // Individual 80x80 carved dungeon stone slabs with clear contrast
    const tones = palette.floor;
    for (let gy = 0; gy < 2; gy++) {
      for (let gx = 0; gx < 2; gx++) {
        const x = gx * 80;
        const y = gy * 80;
        fx.fillStyle = tones[gy * 2 + gx];
        fx.fillRect(x + 1, y + 1, 78, 78);

        // Subtle diagonal marble/polish sheen
        const sheen = fx.createLinearGradient(x, y, x + 80, y + 80);
        sheen.addColorStop(0, 'rgba(255,255,255,0.10)');
        sheen.addColorStop(0.5, 'rgba(255,255,255,0)');
        sheen.addColorStop(1, 'rgba(0,0,0,0.09)');
        fx.fillStyle = sheen;
        fx.fillRect(x + 1, y + 1, 78, 78);

        // Top-left bevel highlight & bottom-right seam shadow
        fx.strokeStyle = 'rgba(255,255,255,0.045)';
        fx.lineWidth = 1;
        fx.beginPath();
        fx.moveTo(x + 1.5, y + 78.5);
        fx.lineTo(x + 1.5, y + 1.5);
        fx.lineTo(x + 78.5, y + 1.5);
        fx.stroke();

        fx.strokeStyle = palette.accent; fx.globalAlpha = 0.16; fx.lineWidth = 2;
        fx.beginPath();
        fx.moveTo(x + 40, y + 14); fx.lineTo(x + 66, y + 40); fx.lineTo(x + 40, y + 66); fx.lineTo(x + 14, y + 40);
        fx.closePath(); fx.stroke(); fx.globalAlpha = 1;
        fx.fillStyle = 'rgba(255,255,255,0.16)';
        [[10,10],[70,10],[10,70],[70,70]].forEach(([cx,cy])=>{fx.beginPath();fx.arc(x+cx,y+cy,2,0,7);fx.fill();});
        // Dark recessed grout line
        fx.strokeStyle = 'rgba(5, 8, 13, 0.72)';
        fx.lineWidth = 1.5;
        fx.strokeRect(x + 0.5, y + 0.5, 79, 79);
      }
    }

    // Fine terrazzo / concrete mineral grain
    for (let i = 0; i < 420; i++) {
      const px = (i * 73 + 17) % 160;
      const py = (i * 131 + 29) % 160;
      const light = i % 3 === 0;
      fx.fillStyle = light ? 'rgba(226,232,240,0.025)' : 'rgba(0,0,0,0.09)';
      fx.fillRect(px, py, (i % 2) + 1, 1);
    }
    this._floorPattern = this.ctx.createPattern(f, 'repeat');

    // 2. Brushed steel / reinforced concrete wall cap (96x96 seamless)
    const w = document.createElement('canvas');
    w.width = 96;
    w.height = 96;
    const wx = w.getContext('2d');
    wx.fillStyle = palette.wallTop;
    wx.fillRect(0, 0, 96, 96);
    for (let y = 0; y < 96; y += 2) {
      const alpha = ((y * 19) % 7) * 0.006;
      wx.fillStyle = y % 4 === 0 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha + 0.02})`;
      wx.fillRect(0, y, 96, 1);
    }
    for (let i = 0; i < 160; i++) {
      const px = (i * 47 + 11) % 96;
      const py = (i * 83 + 5) % 96;
      wx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.08)';
      wx.fillRect(px, py, 2, 1);
    }
    this._wallCapPattern = this.ctx.createPattern(w, 'repeat');

    // 3. Industrial amber/charcoal hazard stripe pattern (32x32)
    const h = document.createElement('canvas');
    h.width = 32;
    h.height = 32;
    const hx = h.getContext('2d');
    hx.fillStyle = '#1f242c';
    hx.fillRect(0, 0, 32, 32);
    hx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
    hx.lineWidth = 7;
    hx.beginPath();
    hx.moveTo(-8, 16);
    hx.lineTo(16, -8);
    hx.moveTo(-8, 32);
    hx.lineTo(32, -8);
    hx.moveTo(8, 40);
    hx.lineTo(40, 8);
    hx.stroke();
    this._hazardPattern = this.ctx.createPattern(h, 'repeat');
  }

  _createDustMotes(count) {
    const arr = [];
    for (let i = 0; i < count; i++) {
      arr.push({
        x: Math.random() * WORLD_W,
        y: Math.random() * WORLD_H,
        vx: (Math.random() - 0.5) * 12,
        vy: -4 - Math.random() * 8,
        r: 1 + Math.random() * 1.8,
        alpha: 0.14 + Math.random() * 0.25,
      });
    }
    return arr;
  }

  _createPlayer(x, y) {
    return {
      x,
      y,
      vx: 0,
      vy: 0,
      angle: 0,
      stride: 0,
      speed: 0,
      dashTimer: 0,
      dashCooldown: 0,
      dashDirX: 1,
      dashDirY: 0,
      trail: [],
    };
  }

  _bindResize() {
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.viewW = Math.max(1, rect.width);
    this.viewH = Math.max(1, rect.height);
    this.canvas.width = Math.round(this.viewW * this.dpr);
    this.canvas.height = Math.round(this.viewH * this.dpr);

    // Straight bottom-to-top 3/4 corridor view (spawn at bottom, Core toward top, zero diagonal skew)
    this.isoX = 1.0;
    this.isoY = 0.8;
    const baseSpanW = WORLD_H * this.isoX;
    const baseSpanH = WORLD_W * this.isoY + 90;
    const fitScale = Math.min((this.viewW * 0.96) / baseSpanW, (this.viewH * 0.88) / baseSpanH);
    // Mobile fills screen width cleanly with smooth follow-camera; desktop keeps bold close-up depth
    this.camZoom = this.viewW < 720
      ? Math.max((this.viewW * 0.94) / baseSpanW, 0.98) // portrait: fill height, follow-cam crops width
      : Math.max(fitScale * 1.18, 0.82);
    if (this.camWorldX === undefined) {
      this.camWorldX = WORLD_W * 0.5;
      this.camWorldY = WORLD_H * 0.5;
    }
    this.scale = this.camZoom;
    this.offsetX = this.viewW * 0.5;
    this.offsetY = this.viewW < 720 ? this.viewH * 0.44 : this.viewH * 0.52;
  }

  _worldToIso(wx, wy, wz = 0) {
    return {
      x: (wy - WORLD_H * 0.5) * this.isoX,
      y: (WORLD_W - wx) * this.isoY - wz,
    };
  }

  screenToWorld(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const camIso = this._worldToIso(this.camWorldX ?? WORLD_W * 0.5, this.camWorldY ?? WORLD_H * 0.5);
    const ix = (sx - this.viewW * 0.5) / (this.camZoom || 1) + camIso.x;
    const iy = (sy - (this.offsetY ?? this.viewH * 0.5)) / (this.camZoom || 1) + camIso.y;
    return {
      x: WORLD_W - iy / (this.isoY || 0.8),
      y: ix / (this.isoX || 1.0) + WORLD_H * 0.5,
    };
  }

  setSkin(skin) {
    this.skin = skin;
  }

  setUpgrades(upgrades) {
    this.upgrades = {
      dashCooldown: DASH_COOLDOWN,
      echoLureMult: 1,
      bonusLoopTime: 0,
      moveSpeedMult: 1,
      phaseDuringDash: false,
      empShields: 0,
      coinMult: 1,
      ...(upgrades || {}),
    };
  }

  setMode(mode) {
    this.mode = mode;
  }

  loadLevel(level, { keepHint = false } = {}) {
    this.level = level;
    const nextBiome = biomeForLevel(level);
    if (nextBiome.id !== this.biome.id) { this.biome = nextBiome; this._initProceduralTextures(nextBiome); }
    this.echoes = [];
    this.bonusTime = 0;
    this.extraEchoes = 0;
    this.showHint = keepHint;
    this.particles = [];
    this.popups = [];
    this.rewindFlash = 0;
    this.alertFlash = 0;
    this.shake = 0;
    this._resetLoopState();
    this.mode = 'playing';
    this._emitHud();
  }

  _resetLoopState() {
    const lv = this.level;
    if (!lv) return;
    const upg = this.upgrades || {};
    this.loopElapsed = 0;
    this.loopDuration = lv.loopTime + (upg.bonusLoopTime || 0) + this.bonusTime;
    this.lastTickSec = Math.ceil(this.loopDuration);
    this.player = this._createPlayer(lv.spawn.x, lv.spawn.y);
    this.shieldCharges = upg.empShields || 0;
    this.invulnTimer = 0;
    this.currentRecording = [];
    this.hasCore = false;
    this.chipsCollected = lv.chips.map(() => false);
    this.plateStates = {};
    for (const p of lv.plates) this.plateStates[p.id] = false;
    this.doorStates = lv.doors.map(() => 0);
    this.guards = lv.guards.map((g) => {
      const start = g.waypoints[0];
      const next = g.waypoints[1] || start;
      return {
        def: g,
        x: start.x,
        y: start.y,
        wpIndex: 1 % g.waypoints.length,
        pauseTimer: 0,
        stride: 0,
        moving: true,
        angle: Math.atan2(next.y - start.y, next.x - start.x),
        targetAngle: Math.atan2(next.y - start.y, next.x - start.x),
        distracted: false,
        alert: 0, distractTimer: 0, distractCooldown: 0,
        stuckTimer: 0, lastX: start.x, lastY: start.y,
      };
    });
  }

  getMaxEchoes() {
    return this.level ? this.level.maxEchoes + this.extraEchoes : 0;
  }

  setInput(x, y) {
    this.input.x = x;
    this.input.y = y;
  }

  triggerDash() {
    if (this.mode === 'playing') {
      this.input.dashBuffer = 0.18; // buffered: consumed in _update (was dashQueued, never read -> dash dead)
    }
  }

  toggleHint() {
    if (!this.level) return false;
    this.showHint = !this.showHint;
    return this.showHint;
  }

  grantExtraTime(seconds = 5) {
    if (!this.level) return;
    this.bonusTime += seconds;
    this.loopDuration += seconds;
    this._spawnPopup(this.player.x, this.player.y - 30, `+${seconds}s TIME`, '#f59e0b');
    sound.plateOn();
    this._emitHud();
  }

  grantReviveBoost() {
    if (!this.level) return;
    this.bonusTime += 5;
    this.extraEchoes += 1;
    this._resetLoopState();
    this.mode = 'playing';
    this.rewindFlash = 0.55;
    this._emitHud();
    this.cb.onToast?.('Extra Echo & +5s granted!');
  }

  lockEchoAndRewind(reason = 'manual') {
    if (this.mode !== 'playing' || !this.level) return false;
    if (this.currentRecording.length < 4 && reason === 'manual') {
      this.cb.onToast?.('Move first before locking an Echo');
      return false;
    }
    if (this.echoes.length >= this.getMaxEchoes()) {
      this._triggerFail('OUT OF TIME', 'No Echo slots left before extraction.');
      return false;
    }
    if (this.currentRecording.length > 0) {
      this.echoes.push(this.currentRecording.slice());
    }
    this.rewindFlash = 0.72;
    this.shake = Math.max(this.shake, 5);
    sound.rewind();
    this._burst(this.player.x, this.player.y, this.skin.echoColor, 22, 180);
    this._resetLoopState();
    this._spawnPopup(this.player.x, this.player.y - 30, `ECHO ${this.echoes.length} ACTIVE`, this.skin.echoColor);
    this.cb.onToast?.(`Echo ${this.echoes.length} locked — team up!`);
    this._emitHud();
    return true;
  }

  undoLastEcho() {
    if (this.mode !== 'playing' || !this.level) return false;
    if (this.echoes.length === 0) {
      this.cb.onToast?.('No Echo to undo');
      return false;
    }
    this.echoes.pop();
    this.rewindFlash = 0.45;
    sound.plateOff();
    this._resetLoopState();
    this.cb.onToast?.('Last Echo removed');
    this._emitHud();
    return true;
  }

  restartLevel() {
    if (!this.level) return;
    this.loadLevel(this.level, { keepHint: this.showHint });
    sound.click();
  }

  start() {
    if (this._raf) return;
    this.lastFrameTime = performance.now();
    const loop = (now) => {
      const rawDt = Math.min(0.05, Math.max(0, (now - this.lastFrameTime) / 1000));
      this.lastFrameTime = now;
      this.accumulator += rawDt;

      while (this.accumulator >= FIXED_DT) {
        this._update(FIXED_DT);
        this.accumulator -= FIXED_DT;
      }

      this._render();
      this._raf = requestAnimationFrame(loop);
    };
    this._raf = requestAnimationFrame(loop);
  }

  _update(dt) {
    this.worldTime += dt;
    this.shake = Math.max(0, this.shake - dt * 28);
    this.rewindFlash = Math.max(0, this.rewindFlash - dt * 2.1);
    this.alertFlash = Math.max(0, this.alertFlash - dt * 1.9);

    // Ambient floating dust motes
    for (const m of this.dustMotes) {
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.y < 20) { m.y = WORLD_H - 24; m.x = 24 + Math.random() * (WORLD_W - 48); }
      if (m.x < 20) m.x = WORLD_W - 24;
      if (m.x > WORLD_W - 20) m.x = 24;
    }

    // Particles & popups
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= 0.92;
      pt.vy *= 0.92;
    }
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.life -= dt;
      pop.y -= 28 * dt;
      if (pop.life <= 0) this.popups.splice(i, 1);
    }

    if (this.mode === 'title') {
      this.demoTime += dt;
      return;
    }
    if (this.mode !== 'playing' || !this.level) return;
    if (this.hitstop > 0) {
      this.hitstop -= dt;
      return;
    }

    this.loopElapsed += dt;
    const remaining = Math.max(0, this.loopDuration - this.loopElapsed);
    const secCeil = Math.ceil(remaining);
    if (remaining <= 4 && remaining > 0 && secCeil < this.lastTickSec) {
      this.lastTickSec = secCeil;
      sound.tickLow();
    }

    // Player movement — crisp exponential smoothing + buffered dash
    const p = this.player;
    const upg = this.upgrades || {};
    const maxDashCd = upg.dashCooldown || DASH_COOLDOWN;
    const moveSpd = MOVE_SPEED * (upg.moveSpeedMult || 1);
    p.dashCooldown = Math.max(0, p.dashCooldown - dt);
    this.invulnTimer = Math.max(0, (this.invulnTimer || 0) - dt);
    this.input.dashBuffer = Math.max(0, (this.input.dashBuffer || 0) - dt);

    // Align screen-space input to bottom-to-top 3/4 view (W/Up = straight UP toward Core, D/Right = straight RIGHT!)
    const rawIx = this.input.x;
    const rawIy = this.input.y;
    const rawLen = Math.hypot(rawIx, rawIy);
    const nx = rawLen > 1 ? rawIx / rawLen : rawIx;
    const ny = rawLen > 1 ? rawIy / rawLen : rawIy;
    let ix = -ny / (this.isoY || 0.8);
    let iy = nx / (this.isoX || 1.0);
    const ilenRaw = Math.hypot(ix, iy);
    if (ilenRaw > 0.001) {
      const targetMag = Math.min(1, rawLen);
      ix = (ix / ilenRaw) * targetMag;
      iy = (iy / ilenRaw) * targetMag;
    }
    const ilen = Math.hypot(ix, iy);

    // Smooth Minecraft Dungeons close-up follow camera centered on player
    const camLerp = 1 - Math.exp(-8.5 * dt);
    this.camWorldX = (this.camWorldX ?? p.x) + (p.x - (this.camWorldX ?? p.x)) * camLerp;
    this.camWorldY = (this.camWorldY ?? p.y) + (p.y - (this.camWorldY ?? p.y)) * camLerp;

    if (this.input.dashBuffer > 0 && p.dashCooldown <= 0) {
      this.input.dashBuffer = 0;
      p.dashTimer = DASH_DURATION;
      p.dashCooldown = maxDashCd;
      if (ilen > 0.1) {
        p.dashDirX = ix / Math.max(0.001, ilen);
        p.dashDirY = iy / Math.max(0.001, ilen);
      } else {
        p.dashDirX = Math.cos(p.angle);
        p.dashDirY = Math.sin(p.angle);
      }
      sound.dash();
      this.shake = Math.max(this.shake, 2.5);
      this._burst(p.x, p.y, this.skin.agentRing, 10, 140);
    }

    if (p.dashTimer > 0) {
      p.dashTimer = Math.max(0, p.dashTimer - dt);
      const ease = 0.55 + 0.45 * (p.dashTimer / DASH_DURATION);
      p.vx = p.dashDirX * DASH_SPEED * ease;
      p.vy = p.dashDirY * DASH_SPEED * ease;
    } else {
      const accel = ilen > 0.05 ? 26 : 22;
      const blend = 1 - Math.exp(-accel * dt);
      p.vx += (ix * moveSpd - p.vx) * blend;
      p.vy += (iy * moveSpd - p.vy) * blend;
      if (ilen <= 0.05 && Math.hypot(p.vx, p.vy) < 3) {
        p.vx = 0;
        p.vy = 0;
      }
      if (ilen > 0.08) {
        const turnBlend = 1 - Math.exp(-26 * dt);
        p.angle += angleDiff(p.angle, Math.atan2(iy, ix)) * turnBlend;
        sound.step();
      }
    }

    p.speed = Math.hypot(p.vx, p.vy);
    if (p.speed > 20) {
      p.stride += (p.speed / 55) * dt;
      this.stepDustTimer += dt;
      if (this.stepDustTimer > 0.14) {
        this.stepDustTimer = 0;
        this.particles.push({
          x: p.x - Math.cos(p.angle) * 6 + (Math.random() - 0.5) * 6,
          y: p.y - Math.sin(p.angle) * 6 + (Math.random() - 0.5) * 6,
          vx: (Math.random() - 0.5) * 16,
          vy: (Math.random() - 0.5) * 16,
          r: 2.5 + Math.random() * 2,
          color: 'rgba(148, 163, 184, 0.25)',
          life: 0.36,
          maxLife: 0.36,
        });
      }
    }

    p.x += p.vx * dt;
    p.y += p.vy * dt;

    const solidRects = this._getSolidRects();
    for (const r of solidRects) {
      const res = circleRectResolve(p.x, p.y, PLAYER_R, r);
      p.x = res.x;
      p.y = res.y;
    }

    this.currentRecording.push({
      x: p.x,
      y: p.y,
      angle: p.angle,
      stride: p.stride,
      speed: p.speed,
      dashing: p.dashTimer > 0,
    });

    p.trail.push({ x: p.x, y: p.y, angle: p.angle });
    if (p.trail.length > 9) p.trail.shift();

    // Active echoes
    const frameIndex = Math.floor(this.loopElapsed / FIXED_DT);
    const echoActors = this.echoes.map((rec) => {
      const idx = Math.min(rec.length - 1, Math.max(0, frameIndex));
      return rec[idx];
    });

    // Pressure plates
    for (const plate of this.level.plates) {
      const wasActive = Boolean(this.plateStates[plate.id]);
      let active = dist(p.x, p.y, plate.x, plate.y) <= plate.r + PLAYER_R * 0.65;
      if (!active) {
        for (const e of echoActors) {
          if (dist(e.x, e.y, plate.x, plate.y) <= plate.r + PLAYER_R * 0.65) {
            active = true;
            break;
          }
        }
      }
      if (active !== wasActive) {
        this.plateStates[plate.id] = active;
        if (active) {
          sound.plateOn();
          this._burst(plate.x, plate.y, plate.color, 12, 120);
        } else {
          sound.plateOff();
        }
      }
    }

    // Doors
    this.level.doors.forEach((door, i) => {
      const open = door.requires.every((pid) => this.plateStates[pid]);
      const prev = this.doorStates[i];
      this.doorStates[i] += ((open ? 1 : 0) - prev) * Math.min(1, dt * 10);
      if (open && prev < 0.22 && this.doorStates[i] >= 0.22) {
        sound.doorOpen();
        this._burst(door.x + door.w / 2, door.y + door.h / 2, '#f8fafc', 12, 120);
      }
    });

    // Lasers
    const activeLasers = this._getLaserStates(echoActors);
    for (const l of activeLasers) {
      if (!l.active) continue;
      if (l.blocked && Math.random() < 0.4) {
        this.particles.push({
          x: l.endX,
          y: l.endY,
          vx: (Math.random() - 0.5) * 90,
          vy: (Math.random() - 0.5) * 90,
          r: 1.8,
          color: '#fde047',
          life: 0.2,
          maxLife: 0.2,
        });
      }
      const d = pointToSegmentDist(p.x, p.y, l.x1, l.y1, l.endX, l.endY);
      if (d < PLAYER_R - 2) {
        if (!this._tryAbsorbHit('laser')) {
          this._triggerFail('LASER TRIPPED', 'A security beam intercepted you. Hold its plate or block it with an Echo.');
          return;
        }
      }
    }

    // Guards — patrol / investigate-decoy / alert meter.
    // Fixes V-05 glitch: decoy lure used to freeze a guard forever from any
    // direction, and detection was instant with no warning while the 3D cone
    // pointed 90 degrees away from the real detection angle.
    const visionBlockers = this._getSolidRects();
    const lureMult = (upg && upg.echoLureMult) || 1;
    for (const g of this.guards) {
      const wps = g.def.waypoints;
      const halfFov = ((g.def.fovDeg || 55) * Math.PI) / 360;
      g.distractCooldown = Math.max(0, (g.distractCooldown || 0) - dt);
      // Decoy lure: only if the Echo is actually seen (in cone) or very close
      // (noise), never through walls, and only for a bounded investigate time.
      let closestEcho = null;
      let closestEchoD = g.def.range * 1.02 * lureMult;
      if (g.distractCooldown <= 0) {
        for (const e of echoActors) {
          const d = dist(g.x, g.y, e.x, e.y);
          if (d >= closestEchoD) continue;
          const seen = d < 78 || Math.abs(angleDiff(g.angle, Math.atan2(e.y - g.y, e.x - g.x))) <= halfFov + 0.35;
          if (seen && this._hasLineOfSight(g.x, g.y, e.x, e.y, visionBlockers)) {
            closestEchoD = d;
            closestEcho = e;
          }
        }
      }
      if (closestEcho && g.distractTimer < 3.0) {
        g.distracted = true;
        g.distractTimer += dt;
        g.moving = false;
        // Track the decoy with a slow scan sway so it reads as investigating,
        // not frozen; then give up and resume patrol (cooldown prevents re-lock).
        const sway = Math.sin(this.worldTime * 2.2) * 0.16;
        g.targetAngle = Math.atan2(closestEcho.y - g.y, closestEcho.x - g.x) + sway;
        g.angle += angleDiff(g.angle, g.targetAngle) * Math.min(1, dt * 7);
        if (g.distractTimer >= 3.0) { g.distractCooldown = 2.2; g.distracted = false; }
      } else {
        if (!closestEcho) g.distractTimer = 0;
        g.distracted = false;
        if (g.pauseTimer > 0) {
          g.pauseTimer -= dt;
          g.moving = false;
          // Scan while paused at a waypoint instead of staring frozen.
          g.angle += angleDiff(g.angle, g.targetAngle + Math.sin(this.worldTime * 1.6) * 0.3) * Math.min(1, dt * 3);
        } else {
          const wp = wps[g.wpIndex];
          const dx = wp.x - g.x;
          const dy = wp.y - g.y;
          const d = Math.hypot(dx, dy);
          if (d < Math.max(5, g.def.speed * dt + 2)) {
            g.x = wp.x; g.y = wp.y;
            g.wpIndex = (g.wpIndex + 1) % wps.length;
            g.pauseTimer = g.def.pauseSec || 0.35;
            const nwp = wps[g.wpIndex];
            g.targetAngle = Math.atan2(nwp.y - g.y, nwp.x - g.x);
            g.moving = false;
          } else {
            g.x += (dx / d) * g.def.speed * dt;
            g.y += (dy / d) * g.def.speed * dt;
            g.targetAngle = Math.atan2(dy, dx);
            g.stride += (g.def.speed / 58) * dt;
            g.moving = true;
          }
          g.angle += angleDiff(g.angle, g.targetAngle) * Math.min(1, dt * 6);
        }
        // Stuck watchdog: moving but no progress -> advance waypoint, never freeze.
        if (g.moving && Math.hypot(g.x - g.lastX, g.y - g.lastY) < 0.05) {
          g.stuckTimer += dt;
          if (g.stuckTimer > 0.6) {
            g.wpIndex = (g.wpIndex + 1) % wps.length;
            g.pauseTimer = 0; g.stuckTimer = 0;
          }
        } else g.stuckTimer = 0;
      }
      g.lastX = g.x; g.lastY = g.y;

      const pd = dist(g.x, g.y, p.x, p.y);
      if (pd < GUARD_R + PLAYER_R - 2) {
        if (!this._tryAbsorbHit('guard')) {
          this._triggerFail('SPOTTED BY GUARD', 'You bumped right into a patrolling guard.');
          return;
        }
      }
      // Detection meter: fills fast up close / centre-cone, slower at the edge;
      // decays when unseen. Proximity sense catches sneaking right behind.
      let seenRate = 0;
      if (pd <= g.def.range && this._hasLineOfSight(g.x, g.y, p.x, p.y, visionBlockers)) {
        const angOff = Math.abs(angleDiff(g.angle, Math.atan2(p.y - g.y, p.x - g.x)));
        if (angOff <= halfFov) {
          const centre = 1 - angOff / Math.max(0.001, halfFov);
          const near = 1 - pd / g.def.range;
          seenRate = 1.6 + centre * 2.2 + near * 2.4; // ~0.15-0.6s to full alert
        } else if (pd < 52) seenRate = 2.6; // heard / peripheral sense
      }
      if (seenRate > 0 && (this.invulnTimer || 0) <= 0) {
        g.alert = Math.min(1, (g.alert || 0) + seenRate * dt);
        g.targetAngle = Math.atan2(p.y - g.y, p.x - g.x);
        if (g.alert >= 1) {
          if (!this._tryAbsorbHit('cone')) {
            this._triggerFail('GUARD ALERTED', 'Use walls or an Echo decoy to divert the vision cone.');
            return;
          }
          g.alert = 0.35;
        }
      } else {
        g.alert = Math.max(0, (g.alert || 0) - dt * 1.4);
      }
    }

    // Collectibles
    this.level.chips.forEach((chip, i) => {
      if (this.chipsCollected[i]) return;
      if (dist(p.x, p.y, chip.x, chip.y) <= PLAYER_R + 16) {
        this.chipsCollected[i] = true;
        sound.pickupChip();
        this._burst(chip.x, chip.y, '#22d3ee', 16, 150);
        this._spawnPopup(chip.x, chip.y - 18, '+INTEL CHIP', '#22d3ee');
      }
    });

    if (!this.hasCore && dist(p.x, p.y, this.level.core.x, this.level.core.y) <= PLAYER_R + 22) {
      this.hasCore = true;
      sound.pickupCore();
      this.shake = Math.max(this.shake, 4.5);
      this._burst(this.level.core.x, this.level.core.y, '#f59e0b', 30, 220);
      this._spawnPopup(this.level.core.x, this.level.core.y - 24, 'CORE SECURED!', '#fde68a');
      this.cb.onToast?.('Core secured! Get to the emerald extraction lift.');
    }

    if (this.hasCore && dist(p.x, p.y, this.level.extract.x, this.level.extract.y) <= this.level.extract.r + 4) {
      this._triggerWin();
      return;
    }

    if (this.loopElapsed >= this.loopDuration) {
      if (this.echoes.length < this.getMaxEchoes()) {
        this.lockEchoAndRewind('timeout');
      } else {
        this._triggerFail('OUT OF TIME', 'Your final loop expired before reaching extraction.');
        return;
      }
    }

    this._emitHud();
  }

  _getSolidRects() {
    const rects = [...PERIMETER_WALLS, ...this.level.walls];
    this.level.doors.forEach((d, i) => {
      if (this.doorStates[i] < 0.7) rects.push(d);
    });
    return rects;
  }

  getLaserStates(echoActors) { return this._getLaserStates(echoActors); }
  _getLaserStates(echoActors) {
    return this.level.lasers.map((l) => {
      let active = true;
      if (l.disabledBy && l.disabledBy.every((pid) => this.plateStates[pid])) active = false;
      if (active && l.cycle) {
        const [onSec, offSec, phase = 0] = l.cycle;
        const t = (this.worldTime + phase) % (onSec + offSec);
        active = t < onSec;
      }

      let endX = l.x2;
      let endY = l.y2;
      let blocked = false;
      if (active && l.blockable) {
        const len = dist(l.x1, l.y1, l.x2, l.y2);
        const dx = (l.x2 - l.x1) / Math.max(0.001, len);
        const dy = (l.y2 - l.y1) / Math.max(0.001, len);
        let bestT = len;
        for (const e of echoActors) {
          const t = rayIntersectCircle(l.x1, l.y1, dx, dy, e.x, e.y, PLAYER_R + 1);
          if (t !== null && t < bestT) {
            bestT = t;
            blocked = true;
          }
        }
        if (blocked) {
          endX = l.x1 + dx * bestT;
          endY = l.y1 + dy * bestT;
        }
      }
      return { ...l, active, blocked, endX, endY };
    });
  }

  _hasLineOfSight(x1, y1, x2, y2, rects) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 1) return true;
    const ndx = dx / len;
    const ndy = dy / len;
    for (const r of rects) {
      const t = rayIntersectRect(x1, y1, ndx, ndy, r);
      if (t !== null && t < len - 2) return false;
    }
    return true;
  }

  _triggerWin() {
    this.mode = 'won';
    this.hitstop = 0.08;
    sound.victory();
    this.shake = 6;
    this._burst(this.level.extract.x, this.level.extract.y, '#10b981', 38, 250);
    const chipsFound = this.chipsCollected.filter(Boolean).length;
    const totalChips = this.level.chips.length;
    const echoesUsed = this.echoes.length;
    let stars = 1;
    if (echoesUsed <= this.level.parEchoes + 1) stars = 2;
    if (echoesUsed <= this.level.parEchoes && chipsFound >= totalChips) stars = 3;
    const rawPayout = this.level.reward + chipsFound * 35 + (stars === 3 ? 50 : 0);
    const payout = Math.round(rawPayout * ((this.upgrades && this.upgrades.coinMult) || 1));
    this.cb.onWin?.({
      level: this.level,
      echoesUsed,
      chipsFound,
      totalChips,
      stars,
      payout,
      time: Number(this.loopElapsed.toFixed(1)),
    });
  }

  _tryAbsorbHit(kind = 'hit') {
    const upg = this.upgrades || {};
    if ((this.invulnTimer || 0) > 0) return true;
    if (upg.phaseDuringDash && this.player && this.player.dashTimer > 0) {
      this.invulnTimer = 0.25;
      this._burst(this.player.x, this.player.y, '#22d3ee', 12, 140);
      this._spawnPopup(this.player.x, this.player.y - 28, 'PHASE!', '#67e8f9');
      sound.plateOn();
      return true;
    }
    if ((this.shieldCharges || 0) > 0) {
      this.shieldCharges -= 1;
      this.invulnTimer = 1.25;
      this.shake = Math.max(this.shake, 7);
      this.rewindFlash = Math.max(this.rewindFlash, 0.35);
      this._burst(this.player.x, this.player.y, '#a78bfa', 26, 190);
      this._spawnPopup(this.player.x, this.player.y - 30, 'EMP SHIELD!', '#c4b5fd');
      this.cb.onToast?.(`EMP Shield blocked ${kind}!`);
      sound.plateOn();
      return true;
    }
    return false;
  }

  _triggerFail(kicker, desc) {
    this.mode = 'failed';
    this.alertFlash = 0.85;
    this.shake = 10;
    sound.caught();
    this._burst(this.player.x, this.player.y, '#ef4444', 30, 210);
    this.cb.onFail?.({ kicker, desc });
  }

  _burst(x, y, color, count = 12, speed = 150) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.28 + Math.random() * 0.72);
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        r: 1.8 + Math.random() * 3,
        color,
        life: 0.28 + Math.random() * 0.36,
        maxLife: 0.64,
      });
    }
  }

  _spawnPopup(x, y, text, color) {
    this.popups.push({ x, y, text, color, life: 1.05, maxLife: 1.05 });
  }

  _emitHud() {
    if (!this.level) return;
    const maxCd = (this.upgrades && this.upgrades.dashCooldown) || DASH_COOLDOWN;
    this.cb.onHud?.({
      level: this.level,
      remaining: Math.max(0, this.loopDuration - this.loopElapsed),
      echoesUsed: this.echoes.length,
      maxEchoes: this.getMaxEchoes(),
      hasCore: this.hasCore,
      chipsFound: this.chipsCollected.filter(Boolean).length,
      totalChips: this.level.chips.length,
      dashReadyRatio: clamp(1 - this.player.dashCooldown / maxCd, 0, 1),
    });
  }

  // ==================== HIGH-CRAFT 2.5D RENDERING ====================
  _render() {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, this.viewW, this.viewH);

    if (this.mode === 'title' || !this.level) {
      this._renderTitleBackdrop(ctx);
      ctx.restore();
      return;
    }
    if (this.threeActive) {
      // Three.js canvas underneath renders the 3D world; 2D keeps minimap + flashes.
      const fi = Math.floor(this.loopElapsed / FIXED_DT);
      const actors = this.echoes.map((rec) => rec[Math.min(rec.length - 1, Math.max(0, fi))]);
      this._drawMinimap(ctx, actors);
      if (this.rewindFlash > 0.01) { ctx.fillStyle = `rgba(34,211,238,${this.rewindFlash * 0.16})`; ctx.fillRect(0, 0, this.viewW, this.viewH); }
      if (this.alertFlash > 0.01) { ctx.fillStyle = `rgba(239,68,68,${this.alertFlash * 0.22})`; ctx.fillRect(0, 0, this.viewW, this.viewH); }
      ctx.restore();
      return;
    }

    const sx = (Math.random() - 0.5) * this.shake;
    const sy = (Math.random() - 0.5) * this.shake;

    // Deep atmospheric void backdrop around the floating isometric dungeon slab
    const bgGrad = ctx.createRadialGradient(
      this.viewW * 0.5, this.viewH * 0.48, 80,
      this.viewW * 0.5, this.viewH * 0.5, Math.max(this.viewW, this.viewH) * 0.72
    );
    bgGrad.addColorStop(0, this.biome.bg[0]);
    bgGrad.addColorStop(0.6, this.biome.bg[1]);
    bgGrad.addColorStop(1, this.biome.bg[2]);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    // Apply straight bottom-to-top 3/4 Follow-Camera transform!
    const camIso = this._worldToIso(this.camWorldX ?? WORLD_W * 0.5, this.camWorldY ?? WORLD_H * 0.5);
    const z = this.camZoom || 0.85;
    const camCenterY = this.offsetY ?? (this.viewW < 720 ? this.viewH * 0.44 : this.viewH * 0.52);
    ctx.save();
    ctx.translate(this.viewW * 0.5 + sx, camCenterY + sy);
    ctx.scale(z, z);
    ctx.translate(-camIso.x, -camIso.y);

    // Draw the thick 3D stone slab foundation underneath the whole vault floor
    this._drawIsoSlabFoundation(ctx);

    // World-plane affine 3/4 transform: wy runs left->right, wx runs bottom->top
    ctx.save();
    ctx.transform(0, -this.isoY, this.isoX, 0, -WORLD_H * 0.5 * this.isoX, WORLD_W * this.isoY);

    // 1. Textured stone/terrazzo floor + subtle ambient room lighting
    this._drawFloor(ctx);
    this._drawRoomSpotlights(ctx);

    // 2. Recessed floor conduits & plate sockets
    this._drawConduitsAndPlates(ctx);

    // 3. Optional blueprint hints
    if (this.showHint && this.level.hintPoints) {
      this._drawHints(ctx);
    }

    // 4. Guard flashlight vision cones (raycasted on floor)
    const blockers = this._getSolidRects();
    for (const g of this.guards) {
      this._drawVisionCone(ctx, g, blockers);
    }

    // 5. Wall shadows on the floor
    this._drawWalls(ctx);

    // 6. Active Echoes & laser states
    const frameIndex = Math.floor(this.loopElapsed / FIXED_DT);
    const echoActors = this.echoes.map((rec) => {
      const idx = Math.min(rec.length - 1, Math.max(0, frameIndex));
      return rec[idx];
    });
    const laserStates = this._getLaserStates(echoActors);

    // 7. Echo dashed paths lying flat on the floor
    this.echoes.forEach((rec, i) => {
      this._drawEchoPath(ctx, rec, frameIndex, i);
    });

    // 8. Dust motes & sparks
    for (const m of this.dustMotes) {
      ctx.fillStyle = `rgba(226, 232, 240, ${m.alpha})`;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const pt of this.particles) {
      ctx.globalAlpha = clamp(pt.life / pt.maxLife, 0, 1);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.restore(); // exit world-plane affine transform

    // 9. Upright 3D Ground Pads (raised hydraulic Extraction Lift & 3D stepped Pressure Plates)
    this._drawIsoExtraction(ctx);
    this._drawIsoPlates(ctx);

    // 10. Upright 3D Extruded Vault Walls + Warm Flickering Torches + 3D Blast Doors
    this._drawIsoExtrudedWalls(ctx);
    this._drawIsoDoors(ctx);

    // 11. Upright 3D Laser Emitter Pylons & Elevated Plasma Beams
    this._drawIsoLasers(ctx, laserStates);

    // 12. Upright 3D Depth-Sorted Props & Actors (Vault Core, Intel Chips, Echo Drones, Sentinels, Hero)
    const isoAngle = (ang) => {
      const dx = Math.cos(ang);
      const dy = Math.sin(ang);
      return Math.atan2(-dx * this.isoY, dy * this.isoX);
    };

    const drawList = [];

    // 3D Vault Core Pedestal + Floating Golden Octahedron
    drawList.push({
      depth: -this.level.core.x,
      draw: () => this._drawIsoVaultCore(ctx),
    });

    // 3D Floating Intel Chip Cartridges
    this.level.chips.forEach((chip, i) => {
      if (this.chipsCollected[i]) return;
      drawList.push({
        depth: -chip.x,
        draw: () => this._drawIsoIntelChip(ctx, chip, i),
      });
    });

    this.echoes.forEach((rec, i) => {
      const actor = echoActors[i];
      if (!actor) return;
      drawList.push({
        depth: -actor.x,
        draw: () => {
          const pt = this._worldToIso(actor.x, actor.y, 0);
          this._drawOperative(ctx, pt.x, pt.y, isoAngle(actor.angle), actor.stride || 0, actor.speed || 0, {
            isEcho: true,
            echoNumber: i + 1,
            primary: this.skin.echoColor,
            accent: '#f8fafc',
            carryingCore: false,
          });
        },
      });
    });

    for (const g of this.guards) {
      drawList.push({
        depth: -g.x,
        draw: () => {
          const pt = this._worldToIso(g.x, g.y, 0);
          this._drawGuard(ctx, { ...g, x: pt.x, y: pt.y, angle: isoAngle(g.angle) });
        },
      });
    }

    const p = this.player;
    drawList.push({
      depth: -p.x,
      draw: () => {
        if (p.dashTimer > 0) {
          p.trail.forEach((tr, i) => {
            const tpt = this._worldToIso(tr.x, tr.y, 0);
            ctx.save();
            ctx.globalAlpha = (i / p.trail.length) * 0.24;
            this._drawOperative(ctx, tpt.x, tpt.y, isoAngle(tr.angle), p.stride, p.speed, {
              isEcho: true,
              echoNumber: null,
              primary: this.skin.agentRing,
              accent: this.skin.agentColor,
              carryingCore: this.hasCore,
            });
            ctx.restore();
          });
        }
        const pt = this._worldToIso(p.x, p.y, 0);
        this._drawOperative(ctx, pt.x, pt.y, isoAngle(p.angle), p.stride, p.speed, {
          isEcho: false,
          primary: this.skin.agentColor,
          accent: this.skin.agentRing,
          carryingCore: this.hasCore,
        });
      },
    });

    drawList.sort((a, b) => a.depth - b.depth);
    for (const item of drawList) item.draw();

    ctx.font = '700 13px ui-monospace, monospace';
    ctx.textAlign = 'center';
    for (const pop of this.popups) {
      const a = clamp(pop.life / pop.maxLife, 0, 1);
      const pt = this._worldToIso(pop.x, pop.y, 44);
      ctx.globalAlpha = a;
      ctx.fillStyle = 'rgba(10, 14, 20, 0.85)';
      ctx.fillText(pop.text, pt.x + 1, pt.y + 1);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pt.x, pt.y);
    }
    ctx.globalAlpha = 1;

    ctx.restore(); // exit camera transform

    // Screen-space subtle cinematic vignette
    const vig = ctx.createRadialGradient(
      this.viewW * 0.5, this.viewH * 0.5, Math.min(this.viewW, this.viewH) * 0.34,
      this.viewW * 0.5, this.viewH * 0.5, Math.max(this.viewW, this.viewH) * 0.72
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(5,8,13,0.46)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    // Compact tactical minimap (Minecraft Dungeons Area Map style!)
    this._drawMinimap(ctx, echoActors);

    ctx.restore();

    // Screen-space flashes
    if (this.rewindFlash > 0.01) {
      ctx.save();
      ctx.scale(this.dpr, this.dpr);
      ctx.fillStyle = `rgba(34, 211, 238, ${this.rewindFlash * 0.18})`;
      ctx.fillRect(0, 0, this.viewW, this.viewH);
      // Scanlines during rewind
      ctx.fillStyle = `rgba(255,255,255,${this.rewindFlash * 0.08})`;
      for (let y = 0; y < this.viewH; y += 6) {
        ctx.fillRect(0, y, this.viewW, 1.5);
      }
      ctx.restore();
    }
    if (this.alertFlash > 0.01) {
      ctx.save();
      ctx.scale(this.dpr, this.dpr);
      ctx.fillStyle = `rgba(239, 68, 68, ${this.alertFlash * 0.25})`;
      ctx.fillRect(0, 0, this.viewW, this.viewH);
      ctx.restore();
    }
  }

  _renderTitleBackdrop(ctx) {
    const t = this.demoTime;
    ctx.save();
    ctx.fillStyle = this._floorPattern || '#141922';
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    // Sweeping museum security spotlights
    const cx = this.viewW * 0.5;
    const cy = this.viewH * 0.5;
    const sweep1 = ctx.createRadialGradient(
      cx + Math.cos(t * 0.4) * 260,
      cy + Math.sin(t * 0.35) * 150,
      10,
      cx + Math.cos(t * 0.4) * 260,
      cy + Math.sin(t * 0.35) * 150,
      360
    );
    sweep1.addColorStop(0, 'rgba(34, 211, 238, 0.13)');
    sweep1.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sweep1;
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    const sweep2 = ctx.createRadialGradient(
      cx - Math.cos(t * 0.32) * 280,
      cy - Math.sin(t * 0.28) * 130,
      10,
      cx - Math.cos(t * 0.32) * 280,
      cy - Math.sin(t * 0.28) * 130,
      340
    );
    sweep2.addColorStop(0, 'rgba(245, 158, 11, 0.12)');
    sweep2.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sweep2;
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    // Ambient patrolling laser line across the background floor
    const ly = cy + Math.sin(t * 0.55) * (this.viewH * 0.32);
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, ly);
    ctx.lineTo(this.viewW, ly);
    ctx.stroke();

    // Articulated drifting operatives behind title card
    for (let i = 0; i < 2; i++) {
      const ang = t * 0.45 + i * Math.PI;
      const rx = Math.min(this.viewW * 0.36, 390);
      const ry = Math.min(this.viewH * 0.3, 200);
      const ox = cx + Math.cos(ang) * rx;
      const oy = cy + Math.sin(ang) * ry;
      const moveAng = ang + Math.PI / 2;
      this._drawOperative(ctx, ox, oy, moveAng, t * 4, 150, {
        isEcho: true,
        echoNumber: null,
        primary: i === 0 ? '#22d3ee' : '#f59e0b',
        accent: '#f8fafc',
        carryingCore: false,
      });
    }

    // Dark framing vignette
    const vig = ctx.createRadialGradient(cx, cy, 120, cx, cy, Math.max(this.viewW, this.viewH) * 0.72);
    vig.addColorStop(0, 'rgba(10,14,20,0.08)');
    vig.addColorStop(1, 'rgba(5,8,12,0.82)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, this.viewW, this.viewH);
    ctx.restore();
  }

  _drawFloor(ctx) {
    ctx.save();
    ctx.fillStyle = this._floorPattern || '#181f29';
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);
    ctx.restore();

    // Spawn floor decal — stealth insertion pad
    const sp = this.level.spawn;
    ctx.save();
    ctx.translate(sp.x, sp.y);
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.2)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.stroke();

    // Subtle corner brackets
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.32)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.beginPath();
      ctx.moveTo(18, -8);
      ctx.lineTo(18, -18);
      ctx.lineTo(8, -18);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(203, 213, 225, 0.38)';
    ctx.font = '700 8px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('ENTRY', 0, 38);
    ctx.restore();
  }

  _drawRoomSpotlights(ctx) {
    // Warm museum spotlight on the Vault Core
    if (!this.hasCore) {
      const c = this.level.core;
      const g = ctx.createRadialGradient(c.x, c.y, 12, c.x, c.y, 165);
      g.addColorStop(0, 'rgba(251, 191, 36, 0.22)');
      g.addColorStop(0.55, 'rgba(245, 158, 11, 0.06)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(c.x - 170, c.y - 170, 340, 340);
    }

    // Soft cool light over Extraction pad
    const ex = this.level.extract;
    const eg = ctx.createRadialGradient(ex.x, ex.y, 8, ex.x, ex.y, 130);
    eg.addColorStop(0, this.hasCore ? 'rgba(16, 185, 129, 0.26)' : 'rgba(16, 185, 129, 0.09)');
    eg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = eg;
    ctx.fillRect(ex.x - 140, ex.y - 140, 280, 280);

    // Subtle overhead security lamp glow around each pressure plate
    for (const pl of this.level.plates) {
      const on = Boolean(this.plateStates[pl.id]);
      const pg = ctx.createRadialGradient(pl.x, pl.y, 8, pl.x, pl.y, on ? 95 : 65);
      pg.addColorStop(0, on ? `${pl.color}38` : `${pl.color}14`);
      pg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = pg;
      ctx.fillRect(pl.x - 100, pl.y - 100, 200, 200);
    }
  }

  _drawConduitsAndPlates(ctx) {
    // Orthogonal armored cable conduits embedded in the floor
    const drawConduit = (x1, y1, x2, y2, color, powered) => {
      const midX = (x1 + x2) * 0.5;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      // Recessed channel groove
      ctx.strokeStyle = 'rgba(6, 9, 14, 0.85)';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(midX, y1);
      ctx.lineTo(midX, y2);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      // Inner metallic conduit pipe
      ctx.strokeStyle = powered ? color : 'rgba(100, 116, 139, 0.35)';
      ctx.lineWidth = powered ? 3 : 2;
      ctx.stroke();

      if (powered) {
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([8, 18]);
        ctx.lineDashOffset = -this.worldTime * 90;
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
    };

    for (const d of this.level.doors) {
      const dx = d.x + d.w / 2;
      const dy = d.y + d.h / 2;
      for (const pid of d.requires) {
        const plate = this.level.plates.find((p) => p.id === pid);
        if (plate) drawConduit(plate.x, plate.y, dx, dy, plate.color, Boolean(this.plateStates[pid]));
      }
    }
    for (const l of this.level.lasers) {
      if (!l.disabledBy) continue;
      const lx = (l.x1 + l.x2) / 2;
      const ly = (l.y1 + l.y2) / 2;
      for (const pid of l.disabledBy) {
        const plate = this.level.plates.find((p) => p.id === pid);
        if (plate) drawConduit(plate.x, plate.y, lx, ly, plate.color, Boolean(this.plateStates[pid]));
      }
    }

    // 3D stepped hydraulic pressure plates are rendered upright in _drawIsoPlates().
  }

  _drawExtraction(ctx) {
    const ex = this.level.extract;
    const ready = this.hasCore;
    ctx.save();
    ctx.translate(ex.x, ex.y);

    // Outer recessed hazard steel ring
    ctx.fillStyle = this._hazardPattern || '#292524';
    ctx.beginPath();
    ctx.arc(0, 0, ex.r + 7, 0, Math.PI * 2);
    ctx.fill();

    // Inner vault lift hatch
    ctx.fillStyle = ready ? '#064e3b' : '#16202a';
    ctx.beginPath();
    ctx.arc(0, 0, ex.r, 0, Math.PI * 2);
    ctx.fill();

    // Brushed hatch seam
    ctx.strokeStyle = ready ? '#34d399' : '#334155';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-ex.r + 6, 0);
    ctx.lineTo(ex.r - 6, 0);
    ctx.stroke();

    // 4 rotating beacon lights
    for (let i = 0; i < 4; i++) {
      const a = (Math.PI / 2) * i + (ready ? this.worldTime * 2.2 : 0.78);
      const bx = Math.cos(a) * (ex.r + 3.5);
      const by = Math.sin(a) * (ex.r + 3.5);
      ctx.fillStyle = ready ? '#10b981' : '#475569';
      if (ready) {
        }
      ctx.beginPath();
      ctx.arc(bx, by, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    // Crisp upward chevrons / label
    ctx.fillStyle = ready ? '#ecfdf5' : 'rgba(148, 163, 184, 0.75)';
    ctx.font = '700 9px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(ready ? 'EXTRACT' : 'LIFT', 0, -10);
    ctx.fillText(ready ? '▲ ▲' : 'LOCKED', 0, 14);
    ctx.restore();
  }

  _drawCorePedestal(ctx) {
    const c = this.level.core;
    ctx.save();
    ctx.translate(c.x, c.y);

    // Velvet museum rug border
    ctx.fillStyle = 'rgba(120, 53, 15, 0.25)';
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Marble & brass pedestal base
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.arc(2, 4, 21, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.arc(0, 0, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Dark recessed velvet cushion
    ctx.fillStyle = '#1c1917';
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.fill();

    // Glass case corner highlights
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.28)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.beginPath();
      ctx.moveTo(22, -14);
      ctx.lineTo(22, -22);
      ctx.lineTo(14, -22);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawHints(ctx) {
    ctx.save();
    ctx.font = '700 10px ui-monospace, monospace';
    ctx.textAlign = 'center';
    for (const hp of this.level.hintPoints) {
      const pulse = 0.6 + Math.sin(this.worldTime * 4) * 0.25;
      ctx.strokeStyle = `rgba(34, 211, 238, ${pulse})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(hp.x, hp.y, 38, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      roundRectPath(ctx, hp.x - 30, hp.y - 56, 60, 17, 4);
      ctx.fill();
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#22d3ee';
      ctx.fillText(hp.label, hp.x, hp.y - 44);
    }
    ctx.restore();
  }

  _drawWalls(ctx) {
    const allWalls = [...PERIMETER_WALLS, ...this.level.walls];
    const extrude = 9;

    // 1. Directional cast shadows on the floor
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    for (const w of allWalls) {
      ctx.fillRect(w.x + 8, w.y + 11, w.w, w.h);
    }

    // 2. Vertical extruded front walls (gives real 2.5D architectural thickness)
    for (const w of allWalls) {
      const sideGrad = ctx.createLinearGradient(w.x, w.y + w.h - extrude, w.x, w.y + w.h);
      sideGrad.addColorStop(0, '#1e2631');
      sideGrad.addColorStop(1, '#11161d');
      ctx.fillStyle = sideGrad;
      ctx.fillRect(w.x, w.y + w.h - extrude, w.w, extrude);
    }

    // 3. Textured brushed-steel wall tops with bevel seams & rivets
    for (const w of allWalls) {
      const capH = Math.max(4, w.h - extrude);
      ctx.fillStyle = this._wallCapPattern || '#2d3748';
      ctx.fillRect(w.x, w.y, w.w, capH);

      // Subtle rim highlight along top & left
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.16)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(w.x + 0.5, w.y + capH - 0.5);
      ctx.lineTo(w.x + 0.5, w.y + 0.5);
      ctx.lineTo(w.x + w.w - 0.5, w.y + 0.5);
      ctx.stroke();

      // Dark underside lip
      ctx.strokeStyle = 'rgba(6, 9, 14, 0.8)';
      ctx.lineWidth = 1;
      ctx.strokeRect(w.x + 0.5, w.y + 0.5, w.w - 1, w.h - 1);

      // Subtle corner rivets on interior bulkhead walls
      if (w.w >= 20 && capH >= 20 && (w.w < 700 || w.h < 400)) {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.6)';
        ctx.beginPath();
        ctx.arc(w.x + 6, w.y + 6, 1.8, 0, Math.PI * 2);
        ctx.arc(w.x + w.w - 6, w.y + 6, 1.8, 0, Math.PI * 2);
        ctx.arc(w.x + 6, w.y + capH - 6, 1.8, 0, Math.PI * 2);
        ctx.arc(w.x + w.w - 6, w.y + capH - 6, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  _drawDoors(ctx) {
    this.level.doors.forEach((d, i) => {
      const openAmt = this.doorStates[i];
      const horizontal = d.w > d.h;
      ctx.save();

      // Floor track groove
      ctx.fillStyle = '#0c1016';
      ctx.fillRect(d.x, d.y, d.w, d.h);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.lineWidth = 1;
      ctx.strokeRect(d.x, d.y, d.w, d.h);

      // Retracting heavy steel blast leaves
      if (openAmt < 0.98) {
        const leafRatio = (1 - openAmt) * 0.5;
        const drawLeaf = (lx, ly, lw, lh) => {
          const lg = horizontal
            ? ctx.createLinearGradient(lx, ly, lx, ly + lh)
            : ctx.createLinearGradient(lx, ly, lx + lw, ly);
          lg.addColorStop(0, '#475569');
          lg.addColorStop(0.5, '#334155');
          lg.addColorStop(1, '#1e293b');
          ctx.fillStyle = lg;
          ctx.fillRect(lx, ly, lw, lh);

          // Colored lock strip
          ctx.fillStyle = d.color;
          if (horizontal) {
            ctx.fillRect(lx + 2, ly + lh * 0.4, Math.max(0, lw - 4), lh * 0.2);
          } else {
            ctx.fillRect(lx + lw * 0.4, ly + 2, lw * 0.2, Math.max(0, lh - 4));
          }
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(lx, ly, lw, lh);
        };

        if (horizontal) {
          const lw = d.w * leafRatio;
          drawLeaf(d.x, d.y, lw, d.h);
          drawLeaf(d.x + d.w - lw, d.y, lw, d.h);
        } else {
          const lh = d.h * leafRatio;
          drawLeaf(d.x, d.y, d.w, lh);
          drawLeaf(d.x, d.y + d.h - lh, d.w, lh);
        }
      }
      ctx.restore();
    });
  }

  _drawLasers(ctx, lasers) {
    for (const l of lasers) {
      // Heavy steel laser emitter housings
      const drawEmitter = (x, y, lit) => {
        ctx.save();
        ctx.fillStyle = '#1e293b';
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(x, y, 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = lit ? '#ef4444' : '#334155';
        if (lit) {
          }
        ctx.beginPath();
        ctx.arc(x, y, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };

      drawEmitter(l.x1, l.y1, l.active);
      drawEmitter(l.x2, l.y2, l.active && !l.blocked);

      if (!l.active) continue;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      // Wide ambient beam bloom
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.25)';
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.moveTo(l.x1, l.y1);
      ctx.lineTo(l.endX, l.endY);
      ctx.stroke();

      // Core plasma beam
      ctx.strokeStyle = '#f87171';
      ctx.lineWidth = 4 + Math.sin(this.worldTime * 28) * 0.6;
      ctx.stroke();

      ctx.strokeStyle = '#fee2e2';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      if (l.blocked) {
        const fg = ctx.createRadialGradient(l.endX, l.endY, 1, l.endX, l.endY, 16);
        fg.addColorStop(0, '#fef9c3');
        fg.addColorStop(0.4, 'rgba(239, 68, 68, 0.8)');
        fg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(l.endX, l.endY, 16, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  _drawVisionCone(ctx, g, blockers) {
    const rays = 36;
    const halfFov = ((g.def.fovDeg || 55) * Math.PI) / 360;
    const startAng = g.angle - halfFov;
    const endAng = g.angle + halfFov;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(g.x, g.y);
    for (let i = 0; i <= rays; i++) {
      const a = startAng + ((endAng - startAng) * i) / rays;
      const dx = Math.cos(a);
      const dy = Math.sin(a);
      let best = g.def.range;
      for (const r of blockers) {
        const t = rayIntersectRect(g.x, g.y, dx, dy, r);
        if (t !== null && t < best) best = t;
      }
      ctx.lineTo(g.x + dx * best, g.y + dy * best);
    }
    ctx.closePath();

    const grad = ctx.createRadialGradient(g.x, g.y, 12, g.x, g.y, g.def.range);
    if (g.distracted) {
      grad.addColorStop(0, 'rgba(251, 191, 36, 0.42)');
      grad.addColorStop(0.6, 'rgba(245, 158, 11, 0.14)');
      grad.addColorStop(1, 'rgba(245, 158, 11, 0.0)');
    } else {
      grad.addColorStop(0, 'rgba(254, 202, 202, 0.34)');
      grad.addColorStop(0.4, 'rgba(239, 68, 68, 0.22)');
      grad.addColorStop(1, 'rgba(239, 68, 68, 0.0)');
    }
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.strokeStyle = g.distracted ? 'rgba(251, 191, 36, 0.28)' : 'rgba(239, 68, 68, 0.22)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  _drawCollectibles(ctx) {
    const bob = Math.sin(this.worldTime * 3.8) * 2.5;

    // Encrypted data-drive Intel Chips
    this.level.chips.forEach((chip, i) => {
      if (this.chipsCollected[i]) return;
      ctx.save();
      ctx.translate(chip.x, chip.y + bob);

      // Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.42)';
      ctx.fillRect(-8, 6 - bob * 0.5, 16, 6);

      ctx.rotate(Math.sin(this.worldTime * 2) * 0.16);
      // Brushed PCB drive casing
      ctx.fillStyle = '#0e7490';
      roundRectPath(ctx, -10, -7, 20, 14, 3);
      ctx.fill();
      ctx.strokeStyle = '#67e8f9';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Gold connector pins
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(-12, -3, 3, 2);
      ctx.fillRect(-12, 1, 3, 2);

      // Glowing micro-core LED
      ctx.fillStyle = '#cffafe';
      ctx.fillRect(-3, -3, 8, 6);
      ctx.restore();
    });

    // Multi-faceted brilliant-cut Vault Core diamond
    if (!this.hasCore) {
      const c = this.level.core;
      const rot = this.worldTime * 0.9;
      ctx.save();
      ctx.translate(c.x, c.y + bob);
      ctx.rotate(rot);

      // Outer radiant aura
      // 8-sided diamond crown
      const R = 14;
      const rIn = 7;
      const pts = [];
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI * 2) / 8;
        pts.push([Math.cos(a) * R, Math.sin(a) * R]);
      }
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < 8; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.closePath();
      ctx.fillStyle = '#f59e0b';
      ctx.fill();
      // Individual shaded facets
      for (let i = 0; i < 8; i++) {
        const p1 = pts[i];
        const p2 = pts[(i + 1) % 8];
        const a = (i * Math.PI * 2) / 8;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * rIn, Math.sin(a) * rIn);
        ctx.lineTo(p1[0], p1[1]);
        ctx.lineTo(p2[0], p2[1]);
        ctx.closePath();
        ctx.fillStyle = i % 2 === 0 ? 'rgba(254, 243, 199, 0.72)' : 'rgba(180, 83, 9, 0.45)';
        ctx.fill();
      }

      // Bright center table facet
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI * 2) / 8;
        const px = Math.cos(a) * rIn;
        const py = Math.sin(a) * rIn;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = '#fef9c3';
      ctx.fill();

      // Rotating star glint
      ctx.rotate(-rot);
      const glint = 0.55 + Math.sin(this.worldTime * 6) * 0.45;
      ctx.strokeStyle = `rgba(255, 255, 255, ${glint})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-6, -9); ctx.lineTo(-6, -3);
      ctx.moveTo(-9, -6); ctx.lineTo(-3, -6);
      ctx.stroke();

      ctx.restore();
    }
  }

  // Ghost-trail preview: full recorded route faint, future segment animated
  // dashed, park point ringed+labelled so loop 2/3 planning is effortless.
  _drawEchoPath(ctx, rec, frameIndex, index = 0) {
    if (rec.length < 3) return;
    const step = 3;
    const trace = (from, to) => {
      ctx.beginPath();
      for (let i = from; i <= to; i += step) {
        const pt = rec[Math.min(i, rec.length - 1)];
        if (i === from) ctx.moveTo(pt.x, pt.y); else ctx.lineTo(pt.x, pt.y);
      }
      const end = rec[Math.min(to, rec.length - 1)];
      ctx.lineTo(end.x, end.y);
      ctx.stroke();
    };
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    // Whole route, faint underlay
    ctx.globalAlpha = 0.35; ctx.strokeStyle = this.skin.trailColor; ctx.lineWidth = 5;
    ctx.setLineDash([]); trace(0, rec.length - 1);
    // Already-played part, dim
    const now = Math.min(rec.length - 1, Math.max(0, frameIndex));
    ctx.globalAlpha = 0.5; ctx.lineWidth = 2; ctx.setLineDash([2, 6]); trace(0, now);
    // Future part: bright animated dashes flowing toward park point
    if (now < rec.length - 1) {
      ctx.globalAlpha = 0.95; ctx.strokeStyle = this.skin.echoColor; ctx.lineWidth = 2.4;
      ctx.setLineDash([7, 6]); ctx.lineDashOffset = -this.worldTime * 46;
      trace(now, rec.length - 1);
    }
    ctx.setLineDash([]);
    // Park marker where this Echo ends / holds position
    const park = rec[rec.length - 1];
    const pulse = 1 + Math.sin(this.worldTime * 4 + index) * 0.12;
    ctx.globalAlpha = 0.95; ctx.strokeStyle = this.skin.echoColor; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(park.x, park.y, 15 * pulse, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(park.x, park.y, 3, 0, Math.PI * 2);
    ctx.fillStyle = this.skin.echoColor; ctx.fill();
    ctx.font = '700 9px ui-monospace, monospace'; ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(8,12,18,0.85)';
    const label = `E${index + 1} PARK`;
    ctx.fillText(label, park.x + 1, park.y - 19);
    ctx.fillStyle = this.skin.echoColor;
    ctx.fillText(label, park.x, park.y - 20);
    ctx.restore();
  }

  // Studio-grade 3D Metallic Hero Android & Titanium Echo Quad-Copter (60-120 FPS, ZERO shadowBlur!)
  _drawOperative(ctx, x, y, angle, stride, speed, opts) {
    const { isEcho, echoNumber, primary, accent, carryingCore } = opts;
    const moving = speed > 18;
    const legSwing = moving ? Math.sin(stride * 3.1) * 4.5 : 0;
    const bodyBob = moving ? Math.abs(Math.sin(stride * 3.1)) * 2.4 : Math.sin(this.worldTime * 3.2) * 1.1;
    const faceLeft = Math.cos(angle) < -0.1;
    const bankTilt = moving ? clamp(Math.cos(angle) * (speed / 280) * 0.11, -0.12, 0.12) : 0;

    if (isEcho) {
      // ===== SLEEK TITANIUM STEALTH QUAD-COPTER ECHO DRONE =====
      const bob = Math.sin(this.worldTime * 5.2 + (echoNumber || 0) * 1.5) * 3.0;
      const t = this.worldTime;
      const rotorAng = t * 28;
      ctx.save();
      ctx.translate(x, y);

      // Zero-cost pre-baked cyan glow pool & soft ambient shadow
      this._drawGlow(ctx, 'cyan', 0, 2, 26, 0.34);
      ctx.fillStyle = 'rgba(2, 6, 12, 0.42)';
      ctx.beginPath();
      ctx.ellipse(0, 2, 13, 6.2, 0, 0, Math.PI * 2);
      ctx.fill();

      // Holographic scan ring projected onto floor
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(0, 2, 16 + Math.sin(t * 4) * 1.2, 7.6, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Translucent downward scanner beam cone
      ctx.fillStyle = 'rgba(34, 211, 238, 0.08)';
      ctx.beginPath();
      ctx.moveTo(-6, -15 + bob);
      ctx.lineTo(6, -15 + bob);
      ctx.lineTo(15, 2);
      ctx.lineTo(-15, 2);
      ctx.closePath();
      ctx.fill();

      // Hovering drone body with dynamic banking tilt
      ctx.translate(0, -22 + bob);
      ctx.rotate(bankTilt * 1.25);
      if (faceLeft) ctx.scale(-1, 1);

      // Tapered carbon-fiber X-frame rotor arms
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-19, -6); ctx.lineTo(-6, -1);
      ctx.moveTo(19, -6); ctx.lineTo(6, -1);
      ctx.moveTo(-18, 4); ctx.lineTo(-6, 1);
      ctx.moveTo(18, 4); ctx.lineTo(6, 1);
      ctx.stroke();

      // 4 machined motor hubs + spinning translucent prop discs
      [[-19, -6], [19, -6], [-18, 4], [18, 4]].forEach(([rx, ry], idx) => {
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.ellipse(rx, ry, 3.6, 2.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(165, 243, 252, 0.24)';
        ctx.strokeStyle = 'rgba(224, 242, 254, 0.55)';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.ellipse(rx, ry - 2.6, 8.2, 2.6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Fast rotating dual blade streak
        const bx = Math.cos(rotorAng + idx * 1.7) * 7.5;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(rx - bx, ry - 2.6);
        ctx.lineTo(rx + bx, ry - 2.6);
        ctx.stroke();
      });

      // Lower chamfered hull shadow
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.moveTo(-11, 2); ctx.lineTo(-7, 8); ctx.lineTo(7, 8); ctx.lineTo(11, 2);
      ctx.closePath();
      ctx.fill();

      // Brushed-titanium hexagonal drone fuselage
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = 'rgba(103, 232, 249, 0.7)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(-13, -2); ctx.lineTo(-9, -9); ctx.lineTo(9, -9);
      ctx.lineTo(13, -2); ctx.lineTo(9, 4); ctx.lineTo(-9, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Top canopy metallic highlight plate
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.moveTo(-8, -9); ctx.lineTo(8, -9); ctx.lineTo(5, -13); ctx.lineTo(-5, -13);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(248, 250, 252, 0.35)';
      ctx.fillRect(-5, -12, 10, 1.5);

      // Multi-element glass optic eye lens + instant glow sprite
      ctx.fillStyle = '#020617';
      ctx.beginPath();
      ctx.ellipse(2, -2, 6.2, 3.6, 0, 0, Math.PI * 2);
      ctx.fill();
      this._drawGlow(ctx, 'cyan', 3, -2, 10, 0.75);
      ctx.fillStyle = '#22d3ee';
      ctx.beginPath();
      ctx.arc(3, -2, 2.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(3.6, -2.7, 0.9, 0, Math.PI * 2);
      ctx.fill();

      // Micro antenna mast
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.85)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(-4, -13); ctx.lineTo(-4, -18);
      ctx.stroke();
      ctx.fillStyle = '#22d3ee';
      ctx.beginPath();
      ctx.arc(-4, -18.5, 1.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();

      // Sleek minimal floating diamond D1/D2 marker
      if (echoNumber !== null) {
        const by = y - 50 + bob;
        ctx.save();
        ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
        ctx.strokeStyle = primary;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(x, by - 9.5); ctx.lineTo(x + 11, by);
        ctx.lineTo(x, by + 9.5); ctx.lineTo(x - 11, by);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#e0f2fe';
        ctx.font = '700 8.5px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`D${echoNumber}`, x, by + 0.5);
        ctx.restore();
      }
      return;
    }

    // ===== SLEEK TACTICAL BRUSHED-CERAMIC HERO ANDROID (ALWAYS FRONT-FACING!) =====
    ctx.save();
    ctx.translate(x, y);

    // Subtle ground cyan aura + soft contact shadow
    this._drawGlow(ctx, 'cyan', 0, 2, 22, 0.24);
    ctx.fillStyle = 'rgba(2, 6, 12, 0.48)';
    ctx.beginPath();
    ctx.ellipse(0, 2, 13.5, 6.6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Dynamic lean-into-velocity & breathing bob
    ctx.translate(0, -bodyBob);
    ctx.rotate(bankTilt);
    if (faceLeft) ctx.scale(-1, 1);

    // Flowing two-tone energy cloak trailing smoothly behind torso
    const wave = moving ? Math.sin(stride * 3.1) * 4.5 : Math.sin(this.worldTime * 2.6) * 1.4;
    ctx.fillStyle = '#0e7490';
    ctx.beginPath();
    ctx.moveTo(-6, -26);
    ctx.quadraticCurveTo(-14 - wave * 0.6, -13, -17 - wave, -3);
    ctx.lineTo(-4, -5);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(103, 232, 249, 0.4)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Contoured armored boots with knee caps
    const drawBoot = (bx, by) => {
      ctx.fillStyle = '#0f172a';
      roundRectPath(ctx, bx, by, 6.5, 11.5, 2.2);
      ctx.fill();
      ctx.fillStyle = '#475569';
      roundRectPath(ctx, bx + 0.5, by + 0.5, 5.5, 4.2, 1.5);
      ctx.fill();
      ctx.fillStyle = 'rgba(248, 250, 252, 0.25)';
      ctx.fillRect(bx + 1.2, by + 1, 4, 1);
    };
    drawBoot(-7 - legSwing * 0.42, -10);
    drawBoot(0.5 + legSwing * 0.42, -10);

    // Tapered titanium chest armor with subtle rim edge
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-9.5, -26); ctx.lineTo(9.5, -26);
    ctx.lineTo(7.5, -10); ctx.lineTo(-7.5, -10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Ceramic white chest plating overlay
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.moveTo(-7.5, -25); ctx.lineTo(7.5, -25);
    ctx.lineTo(6, -16); ctx.lineTo(-6, -16);
    ctx.closePath();
    ctx.fill();

    // Gold tactical belt & buckle
    ctx.fillStyle = '#d97706';
    ctx.fillRect(-7.6, -13.8, 15.2, 2.6);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(-2.4, -14.2, 4.8, 3.4);

    // Glowing cyan chest core reactor (pre-baked glow sprite!)
    this._drawGlow(ctx, 'cyan', 0, -20.5, 10, 0.72);
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(0, -20.5, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#67e8f9';
    ctx.beginPath();
    ctx.arc(0, -20.5, 1.9, 0, Math.PI * 2);
    ctx.fill();

    // Articulated arms with sculpted teal shoulder pauldrons
    const drawArm = (ax, ay) => {
      ctx.fillStyle = primary;
      roundRectPath(ctx, ax, ay, 5, 10.5, 2);
      ctx.fill();
      ctx.fillStyle = '#0e7490';
      roundRectPath(ctx, ax - 1.2, ay - 2.2, 7.4, 4.8, 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(224, 242, 254, 0.4)';
      ctx.fillRect(ax - 0.2, ay - 1.4, 5.4, 1.2);
    };
    drawArm(-13.8, -24 + legSwing * 0.3);
    drawArm(8.8, -24 - legSwing * 0.3);

    // Carrying glowing 3D prism Vault Core overhead when secured!
    if (carryingCore) {
      const cy = -54 + Math.sin(this.worldTime * 5.2) * 2.2;
      this._drawGlow(ctx, 'gold', 0, cy, 20, 0.85);
      ctx.save();
      ctx.translate(0, cy);
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.moveTo(0, -10.5); ctx.lineTo(-7.5, 0); ctx.lineTo(0, 1.5);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.moveTo(0, -10.5); ctx.lineTo(7.5, 0); ctx.lineTo(0, 1.5);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#b45309';
      ctx.beginPath();
      ctx.moveTo(0, 1.5); ctx.lineTo(7.5, 0); ctx.lineTo(0, 10.5);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#d97706';
      ctx.beginPath();
      ctx.moveTo(0, 1.5); ctx.lineTo(-7.5, 0); ctx.lineTo(0, 10.5);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    }

    // Sleek contoured 3D tactical helmet (no heavy black cartoon outline!)
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(-9, -39); ctx.lineTo(9, -39); ctx.lineTo(7, -44.5); ctx.lineTo(-7, -44.5);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = primary;
    roundRectPath(ctx, -9.5, -40, 19, 14.5, 3.5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.5)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Titanium ear comm-pods
    ctx.fillStyle = '#334155';
    roundRectPath(ctx, -11.5, -36, 2.5, 6.5, 1);
    ctx.fill();
    roundRectPath(ctx, 9, -36, 2.5, 6.5, 1);
    ctx.fill();

    // Recessed glossy dark visor + animated cyan light sweep
    ctx.fillStyle = '#020617';
    roundRectPath(ctx, -7, -35, 14, 6.5, 2.2);
    ctx.fill();

    // Glowing dual optic eyes (instant glow sprites!)
    this._drawGlow(ctx, 'cyan', -2.8, -31.8, 7, 0.8);
    this._drawGlow(ctx, 'cyan', 3.0, -31.8, 7, 0.8);
    ctx.fillStyle = '#67e8f9';
    ctx.fillRect(-4.3, -33.2, 3, 2.6);
    ctx.fillRect(1.5, -33.2, 3, 2.6);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-3.6, -33.0, 1.4, 1.1);
    ctx.fillRect(2.2, -33.0, 1.4, 1.1);

    // Subtle moving specular glint across visor glass
    const sweep = ((this.worldTime * 16) % 18) - 9;
    if (sweep > -6 && sweep < 6) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.fillRect(sweep, -34.6, 2.2, 5.7);
    }

    // Visible EMP Shield / Phase immunity ring so player sees upgrade active!
    if ((this.shieldCharges || 0) > 0 || (this.invulnTimer || 0) > 0) {
      const isInv = (this.invulnTimer || 0) > 0;
      const pulse = 0.55 + Math.sin(this.worldTime * 7) * 0.22;
      ctx.strokeStyle = isInv ? `rgba(103, 232, 249, ${pulse + 0.2})` : `rgba(167, 139, 250, ${pulse})`;
      ctx.fillStyle = isInv ? 'rgba(34, 211, 238, 0.12)' : 'rgba(167, 139, 250, 0.11)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, -22, 22, 27, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  }

  // Sleek Armored Crimson-Obsidian Security Sentinel Drone (60-120 FPS, ZERO shadowBlur!)
  _drawGuard(ctx, g) {
    const bob = Math.sin(this.worldTime * 4.4 + g.wpIndex) * 2.6;
    const faceLeft = Math.cos(g.angle) < -0.1;
    const glowKey = g.distracted ? 'amber' : 'red';
    const armorTop = g.distracted ? '#f59e0b' : '#ef4444';
    const armorDark = g.distracted ? '#78350f' : '#7f1d1d';
    const irisCol = g.distracted ? '#fde047' : '#f87171';

    ctx.save();
    ctx.translate(g.x, g.y);

    // Soft radial threat pool & shadow
    this._drawGlow(ctx, glowKey, 0, 2, 26, 0.3);
    ctx.fillStyle = 'rgba(2, 6, 12, 0.5)';
    ctx.beginPath();
    ctx.ellipse(0, 2, 15, 7.2, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(0, -22 + bob);
    if (faceLeft) ctx.scale(-1, 1);

    // Twin angled stabilizer fins & thruster pods
    [-16, 10].forEach((tx) => {
      ctx.fillStyle = '#1e293b';
      roundRectPath(ctx, tx, -9, 6, 17, 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.32)';
      ctx.lineWidth = 0.9;
      ctx.stroke();
      this._drawGlow(ctx, glowKey, tx + 3, 10, 7, 0.65);
      ctx.fillStyle = irisCol;
      ctx.fillRect(tx + 1.5, 7.5, 3, 2.5);
    });

    // Heavy sloped stealth turret armor cap
    ctx.fillStyle = armorTop;
    ctx.beginPath();
    ctx.moveTo(-12, -10); ctx.lineTo(12, -10); ctx.lineTo(8, -17); ctx.lineTo(-8, -17);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.fillRect(-7, -15.8, 14, 1.5);

    // Contoured obsidian-crimson hull
    ctx.fillStyle = armorDark;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-12.5, -10); ctx.lineTo(12.5, -10);
    ctx.lineTo(10, 10); ctx.lineTo(-10, 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Brushed steel chin vent grille
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-7, 4.5, 14, 3.2);
    ctx.fillStyle = '#475569';
    ctx.fillRect(-5, 5.5, 3, 1.2);
    ctx.fillRect(2, 5.5, 3, 1.2);

    // Recessed optic visor & pulsing laser-red iris
    ctx.fillStyle = '#020617';
    roundRectPath(ctx, -8.5, -5.5, 17, 7, 2);
    ctx.fill();
    const scanX = Math.sin(this.worldTime * 3.6 + g.wpIndex) * 2.5;
    this._drawGlow(ctx, glowKey, scanX + 2, -2, 11, 0.85);
    ctx.fillStyle = irisCol;
    ctx.beginPath();
    ctx.ellipse(scanX + 2, -2, 4.2, 2.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(scanX + 2.6, -2.3, 1, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    if (g.distracted) {
      const qy = g.y - 52 + bob;
      ctx.save();
      this._drawGlow(ctx, 'amber', g.x, qy, 16, 0.5);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(g.x, qy - 10); ctx.lineTo(g.x + 10, qy);
      ctx.lineTo(g.x, qy + 10); ctx.lineTo(g.x - 10, qy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.font = '700 11px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('?', g.x, qy + 0.5);
      ctx.restore();
    }
  }

  // Thick floating Minecraft Dungeons-style stone foundation underneath the vault (front cliff edge)
  _drawIsoSlabFoundation(ctx) {
    const depth = 44;
    const p00 = this._worldToIso(0, 0);
    const p01 = this._worldToIso(0, WORLD_H);
    const p10 = this._worldToIso(WORLD_W, 0);
    const p11 = this._worldToIso(WORLD_W, WORLD_H);

    ctx.save();
    // Ambient drop shadow in the abyss
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.fillRect(p10.x - 10, p10.y + 10, p11.x - p10.x + 20, p01.y - p11.y + depth + 16);

    // Front south cliff face (wx = 0, wy: 0 -> WORLD_H)
    const frontGrad = ctx.createLinearGradient(0, p00.y, 0, p00.y + depth);
    frontGrad.addColorStop(0, '#2a3342');
    frontGrad.addColorStop(1, '#11161f');
    ctx.fillStyle = frontGrad;
    ctx.beginPath();
    ctx.moveTo(p00.x, p00.y);
    ctx.lineTo(p01.x, p01.y);
    ctx.lineTo(p01.x, p01.y + depth);
    ctx.lineTo(p00.x, p00.y + depth);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.09)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Carved stone seam lines across foundation cliff
    ctx.strokeStyle = 'rgba(0,0,0,0.34)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(p00.x, p00.y + depth * 0.45);
    ctx.lineTo(p01.x, p01.y + depth * 0.45);
    ctx.stroke();

    ctx.restore();
  }

  // True 3D extruded vault walls for straight bottom-to-top 3/4 view
  _drawIsoExtrudedWalls(ctx) {
    const walls = this.level.walls.slice().sort((a, b) => (b.x + b.w) - (a.x + a.w));
    const drawBox = (rect, h, topCol, frontCol, sideCol) => {
      const { x, y, w, h: rh } = rect;
      const b00 = this._worldToIso(x, y, 0);          // bottom-left
      const b01 = this._worldToIso(x, y + rh, 0);     // bottom-right
      const b10 = this._worldToIso(x + w, y, 0);      // top-left
      const b11 = this._worldToIso(x + w, y + rh, 0); // top-right
      const t00 = { x: b00.x, y: b00.y - h };
      const t01 = { x: b01.x, y: b01.y - h };
      const t10 = { x: b10.x, y: b10.y - h };
      const t11 = { x: b11.x, y: b11.y - h };

      ctx.save();
      ctx.globalAlpha = 1;

      // Ground drop shadow under wall south face
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.fillRect(b00.x, b00.y, b01.x - b00.x, 7);

      // South front vertical stone face (facing camera!)
      ctx.fillStyle = frontCol;
      ctx.beginPath();
      ctx.moveTo(t00.x, t00.y);
      ctx.lineTo(t01.x, t01.y);
      ctx.lineTo(b01.x, b01.y);
      ctx.lineTo(b00.x, b00.y);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.52)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Horizontal carved stone course line on front face
      ctx.strokeStyle = 'rgba(0,0,0,0.3)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(t00.x, t00.y + h * 0.5);
      ctx.lineTo(t01.x, t01.y + h * 0.5);
      ctx.stroke();

      // Subtle vertical stone mortar blocks
      const span = t01.x - t00.x;
      if (span > 48) {
        ctx.strokeStyle = 'rgba(0,0,0,0.22)';
        const step = 44;
        for (let sx = t00.x + step; sx < t01.x - 10; sx += step) {
          ctx.beginPath();
          ctx.moveTo(sx, t00.y);
          ctx.lineTo(sx, b00.y);
          ctx.stroke();
        }
      }

      // Top cap face (crisp beveled stone)
      ctx.fillStyle = topCol;
      ctx.beginPath();
      ctx.moveTo(t10.x, t10.y);
      ctx.lineTo(t11.x, t11.y);
      ctx.lineTo(t01.x, t01.y);
      ctx.lineTo(t00.x, t00.y);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = sideCol;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Crisp top-edge highlight bevel
      ctx.strokeStyle = 'rgba(255,255,255,0.2)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(t00.x, t00.y + 0.5);
      ctx.lineTo(t01.x, t01.y + 0.5);
      ctx.stroke();

      ctx.restore();
    };

    // 100% solid tall back wall at top of screen (PERIMETER_WALLS[3], wx = WORLD_W - WALL_T)
    drawBox(PERIMETER_WALLS[3], 34, this.biome.wallTop, this.biome.wallFront, this.biome.wallSide);
    // Side walls (left & right)
    drawBox(PERIMETER_WALLS[0], 26, this.biome.wallTop, this.biome.wallFront, this.biome.wallSide);
    drawBox(PERIMETER_WALLS[1], 26, this.biome.wallTop, this.biome.wallFront, this.biome.wallSide);

    // Wall torches mounted cleanly ON THE INNER FACE of the top back wall (never inside stone cap!)
    const torches = [
      { x: WORLD_W - 30, y: 145 },
      { x: WORLD_W - 30, y: 280 },
      { x: WORLD_W - 30, y: 415 },
    ];
    for (let i = 0; i < torches.length; i++) {
      const tr = torches[i];
      const pt = this._worldToIso(tr.x, tr.y, 17);
      const flick = Math.sin(this.worldTime * 11 + i * 2.1) * 1.8;
      ctx.save();
      const glow = ctx.createRadialGradient(pt.x, pt.y - 4, 2, pt.x, pt.y - 4, 66 + flick * 2);
      glow.addColorStop(0, 'rgba(251, 146, 60, 0.36)');
      glow.addColorStop(0.45, 'rgba(245, 158, 11, 0.12)');
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y - 4, 68, 0, Math.PI * 2);
      ctx.fill();

      // Iron wall mount plate + wooden torch shaft
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(pt.x - 3.5, pt.y + 4, 7, 4);
      ctx.fillStyle = '#713f12';
      ctx.fillRect(pt.x - 2, pt.y - 4, 4, 9);
      // Warm glowing flame
      ctx.fillStyle = this.biome.torch;
      ctx.fillRect(pt.x - 3.5, pt.y - 10 + flick * 0.25, 7, 7);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(pt.x - 2, pt.y - 9 + flick * 0.25, 4, 4);
      ctx.restore();
    }

    // 100% solid 3D interior dungeon bulkhead walls
    for (const w of walls) {
      drawBox(w, 26, this.biome.wallTop, this.biome.wallFront, this.biome.wallSide);
    }

    // 100% solid low front rim at bottom of screen (never hides the Hero!)
    drawBox(PERIMETER_WALLS[2], 10, this.biome.wallTop, this.biome.wallFront, this.biome.wallSide);
  }

  // Polished 3D Raised Hydraulic Extraction Lift Pad + 4 Beacon Bollards + Tractor Beam
  _drawIsoExtraction(ctx) {
    const ex = this.level.extract;
    const ready = this.hasCore;
    const pt = this._worldToIso(ex.x, ex.y, 0);
    const rx = ex.r * this.isoX;
    const ry = ex.r * this.isoY;
    const h = 9;

    ctx.save();
    ctx.translate(pt.x, pt.y);

    // Ambient ground glow when extraction is unlocked
    if (ready) {
      const aura = ctx.createRadialGradient(0, 0, 6, 0, 0, rx + 26);
      aura.addColorStop(0, 'rgba(16, 185, 129, 0.36)');
      aura.addColorStop(1, 'rgba(16, 185, 129, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx + 26, ry + 20, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Drop shadow
    ctx.fillStyle = 'rgba(0,0,0,0.48)';
    ctx.beginPath();
    ctx.ellipse(0, 4, rx + 7, ry + 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // 3D cylindrical stepped rim (side thickness)
    const rimGrad = ctx.createLinearGradient(-rx, 0, rx, 0);
    rimGrad.addColorStop(0, '#1e293b');
    rimGrad.addColorStop(0.5, '#475569');
    rimGrad.addColorStop(1, '#0f172a');
    ctx.fillStyle = rimGrad;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx + 5, ry + 4, 0, 0, Math.PI);
    ctx.lineTo(-rx - 5, -h);
    ctx.ellipse(0, -h, rx + 5, ry + 4, 0, Math.PI, 0, true);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Top deck plate
    ctx.fillStyle = ready ? '#065f46' : '#1e293b';
    ctx.strokeStyle = ready ? '#34d399' : '#64748b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, -h, rx + 5, ry + 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Inner recessed hazard steel hatch
    ctx.fillStyle = ready ? '#047857' : '#0f172a';
    ctx.beginPath();
    ctx.ellipse(0, -h, rx - 3, ry - 2.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = ready ? '#6ee7b7' : '#475569';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Hatch split seam
    ctx.beginPath();
    ctx.moveTo(-rx + 5, -h);
    ctx.lineTo(rx - 5, -h);
    ctx.stroke();

    // 4 upright 3D corner beacon bollards with glowing lamps
    const corners = [
      [-rx + 2, -ry + 2], [rx - 2, -ry + 2],
      [-rx + 2, ry - 2], [rx - 2, ry - 2],
    ];
    for (const [bx, by] of corners) {
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1;
      ctx.fillRect(bx - 3, by - h - 12, 6, 12);
      ctx.strokeRect(bx - 3, by - h - 12, 6, 12);
      ctx.fillStyle = ready ? '#34d399' : '#f59e0b';
      if (ready) {
        }
      ctx.beginPath();
      ctx.arc(bx, by - h - 13, 3.2, 0, Math.PI * 2);
      ctx.fill();
      }

    // Rising emerald holographic rings when unlocked!
    if (ready) {
      for (let i = 0; i < 2; i++) {
        const phase = ((this.worldTime * 0.9 + i * 0.5) % 1);
        ctx.strokeStyle = `rgba(52, 211, 153, ${(1 - phase) * 0.72})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(0, -h - phase * 44, rx * (0.95 - phase * 0.2), ry * (0.95 - phase * 0.2), 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Crisp label on deck
    ctx.fillStyle = ready ? '#ecfdf5' : 'rgba(203, 213, 225, 0.8)';
    ctx.font = '700 9px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(ready ? 'EXTRACT ▲' : 'LOCKED', 0, -h);
    ctx.restore();
  }

  // Polished 3D Stepped Pressure Plates that physically depress when held!
  _drawIsoPlates(ctx) {
    for (const pl of this.level.plates) {
      const active = !!this.plateStates[pl.id];
      const pt = this._worldToIso(pl.x, pl.y, 0);
      const rw = 24 * this.isoX;
      const rh = 20 * this.isoY;
      const lift = active ? 3 : 9;
      const accent = active ? '#34d399' : (pl.color || '#22d3ee');

      ctx.save();
      ctx.translate(pt.x, pt.y);

      // Outer steel recessed socket
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.6;
      ctx.fillRect(-rw - 4, -rh - 3, (rw + 4) * 2, (rh + 3) * 2);
      ctx.strokeRect(-rw - 4, -rh - 3, (rw + 4) * 2, (rh + 3) * 2);

      // 3D front vertical bevel of the button pad
      ctx.fillStyle = active ? '#065f46' : '#1e293b';
      ctx.fillRect(-rw, rh - lift, rw * 2, lift);
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.lineWidth = 1;
      ctx.strokeRect(-rw, rh - lift, rw * 2, lift);

      // Top face of button pad
      ctx.fillStyle = active ? '#10b981' : '#334155';
      if (active) {
        }
      ctx.fillRect(-rw, -rh - lift, rw * 2, rh * 2);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.8;
      ctx.strokeRect(-rw, -rh - lift, rw * 2, rh * 2);

      // Inner crisp highlight & letter
      ctx.fillStyle = active ? '#ecfdf5' : '#e2e8f0';
      ctx.font = '700 12px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pl.id, 0, -lift);
      ctx.restore();
    }
  }

  // Polished 3D Extruded Heavy Steel Blast Doors with Energy Lock Strip & Pillars
  _drawIsoDoors(ctx) {
    this.level.doors.forEach((d, i) => {
      const openAmt = this.doorStates[i];
      const ptBL = this._worldToIso(d.x, d.y, 0);
      const ptBR = this._worldToIso(d.x, d.y + d.h, 0);
      const ptTL = this._worldToIso(d.x + d.w, d.y, 0);
      const ptTR = this._worldToIso(d.x + d.w, d.y + d.h, 0);
      const h = 24;
      const horizontal = d.h > d.w;
      const col = d.color || '#22d3ee';

      ctx.save();
      // Floor track groove
      ctx.fillStyle = '#090d13';
      ctx.beginPath();
      ctx.moveTo(ptTL.x, ptTL.y); ctx.lineTo(ptTR.x, ptTR.y);
      ctx.lineTo(ptBR.x, ptBR.y); ctx.lineTo(ptBL.x, ptBL.y);
      ctx.closePath();
      ctx.fill();

      if (openAmt < 0.98) {
        const closed = 1 - openAmt;
        const drawLeaf3D = (x1, y1, x2, y2) => {
          const b0 = this._worldToIso(x1, y1, 0);
          const b1 = this._worldToIso(x1, y2, 0);
          const t0 = { x: b0.x, y: b0.y - h };
          const t1 = { x: b1.x, y: b1.y - h };
          const tBack0 = this._worldToIso(x2, y1, h);
          const tBack1 = this._worldToIso(x2, y2, h);

          // Front armored face
          const lg = ctx.createLinearGradient(0, t0.y, 0, b0.y);
          lg.addColorStop(0, '#475569');
          lg.addColorStop(0.5, '#2b3545');
          lg.addColorStop(1, '#18202c');
          ctx.fillStyle = lg;
          ctx.beginPath();
          ctx.moveTo(t0.x, t0.y); ctx.lineTo(t1.x, t1.y);
          ctx.lineTo(b1.x, b1.y); ctx.lineTo(b0.x, b0.y);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.4;
          ctx.stroke();

          // Glowing energy lock bar across center of door
          ctx.fillStyle = col;
          ctx.fillRect(t0.x + 2, t0.y + h * 0.44, Math.max(0, t1.x - t0.x - 4), 4);
          // Top armored cap
          ctx.fillStyle = '#64748b';
          ctx.beginPath();
          ctx.moveTo(tBack0.x, tBack0.y); ctx.lineTo(tBack1.x, tBack1.y);
          ctx.lineTo(t1.x, t1.y); ctx.lineTo(t0.x, t0.y);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        };

        if (horizontal) {
          const halfSpan = d.h * 0.5 * closed;
          drawLeaf3D(d.x, d.y, d.x + d.w, d.y + halfSpan);
          drawLeaf3D(d.x, d.y + d.h - halfSpan, d.x + d.w, d.y + d.h);
        } else {
          drawLeaf3D(d.x, d.y, d.x + d.w * closed, d.y + d.h);
        }
      }

      // 3D anchor stanchion pillars at both ends
      const drawPillar = (px, py) => {
        ctx.fillStyle = '#1e293b';
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.2;
        ctx.fillRect(px - 4, py - h - 4, 8, h + 4);
        ctx.strokeRect(px - 4, py - h - 4, 8, h + 4);
        ctx.fillStyle = openAmt > 0.7 ? '#34d399' : col;
        ctx.fillRect(px - 2.5, py - h - 7, 5, 3);
      };
      drawPillar(ptBL.x, ptBL.y);
      drawPillar(ptBR.x, ptBR.y);
      ctx.restore();
    });
  }

  // Polished 3D Laser Emitter Pylons & Elevated Plasma Beam
  _drawIsoLasers(ctx, lasers) {
    for (const l of lasers) {
      const p1 = this._worldToIso(l.x1, l.y1, 0);
      const p2 = this._worldToIso(l.x2, l.y2, 0);
      const pe = this._worldToIso(l.endX, l.endY, 0);
      const beamZ = 16;

      const drawPylon = (pt, lit) => {
        ctx.save();
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.beginPath();
        ctx.ellipse(pt.x, pt.y + 2, 9, 4.5, 0, 0, Math.PI * 2);
        ctx.fill();

        // Steel turret body
        ctx.fillStyle = '#1e293b';
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 1.3;
        ctx.fillRect(pt.x - 6, pt.y - 24, 12, 24);
        ctx.strokeRect(pt.x - 6, pt.y - 24, 12, 24);

        // Top armored cap
        ctx.fillStyle = '#475569';
        ctx.fillRect(pt.x - 7, pt.y - 27, 14, 4);

        // Emitter lens core
        ctx.fillStyle = lit ? '#ef4444' : '#334155';
        if (lit) {
          }
        ctx.beginPath();
        ctx.arc(pt.x, pt.y - beamZ, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };

      drawPylon(p1, l.active);
      drawPylon(p2, l.active && !l.blocked);

      if (!l.active) continue;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.28)';
      ctx.lineWidth = 11;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y - beamZ);
      ctx.lineTo(pe.x, pe.y - beamZ);
      ctx.stroke();

      ctx.strokeStyle = '#f87171';
      ctx.lineWidth = 3.8 + Math.sin(this.worldTime * 28) * 0.6;
      ctx.stroke();

      ctx.strokeStyle = '#fef2f2';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      if (l.blocked) {
        const fg = ctx.createRadialGradient(pe.x, pe.y - beamZ, 1, pe.x, pe.y - beamZ, 18);
        fg.addColorStop(0, '#fef9c3');
        fg.addColorStop(0.45, 'rgba(239, 68, 68, 0.85)');
        fg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(pe.x, pe.y - beamZ, 18, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // Polished 3D Stepped Vault Core Pedestal & Floating Rotating Golden Octahedron
  _drawIsoVaultCore(ctx) {
    const c = this.level.core;
    const pt = this._worldToIso(c.x, c.y, 0);
    const bob = Math.sin(this.worldTime * 3.8) * 4;
    const pulse = 0.65 + Math.sin(this.worldTime * 4.5) * 0.35;

    ctx.save();
    ctx.translate(pt.x, pt.y);

    // Golden floor halo
    const aura = ctx.createRadialGradient(0, 0, 4, 0, 0, 38);
    aura.addColorStop(0, `rgba(251, 191, 36, ${this.hasCore ? 0.12 : 0.36 * pulse})`);
    aura.addColorStop(1, 'rgba(245, 158, 11, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.ellipse(0, 0, 38, 28, 0, 0, Math.PI * 2);
    ctx.fill();

    // 3D Stepped marble-and-brass pedestal cylinder
    const pedGrad = ctx.createLinearGradient(-20, 0, 20, 0);
    pedGrad.addColorStop(0, '#1e293b');
    pedGrad.addColorStop(0.5, '#475569');
    pedGrad.addColorStop(1, '#0f172a');
    ctx.fillStyle = pedGrad;
    ctx.beginPath();
    ctx.ellipse(0, 2, 22, 14, 0, 0, Math.PI);
    ctx.lineTo(-22, -12);
    ctx.ellipse(0, -12, 22, 14, 0, Math.PI, 0, true);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Top velvet & brass ring
    ctx.fillStyle = '#1c1917';
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, -12, 21, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 4 Sleek brushed-brass corner stanchions
    [[-19, -4], [19, -4], [-14, -21], [14, -21]].forEach(([sx, sy]) => {
      ctx.fillStyle = '#d97706';
      roundRectPath(ctx, sx - 2, sy - 10, 4, 10, 1);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(sx, sy - 11, 2.2, 0, Math.PI * 2);
      ctx.fill();
    });

    // Floating 3D Glass-Prism Golden Vault Core Diamond!
    if (!this.hasCore) {
      const beam = ctx.createLinearGradient(0, -12, 0, -76);
      beam.addColorStop(0, 'rgba(251, 191, 36, 0.24)');
      beam.addColorStop(1, 'rgba(251, 191, 36, 0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(-18, -12); ctx.lineTo(-10, -76); ctx.lineTo(10, -76); ctx.lineTo(18, -12);
      ctx.closePath();
      ctx.fill();

      // Rotating gyroscopic brass ring
      ctx.strokeStyle = `rgba(254, 240, 138, ${0.55 * pulse})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(0, -36 + bob, 20, 6.5, Math.sin(this.worldTime * 2.1) * 0.28, 0, Math.PI * 2);
      ctx.stroke();

      // Zero-cost pre-baked radial gold bloom
      this._drawGlow(ctx, 'gold', 0, -36 + bob, 30, 0.65 * pulse);

      ctx.save();
      ctx.translate(0, -36 + bob);
      const rotW = 13 + Math.sin(this.worldTime * 2.8) * 1.8;
      // Top-left bright specular facet
      ctx.fillStyle = '#fef9c3';
      ctx.beginPath();
      ctx.moveTo(0, -18); ctx.lineTo(-rotW, -1); ctx.lineTo(-rotW * 0.22, 2);
      ctx.closePath(); ctx.fill();
      // Top-center glass facet
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.moveTo(0, -18); ctx.lineTo(-rotW * 0.22, 2); ctx.lineTo(rotW * 0.35, 1.5);
      ctx.closePath(); ctx.fill();
      // Top-right warm gold facet
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.moveTo(0, -18); ctx.lineTo(rotW * 0.35, 1.5); ctx.lineTo(rotW, -1);
      ctx.closePath(); ctx.fill();
      // Bottom shaded amber facets
      ctx.fillStyle = '#b45309';
      ctx.beginPath();
      ctx.moveTo(rotW, -1); ctx.lineTo(rotW * 0.35, 1.5); ctx.lineTo(0, 18);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#d97706';
      ctx.beginPath();
      ctx.moveTo(-rotW * 0.22, 2); ctx.lineTo(rotW * 0.35, 1.5); ctx.lineTo(0, 18);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.moveTo(-rotW, -1); ctx.lineTo(-rotW * 0.22, 2); ctx.lineTo(0, 18);
      ctx.closePath(); ctx.fill();
      // Crisp specular star glint
      const glint = 0.55 + Math.sin(this.worldTime * 6) * 0.45;
      ctx.fillStyle = `rgba(255,255,255,${glint})`;
      ctx.fillRect(-4, -10, 1.6, 5);
      ctx.fillRect(-5.8, -8.3, 5, 1.6);
      ctx.restore();
    }

    ctx.restore();
  }

  // Sleek Obsidian & Brushed-Titanium Holo Data-Drive (Intel Chip) — ZERO shadowBlur!
  _drawIsoIntelChip(ctx, chip, i) {
    const pt = this._worldToIso(chip.x, chip.y, 0);
    const bob = Math.sin(this.worldTime * 3.8 + i * 1.4) * 3.6;
    const tilt = Math.sin(this.worldTime * 2.2 + i) * 0.14;

    ctx.save();
    ctx.translate(pt.x, pt.y);

    // Soft cyan ground reflection + contact shadow
    this._drawGlow(ctx, 'cyan', 0, 2, 20, 0.35);
    ctx.fillStyle = 'rgba(2, 6, 12, 0.44)';
    ctx.beginPath();
    ctx.ellipse(0, 2, 11.5, 5.4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Floating holographic data-ring underneath the cartridge
    ctx.strokeStyle = 'rgba(103, 232, 249, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(0, -4, 12, 4.5, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.translate(0, -21 + bob);
    ctx.rotate(tilt);

    // Ambient halo behind floating drive
    this._drawGlow(ctx, 'cyan', 0, 0, 18, 0.52);

    // Angled isometric obsidian & titanium chassis (top facet + right side + front face)
    // Top chamfered cap
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.moveTo(-12, -3); ctx.lineTo(-2, -10); ctx.lineTo(12, -4); ctx.lineTo(2, 3);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(103, 232, 249, 0.78)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Left shaded side face
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.moveTo(-12, -3); ctx.lineTo(2, 3); ctx.lineTo(2, 9); ctx.lineTo(-12, 3);
    ctx.closePath();
    ctx.fill();

    // Right brushed-metal side face
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.moveTo(2, 3); ctx.lineTo(12, -4); ctx.lineTo(12, 2); ctx.lineTo(2, 9);
    ctx.closePath();
    ctx.fill();

    // Gold USB/data-bus contact fingers on nose
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(-13.5, -1, 2.5, 1.4);
    ctx.fillRect(-11, 0.6, 2.5, 1.4);
    ctx.fillRect(-8.5, 2.2, 2.5, 1.4);

    // Glowing translucent cyan quantum memory core embedded on top face
    ctx.fillStyle = '#06b6d4';
    ctx.beginPath();
    ctx.moveTo(-5, -3.5); ctx.lineTo(-0.5, -6.8); ctx.lineTo(5.5, -4.1); ctx.lineTo(1, -0.8);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ecfeff';
    ctx.beginPath();
    ctx.arc(0.3, -3.8, 1.6, 0, Math.PI * 2);
    ctx.fill();

    // Orbiting micro data-spark mote
    const ma = this.worldTime * 3.8 + i * 2;
    ctx.fillStyle = '#a5f3fc';
    ctx.beginPath();
    ctx.arc(Math.cos(ma) * 14, Math.sin(ma) * 6 - 3, 1.4, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  // Compact top-left tactical minimap matching straight bottom-to-top view 1:1
  _drawMinimap(ctx, echoActors) {
    if (!this.level) return;
    const isMobile = this.viewW < 720;
    const mw = isMobile ? 62 : 92;
    const mh = Math.round((mw * WORLD_W) / WORLD_H);
    const mx = isMobile ? 10 : 18;
    const my = isMobile ? 52 : 64;
    const sx = mw / WORLD_H;
    const sy = mh / WORLD_W;
    const mapPt = (wx, wy) => ({ x: wy * sx, y: (WORLD_W - wx) * sy });
    ctx.save();
    ctx.translate(mx, my);
    ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 12; ctx.shadowOffsetY = 4;
    roundRectPath(ctx, 0, 0, mw, mh, 12);
    const grad = ctx.createLinearGradient(0, 0, 0, mh);
    grad.addColorStop(0, this.biome.bg[0]); grad.addColorStop(1, this.biome.bg[2]);
    ctx.fillStyle = grad; ctx.globalAlpha = 0.92; ctx.fill();
    ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.strokeStyle = this.biome.accent; ctx.globalAlpha = 0.55; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.globalAlpha = 1;
    roundRectPath(ctx, 0, 0, mw, mh, 12); ctx.clip();
    ctx.strokeStyle = 'rgba(255,255,255,0.05)'; ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo((mw/4)*i, 0); ctx.lineTo((mw/4)*i, mh); ctx.stroke(); }
    for (const g of this.guards) {
      const p = mapPt(g.x, g.y);
      const a = Math.atan2(-Math.cos(g.angle), Math.sin(g.angle));
      ctx.fillStyle = g.alert > 0.05 ? 'rgba(239,68,68,0.4)' : 'rgba(250,204,21,0.28)';
      ctx.beginPath(); ctx.moveTo(p.x, p.y);
      ctx.arc(p.x, p.y, g.def.range * sx, a - 0.54, a + 0.54); ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = this.biome.wallTop;
    for (const w of this.level.walls) {
      const top = mapPt(w.x + w.w, w.y);
      roundRectPath(ctx, top.x, top.y, Math.max(2.5, w.h * sx), Math.max(2.5, w.w * sy), 1.5); ctx.fill();
    }
    this.level.doors.forEach((d, i) => {
      if (this.doorStates[i] > 0.7) return;
      const top = mapPt(d.x + d.w, d.y);
      ctx.fillStyle = d.color || '#22d3ee';
      roundRectPath(ctx, top.x, top.y, Math.max(2.5, d.h * sx), Math.max(2.5, d.w * sy), 1.5); ctx.fill();
    });
    const dot = (wx, wy, r, fill, ring) => {
      const p = mapPt(wx, wy);
      if (ring) { ctx.strokeStyle = ring; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(p.x, p.y, r + 1.6, 0, 7); ctx.stroke(); }
      ctx.fillStyle = fill; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.fill();
    };
    for (const pl of this.level.plates) dot(pl.x, pl.y, 2.6, this.plateStates[pl.id] ? '#4ade80' : pl.color, 'rgba(255,255,255,0.35)');
    dot(this.level.extract.x, this.level.extract.y, 2.2, '#34d399', '#10b981');
    if (!this.hasCore) {
      const p = mapPt(this.level.core.x, this.level.core.y);
      ctx.fillStyle = '#fbbf24'; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(Math.PI/4);
      ctx.fillRect(-2.6, -2.6, 5.2, 5.2); ctx.restore();
    }
    for (const g of this.guards) dot(g.x, g.y, 2.8, '#ef4444', g.alert > 0.05 ? '#fecaca' : null);
    for (const e of echoActors) dot(e.x, e.y, 2.5, this.skin.echoColor || '#22d3ee', 'rgba(255,255,255,0.4)');
    dot(this.player.x, this.player.y, 3.2, '#ffffff', this.skin.agentRing || '#22d3ee');
    ctx.restore();
  }
}
