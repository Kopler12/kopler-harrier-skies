// plane.js — the "Kestrel K-7", an original single-prop bush plane.
// Low-poly polygon model: every face is a flat-shaded polygon in the
// plane's local space (nose +Z, up +Y, right wing +X), transformed by the
// heading/pitch/roll basis and projected by the camera each frame.

import { basisFromHPR, dot, norm, shade, poly, circle } from './render3d.js';
import { SUN } from './world.js';

const CREAM = [242, 230, 201];
const TEAL = [46, 127, 134];
const TEAL_DARK = [30, 92, 98];
const ORANGE = [255, 122, 60];
const CANOPY = [39, 75, 99];
const DARK = [43, 43, 51];
const STRUT = [90, 88, 80];

// Local-space vertices.
const V = {
  nose: [0, 0.05, 2.9],
  // front ring (z = 1.6)
  fT: [0, 0.55, 1.6], fRT: [0.42, 0.25, 1.6], fRB: [0.42, -0.25, 1.6],
  fB: [0, -0.45, 1.6], fLB: [-0.42, -0.25, 1.6], fLT: [-0.42, 0.25, 1.6],
  // mid ring (z = -0.6)
  mT: [0, 0.5, -0.6], mRT: [0.38, 0.22, -0.6], mRB: [0.38, -0.22, -0.6],
  mB: [0, -0.4, -0.6], mLB: [-0.38, -0.22, -0.6], mLT: [-0.38, 0.22, -0.6],
  // tail ring (z = -2.5)
  tT: [0, 0.3, -2.5], tRT: [0.18, 0.12, -2.5], tRB: [0.18, -0.12, -2.5],
  tB: [0, -0.25, -2.5], tLB: [-0.18, -0.12, -2.5], tLT: [-0.18, 0.12, -2.5],
  // wings (low wing, slight dihedral)
  wRRootLE: [0.35, -0.22, 0.75], wRRootTE: [0.35, -0.22, -0.55],
  wRTipLE: [3.7, -0.05, 0.35], wRTipTE: [3.7, -0.05, -0.75],
  wLRootLE: [-0.35, -0.22, 0.75], wLRootTE: [-0.35, -0.22, -0.55],
  wLTipLE: [-3.7, -0.05, 0.35], wLTipTE: [-3.7, -0.05, -0.75],
  // tailplane + fin
  sRLE: [0.15, 0.12, -2.15], sRTE: [0.15, 0.12, -2.85],
  sRTipLE: [1.05, 0.18, -2.3], sRTipTE: [1.05, 0.18, -2.8],
  sLLE: [-0.15, 0.12, -2.15], sLTE: [-0.15, 0.12, -2.85],
  sLTipLE: [-1.05, 0.18, -2.3], sLTipTE: [-1.05, 0.18, -2.8],
  finBase: [0, 0.25, -2.1], finTop: [0, 1.15, -2.75], finAft: [0, 0.25, -2.95],
  // canopy
  canF: [0, 0.62, 0.9], canR: [0, 0.58, -0.35],
  canFR: [0.3, 0.45, 0.9], canFL: [-0.3, 0.45, 0.9],
  canRR: [0.28, 0.42, -0.35], canRL: [-0.28, 0.42, -0.35],
  // gear
  gearR: [0.55, -0.5, 0.9], gearL: [-0.55, -0.5, 0.9],
  wheelR: [0.62, -0.78, 0.9], wheelL: [-0.62, -0.78, 0.9],
  wheelTail: [0, -0.42, -2.3],
};

// Faces: [vertex keys..., colour]. Quads and triangles.
const FACES = [
  // nose cone
  [['nose', 'fT', 'fRT'], CREAM], [['nose', 'fRT', 'fRB'], CREAM],
  [['nose', 'fRB', 'fB'], TEAL_DARK], [['nose', 'fB', 'fLB'], TEAL_DARK],
  [['nose', 'fLB', 'fLT'], CREAM], [['nose', 'fLT', 'fT'], CREAM],
  // fuselage sides, front -> mid
  [['fT', 'mT', 'mRT', 'fRT'], CREAM],
  [['fRT', 'mRT', 'mRB', 'fRB'], CREAM],
  [['fRB', 'mRB', 'mB', 'fB'], TEAL_DARK],
  [['fB', 'mB', 'mLB', 'fLB'], TEAL_DARK],
  [['fLB', 'mLB', 'mLT', 'fLT'], CREAM],
  [['fLT', 'mLT', 'mT', 'fT'], CREAM],
  // fuselage sides, mid -> tail
  [['mT', 'tT', 'tRT', 'mRT'], ORANGE],
  [['mRT', 'tRT', 'tRB', 'mRB'], CREAM],
  [['mRB', 'tRB', 'tB', 'mB'], TEAL_DARK],
  [['mB', 'tB', 'tLB', 'mLB'], TEAL_DARK],
  [['mLB', 'tLB', 'tLT', 'mLT'], CREAM],
  [['mLT', 'tLT', 'tT', 'mT'], ORANGE],
  // tail cap
  [['tT', 'tRT', 'tRB', 'tB', 'tLB', 'tLT'], DARK],
  // wings (top surface)
  [['wRRootLE', 'wRTipLE', 'wRTipTE', 'wRRootTE'], TEAL],
  [['wLRootLE', 'wLTipLE', 'wLTipTE', 'wLRootTE'], TEAL],
  // tailplane
  [['sRLE', 'sRTipLE', 'sRTipTE', 'sRTE'], ORANGE],
  [['sLLE', 'sLTE', 'sLTipTE', 'sLTipLE'], ORANGE],
  // fin
  [['finBase', 'finTop', 'finAft'], ORANGE],
  // canopy
  [['canF', 'canFR', 'canRR', 'canR'], CANOPY],
  [['canF', 'canR', 'canRL', 'canFL'], CANOPY],
  [['canFR', 'canFL', 'canRL', 'canRR'], CANOPY],
];

function localToWorld(v, pos, b) {
  return {
    x: pos.x + b.right.x * v[0] + b.up.x * v[1] + b.fwd.x * v[2],
    y: pos.y + b.right.y * v[0] + b.up.y * v[1] + b.fwd.y * v[2],
    z: pos.z + b.right.z * v[0] + b.up.z * v[1] + b.fwd.z * v[2],
  };
}

function faceNormal(ws) {
  const e1 = { x: ws[1].x - ws[0].x, y: ws[1].y - ws[0].y, z: ws[1].z - ws[0].z };
  const e2 = { x: ws[2].x - ws[0].x, y: ws[2].y - ws[0].y, z: ws[2].z - ws[0].z };
  const nx = e1.y * e2.z - e1.z * e2.y;
  const ny = e1.z * e2.x - e1.x * e2.z;
  const nz = e1.x * e2.y - e1.y * e2.x;
  return norm({ x: nx, y: ny, z: nz });
}

// Draw the Kestrel K-7 at `plane` state (pos, heading, pitch, roll).
// propAngle drives the spinning propeller.
export function drawPlane(ctx, cam, plane, propAngle, time) {
  const b = basisFromHPR(plane.heading, plane.pitch, plane.roll);
  const pos = plane.pos;
  const items = [];
  for (const [keys, color] of FACES) {
    const ws = keys.map((k) => localToWorld(V[k], pos, b));
    const ps = ws.map((w) => cam.project(w));
    if (ps.some((p) => p === null)) continue;
    const depth = ps.reduce((s, p) => s + p.d, 0) / ps.length;
    const n = faceNormal(ws);
    const sunDot = Math.abs(dot(n, SUN.dir));
    const f = 0.62 + sunDot * 0.55;
    items.push({ ps, fill: shade(color, f), depth });
  }
  items.sort((a, z) => z.depth - a.depth);
  for (const it of items) poly(ctx, it.ps, it.fill);

  // Propeller: translucent disc + two spinning blades.
  const hub = localToWorld([0, 0.05, 3.0], pos, b);
  const hp = cam.project(hub);
  if (hp) {
    const bladeDir = (a) => ({
      x: b.right.x * Math.cos(a) + b.up.x * Math.sin(a),
      y: b.right.y * Math.cos(a) + b.up.y * Math.sin(a),
      z: b.right.z * Math.cos(a) + b.up.z * Math.sin(a),
    });
    ctx.save();
    ctx.globalAlpha = 0.16;
    circle(ctx, hp.x, hp.y, 1.15 * hp.s, '#dfe8ee');
    ctx.restore();
    for (const off of [0, Math.PI]) {
      const a = propAngle + off;
      const d = bladeDir(a);
      const tip = { x: hub.x + d.x * 1.12, y: hub.y + d.y * 1.12, z: hub.z + d.z * 1.12 };
      const tip2 = { x: hub.x - d.x * 1.12, y: hub.y - d.y * 1.12, z: hub.z - d.z * 1.12 };
      const p1 = cam.project(tip), p2 = cam.project(tip2);
      if (p1 && p2) {
        ctx.strokeStyle = '#2b2b33';
        ctx.lineWidth = Math.max(1.5, 0.07 * hp.s); // blade ~7 cm wide on screen
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
      }
    }
    circle(ctx, hp.x, hp.y, Math.max(2, 0.09 * hp.s), '#ff7a3c');
  }

  // Landing gear struts + wheels.
  const gear = [
    [V.gearR, V.wheelR], [V.gearL, V.wheelL],
  ];
  for (const [a, c] of gear) {
    const pa = cam.project(localToWorld(a, pos, b));
    const pc = cam.project(localToWorld(c, pos, b));
    if (pa && pc) {
      ctx.strokeStyle = '#5a584e';
      ctx.lineWidth = Math.max(1, 0.06 * pa.s); // strut ~6 cm wide on screen
      ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pc.x, pc.y); ctx.stroke();
      circle(ctx, pc.x, pc.y, Math.max(2, 0.16 * pc.s), '#1c1c22');
    }
  }
}
