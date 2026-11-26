// shots.js — deterministic ?shot= presets for the four screenshots, plus the
// hooks the autopilot uses while a shot is staged. Each preset places the
// Kestrel, picks a camera and a mission, and lets the simulation run a fixed
// settle time before the capture script screenshots it.

import { RINGS, headingOf } from './world.js';
import { startMission } from './missions.js';

// A preset returns { settle } (seconds of simulation before the shot is
// ready) and mutates the game state G in place.
export function applyShot(name, G) {
  const p = G.plane;
  G.shotMode = true;
  G.mode = 'flying';
  G.autopilot = false;
  G.shotHold = null;

  if (name === 'takeoff') {
    // On Palma's runway, throttle firewalled, just lifting off.
    startMission(G.m, 1);
    p.pos = { x: -130, y: 8.1, z: 0 };
    p.heading = Math.PI / 2;
    p.pitch = 0; p.roll = 0;
    p.speed = 26; p.throttle = 0.95;
    p.onGround = true; p.fuel = 100;
    G.cameraMode = 'chase';
    G.shotHold = { pitch: 0.3, roll: 0, throttle: 0.95 };
    G.m.bannerT = 0;
    G.m.messageT = 0;
    return { settle: 1.6 };
  }

  if (name === 'rings') {
    // Mid-flight, ring 2 dead ahead, plane centred in frame.
    startMission(G.m, 1);
    G.m.ringIndex = 1;
    G.m.ringsPassed = 1;
    const ring = RINGS[1];
    p.pos = { x: ring.x - 190, y: ring.y - 4, z: ring.z + 175 };
    p.heading = headingOf(ring.x - p.pos.x, ring.z - p.pos.z);
    p.pitch = 0.02; p.roll = 0;
    p.speed = 55; p.throttle = 0.7;
    p.onGround = false; p.fuel = 88;
    G.cameraMode = 'chase';
    G.autopilot = true; // steer gently onto the ring
    G.m.bannerT = 0;
    G.m.messageT = 0;
    return { settle: 1.6 };
  }

  if (name === 'cockpit') {
    // Cockpit cam on final approach to Palma, instruments lit, runway ahead.
    startMission(G.m, 2);
    p.pos = { x: -330, y: 52, z: 6 };
    p.heading = Math.PI / 2;
    p.pitch = -0.05; p.roll = 0;
    p.speed = 47; p.throttle = 0.42;
    p.onGround = false; p.fuel = 64;
    G.cameraMode = 'cockpit';
    G.shotHold = { pitch: -0.12, roll: 0, throttle: 0.42 };
    G.m.bannerT = 0;
    G.m.messageT = 0;
    return { settle: 1.4 };
  }

  if (name === 'landing') {
    // Short final, gear down, runway filling the windscreen.
    startMission(G.m, 2);
    p.pos = { x: -205, y: 26, z: -4 };
    p.heading = Math.PI / 2;
    p.pitch = -0.06; p.roll = 0;
    p.speed = 42; p.throttle = 0.38;
    p.onGround = false; p.fuel = 71;
    G.cameraMode = 'chase';
    G.shotHold = { pitch: -0.1, roll: 0, throttle: 0.38 };
    G.m.bannerT = 0;
    G.m.messageT = 0;
    return { settle: 1.4 };
  }

  // Unknown shot name: plain flying scene.
  startMission(G.m, 1);
  return { settle: 1.0 };
}
