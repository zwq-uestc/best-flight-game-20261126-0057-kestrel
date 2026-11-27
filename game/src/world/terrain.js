// Aurelia's land: a signed height field built from island profiles and noise, the carved
// canyon, graded airstrips, plus the terrain mesh, its painted vertex colours and the
// height texture the water shader reads for shallows and surf.

import {
  ISLANDS, CANYON, AIRSTRIPS, WORLD_SIZE, SEA_LEVEL, stripLocal, stripWorld,
} from './geography.js';
import { clamp, fbm2, hash2, lerp, ridged2, smoothstep } from '../core/math.js';
import { createMesh, finishMesh } from '../engine/mesh.js';

const SEA_FLOOR = -38;
const STRIP_MARGIN = 150;

// Cache each island's bounding radius so the height field skips the ones far away.
const ISLAND_BOUNDS = ISLANDS.map((island) => ({
  island,
  extent: Math.max(island.rx, island.rz) * 1.95,
}));

function profileFor(kind, r) {
  if (r >= 1) return 0;
  if (kind === 'cliff') return smoothstep(1.0, 0.925, r) * (0.78 + 0.22 * (1 - r));
  if (kind === 'mesa') return smoothstep(1.0, 0.9, r) * (0.9 + 0.1 * smoothstep(0.55, 0.0, r));
  if (kind === 'volcano') {
    const cone = Math.pow(1 - r, 1.55) * 1.12;
    const crater = 0.2 * Math.exp(-Math.pow(r * 3.6, 2));
    return Math.max(0, cone - crater);
  }
  if (kind === 'ridge') return smoothstep(1.0, 0.86, r) * Math.pow(1 - r, 0.85) * 1.1;
  // A rounded hill: a narrow beach lip, then a long grassy slope that steepens inland.
  return smoothstep(1.0, 0.985, r) * Math.min(1, Math.pow(1 - r, 1.05) * 1.15);
}

function islandHeight(island, x, z) {
  const cos = Math.cos(island.rot);
  const sin = Math.sin(island.rot);
  const dx = x - island.x;
  const dz = z - island.z;
  const localX = dx * cos + dz * sin;
  const localZ = -dx * sin + dz * cos;
  const r = Math.hypot(localX / island.rx, localZ / island.rz);
  if (r > 1.9) return SEA_FLOOR - 6;
  const profile = profileFor(island.profile, r);
  const inland = smoothstep(1.02, 0.94, r);
  const detail = fbm2(x, z, island.seed, 520, 4) * (island.peak * 0.17 + 4.5) * island.detail;
  const ridges = island.peak > 120
    ? (ridged2(x, z, island.seed + 7, 720, 4) - 0.42) * island.peak * 0.30
    : 0;
  const rough = (detail + ridges) * inland;
  const offshore = -(SEA_FLOOR < 0 ? -SEA_FLOOR : 38) * smoothstep(0.98, 1.55, r);
  if (profile <= 0) return offshore;
  return profile * island.peak + rough;
}

function canyonCarve(x, z, height) {
  const [ax, az] = CANYON.from;
  const [bx, bz] = CANYON.to;
  const abx = bx - ax;
  const abz = bz - az;
  const lengthSquared = abx * abx + abz * abz;
  const t = clamp(((x - ax) * abx + (z - az) * abz) / lengthSquared, 0, 1);
  const nearestX = ax + abx * t;
  const nearestZ = az + abz * t;
  const across = Math.hypot(x - nearestX, z - nearestZ);
  const alongFade = smoothstep(0, 0.16, Math.min(t, 1 - t));
  const wall = 1 - smoothstep(CANYON.width * 0.72, CANYON.width * 2.1, across);
  const floor = 1 - smoothstep(0, CANYON.width * 0.72, across);
  const applied = wall * (0.4 + 0.6 * floor) * alongFade;
  return height - CANYON.depth * applied;
}

/** The land before any airstrip is graded; used to pick each strip's elevation. */
export function rawHeight(x, z) {
  let height = SEA_FLOOR;
  for (const bounds of ISLAND_BOUNDS) {
    const dx = x - bounds.island.x;
    const dz = z - bounds.island.z;
    if (dx * dx + dz * dz > bounds.extent * bounds.extent) continue;
    height = Math.max(height, islandHeight(bounds.island, x, z));
  }
  const floorNoise = fbm2(x, z, 401, 260, 3) * 5.5;
  height += (height < SEA_LEVEL ? floorNoise : 0);
  return canyonCarve(x, z, height);
}

// Airstrips are levelled before the mesh is built. Their elevation follows the ground they
// sit on, raised just enough that a wheel never catches a fold in the plateau.
for (const strip of AIRSTRIPS) {
  strip.elevation = Math.max(6, Math.round(rawHeight(strip.x, strip.z) + 2.2));
}

/** Height with graded airstrips; this is the one physics and rendering use. */
export function heightAt(x, z) {
  let height = rawHeight(x, z);
  for (const strip of AIRSTRIPS) {
    const local = stripLocal(strip, x, z);
    const outside = Math.max(
      Math.abs(local.along) - strip.length / 2,
      Math.abs(local.across) - strip.width / 2,
    );
    if (outside > STRIP_MARGIN) continue;
    const weight = 1 - smoothstep(0, STRIP_MARGIN, Math.max(0, outside));
    height = lerp(height, strip.elevation, weight);
  }
  return height;
}

export function normalAt(x, z, step = 6) {
  const left = heightAt(x - step, z);
  const right = heightAt(x + step, z);
  const back = heightAt(x, z - step);
  const front = heightAt(x, z + step);
  const nx = left - right;
  const nz = back - front;
  const ny = 2 * step;
  const length = Math.hypot(nx, ny, nz) || 1;
  return [nx / length, ny / length, nz / length];
}

export function slopeAt(x, z) {
  return 1 - normalAt(x, z, 8)[1];
}

/** The airstrip a wheel is resting on, with the runway edges in local coordinates. */
export function stripUnder(x, z, tolerance = 0) {
  for (const strip of AIRSTRIPS) {
    const local = stripLocal(strip, x, z);
    if (Math.abs(local.along) <= strip.length / 2 + tolerance && Math.abs(local.across) <= strip.width / 2 + tolerance) {
      return { strip, local };
    }
  }
  return null;
}

export function distanceToNearestStrip(x, z) {
  let best = Infinity;
  for (const strip of AIRSTRIPS) {
    const local = stripLocal(strip, x, z);
    const along = Math.max(0, Math.abs(local.along) - strip.length / 2);
    const across = Math.max(0, Math.abs(local.across) - strip.width / 2);
    best = Math.min(best, Math.hypot(along, across));
  }
  return best;
}

/** Which island a point belongs to (for fields, forest and cliff paint). */
function islandAt(x, z) {
  let best = null;
  let bestR = 1.35;
  for (const island of ISLANDS) {
    const cos = Math.cos(island.rot);
    const sin = Math.sin(island.rot);
    const dx = x - island.x;
    const dz = z - island.z;
    const localX = dx * cos + dz * sin;
    const localZ = -dx * sin + dz * cos;
    const r = Math.hypot(localX / island.rx, localZ / island.rz);
    if (r < bestR) {
      bestR = r;
      best = island;
    }
  }
  return { island: best, radius: bestR };
}

const COLORS = {
  sand: [0.46, 0.36, 0.22],
  wetSand: [0.30, 0.25, 0.17],
  grass: [0.105, 0.155, 0.055],
  grassLight: [0.185, 0.245, 0.085],
  wheat: [0.34, 0.26, 0.085],
  scrub: [0.16, 0.17, 0.065],
  forest: [0.035, 0.075, 0.028],
  rock: [0.135, 0.125, 0.105],
  basalt: [0.075, 0.072, 0.070],
  ash: [0.22, 0.21, 0.20],
};

/** Vertex colour: beach, patchwork fields, forest, scrub and bare rock by height and slope. */
export function terrainColorAt(x, z, height, normalY) {
  const { island, radius } = islandAt(x, z);
  const slope = 1 - normalY;
  const grain = hash2(Math.floor(x / 46), Math.floor(z / 46), 17);
  let color = COLORS.grass;
  color = mixColor(color, COLORS.grassLight, 0.35 + grain * 0.5);
  color = mixColor(color, COLORS.scrub, smoothstep(0.12, 0.30, slope) * 0.6);

  const patchSeed = island ? island.seed : 3;
  const field = hash2(Math.floor(x / 105), Math.floor(z / 105), patchSeed + 55);
  const fieldsOnly = island && (island.id === 'cormorant' || island.id === 'terrace' || island.id === 'gull');
  if (fieldsOnly && slope < 0.16 && height > 5 && height < 190) {
    const hue = hash2(Math.floor(x / 210), Math.floor(z / 210), patchSeed + 77);
    const crop = hue > 0.55 ? COLORS.wheat : hue > 0.25 ? COLORS.grassLight : COLORS.scrub;
    color = mixColor(color, crop, 0.35 + field * 0.35);
  }

  const forestNoise = fbm2(x, z, patchSeed + 210, 260, 3);
  if (height > 10 && height < 250 && slope < 0.34) {
    color = mixColor(color, COLORS.forest, smoothstep(0.04, 0.30, forestNoise) * 0.55);
  }

  if (height > 250 && island && island.profile === 'volcano') {
    color = mixColor(color, COLORS.basalt, smoothstep(220, 380, height) * 0.8);
    color = mixColor(color, COLORS.ash, smoothstep(0.32, 0.6, slope) * 0.5);
  }
  color = mixColor(color, COLORS.rock, smoothstep(0.28, 0.52, slope) * 0.85);

  if (height < 4.2) color = mixColor(color, COLORS.sand, smoothstep(4.2, 1.4, height));
  if (height < 1.2) color = mixColor(color, COLORS.wetSand, smoothstep(1.2, -0.4, height));
  if (radius > 1.0) color = mixColor(color, COLORS.sand, smoothstep(1.0, 1.04, radius) * 0.5);
  color = mixColor(color, COLORS.rock, smoothstep(0.6, 0.9, slope) * 0.7);
  return color;
}

function mixColor(a, b, t) {
  const amount = clamp(t, 0, 1);
  return [lerp(a[0], b[0], amount), lerp(a[1], b[1], amount), lerp(a[2], b[2], amount)];
}

/** Build the island mesh: one grid over the whole reach, with a painted colour per vertex. */
export function buildTerrainMesh(segments = 448) {
  const mesh = createMesh();
  const step = WORLD_SIZE / segments;
  const half = WORLD_SIZE / 2;
  const heights = new Float32Array((segments + 1) * (segments + 1));
  for (let row = 0; row <= segments; row += 1) {
    for (let column = 0; column <= segments; column += 1) {
      heights[row * (segments + 1) + column] = heightAt(-half + column * step, -half + row * step);
    }
  }

  for (let row = 0; row <= segments; row += 1) {
    for (let column = 0; column <= segments; column += 1) {
      const index = row * (segments + 1) + column;
      const x = -half + column * step;
      const z = -half + row * step;
      const height = heights[index];
      const left = heights[index - (column > 0 ? 1 : 0)];
      const right = heights[index + (column < segments ? 1 : 0)];
      const back = heights[index - (row > 0 ? segments + 1 : 0)];
      const front = heights[index + (row < segments ? segments + 1 : 0)];
      const nx = left - right;
      const nz = back - front;
      const ny = 2 * step;
      const length = Math.hypot(nx, ny, nz) || 1;
      const normalY = ny / length;
      const color = terrainColorAt(x, z, height, normalY);
      mesh.positions.push(x, height, z);
      mesh.normals.push(nx / length, ny / length, nz / length);
      mesh.colors.push(color[0], color[1], color[2]);
      mesh.uvs.push(column / segments, row / segments);
    }
  }

  for (let row = 0; row < segments; row += 1) {
    for (let column = 0; column < segments; column += 1) {
      const a = row * (segments + 1) + column;
      const b = a + 1;
      const c = a + segments + 2;
      const d = a + segments + 1;
      mesh.indices.push(a, d, b, b, d, c);
    }
  }
  return finishMesh(mesh);
}

/**
 * RGBA height texture for the water shader: red is land height above the sea, green is the
 * sea floor depth. The sea needs it for turquoise shallows and surf along the coast.
 */
export function buildHeightTexture(size = 320) {
  const data = new Uint8Array(size * size * 4);
  const step = WORLD_SIZE / size;
  const half = WORLD_SIZE / 2;
  for (let row = 0; row < size; row += 1) {
    for (let column = 0; column < size; column += 1) {
      const height = heightAt(-half + (column + 0.5) * step, -half + (row + 0.5) * step);
      const index = (row * size + column) * 4;
      data[index] = Math.round(clamp(height / 600, 0, 1) * 255);
      data[index + 1] = Math.round(clamp(-height / 70, 0, 1) * 255);
      data[index + 2] = Math.round(clamp(height / 6, 0, 1) * 255);
      data[index + 3] = 255;
    }
  }
  return { data, width: size, height: size, center: [0, 0], size: WORLD_SIZE };
}

/** Runway end points in world space, used by the approach guide and the HUD. */
export function runwayEnds(strip) {
  const start = stripWorld(strip, -strip.length / 2, 0);
  const end = stripWorld(strip, strip.length / 2, 0);
  return {
    start: [start[0], strip.elevation, start[2]],
    end: [end[0], strip.elevation, end[2]],
    threshold: stripWorld(strip, -strip.length / 2 + 24, 0),
  };
}
