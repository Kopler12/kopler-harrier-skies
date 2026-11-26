// physics.js — arcade flight model for the Kestrel K-7.
// Airspeed comes from throttle + pitch, lift holds the plane above stall
// speed, banked turns are coordinated, and the ground (or the sea) ends a
// sortie that arrives too fast, too steep or too slow.

import { WORLD, clamp, lerp } from './world.js';
import { heightAt, runwayAt } from './terrain.js';

export function makePlane() {
  return {
    pos: { x: 0, y: heightAt(0, -40) + 1.1, z: -40 }, // on Palma's runway, facing east
    heading: Math.PI / 2,
    pitch: 0,
    roll: 0,
    speed: 0,                      // m/s along the nose
    vspeed: 0,                     // m/s vertical (for the HUD + landing checks)
    throttle: 0,
    fuel: 100,
    onGround: true,
    damage: 0,
    crashed: false,
    crashReason: '',
    landed: false,                 // set true on a runway touchdown this step
    rough: false,                  // rough (off-runway) touchdown this step
    propAngle: 0,
  };
}

// One physics step. `input` is { pitch, roll, throttleDelta, airbrake } with
// pitch/roll in [-1, 1]. Returns an event object for the frame.
export function stepPhysics(p, input, dt, time) {
  const ev = { landed: false, rough: false, crashed: false, tookOff: false };
  if (p.crashed) return ev;

  // --- throttle -----------------------------------------------------------
  p.throttle = clamp(p.throttle + input.throttleDelta * dt, 0, 1);

  // --- control surfaces ----------------------------------------------------
  const pitchRate = 0.85, rollRate = 1.9;
  if (p.onGround) {
    p.pitch = lerp(p.pitch, 0, 1 - Math.exp(-dt * 6));
    p.roll = lerp(p.roll, 0, 1 - Math.exp(-dt * 6));
  } else {
    p.pitch = clamp(p.pitch + input.pitch * pitchRate * dt, -0.62, 0.62);
    p.roll = clamp(p.roll + input.roll * rollRate * dt, -1.15, 1.15);
    if (Math.abs(input.roll) < 0.05) {
      p.roll = lerp(p.roll, 0, 1 - Math.exp(-dt * 0.55)); // gentle auto-level
    }
  }

  // --- coordinated turn ----------------------------------------------------
  if (!p.onGround && p.speed > 8) {
    const turn = Math.tan(p.roll) * (WORLD.gravity / Math.max(p.speed, 12)) * 1.55;
    p.heading += turn * dt;
  }

  // --- airspeed ------------------------------------------------------------
  let target = 12 + p.throttle * (WORLD.maxSpeed - 12);
  target += -Math.sin(p.pitch) * 20;                 // dive gains, climb costs
  if (input.airbrake) target *= 0.5;
  if (p.onGround) target = Math.min(target, 12 + p.throttle * 56);
  const accel = p.onGround ? 0.9 : 0.45;
  p.speed = lerp(p.speed, Math.max(0, target), 1 - Math.exp(-dt * accel));

  // --- vertical motion ------------------------------------------------------
  const stalled = p.speed < WORLD.stallSpeed;
  const sink = stalled ? (WORLD.stallSpeed - p.speed) * 0.85 : 0;
  const fwdY = Math.sin(p.pitch);
  let vy = p.speed * fwdY - sink;
  if (p.onGround) vy = 0;

  const fwdX = Math.sin(p.heading) * Math.cos(p.pitch);
  const fwdZ = Math.cos(p.heading) * Math.cos(p.pitch);
  p.pos.x += fwdX * p.speed * dt;
  p.pos.z += fwdZ * p.speed * dt;
  p.pos.y += vy * dt;
  p.vspeed = vy;

  // --- fuel ------------------------------------------------------------------
  if (!p.onGround) {
    p.fuel -= (WORLD.fuelBurnBase + WORLD.fuelBurnThrottle * p.throttle) * dt;
    if (p.fuel <= 0) {
      p.fuel = 0;
      p.throttle = 0; // glide only
    }
  }

  // --- prop spin -------------------------------------------------------------
  p.propAngle += dt * (4 + p.throttle * 42 + p.speed * 0.25);

  // --- ground / water contact --------------------------------------------------
  // A plane already on the ground stays grounded through small bumps (wide
  // band), so a slow roll can never be read as a stall-sink into the dirt.
  const ground = heightAt(p.pos.x, p.pos.z);
  const clearance = p.pos.y - ground;
  const band = p.onGround ? 2.5 : 1.1;
  if (clearance <= band) {
    if (ground <= 0.6) {
      // Sea: ditching ends the sortie.
      return crash(p, ev, 'DITCHED IN THE SEA');
    }
    if (p.onGround) {
      // Rolling along the ground: snap to the surface, apply friction.
      p.pos.y = ground + 1.1;
      p.speed = lerp(p.speed, 0, 1 - Math.exp(-dt * (p.throttle > 0.55 ? 0.05 : 0.8)));
      if (p.speed > 32 && input.pitch > 0.25) {
        p.onGround = false;
        ev.tookOff = true;
      }
    } else {
      const gentle = vy > -5.5 && p.speed < 52 && Math.abs(p.roll) < 0.35;
      if (gentle) {
        p.onGround = true;
        p.pos.y = ground + 1.1;
        ev.landed = true;
        const rw = runwayAt(p.pos.x, p.pos.z);
        if (rw) {
          p.landed = true;
          p.fuel = 100; // refuel on a runway
        } else {
          ev.rough = true;
          p.rough = true;
          p.damage = Math.min(100, p.damage + 18);
          if (p.damage >= 100) return crash(p, ev, 'AIRFRAME BROKE UP ON ROUGH GROUND');
        }
        p.speed = lerp(p.speed, 0, 1 - Math.exp(-dt * (p.throttle > 0.55 ? 0.05 : 0.8)));
      } else {
        return crash(p, ev, vy <= -5.5 ? 'HARD LANDING — IMPACT TOO FAST' : 'LANDED TOO FAST');
      }
    }
  } else {
    p.onGround = false;
  }

  // --- terrain strike while airborne (flew into a hillside) ---------------------
  if (!p.onGround && clearance < 0.4) {
    return crash(p, ev, 'FLEW INTO TERRAIN');
  }

  // --- world bounds: gentle push back -------------------------------------------
  const half = WORLD.size / 2;
  if (Math.abs(p.pos.x) > half || Math.abs(p.pos.z) > half) {
    p.heading += Math.PI * dt * 0.4; // drift back toward the islands
  }
  p.pos.y = Math.min(p.pos.y, WORLD.maxAlt);
  return ev;
}

function crash(p, ev, reason) {
  p.crashed = true;
  p.crashReason = reason;
  ev.crashed = true;
  return ev;
}

// Reset the plane to the start of Palma's runway, ready for a new sortie.
export function resetPlane(p) {
  const fresh = makePlane();
  Object.assign(p, fresh);
}
