// terrain.js — procedural heightmap: island hills, beaches, sea floor and
// flattened runway strips. heightAt() is the single source of truth used by
// the physics, the renderer and the autopilot alike.

import { WORLD, ISLANDS, ISLETS, SUN, fbm, clamp, lerp } from './world.js';
import { shade } from './render3d.js';

const SEA = WORLD.seaLevel;

// Distance from (x, z) to a runway's centre line, in the runway's own frame.
function runwayLocal(rw, x, z) {
  const dx = x - rw.x, dz = z - rw.z;
  const c = Math.cos(-rw.heading), s = Math.sin(-rw.heading);
  // Runway heading h points along (sin h, 0, cos h); rotate the offset by -h.
  const along = dx * Math.sin(rw.heading) + dz * Math.cos(rw.heading);
  const across = dx * Math.cos(rw.heading) - dz * Math.sin(rw.heading);
  return { along, across, _c: c, _s: s };
}

function bump(dx, dz, radius, peak) {
  const d2 = (dx * dx + dz * dz) / (radius * radius);
  if (d2 > 4) return 0;
  return peak * Math.exp(-d2 * 1.6);
}

// Raw island height before runway flattening: a gentle coastal plateau
// plus one hill per island, offset from the runway so the airfield sits on
// flat ground instead of a hilltop.
function islandHeight(x, z) {
  let h = -7; // sea floor
  for (const isl of ISLANDS) {
    h += bump(x - isl.x, z - isl.z, isl.radius, 10); // coastal plateau
    const hill = isl.hill;
    h += bump(x - (isl.x + hill.dx), z - (isl.z + hill.dz), hill.radius, hill.peak);
  }
  for (const isl of ISLETS) {
    h += bump(x - isl.x, z - isl.z, isl.radius, isl.peak);
  }
  // Rolling detail, strongest on land, fades out to sea.
  const landMask = clamp((h + 2) / 10, 0, 1);
  h += fbm(x * 0.012, z * 0.012) * 6 * landMask;
  h += fbm(x * 0.05 + 7, z * 0.05 - 3) * 1.6 * landMask;
  // Beach shelf: pull heights just above sea level toward a gentle shore.
  if (h > -2 && h < 4) h = lerp(h, 1.6, 0.45);
  return h;
}

export function heightAt(x, z) {
  let h = islandHeight(x, z);
  // Flatten a level pad over each runway strip, fading out over 110 m so
  // the airfield meets the island in a gentle ramp, not a trench.
  for (const isl of ISLANDS) {
    const rw = isl.runway;
    const { along, across } = runwayLocal(rw, x, z);
    const outside = Math.max(Math.abs(along) - rw.length / 2, Math.abs(across) - rw.width / 2);
    if (outside < 110) {
      const t = clamp(1 - outside / 110, 0, 1);
      const w = t * t * (3 - 2 * t);
      h = lerp(h, rw.elevation, w);
    }
  }
  return h;
}

// Is (x, z) on a runway strip (for touchdown credit)?
export function runwayAt(x, z) {
  for (const isl of ISLANDS) {
    const rw = isl.runway;
    const { along, across } = runwayLocal(rw, x, z);
    if (Math.abs(along) <= rw.length / 2 && Math.abs(across) <= rw.width / 2) return isl;
  }
  return null;
}

// Slope magnitude at a point, for terrain colouring (steep = rock).
export function slopeAt(x, z) {
  const e = 4;
  const dx = (heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e);
  const dz = (heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e);
  return Math.hypot(dx, dz);
}

// Base terrain colour for a height/slope, as [r, g, b].
export function terrainColor(h, slope) {
  if (h <= 0.4) return [38, 105, 122];            // shallow water tint (sea floor)
  if (h <= 2.6) return [233, 205, 146];           // sand
  if (slope > 0.55) return [141, 129, 114];       // exposed rock
  if (h > 52) return [122, 116, 102];             // high rock
  if (h > 30) return [62, 125, 60];               // forest
  if (h > 14) return [105, 168, 79];              // grass
  return [140, 178, 92];                          // dry grass near the beach
}

// --- static mesh -----------------------------------------------------------
// One grid over the whole world; heights are computed once at boot.

export function buildTerrainMesh() {
  const half = WORLD.size / 2;
  const cell = 80;
  const n = Math.round(WORLD.size / cell); // 32 cells per side
  const verts = []; // {x, y, z}
  const index = [];
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      const x = -half + i * cell;
      const z = -half + j * cell;
      verts.push({ x, y: heightAt(x, z), z });
    }
  }
  const tris = []; // {a, b, c, color, cx, cy, cz}
  const stride = n + 1;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const a = j * stride + i;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      tris.push(makeTri(verts, a, b, d));
      tris.push(makeTri(verts, a, d, c));
    }
  }
  return { verts, tris, cell };
}

function makeTri(verts, a, b, c) {
  const va = verts[a], vb = verts[b], vc = verts[c];
  const cx = (va.x + vb.x + vc.x) / 3;
  const cy = (va.y + vb.y + vc.y) / 3;
  const cz = (va.z + vb.z + vc.z) / 3;
  const slope = Math.max(
    Math.abs(vb.y - va.y), Math.abs(vc.y - va.y),
  ) / 80;
  const col = terrainColor(cy, slope);
  // Static sun shading, precomputed once: the sun never moves.
  const e1x = vb.x - va.x, e1y = vb.y - va.y, e1z = vb.z - va.z;
  const e2x = vc.x - va.x, e2y = vc.y - va.y, e2z = vc.z - va.z;
  let nx = e1y * e2z - e1z * e2y;
  let ny = e1z * e2x - e1x * e2z;
  let nz = e1x * e2y - e1y * e2x;
  const nl = Math.hypot(nx, ny, nz) || 1;
  nx /= nl; ny /= nl; nz /= nl;
  const sunDot = Math.abs(nx * SUN.dir.x + ny * SUN.dir.y + nz * SUN.dir.z);
  const shadeF = 0.78 + sunDot * 0.35;
  return { a, b, c, color: col, cx, cy, cz, shadeF, fill0: shade(col, shadeF) };
}
