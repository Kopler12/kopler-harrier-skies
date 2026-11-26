// main.js — boot, game loop and state machine for Harrier Skies.
// The plane flies itself (autopilot) until the player takes the stick, so
// the game always shows action — on the menu, in attract mode and in shots.

import { WORLD, ISLANDS, RINGS, PALETTE, SUN, clamp, lerp, angleDiff, headingOf } from './world.js';
import { buildTerrainMesh, heightAt } from './terrain.js';
import { Camera, drawSky, drawSea, drawClouds, shade, mix, hexRgb, poly, basisFromHPR } from './render3d.js';
import { drawPlane } from './plane.js';
import { makePlane, stepPhysics, resetPlane } from './physics.js';
import { makeInput, readControls, decayStick } from './input.js';
import { makeAudio } from './audio.js';
import { makeMissions, startMission, stepMissions, currentTarget, missionById } from './missions.js';
import { drawHUD, drawMenu, drawPaused, drawDebrief } from './hud.js';
import { applyShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

let W = 1280, H = 720;
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  canvas.style.width = W + 'px';
  canvas.style.height = H + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  cam.resize(W, H);
}
window.addEventListener('resize', resize);

// --- game state ---------------------------------------------------------------

const cam = new Camera(1280, 720);
const mesh = buildTerrainMesh();
const hazeRgb = hexRgb(PALETTE.skyHorizon);

const G = {
  plane: makePlane(),
  m: makeMissions(),
  cam,
  cameraMode: 'chase',
  mode: 'menu',           // menu | flying | paused | debrief
  autopilot: true,
  time: 0,
  frames: 0,
  shotMode: false,
  shotHold: null,
  shotSettle: 0,
  shotElapsed: 0,
  camPos: { x: -30, y: 30, z: -60 },
  muted: false,
  noInputT: 0,
};

const input = makeInput(canvas);
const audio = makeAudio();
input.onFirstGesture = () => audio.unlock();
input.onAnyInput = () => {
  if (G.mode === 'menu') {
    G.mode = 'flying';
    G.autopilot = false;
    startMission(G.m, G.m.id);
    resetPlane(G.plane);
  }
  G.noInputT = 0;
};

startMission(G.m, 1);
G.plane.throttle = 0.65;
G.plane.speed = 50;
G.plane.pos = { x: -200, y: 140, z: 120 };
G.plane.onGround = false;

// Exposed for headless verification and the capture script.
window.__game = G;
window.__shotReady = false;

// --- autopilot ------------------------------------------------------------------

function autopilotControls(dt) {
  const p = G.plane;
  const t = currentTarget(G.m);
  const wantH = headingOf(t.x - p.pos.x, t.z - p.pos.z);
  const dh = angleDiff(wantH, p.heading);
  const roll = clamp(dh * 1.4, -0.9, 0.9);
  const altErr = (t.y || 100) - p.pos.y;
  const ground = heightAt(p.pos.x, p.pos.z);
  let pitch = clamp(altErr * 0.012, -0.3, 0.3);
  if (p.pos.y - ground < 30) pitch = Math.max(pitch, 0.25); // terrain escape
  if (p.speed < 34) pitch = Math.max(pitch, -0.05);
  const throttleTarget = 0.68;
  const throttleDelta = clamp((throttleTarget - p.throttle) * 2.2, -0.6, 0.6);
  return { pitch, roll, throttleDelta, airbrake: false };
}

// --- one-shot keys -----------------------------------------------------------------

function handlePressed() {
  const pr = input.pressed;
  if (pr.has('KeyC')) {
    G.cameraMode = G.cameraMode === 'chase' ? 'cockpit' : 'chase';
  }
  if (pr.has('KeyM')) {
    G.muted = !G.muted;
    audio.setMuted(G.muted);
  }
  if (pr.has('KeyP') && (G.mode === 'flying' || G.mode === 'paused')) {
    G.mode = G.mode === 'paused' ? 'flying' : 'paused';
  }
  if (pr.has('Digit1') || pr.has('Digit2') || pr.has('Digit3')) {
    const id = pr.has('Digit1') ? 1 : pr.has('Digit2') ? 2 : 3;
    if (G.mode === 'menu') {
      startMission(G.m, id);
    } else {
      startMission(G.m, id);
      resetPlane(G.plane);
      G.mode = 'flying';
      G.autopilot = false;
    }
  }
  if (pr.has('KeyR')) {
    resetPlane(G.plane);
    startMission(G.m, G.m.id);
    G.mode = 'flying';
    G.autopilot = false;
  }
  if (pr.has('Enter') && G.mode === 'menu') {
    G.mode = 'flying';
    G.autopilot = false;
    startMission(G.m, G.m.id);
    resetPlane(G.plane);
  }
  pr.clear();
}

// --- update -------------------------------------------------------------------------

function update(dt) {
  handlePressed();
  const p = G.plane;

  if (G.mode === 'paused') return;

  // Attract mode: autopilot flies until the player does anything.
  if (G.mode === 'menu') {
    G.noInputT += dt;
    if (G.noInputT > 25) { // loop the tour: reset to a fresh circuit
      G.noInputT = 0;
      resetPlane(G.plane);
      G.plane.throttle = 0.65;
      G.plane.speed = 50;
      G.plane.pos = { x: -200, y: 140, z: 120 };
      G.plane.onGround = false;
      startMission(G.m, 1);
    }
  }

  let controls;
  if (G.shotMode && G.shotHold) {
    const h = G.shotHold;
    controls = { pitch: h.pitch, roll: h.roll, throttleDelta: clamp((h.throttle - p.throttle) * 3, -0.8, 0.8), airbrake: false };
  } else if (G.autopilot || G.mode === 'menu') {
    controls = autopilotControls(dt);
  } else {
    controls = readControls(input, dt);
    decayStick(input, dt);
  }

  const ev = stepPhysics(p, controls, dt, G.time);
  stepMissions(G.m, p, ev, audio, dt);
  audio.update(p.throttle, p.speed, p.onGround, dt);

  if (ev.crashed && G.mode === 'flying') {
    G.mode = 'debrief';
    G.autopilot = false;
  }
  if (G.m.complete && G.mode === 'flying' && !ev.crashed) {
    // Mission finished cleanly — stay flying, show the debrief on demand.
    // (Debrief shows on crash; a completed Ring Run keeps the plane flying
    // so the player can keep exploring, with the score banked.)
  }

  // Camera follows.
  const b = basisFromHPR(p.heading, p.pitch, p.roll);
  if (G.cameraMode === 'cockpit') {
    G.camPos = {
      x: p.pos.x + b.fwd.x * 1.05 + b.up.x * 0.62,
      y: p.pos.y + b.fwd.y * 1.05 + b.up.y * 0.62,
      z: p.pos.z + b.fwd.z * 1.05 + b.up.z * 0.62,
    };
    cam.lookAt(G.camPos, {
      x: p.pos.x + b.fwd.x * 60 - b.up.x * 2,
      y: p.pos.y + b.fwd.y * 60 - b.up.y * 2,
      z: p.pos.z + b.fwd.z * 60 - b.up.z * 2,
    });
  } else {
    const want = {
      x: p.pos.x - b.fwd.x * 9.5 + b.up.x * 2.8,
      y: p.pos.y - b.fwd.y * 9.5 + b.up.y * 2.8,
      z: p.pos.z - b.fwd.z * 9.5 + b.up.z * 2.8,
    };
    const k = 1 - Math.exp(-dt * 7);
    G.camPos.x = lerp(G.camPos.x, want.x, k);
    G.camPos.y = lerp(G.camPos.y, want.y, k);
    G.camPos.z = lerp(G.camPos.z, want.z, k);
    if (G.camPos.y < heightAt(G.camPos.x, G.camPos.z) + 2) {
      G.camPos.y = heightAt(G.camPos.x, G.camPos.z) + 2;
    }
    cam.lookAt(G.camPos, {
      x: p.pos.x + b.fwd.x * 8 + b.up.x * 0.6,
      y: p.pos.y + b.fwd.y * 8 + b.up.y * 0.6,
      z: p.pos.z + b.fwd.z * 8 + b.up.z * 0.6,
    });
  }

  // Shot settle timer.
  if (G.shotMode && !window.__shotReady) {
    G.shotElapsed += dt;
    if (G.shotElapsed >= G.shotSettle) window.__shotReady = true;
  }
}

// --- render ---------------------------------------------------------------------------

function drawTerrain() {
  const verts = mesh.verts;
  const proj = new Array(verts.length);
  for (let i = 0; i < verts.length; i++) proj[i] = cam.project(verts[i]);
  const items = [];
  for (const tri of mesh.tris) {
    const pa = proj[tri.a], pb = proj[tri.b], pc = proj[tri.c];
    if (!pa || !pb || !pc) continue;
    const depth = (pa.d + pb.d + pc.d) / 3;
    if (depth > 1400) continue;
    const minX = Math.min(pa.x, pb.x, pc.x), maxX = Math.max(pa.x, pb.x, pc.x);
    const minY = Math.min(pa.y, pb.y, pc.y), maxY = Math.max(pa.y, pb.y, pc.y);
    if (maxX < -40 || minX > W + 40 || maxY < -40 || minY > H + 40) continue;
    items.push({ tri, pa, pb, pc, depth });
  }
  items.sort((a, b) => b.depth - a.depth);
  for (const it of items) {
    const hazeF = clamp((it.depth - 500) / 1600, 0, 0.55);
    ctx.fillStyle = hazeF < 0.02 ? it.tri.fill0 : shade(mix(it.tri.color, hazeRgb, hazeF), it.tri.shadeF);
    ctx.beginPath();
    ctx.moveTo(it.pa.x, it.pa.y);
    ctx.lineTo(it.pb.x, it.pb.y);
    ctx.lineTo(it.pc.x, it.pc.y);
    ctx.closePath();
    ctx.fill();
  }
}

function drawRunways() {
  for (const isl of ISLANDS) {
    const rw = isl.runway;
    const sh = Math.sin(rw.heading), ch = Math.cos(rw.heading);
    const halfL = rw.length / 2, halfW = rw.width / 2;
    const corners = [
      { x: rw.x + sh * halfL + ch * halfW, y: rw.elevation + 0.35, z: rw.z + ch * halfL - sh * halfW },
      { x: rw.x + sh * halfL - ch * halfW, y: rw.elevation + 0.35, z: rw.z + ch * halfL + sh * halfW },
      { x: rw.x - sh * halfL - ch * halfW, y: rw.elevation + 0.35, z: rw.z - ch * halfL + sh * halfW },
      { x: rw.x - sh * halfL + ch * halfW, y: rw.elevation + 0.35, z: rw.z - ch * halfL - sh * halfW },
    ];
    const ps = corners.map((c) => cam.project(c));
    if (ps.some((p) => p === null)) continue;
    poly(ctx, ps, PALETTE.runway);
    // centreline dashes
    ctx.strokeStyle = PALETTE.runwayLine;
    ctx.lineWidth = Math.max(1, 2.5);
    for (let i = -3; i <= 3; i++) {
      const t0 = i / 4 - 0.06, t1 = i / 4 + 0.06;
      const a = { x: rw.x + sh * halfL * t0, y: rw.elevation + 0.45, z: rw.z + ch * halfL * t0 };
      const b = { x: rw.x + sh * halfL * t1, y: rw.elevation + 0.45, z: rw.z + ch * halfL * t1 };
      const pa = cam.project(a), pb = cam.project(b);
      if (!pa || !pb) continue;
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.stroke();
    }
  }
}

function drawRings() {
  if (G.m.id === 2) return; // courier hides the rings
  const p = G.plane;
  for (let i = 0; i < RINGS.length; i++) {
    const r = RINGS[i];
    const c = cam.project(r);
    if (!c) continue;
    const passed = G.m.id === 1 ? i < G.m.ringIndex : false;
    const isNext = G.m.id === 1 && i === G.m.ringIndex;
    const rx = WORLD.ringRadius * c.s;
    const ry = rx * 0.92;
    if (rx < 1.5) continue;
    const pulse = isNext ? 1 + Math.sin(G.time * 5) * 0.12 : 1;
    const col = passed ? '#7ee081' : isNext ? PALETTE.ring : 'rgba(255,255,255,0.75)';
    ctx.save();
    ctx.globalAlpha = passed ? 0.45 : 0.95;
    ctx.strokeStyle = PALETTE.ringGlow;
    ctx.lineWidth = Math.max(2, rx * 0.16 * pulse);
    ctx.globalAlpha *= 0.4;
    ctx.beginPath(); ctx.ellipse(c.x, c.y, rx * pulse, ry * pulse, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = passed ? 0.45 : 0.95;
    ctx.strokeStyle = col;
    ctx.lineWidth = Math.max(1.5, rx * 0.07 * pulse);
    ctx.beginPath(); ctx.ellipse(c.x, c.y, rx * pulse, ry * pulse, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    if (isNext) {
      ctx.fillStyle = PALETTE.ring;
      ctx.font = '700 15px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(i + 1), c.x, c.y - ry - 10);
    }
  }
}

function render() {
  drawSky(ctx, cam, W, H, G.time);
  drawSea(ctx, cam, W, H, G.time);
  drawTerrain();
  drawRunways();
  drawClouds(ctx, cam, G.time);
  drawRings();
  // In cockpit view the nose and the spinning prop still show ahead of the
  // panel; faces behind the camera are skipped by the projector.
  drawPlane(ctx, cam, G.plane, G.plane.propAngle, G.time);
  drawHUD(ctx, W, H, G);
  if (G.mode === 'menu') drawMenu(ctx, W, H, G.m, G.time);
  if (G.mode === 'paused') drawPaused(ctx, W, H);
  if (G.mode === 'debrief') drawDebrief(ctx, W, H, G.m, G.plane);
}

// --- loop --------------------------------------------------------------------------------

let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 1000, 0.001, 0.05);
  last = now;
  G.time += dt;
  G.frames++;
  update(dt);
  render();
  requestAnimationFrame(frame);
}

// --- shot presets ---------------------------------------------------------------------------

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
resize();
if (shotName) {
  const { settle } = applyShot(shotName, G);
  G.shotSettle = settle;
  // Snap the chase camera straight onto the plane so the first frames are
  // already framed (at low headless frame rates the lerp would lag).
  const b0 = basisFromHPR(G.plane.heading, G.plane.pitch, G.plane.roll);
  G.camPos = {
    x: G.plane.pos.x - b0.fwd.x * 9.5 + b0.up.x * 2.8,
    y: G.plane.pos.y - b0.fwd.y * 9.5 + b0.up.y * 2.8,
    z: G.plane.pos.z - b0.fwd.z * 9.5 + b0.up.z * 2.8,
  };
}
requestAnimationFrame(frame);
