// world.js — Harrier Skies: constants, palette and the archipelago layout.
// Everything about the level lives here so the other modules stay small and
// single-purpose. All distances are metres, Y is up, sea level is Y = 0.

export const WORLD = {
  size: 2600,          // playable square, centred on (0, 0)
  seaLevel: 0,
  maxAlt: 900,
  stallSpeed: 26,      // m/s
  maxSpeed: 68,        // m/s at full throttle
  cruiseSpeed: 52,
  gravity: 9.81,
  ringRadius: 18,
  fuelBurnBase: 0.12,  // %/s
  fuelBurnThrottle: 0.28,
};

export const PALETTE = {
  skyTop: '#1d2952',
  skyMid: '#8a5578',
  skyLow: '#ff9e5e',
  skyHorizon: '#ffd27a',
  sunCore: '#fff3c4',
  sunGlow: '#ffb347',
  seaDeep: '#14506e',
  seaShallow: '#2e7d8c',
  seaGlint: '#f7b45c',
  sand: '#e9cd92',
  grass: '#69a84f',
  grassDry: '#a8b45a',
  forest: '#3e7d3c',
  rock: '#8d8172',
  runway: '#3c3f46',
  runwayLine: '#f5f2e8',
  ring: '#ffd23e',
  ringGlow: '#ff9f1c',
  cloud: '#fff4e0',
};

// The three islands. Each has a gentle coastal plateau, one hill offset
// from the runway (so the airfield sits on flat ground), a beach ring and
// a runway.
export const ISLANDS = [
  {
    id: 'palma',
    name: 'Isla Palma',
    x: 0, z: 0,
    radius: 430,
    hill: { dx: 210, dz: -150, radius: 190, peak: 42 },
    runway: { x: 0, z: 0, heading: Math.PI / 2, length: 280, width: 20, elevation: 7 },
  },
  {
    id: 'verde',
    name: 'Isla Verde',
    x: -720, z: 480,
    radius: 310,
    hill: { dx: -150, dz: 140, radius: 170, peak: 52 },
    runway: { x: -720, z: 480, heading: 0.44, length: 240, width: 18, elevation: 9 },
  },
  {
    id: 'coral',
    name: 'Isla Coral',
    x: 680, z: -560,
    radius: 350,
    hill: { dx: 160, dz: 110, radius: 170, peak: 34 },
    runway: { x: 680, z: -560, heading: 2.44, length: 250, width: 18, elevation: 6 },
  },
];

// Small rocky islets, scenery only (no runways).
export const ISLETS = [
  { x: -350, z: -620, radius: 90, peak: 18 },
  { x: 420, z: 620, radius: 110, peak: 24 },
  { x: -980, z: -260, radius: 80, peak: 14 },
  { x: 980, z: 240, radius: 95, peak: 20 },
  { x: 180, z: -980, radius: 70, peak: 12 },
];

// Ring Run course: eight rings threading the islands, in order.
export const RINGS = [
  { x: 300, y: 95, z: 150 },
  { x: 560, y: 135, z: -180 },
  { x: 680, y: 105, z: -560 },
  { x: 240, y: 165, z: -760 },
  { x: -380, y: 125, z: -480 },
  { x: -720, y: 95, z: 480 },
  { x: -480, y: 150, z: 260 },
  { x: -140, y: 85, z: 330 },
];

// Courier order: Palma -> Verde -> Coral.
export const COURIER_STOPS = ['palma', 'verde', 'coral'];

// Sun low in the west-southwest, warm sunset light.
export const SUN = {
  azimuth: 4.35,        // radians, direction the sun sits in (world XZ)
  elevation: 0.24,      // radians above the horizon
  dir: null,            // filled in below
};
SUN.dir = {
  x: Math.cos(SUN.elevation) * Math.sin(SUN.azimuth),
  y: Math.sin(SUN.elevation),
  z: Math.cos(SUN.elevation) * Math.cos(SUN.azimuth),
};

// Clouds drift slowly; each is a cluster of soft ellipses.
export const CLOUDS = [
  { x: -500, y: 330, z: -300, s: 90 },
  { x: 200, y: 360, z: -700, s: 120 },
  { x: 700, y: 310, z: 300, s: 100 },
  { x: -900, y: 350, z: 100, s: 110 },
  { x: 100, y: 380, z: 800, s: 130 },
  { x: -200, y: 320, z: 700, s: 80 },
  { x: 950, y: 340, z: -750, s: 95 },
  { x: -700, y: 370, z: -800, s: 105 },
  { x: 450, y: 300, z: -950, s: 85 },
  { x: -100, y: 345, z: -150, s: 70 },
  { x: 800, y: 365, z: 750, s: 115 },
  { x: -1100, y: 325, z: -500, s: 90 },
];

// --- deterministic helpers -------------------------------------------------

// mulberry32: small fast seeded PRNG, same sequence on every machine.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Hash a 2D integer lattice point to [0, 1) — the base of the value noise.
function hash2(ix, iz) {
  let h = (ix * 374761393 + iz * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (((h ^ (h >>> 16)) >>> 0) / 4294967296);
}

function smooth(t) { return t * t * (3 - 2 * t); }

// Smooth value noise in [-1, 1].
export function noise2(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const a = hash2(ix, iz), b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  const u = smooth(fx), v = smooth(fz);
  const lo = a + (b - a) * u, hi = c + (d - c) * u;
  return (lo + (hi - lo) * v) * 2 - 1;
}

// Fractal noise, 3 octaves.
export function fbm(x, z) {
  return noise2(x, z) * 0.55 + noise2(x * 2.13, z * 2.13) * 0.3 + noise2(x * 4.31, z * 4.31) * 0.15;
}

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }

// Shortest signed angle difference, in (-PI, PI].
export function angleDiff(a, b) {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// Heading (radians) from a world-space delta, matching forward = (sin h, 0, cos h).
export function headingOf(dx, dz) { return Math.atan2(dx, dz); }
