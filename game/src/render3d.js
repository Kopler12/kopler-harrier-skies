// render3d.js — the tiny low-poly 3D projector: camera, perspective
// projection, painter's-algorithm polygon drawing, sky, sea and clouds.
// Everything is Canvas 2D; no libraries, no WebGL.

import { PALETTE, SUN, CLOUDS, clamp, lerp } from './world.js';

// --- vector helpers (plain objects, no allocation pressure in hot paths) ---

export function dot(a, b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
export function cross(a, b) {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}
export function norm(a) {
  const l = Math.hypot(a.x, a.y, a.z) || 1;
  return { x: a.x / l, y: a.y / l, z: a.z / l };
}
export function sub(a, b) { return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }; }

// Rotation basis for a heading / pitch / roll triple.
// Local axes: +Z nose, +Y up, +X right wing.
// Returns { fwd, right, up } world-space unit vectors.
export function basisFromHPR(heading, pitch, roll) {
  const ch = Math.cos(heading), sh = Math.sin(heading);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const fwd = { x: sh * cp, y: sp, z: ch * cp };
  const r0 = { x: ch, y: 0, z: -sh };
  const u0 = { x: -sh * sp, y: cp, z: -ch * sp };
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const right = {
    x: r0.x * cr - u0.x * sr,
    y: r0.y * cr - u0.y * sr,
    z: r0.z * cr - u0.z * sr,
  };
  const up = {
    x: u0.x * cr + r0.x * sr,
    y: u0.y * cr + r0.y * sr,
    z: u0.z * cr + r0.z * sr,
  };
  return { fwd, right, up };
}

// --- camera ----------------------------------------------------------------

export class Camera {
  constructor(w, h, fovDeg = 62) {
    this.w = w; this.h = h;
    this.f = (h / 2) / Math.tan((fovDeg * Math.PI / 180) / 2);
    this.pos = { x: 0, y: 100, z: -20 };
    this.xc = { x: 1, y: 0, z: 0 };
    this.yc = { x: 0, y: 1, z: 0 };
    this.zc = { x: 0, y: 0, z: 1 };
  }

  resize(w, h) {
    this.w = w; this.h = h;
    this.f = (h / 2) / Math.tan((62 * Math.PI / 180) / 2);
  }

  // Point the camera from pos toward target. zc is the FORWARD axis
  // (camera -> target): points in front of the camera have positive depth.
  lookAt(pos, target) {
    this.pos = pos;
    this.zc = norm(sub(target, pos));
    const worldUp = { x: 0, y: 1, z: 0 };
    let xc = cross(worldUp, this.zc);
    if (Math.hypot(xc.x, xc.y, xc.z) < 0.001) xc = { x: 1, y: 0, z: 0 };
    this.xc = norm(xc);
    this.yc = cross(this.zc, this.xc);
  }

  // Project a world point. Returns null when behind the near plane.
  project(p) {
    const vx = p.x - this.pos.x, vy = p.y - this.pos.y, vz = p.z - this.pos.z;
    const cx = vx * this.xc.x + vy * this.xc.y + vz * this.xc.z;
    const cy = vx * this.yc.x + vy * this.yc.y + vz * this.yc.z;
    const cz = vx * this.zc.x + vy * this.zc.y + vz * this.zc.z;
    if (cz < 1.5) return null;
    const s = this.f / cz;
    return { x: this.w / 2 + cx * s, y: this.h / 2 - cy * s, d: cz, s };
  }

  depth(p) {
    const vx = p.x - this.pos.x, vy = p.y - this.pos.y, vz = p.z - this.pos.z;
    return vx * this.zc.x + vy * this.zc.y + vz * this.zc.z;
  }
}

// --- colour ----------------------------------------------------------------

export function shade(rgb, f) {
  const r = clamp(Math.round(rgb[0] * f), 0, 255);
  const g = clamp(Math.round(rgb[1] * f), 0, 255);
  const b = clamp(Math.round(rgb[2] * f), 0, 255);
  return `rgb(${r},${g},${b})`;
}

// Mix two [r,g,b] colours.
export function mix(a, b, t) {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

export function hexRgb(hex) {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

// --- 2D helpers ------------------------------------------------------------

export function poly(ctx, pts, fill) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fill();
}

export function circle(ctx, x, y, r, fill) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

// --- sky, sun, sea, clouds -------------------------------------------------

export function drawSky(ctx, cam, w, h, time) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, PALETTE.skyTop);
  g.addColorStop(0.45, PALETTE.skyMid);
  g.addColorStop(0.72, PALETTE.skyLow);
  g.addColorStop(1, PALETTE.skyHorizon);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // Sun: project a far point in the sun direction.
  const sp = {
    x: cam.pos.x + SUN.dir.x * 4000,
    y: cam.pos.y + SUN.dir.y * 4000,
    z: cam.pos.z + SUN.dir.z * 4000,
  };
  const s = cam.project(sp);
  if (s) {
    const glow = ctx.createRadialGradient(s.x, s.y, 4, s.x, s.y, 190);
    glow.addColorStop(0, 'rgba(255, 214, 130, 0.85)');
    glow.addColorStop(0.35, 'rgba(255, 170, 90, 0.35)');
    glow.addColorStop(1, 'rgba(255, 150, 70, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(s.x - 200, s.y - 200, 400, 400);
    circle(ctx, s.x, s.y, 34, PALETTE.sunCore);
    circle(ctx, s.x, s.y, 30, 'rgba(255, 236, 170, 0.9)');
  }
}

// Screen Y of the sea horizon; used to fill the sea below it.
export function horizonY(cam) {
  const fwdH = norm({ x: cam.zc.x, y: 0, z: cam.zc.z });
  const p = {
    x: cam.pos.x + fwdH.x * 6000,
    y: 0,
    z: cam.pos.z + fwdH.z * 6000,
  };
  const s = cam.project(p);
  return s ? s.y : cam.h * 0.55;
}

export function drawSea(ctx, cam, w, h, time) {
  const hy = horizonY(cam);
  if (hy >= h) return;
  const top = Math.max(0, hy);
  const g = ctx.createLinearGradient(0, top, 0, h);
  g.addColorStop(0, PALETTE.seaGlint);
  g.addColorStop(0.18, PALETTE.seaShallow);
  g.addColorStop(1, PALETTE.seaDeep);
  ctx.fillStyle = g;
  ctx.fillRect(0, top, w, h - top);
  // Sun glitter: a shimmering band under the sun.
  const sp = {
    x: cam.pos.x + SUN.dir.x * 4000,
    y: cam.pos.y + SUN.dir.y * 4000,
    z: cam.pos.z + SUN.dir.z * 4000,
  };
  const s = cam.project(sp);
  if (s && s.y > top - 40 && s.y < h) {
    ctx.save();
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = '#ffd98a';
    const wob = Math.sin(time * 0.7) * 12;
    ctx.beginPath();
    ctx.moveTo(s.x - 60 + wob, top);
    ctx.lineTo(s.x + 60 - wob, top);
    ctx.lineTo(s.x + 26, h);
    ctx.lineTo(s.x - 26, h);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

// Soft billboard clouds, drawn far-to-near.
export function drawClouds(ctx, cam, time) {
  const items = [];
  for (const c of CLOUDS) {
    const drift = Math.sin(time * 0.02 + c.x) * 6;
    const p = cam.project({ x: c.x + drift, y: c.y, z: c.z });
    if (!p) continue;
    items.push({ p, c });
  }
  items.sort((a, b) => b.p.d - a.p.d);
  for (const { p, c } of items) {
    const r = c.s * p.s * 0.9;
    if (r < 2) continue;
    ctx.save();
    ctx.globalAlpha = 0.82;
    ctx.fillStyle = PALETTE.cloud;
    const puffs = [
      [0, 0, 1.0], [-0.55, 0.12, 0.62], [0.55, 0.1, 0.66],
      [-0.28, -0.22, 0.55],
    ];
    for (const [ox, oy, k] of puffs) {
      ctx.beginPath();
      ctx.ellipse(p.x + ox * r, p.y + oy * r, r * k, r * k * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
