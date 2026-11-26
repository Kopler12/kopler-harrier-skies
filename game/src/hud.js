// hud.js — everything drawn on top of the 3D scene: flight instruments,
// compass tape, artificial horizon, fuel and throttle, minimap, messages,
// mission banner, title menu, pause and debrief screens, plus the cockpit
// dashboard overlay.

import { WORLD, ISLANDS, RINGS, PALETTE, clamp, lerp } from './world.js';
import { heightAt } from './terrain.js';
import { missionById, currentTarget, fmtTime, fmtSpeed, fmtAlt, debriefLines } from './missions.js';

const INK = '#f5f2e8';
const DIM = 'rgba(245,242,232,0.65)';
const PANEL = 'rgba(12,16,32,0.55)';
const AMBER = '#ffd23e';
const RED = '#ff5a4e';
const TEAL = '#5fd4c8';

function panel(ctx, x, y, w, h, r = 10) {
  ctx.fillStyle = PANEL;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
  ctx.strokeStyle = 'rgba(245,242,232,0.18)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

let lastFont = '';
function text(ctx, s, x, y, size, color = INK, align = 'left', weight = 600) {
  const font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
  if (font !== lastFont) { ctx.font = font; lastFont = font; }
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(s, x, y);
}

// --- compass tape ----------------------------------------------------------

function drawCompass(ctx, w, heading) {
  const cx = w / 2, y = 30;
  const deg = ((heading * 180 / Math.PI) % 360 + 360) % 360;
  ctx.save();
  ctx.beginPath();
  ctx.rect(cx - 190, 8, 380, 44);
  ctx.clip();
  ctx.fillStyle = PANEL;
  ctx.fillRect(cx - 190, 8, 380, 44);
  for (let d = -60; d <= 60; d += 5) {
    const a = Math.round((deg + d) / 5) * 5;
    const off = (a - deg) * 3.2;
    const x = cx + off;
    const major = a % 30 === 0;
    ctx.strokeStyle = major ? INK : DIM;
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(x, 18);
    ctx.lineTo(x, major ? 34 : 28);
    ctx.stroke();
    if (major) {
      const label = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[((a % 360) + 360) % 360]
        || String(((a % 360) + 360) % 360);
      text(ctx, label, x, 48, 13, INK, 'center', 700);
    }
  }
  ctx.restore();
  // centre caret + readout
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(cx - 7, 8); ctx.lineTo(cx + 7, 8); ctx.lineTo(cx, 18); ctx.closePath();
  ctx.fill();
  text(ctx, String(Math.round(deg)).padStart(3, '0') + '°', cx, 68, 15, AMBER, 'center', 700);
}

// --- artificial horizon -----------------------------------------------------

function drawHorizon(ctx, x, y, r, pitch, roll) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(x, y);
  ctx.rotate(-roll);
  const pOff = clamp(pitch, -0.6, 0.6) * r * 1.6;
  // sky / ground halves
  ctx.fillStyle = '#7fb2d9';
  ctx.fillRect(-r, -r - pOff, r * 2, r + pOff);
  ctx.fillStyle = '#8a6b4a';
  ctx.fillRect(-r, pOff, r * 2, r - pOff + 1);
  // pitch ladder
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = 1.5;
  for (const dp of [-0.3, -0.15, 0.15, 0.3]) {
    const yy = pOff - dp * r * 1.6;
    const wdt = dp === 0 ? 0 : 18;
    ctx.beginPath();
    ctx.moveTo(-wdt, yy); ctx.lineTo(wdt, yy);
    ctx.stroke();
  }
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-r, pOff); ctx.lineTo(r, pOff); ctx.stroke();
  ctx.restore();
  // fixed wings marker
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x - r - 6, y); ctx.lineTo(x - r + 14, y);
  ctx.moveTo(x + r + 6, y); ctx.lineTo(x + r - 14, y);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(245,242,232,0.35)';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
}

// --- minimap -----------------------------------------------------------------

function drawMinimap(ctx, x, y, size, plane, m) {
  const half = WORLD.size / 2;
  const s = size / WORLD.size;
  panel(ctx, x - 6, y - 6, size + 12, size + 12, 10);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, size, size);
  ctx.clip();
  ctx.fillStyle = '#1d5f7d';
  ctx.fillRect(x, y, size, size);
  // islands
  for (const isl of ISLANDS) {
    const ix = x + (isl.x + half) * s;
    const iy = y + (isl.z + half) * s;
    const ir = isl.radius * s;
    ctx.fillStyle = '#69a84f';
    ctx.beginPath(); ctx.arc(ix, iy, ir, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e9cd92';
    ctx.beginPath(); ctx.arc(ix, iy, ir * 0.92, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#69a84f';
    ctx.beginPath(); ctx.arc(ix, iy, ir * 0.78, 0, Math.PI * 2); ctx.fill();
    // runway
    const rw = isl.runway;
    const dx = Math.sin(rw.heading) * rw.length / 2 * s;
    const dz = Math.cos(rw.heading) * rw.length / 2 * s;
    ctx.strokeStyle = '#3c3f46';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(ix - dx, iy - dz); ctx.lineTo(ix + dx, iy + dz);
    ctx.stroke();
  }
  // rings
  for (let i = 0; i < RINGS.length; i++) {
    const r = RINGS[i];
    const rx = x + (r.x + half) * s;
    const ry = y + (r.z + half) * s;
    const isNext = m.id === 1 && i === m.ringIndex;
    ctx.fillStyle = isNext ? AMBER : 'rgba(255,210,62,0.55)';
    ctx.beginPath(); ctx.arc(rx, ry, isNext ? 5 : 3, 0, Math.PI * 2); ctx.fill();
    if (isNext) {
      ctx.strokeStyle = AMBER;
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(rx, ry, 9, 0, Math.PI * 2); ctx.stroke();
    }
  }
  // plane
  const px = x + (plane.pos.x + half) * s;
  const py = y + (plane.pos.z + half) * s;
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(plane.heading);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(0, -8); ctx.lineTo(5, 6); ctx.lineTo(0, 3); ctx.lineTo(-5, 6);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.restore();
  text(ctx, 'N', x + size / 2, y - 10, 11, DIM, 'center', 700);
}

// --- cockpit dashboard ---------------------------------------------------------

function drawCockpit(ctx, w, h, plane, m, time) {
  // Glareshield + panel
  const g = ctx.createLinearGradient(0, h * 0.62, 0, h);
  g.addColorStop(0, '#1a1d24');
  g.addColorStop(1, '#0a0c12');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(0, h * 0.78);
  ctx.quadraticCurveTo(w * 0.5, h * 0.66, w, h * 0.78);
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();
  // canopy frame struts
  ctx.strokeStyle = 'rgba(10,12,18,0.9)';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(w * 0.32, 0); ctx.lineTo(w * 0.38, h * 0.72);
  ctx.moveTo(w * 0.68, 0); ctx.lineTo(w * 0.62, h * 0.72);
  ctx.stroke();
  // gauges row
  const gy = h - 78;
  gauge(ctx, w * 0.5 - 190, gy, 44, 'AIRSPEED', fmtSpeed(plane.speed), 'KT');
  gauge(ctx, w * 0.5 - 95, gy, 44, 'ALTITUDE', fmtAlt(plane.pos.y - heightAt(plane.pos.x, plane.pos.z)), 'FT AGL');
  gauge(ctx, w * 0.5, gy, 44, 'HEADING', String(Math.round(((plane.heading * 180 / Math.PI) % 360 + 360) % 360)).padStart(3, '0'), 'DEG');
  gauge(ctx, w * 0.5 + 95, gy, 44, 'VERT SPEED', (plane.vspeed >= 0 ? '+' : '') + Math.round(plane.vspeed * 196.85), 'FT/MIN');
  gauge(ctx, w * 0.5 + 190, gy, 44, 'FUEL', Math.round(plane.fuel) + '%', plane.fuel < 20 ? 'LOW' : 'OK');
  // throttle lever
  const tx = w - 130, ty = h - 150;
  panel(ctx, tx - 26, ty - 70, 52, 140, 8);
  const th = clamp(plane.throttle, 0, 1);
  ctx.fillStyle = '#333a4a';
  ctx.fillRect(tx - 4, ty - 56, 8, 112);
  ctx.fillStyle = th > 0.7 ? AMBER : TEAL;
  ctx.fillRect(tx - 4, ty - 56 + (1 - th) * 112 - 4, 8, 8);
  text(ctx, 'THR', tx, ty + 84, 11, DIM, 'center', 700);
  // small horizon in the middle of the panel
  drawHorizon(ctx, w * 0.5, h - 188, 30, plane.pitch, plane.roll);
  text(ctx, 'KESTREL K-7', 24, h - 16, 12, 'rgba(245,242,232,0.5)', 'left', 700);
}

function gauge(ctx, x, y, r, label, value, unit) {
  ctx.save();
  ctx.fillStyle = '#10131c';
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(245,242,232,0.4)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#5fd4c8';
  ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill();
  text(ctx, value, x, y + 2, 20, INK, 'center', 700);
  text(ctx, label, x, y - r - 8, 10, DIM, 'center', 700);
  text(ctx, unit, x, y + r + 14, 10, DIM, 'center', 700);
  ctx.restore();
}

// --- main HUD -------------------------------------------------------------------

export function drawHUD(ctx, w, h, G) {
  const { plane, m, mode, time } = G;
  const agl = Math.max(0, plane.pos.y - heightAt(plane.pos.x, plane.pos.z));
  const msl = plane.pos.y;

  drawCompass(ctx, w, plane.heading);

  // top-left: speed / altitude / vertical speed
  panel(ctx, 16, 14, 210, 108, 10);
  text(ctx, fmtSpeed(plane.speed), 30, 52, 34, INK, 'left', 700);
  text(ctx, 'KT', 118, 52, 13, DIM, 'left', 700);
  text(ctx, 'ALT ' + fmtAlt(agl) + ' FT AGL  ·  ' + fmtAlt(msl) + ' MSL', 30, 80, 13, INK);
  const vs = plane.vspeed * 196.85;
  text(ctx, 'V/S ' + (vs >= 0 ? '+' : '') + Math.round(vs) + ' FT/MIN', 30, 102, 13, vs < -600 ? RED : INK);

  // top-right: score, timer, rings / deliveries
  panel(ctx, w - 226, 14, 210, 108, 10);
  text(ctx, 'SCORE ' + m.score, w - 30, 52, 28, AMBER, 'right', 700);
  text(ctx, 'TIME ' + fmtTime(m.elapsed), w - 30, 80, 14, INK, 'right');
  const prog = m.id === 1 ? `RINGS ${m.ringsPassed}/8`
    : m.id === 2 ? `DELIVERIES ${m.deliveries}/3`
    : `RINGS ${m.ringsPassed}`;
  text(ctx, prog + '  ·  ' + missionById(m.id).name, w - 30, 102, 13, DIM, 'right');

  // bottom-left: artificial horizon + throttle + fuel
  panel(ctx, 16, h - 158, 210, 142, 10);
  drawHorizon(ctx, 74, h - 88, 46, plane.pitch, plane.roll);
  text(ctx, 'THR', 140, h - 128, 11, DIM, 'left', 700);
  bar(ctx, 140, h - 118, 72, 10, plane.throttle, plane.throttle > 0.85 ? AMBER : TEAL);
  text(ctx, Math.round(plane.throttle * 100) + '%', 140, h - 96, 12, INK, 'left', 700);
  text(ctx, 'FUEL', 140, h - 66, 11, DIM, 'left', 700);
  bar(ctx, 140, h - 56, 72, 10, plane.fuel / 100, plane.fuel < 20 ? RED : TEAL);
  text(ctx, Math.round(plane.fuel) + '%', 140, h - 34, 12, plane.fuel < 20 ? RED : INK, 'left', 700);
  if (plane.fuel < 20 && Math.floor(time * 2) % 2 === 0) {
    text(ctx, 'LOW FUEL', 140, h - 140, 12, RED, 'left', 700);
  }

  // bottom-right: minimap
  drawMinimap(ctx, w - 186, h - 186, 160, plane, m);

  // stall warning
  if (!plane.onGround && plane.speed < WORLD.stallSpeed + 4 && mode === 'flying') {
    const blink = Math.floor(time * 3) % 2 === 0;
    if (blink) text(ctx, 'STALL — NOSE DOWN, FULL THROTTLE', w / 2, h * 0.32, 20, RED, 'center', 800);
  }

  // terrain warning
  if (!plane.onGround && agl < 25 && plane.vspeed < -2 && mode === 'flying') {
    text(ctx, 'PULL UP', w / 2, h * 0.26, 24, RED, 'center', 800);
  }

  // mission banner
  if (m.bannerT > 0) {
    const a = clamp(m.bannerT, 0, 1);
    ctx.save();
    ctx.globalAlpha = a;
    panel(ctx, w / 2 - 260, 84, 520, 54, 10);
    text(ctx, missionById(m.id).name, w / 2, 108, 20, AMBER, 'center', 800);
    text(ctx, missionById(m.id).tag, w / 2, 128, 13, INK, 'center');
    ctx.restore();
  }

  // message line
  if (m.messageT > 0) {
    const a = clamp(m.messageT, 0, 1);
    ctx.save();
    ctx.globalAlpha = a;
    text(ctx, m.message, w / 2, h - 210, 19, INK, 'center', 700);
    ctx.restore();
  }

  // next-target hint (distance + direction)
  if (mode === 'flying' && !m.complete) {
    const t = currentTarget(m);
    const d = Math.hypot(t.x - plane.pos.x, t.y - plane.pos.y, t.z - plane.pos.z);
    const label = m.id === 2 ? 'NEXT DELIVERY' : 'NEXT RING';
    text(ctx, `${label}  ${Math.round(d)} M`, w / 2, 158, 13, DIM, 'center', 700);
  }

  // cockpit overlay
  if (G.cameraMode === 'cockpit') drawCockpit(ctx, w, h, plane, m, time);
}

function bar(ctx, x, y, w, h, frac, color) {
  ctx.fillStyle = 'rgba(245,242,232,0.18)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, h / 2); ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.roundRect(x, y, Math.max(2, w * clamp(frac, 0, 1)), h, h / 2); ctx.fill();
}

// --- screens ---------------------------------------------------------------------

export function drawMenu(ctx, w, h, m, time) {
  ctx.fillStyle = 'rgba(10,14,30,0.45)';
  ctx.fillRect(0, 0, w, h);
  const cx = w / 2;
  text(ctx, 'HARRIER SKIES', cx, h * 0.30, 64, '#ffd27a', 'center', 800);
  text(ctx, 'I S L A N D   R I N G   R U N', cx, h * 0.30 + 38, 20, INK, 'center', 700);
  text(ctx, 'A sunset bush-plane run across a tropical archipelago.', cx, h * 0.30 + 74, 16, DIM, 'center');
  const def = missionById(m.id);
  panel(ctx, cx - 250, h * 0.46, 500, 118, 12);
  text(ctx, 'MISSION ' + m.id + ' — ' + def.name, cx, h * 0.46 + 34, 20, AMBER, 'center', 800);
  text(ctx, def.tag, cx, h * 0.46 + 62, 14, INK, 'center');
  text(ctx, 'Press 1 / 2 / 3 to pick a mission', cx, h * 0.46 + 92, 13, DIM, 'center');
  text(ctx, 'MOUSE steers  ·  W / S throttle  ·  A / D roll  ·  SPACE airbrake', cx, h * 0.66, 15, INK, 'center', 600);
  text(ctx, 'C camera  ·  R reset  ·  P pause  ·  M mute', cx, h * 0.66 + 26, 15, INK, 'center', 600);
  const blink = Math.floor(time * 1.6) % 2 === 0;
  if (blink) text(ctx, 'PRESS ENTER OR CLICK TO FLY', cx, h * 0.78, 22, '#ffd23e', 'center', 800);
  text(ctx, 'The Kestrel K-7 is already in the air — autopilot is flying her until you take the stick.', cx, h * 0.86, 13, DIM, 'center');
}

export function drawPaused(ctx, w, h) {
  ctx.fillStyle = 'rgba(10,14,30,0.55)';
  ctx.fillRect(0, 0, w, h);
  text(ctx, 'PAUSED', w / 2, h * 0.44, 48, INK, 'center', 800);
  text(ctx, 'Press P to keep flying', w / 2, h * 0.44 + 36, 16, DIM, 'center');
}

export function drawDebrief(ctx, w, h, m, plane) {
  ctx.fillStyle = 'rgba(10,14,30,0.6)';
  ctx.fillRect(0, 0, w, h);
  const cx = w / 2;
  text(ctx, m.completeReason || 'SORTIE COMPLETE', cx, h * 0.26, 40, '#ffd27a', 'center', 800);
  panel(ctx, cx - 230, h * 0.34, 460, 250, 12);
  const lines = debriefLines(m, plane);
  let y = h * 0.34 + 40;
  for (const [k, v] of lines) {
    text(ctx, k, cx - 200, y, 16, DIM, 'left');
    text(ctx, v, cx + 200, y, 16, INK, 'right', 700);
    y += 34;
  }
  text(ctx, 'Press R to fly again  ·  1 / 2 / 3 to change mission', cx, h * 0.34 + 286, 15, INK, 'center', 600);
}
