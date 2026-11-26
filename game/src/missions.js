// missions.js — the three sorties. Ring Run (8 rings against the clock),
// Island Courier (land on three runways in order) and Free Flight
// (explore, rings score any time). Also owns score, fuel warnings and the
// autopilot's target.

import { RINGS, ISLANDS, COURIER_STOPS, WORLD, clamp } from './world.js';
import { heightAt, runwayAt } from './terrain.js';

export const MISSIONS = [
  { id: 1, name: 'RING RUN', tag: 'Fly 8 rings in order — beat the clock', par: 150 },
  { id: 2, name: 'ISLAND COURIER', tag: 'Land on 3 island runways to deliver cargo', par: 240 },
  { id: 3, name: 'FREE FLIGHT', tag: 'Explore the archipelago — rings score any time', par: 0 },
];

export function makeMissions() {
  return {
    id: 1,
    elapsed: 0,
    score: 0,
    ringsPassed: 0,
    ringIndex: 0,
    ringCooldown: 0,
    deliveries: 0,
    courierIndex: 0,
    complete: false,
    completeReason: '',
    timeBonus: 0,
    best: 0,
    banner: '',
    bannerT: 0,
    message: '',
    messageT: 0,
    lowFuelWarned: false,
  };
}

export function missionById(id) {
  return MISSIONS.find((m) => m.id === id) || MISSIONS[0];
}

// (Re)start a mission: plane state is reset by the caller.
export function startMission(m, id) {
  const fresh = makeMissions();
  Object.assign(m, fresh);
  m.id = id;
  const def = missionById(id);
  m.banner = def.name + ' — ' + def.tag;
  m.bannerT = 4.5;
  m.message = 'Throttle up with W — lift off past 32 m/s';
  m.messageT = 6;
}

export function showMessage(m, text, dur = 3) {
  m.message = text;
  m.messageT = dur;
}

// Where the autopilot (and the minimap arrow) should aim right now.
export function currentTarget(m) {
  if (m.id === 1) {
    if (m.ringIndex < RINGS.length) return RINGS[m.ringIndex];
    return RINGS[0];
  }
  if (m.id === 2) {
    const isl = ISLANDS.find((i) => i.id === COURIER_STOPS[m.courierIndex]);
    if (isl) return { x: isl.runway.x, y: isl.runway.elevation + 60, z: isl.runway.z, runway: isl };
    return { x: 0, y: 80, z: 0 };
  }
  // Free flight: nearest unpassed ring, or the home runway.
  let best = null, bd = Infinity;
  for (const r of RINGS) {
    const d = (r.x) ** 2 + (r.z) ** 2;
    if (d < bd) { bd = d; best = r; }
  }
  return best || { x: 0, y: 80, z: 0 };
}

function dist3(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

// Per-frame mission logic. `plane` is the physics state, `ev` the frame's
// physics events, `audio` the sound module. Returns nothing; mutates m.
export function stepMissions(m, plane, ev, audio, dt) {
  if (m.complete) return;
  m.elapsed += dt;
  if (m.bannerT > 0) m.bannerT -= dt;
  if (m.messageT > 0) m.messageT -= dt;
  if (m.ringCooldown > 0) m.ringCooldown -= dt;

  // --- rings ---------------------------------------------------------------
  if (m.ringCooldown <= 0) {
    if (m.id === 1) {
      const ring = RINGS[m.ringIndex];
      if (ring && dist3(plane.pos, ring) < WORLD.ringRadius) {
        m.ringsPassed++;
        m.ringIndex++;
        m.score += 250;
        m.ringCooldown = 1.2;
        showMessage(m, `RING ${m.ringsPassed} / 8  +250`, 2.5);
        audio.chime();
        if (m.ringIndex >= RINGS.length) finishMission(m, 'ALL RINGS CLEARED', audio);
      }
    } else if (m.id === 3) {
      for (const ring of RINGS) {
        if (dist3(plane.pos, ring) < WORLD.ringRadius) {
          m.ringsPassed++;
          m.score += 100;
          m.ringCooldown = 1.2;
          showMessage(m, `RING +100  (total ${m.ringsPassed})`, 2.5);
          audio.chime();
          break;
        }
      }
    }
  }

  // --- courier landings -------------------------------------------------------
  if (m.id === 2 && ev.landed) {
    const isl = runwayAt(plane.pos.x, plane.pos.z);
    const want = COURIER_STOPS[m.courierIndex];
    if (isl && isl.id === want) {
      m.deliveries++;
      m.courierIndex++;
      m.score += 500;
      audio.thud();
      if (m.deliveries >= COURIER_STOPS.length) {
        finishMission(m, 'ALL CARGO DELIVERED', audio);
      } else {
        const next = ISLANDS.find((i) => i.id === COURIER_STOPS[m.courierIndex]);
        showMessage(m, `DELIVERED at ${isl.name}  +500 — next: ${next ? next.name : ''}`, 4);
      }
    } else if (isl) {
      showMessage(m, `Landed at ${isl.name} — cargo goes to ${missionTargetName(m)}`, 4);
    }
  }

  // --- landing feedback in other missions --------------------------------------
  if (m.id !== 2 && ev.landed) {
    audio.thud();
    const rw = runwayAt(plane.pos.x, plane.pos.z);
    if (rw) {
      m.score += 50;
      showMessage(m, `TOUCHDOWN on ${rw.name} runway  +50 — refuelled`, 3);
    }
  }
  if (ev.rough) {
    showMessage(m, 'Rough field landing — airframe damaged', 3);
  }

  // --- fuel warning -------------------------------------------------------------
  if (plane.fuel < 20 && !m.lowFuelWarned) {
    m.lowFuelWarned = true;
    showMessage(m, 'LOW FUEL — land on a runway to refuel', 4);
    audio.beep();
  }
  if (plane.fuel > 50) m.lowFuelWarned = false;

  // --- crash / out of fuel ends the sortie ---------------------------------------
  if (ev.crashed) {
    m.complete = true;
    m.completeReason = plane.crashReason || 'CRASHED';
  }
}

function missionTargetName(m) {
  const isl = ISLANDS.find((i) => i.id === COURIER_STOPS[m.courierIndex]);
  return isl ? isl.name : '';
}

function finishMission(m, reason, audio) {
  m.complete = true;
  m.completeReason = reason;
  const def = missionById(m.id);
  if (def.par > 0) {
    m.timeBonus = Math.max(0, Math.round((def.par - m.elapsed) * 10));
    m.score += m.timeBonus;
  }
  audio.fanfare();
}

// Score breakdown for the debrief screen.
export function debriefLines(m, plane) {
  const def = missionById(m.id);
  const lines = [
    ['Mission', def.name],
    ['Score', String(m.score)],
    ['Time', fmtTime(m.elapsed)],
  ];
  if (m.id === 1) lines.push(['Rings', `${m.ringsPassed} / 8`]);
  if (m.id === 2) lines.push(['Deliveries', `${m.deliveries} / 3`]);
  if (m.id === 3) lines.push(['Rings', String(m.ringsPassed)]);
  if (m.timeBonus > 0) lines.push(['Time bonus', `+${m.timeBonus}`]);
  lines.push(['Fuel left', `${Math.round(plane.fuel)}%`]);
  lines.push(['Outcome', m.completeReason]);
  return lines;
}

export function fmtTime(s) {
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${String(sec).padStart(2, '0')}`;
}

export function fmtSpeed(ms) {
  return String(Math.round(ms * 1.94384)); // knots
}

export function fmtAlt(m) {
  return String(Math.round(m * 3.28084)); // feet
}
