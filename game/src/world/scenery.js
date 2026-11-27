// Everything that gives the reach its scale: pine woods, cottage roofs, the airfield's
// hangar and tower, a lighthouse, wind turbines, buoys, a fishing boat, dirt roads and the
// painted runway surfaces with their threshold lights.

import {
  AIRSTRIPS, BOAT, BUOYS, LANDMARKS, stripWorld,
} from './geography.js';
import { heightAt, distanceToNearestStrip, slopeAt } from './terrain.js';
import {
  addBox, addCylinderY, addQuad, addTubeZ, addWing,
  createMesh, finishMesh, mergeMesh,
} from '../engine/mesh.js';
import { fbm2, mulberry32 } from '../core/math.js';
import { makeRunwayTexture } from '../engine/textures.js';

const COLORS = {
  pine: [0.075, 0.135, 0.07],
  pineLight: [0.12, 0.18, 0.08],
  trunk: [0.19, 0.13, 0.09],
  wall: [0.62, 0.56, 0.45],
  wallWarm: [0.70, 0.58, 0.42],
  roof: [0.34, 0.16, 0.11],
  roofDark: [0.22, 0.13, 0.10],
  metal: [0.36, 0.38, 0.36],
  concrete: [0.46, 0.45, 0.41],
  white: [0.78, 0.76, 0.68],
  red: [0.55, 0.10, 0.08],
  glass: [0.09, 0.16, 0.17],
  timber: [0.31, 0.22, 0.13],
};

function addTexturedQuad(mesh, corners, uv, color) {
  const [a, b, c, d] = corners;
  const normal = [0, 1, 0];
  const first = mesh.positions.length / 3;
  const uvs = [uv[0], uv[1], uv[2], uv[3]];
  const points = [a, b, c, d];
  for (let index = 0; index < 4; index += 1) {
    mesh.positions.push(points[index][0], points[index][1], points[index][2]);
    mesh.normals.push(normal[0], normal[1], normal[2]);
    mesh.colors.push(color[0], color[1], color[2]);
    mesh.uvs.push(uvs[index][0], uvs[index][1]);
  }
  // Wound counter-clockwise seen from above, the same way the terrain grid is, so the
  // painted runway faces the sky instead of being culled.
  mesh.indices.push(first, first + 2, first + 1, first, first + 3, first + 2);
}

function gabled(mesh, centre, size, yaw, wallColor, roofColor) {
  const [width, height, depth] = size;
  const local = createMesh();
  addBox(local, [0, height / 2, 0], [width, height, depth], wallColor);
  // A simple gabled roof: two slabs leaning against each other.
  const roofHeight = Math.min(width, depth) * 0.34;
  const half = width / 2 + 0.6;
  const eave = height;
  const ridge = height + roofHeight;
  const front = depth / 2 + 0.5;
  const back = -front;
  addQuad(local, [-half, eave, back], [half, eave, back], [0, ridge, back], [0, ridge, back], roofColor, [0, -1, 0]);
  addQuad(local, [-half, eave, front], [0, ridge, front], [0, ridge, front], [half, eave, front], roofColor, [0, 1, 0]);
  addQuad(local, [-half, eave, back], [0, ridge, back], [0, ridge, front], [-half, eave, front], roofColor, [-1, 0, 0]);
  addQuad(local, [half, eave, front], [0, ridge, front], [0, ridge, back], [half, eave, back], roofColor, [1, 0, 0]);
  mergeMesh(mesh, local, { position: centre, yaw });
  return ridge;
}

function addWindow(mesh, x, y, z, yaw, wide = 1.2, tall = 1.4) {
  const local = createMesh();
  addQuad(local, [-wide / 2, -tall / 2, 0], [wide / 2, -tall / 2, 0], [wide / 2, tall / 2, 0], [-wide / 2, tall / 2, 0], COLORS.glass, [0, 0, 1]);
  mergeMesh(mesh, local, { position: [x, y, z], yaw });
}

function addTree(mesh, x, z, scale, seed) {
  const random = mulberry32(seed);
  const y = heightAt(x, z);
  const local = createMesh();
  const trunkHeight = 2.2 * scale;
  addCylinderY(local, { x: 0, y: 0, z: 0, radius: 0.28 * scale, height: trunkHeight, color: COLORS.trunk, sides: 6 });
  const shade = random() * 0.5;
  const needle = [
    COLORS.pine[0] + shade * 0.05,
    COLORS.pine[1] + shade * 0.07,
    COLORS.pine[2] + shade * 0.02,
  ];
  const lighter = [
    COLORS.pineLight[0] + shade * 0.05,
    COLORS.pineLight[1] + shade * 0.06,
    COLORS.pineLight[2] + shade * 0.02,
  ];
  addCylinderY(local, { x: 0, y: trunkHeight * 0.55, z: 0, radius: 2.1 * scale, radiusTop: 0.12, height: 4.8 * scale, color: needle, sides: 7 });
  addCylinderY(local, { x: 0, y: trunkHeight * 0.55 + 2.5 * scale, z: 0, radius: 1.55 * scale, radiusTop: 0.05, height: 3.9 * scale, color: lighter, sides: 7 });
  mergeMesh(mesh, local, { position: [x, y, z], yaw: random() * Math.PI * 2 });
}

function scatterTrees(mesh) {
  const random = mulberry32(20261);
  let planted = 0;
  for (let attempt = 0; attempt < 16000 && planted < 820; attempt += 1) {
    const x = (random() - 0.5) * 10000;
    const z = (random() - 0.5) * 10000;
    const height = heightAt(x, z);
    if (height < 6 || height > 265) continue;
    const forest = fbm2(x, z, 501, 310, 3);
    if (forest < 0.02) continue;
    if (slopeAt(x, z) > 0.42) continue;
    if (distanceToNearestStrip(x, z) < 70) continue;
    if (Math.hypot(x - LANDMARKS.village.x, z - LANDMARKS.village.z) < 230) continue;
    if (Math.hypot(x - LANDMARKS.windfarm.x, z - LANDMARKS.windfarm.z) < 120) continue;
    addTree(mesh, x, z, 0.75 + random() * 0.9, attempt + 1);
    planted += 1;
  }
}

/** Runway paint, shoulders and apron for one strip. */
function buildRunway(strip) {
  const mesh = createMesh();
  const halfLength = strip.length / 2;
  const halfWidth = strip.width / 2;
  const y = strip.elevation;
  const shoulder = 3.2;
  const dirt = [0.33, 0.30, 0.25];
  const corners = [
    stripWorld(strip, -halfLength - shoulder, -halfWidth - shoulder),
    stripWorld(strip, halfLength + shoulder, -halfWidth - shoulder),
    stripWorld(strip, halfLength + shoulder, halfWidth + shoulder),
    stripWorld(strip, -halfLength - shoulder, halfWidth + shoulder),
  ].map(([x, , z]) => [x, y + 0.05, z]);
  addTexturedQuad(mesh, corners, [[0, 0], [1, 0], [1, 1], [0, 1]], dirt);

  const surface = [
    stripWorld(strip, -halfLength, -halfWidth),
    stripWorld(strip, halfLength, -halfWidth),
    stripWorld(strip, halfLength, halfWidth),
    stripWorld(strip, -halfLength, halfWidth),
  ].map(([x, , z]) => [x, y + 0.10, z]);
  addTexturedQuad(mesh, surface, [[0, 0], [1, 0], [1, 1], [0, 1]], [1, 1, 1]);

  // Apron beside the main field's hangar.
  if (strip.id === 'cormorant') {
    const apron = [
      stripWorld(strip, -30, 46), stripWorld(strip, 150, 46),
      stripWorld(strip, 150, 176), stripWorld(strip, -30, 176),
    ].map(([x, , z]) => [x, y + 0.11, z]);
    addTexturedQuad(mesh, apron, [[0, 0], [1, 0], [1, 1], [0, 1]], COLORS.concrete);
  }
  return {
    strip,
    mesh: finishMesh(mesh),
    texture: makeRunwayTexture(strip),
    lightPoints: runwayLights(strip),
  };
}

function runwayLights(strip) {
  const lights = [];
  const halfLength = strip.length / 2;
  for (let along = -halfLength + 30; along <= halfLength - 30; along += 62) {
    for (const side of [-1, 1]) {
      const [x, , z] = stripWorld(strip, along, side * (strip.width / 2 + 4));
      lights.push({ position: [x, strip.elevation + 0.9, z], color: [1.0, 0.72, 0.36], size: 1.8 });
    }
  }
  const threshold = stripWorld(strip, -halfLength + 18, 0);
  const approach = stripWorld(strip, -halfLength - 160, -14);
  const approachHeading = (strip.heading + 180) * (Math.PI / 180);
  for (let index = 0; index < 4; index += 1) {
    const offset = (index - 1.5) * 7;
    const x = approach[0] + Math.cos(approachHeading) * offset;
    const z = approach[2] + Math.sin(approachHeading) * offset;
    lights.push({
      position: [x, heightAt(x, z) + 1.4, z],
      color: index < 2 ? [1.0, 0.33, 0.2] : [0.95, 0.95, 0.86],
      size: 2.2,
    });
  }
  lights.push({ position: [threshold[0], strip.elevation + 2.4, threshold[2]], color: [0.55, 1.0, 0.72], size: 2.6 });
  return lights;
}

function buildAirfield(mesh, lights) {
  const strip = AIRSTRIPS[0];
  const y = strip.elevation;
  const hangarAt = stripWorld(strip, -40, 128);
  const towerAt = stripWorld(strip, 120, -96);

  // Hangar with a barrel-vault roof made from a low-sided tube.
  const hangar = createMesh();
  addBox(hangar, [0, 4.5, 0], [46, 9, 34], COLORS.metal, { topColor: [0.42, 0.43, 0.40] });
  const vault = createMesh();
  addTubeZ(vault, [
    { z: -18, rx: 11, ry: 6 }, { z: -9, rx: 11.4, ry: 6.4 }, { z: 9, rx: 11.4, ry: 6.4 }, { z: 18, rx: 11, ry: 6 },
  ], () => [0.40, 0.41, 0.38], 10, { capFront: true, capBack: true });
  mergeMesh(hangar, vault, { position: [0, 9.5, 0], roll: Math.PI / 2 });
  addBox(hangar, [0, 4.6, -17.4], [13, 9.2, 0.6], [0.20, 0.21, 0.20]);
  addQuad(hangar, [-23, 0.1, -13], [23, 0.1, -13], [23, 0.1, 13], [-23, 0.1, 13], [0.36, 0.35, 0.32], [0, 1, 0]);
  mergeMesh(mesh, hangar, { position: [hangarAt[0], y, hangarAt[2]], yaw: (strip.heading - 90) * (Math.PI / 180) });

  // Control tower: two concrete floors, a glass cab and a beacon.
  const tower = createMesh();
  addBox(tower, [0, 3.4, 0], [9, 6.8, 9], COLORS.white, { topColor: [0.62, 0.61, 0.56] });
  addBox(tower, [0, 7.6, 0], [5.4, 1.8, 5.4], COLORS.concrete);
  addBox(tower, [0, 9.4, 0], [7.6, 3.4, 7.6], COLORS.glass, { topColor: [0.12, 0.2, 0.21] });
  addBox(tower, [0, 11.4, 0], [8.4, 0.6, 8.4], COLORS.white);
  addCylinderY(tower, { x: 0, y: 11.6, z: 0, radius: 0.18, height: 7, color: COLORS.metal, sides: 5 });
  mergeMesh(mesh, tower, { position: [towerAt[0], heightAt(towerAt[0], towerAt[2]), towerAt[2]], yaw: 0.3 });
  lights.push({ position: [towerAt[0], heightAt(towerAt[0], towerAt[2]) + 19, towerAt[2]], color: [1.0, 0.3, 0.22], size: 2.4 });

  // Fuel tanks
  for (const offset of [-26, -6]) {
    const at = stripWorld(strip, 60 + offset, 150);
    addCylinderY(mesh, { x: at[0], y: heightAt(at[0], at[2]), z: at[2], radius: 5, height: 7, color: [0.55, 0.57, 0.52], sides: 12, topColor: [0.48, 0.5, 0.46] });
  }

  // Windsock
  const sockAt = stripWorld(strip, 190, -44);
  const sockY = heightAt(sockAt[0], sockAt[2]);
  addCylinderY(mesh, { x: sockAt[0], y: sockY, z: sockAt[2], radius: 0.16, height: 5.4, color: COLORS.metal, sides: 5 });
  const sock = createMesh();
  addCylinderY(sock, { x: 0, y: 0, z: 0, radius: 0.9, radiusTop: 0.36, height: 2.6, color: [0.85, 0.36, 0.12], sides: 8 });
  mergeMesh(mesh, sock, { position: [sockAt[0], sockY + 4.6, sockAt[2]], roll: Math.PI / 2, yaw: 0.6 });

  // Parked survey aeroplane silhouette on the apron (a distant cousin of the Kestrel).
  const parked = createMesh();
  addTubeZ(parked, [
    { z: -4.2, rx: 0.45, ry: 0.45 }, { z: -2.2, rx: 0.62, ry: 0.7 }, { z: 0, rx: 0.7, ry: 0.8 }, { z: 2.4, rx: 0.45, ry: 0.5 }, { z: 3.6, rx: 0.16, ry: 0.2 },
  ], (angle) => [0.55, 0.53, 0.44], 8);
  addWing(parked, { root: [0.3, 0.5, -0.2], tip: [4.6, 0.6, 0.2], chordRoot: 1.5, chordTip: 0.8, thicknessRoot: 0.22, thicknessTip: 0.1, colorTop: [0.55, 0.53, 0.44], colorBottom: [0.36, 0.35, 0.30], dihedral: 0.2 });
  addWing(parked, { root: [-0.3, 0.5, -0.2], tip: [-4.6, 0.6, 0.2], chordRoot: 1.5, chordTip: 0.8, thicknessRoot: 0.22, thicknessTip: 0.1, colorTop: [0.55, 0.53, 0.44], colorBottom: [0.36, 0.35, 0.30], dihedral: 0.2 });
  addWing(parked, { root: [0.1, 0.7, 2.8], tip: [1.9, 0.9, 2.9], chordRoot: 1.0, chordTip: 0.5, thicknessRoot: 0.14, thicknessTip: 0.07, colorTop: [0.55, 0.53, 0.44], colorBottom: [0.34, 0.33, 0.29] });
  addWing(parked, { root: [-0.1, 0.7, 2.8], tip: [-1.9, 0.9, 2.9], chordRoot: 1.0, chordTip: 0.5, thicknessRoot: 0.14, thicknessTip: 0.07, colorTop: [0.55, 0.53, 0.44], colorBottom: [0.34, 0.33, 0.29] });
  addWing(parked, { root: [0, 0.7, 2.6], tip: [0, 2.1, 3.1], chordRoot: 1.2, chordTip: 0.6, thicknessRoot: 0.1, thicknessTip: 0.06, colorTop: [0.55, 0.53, 0.44], colorBottom: [0.34, 0.33, 0.29] });
  const parkedAt = stripWorld(strip, 70, 118);
  mergeMesh(mesh, parked, { position: [parkedAt[0], y + 1.7, parkedAt[2]], yaw: (strip.heading + 200) * (Math.PI / 180) });
}

function buildVillage(mesh, lights) {
  const random = mulberry32(881);
  const centre = LANDMARKS.village;
  for (let house = 0; house < 13; house += 1) {
    const angle = random() * Math.PI * 2;
    const distance = 30 + random() * centre.radius;
    const x = centre.x + Math.cos(angle) * distance;
    const z = centre.z + Math.sin(angle) * distance * 0.7;
    const ground = heightAt(x, z);
    if (ground < 1.5) continue;
    const size = [8 + random() * 4, 4.2 + random() * 1.6, 7 + random() * 3];
    gabled(mesh, [x, ground, z], size, random() * 0.7 - 0.35, random() > 0.5 ? COLORS.wall : COLORS.wallWarm, random() > 0.4 ? COLORS.roof : COLORS.roofDark);
    addWindow(mesh, x, ground + 2.4, z + size[2] / 2 + 0.02, 0);
    lights.push({ position: [x, ground + 2.4, z + size[2] / 2 + 0.6], color: [1.0, 0.72, 0.36], size: 1.4 });
  }

  // Chapel with a slim bell tower, the village's landmark from the air.
  const chapelX = centre.x + 70;
  const chapelZ = centre.z - 60;
  const chapelY = heightAt(chapelX, chapelZ);
  gabled(mesh, [chapelX, chapelY, chapelZ], [12, 5.4, 18], 0.2, COLORS.wall, COLORS.roofDark);
  addBox(mesh, [chapelX - 8, chapelY + 8, chapelZ - 6], [5, 16, 5], COLORS.wall);
  addCylinderY(mesh, { x: chapelX - 8, y: chapelY + 16, z: chapelZ - 6, radius: 2.8, radiusTop: 0.1, height: 8, color: COLORS.roofDark, sides: 8 });
  lights.push({ position: [chapelX - 8, chapelY + 13, chapelZ - 6], color: [1.0, 0.78, 0.44], size: 1.6 });

  // Fishing boat moored off the harbour.
  const boat = createMesh();
  addBox(boat, [0, 1.0, 0], [5.6, 2.2, 15], [0.52, 0.31, 0.20]);
  addBox(boat, [0, 1.2, -7.8], [3.0, 1.8, 3.6], [0.52, 0.31, 0.20]);
  addBox(boat, [0, 2.5, 1.4], [3.2, 2.6, 4.6], [0.72, 0.70, 0.60]);
  addBox(boat, [0, 3.2, -2.6], [0.24, 7.5, 0.24], COLORS.metal);
  const boatGround = 0.4;
  mergeMesh(mesh, boat, { position: [BOAT.x, boatGround, BOAT.z], yaw: (BOAT.heading * Math.PI) / 180 });
  lights.push({ position: [BOAT.x, 6.4, BOAT.z], color: [1.0, 0.85, 0.60], size: 1.6 });
}

function buildLighthouse(mesh, lights) {
  const { x, z } = LANDMARKS.lighthouse;
  const ground = heightAt(x, z);
  const base = Math.max(2, ground);
  const stripe = 5.2;
  for (let band = 0; band < 4; band += 1) {
    addCylinderY(mesh, {
      x, y: base + band * stripe, z,
      radius: 3.4 - band * 0.42, radiusTop: 3.4 - (band + 1) * 0.42,
      height: stripe, color: band % 2 === 0 ? [0.82, 0.80, 0.74] : COLORS.red, sides: 14,
    });
  }
  const lampY = base + 4 * stripe + 1.2;
  addCylinderY(mesh, { x, y: base + 4 * stripe, z, radius: 3.0, height: 1.2, color: [0.24, 0.25, 0.24], sides: 14 });
  addCylinderY(mesh, { x, y: lampY, z, radius: 1.7, height: 2.6, color: [0.42, 0.5, 0.5], sides: 10 });
  addCylinderY(mesh, { x, y: lampY + 2.6, z, radius: 2.2, radiusTop: 0.2, height: 2.6, color: COLORS.red, sides: 10 });
  lights.push({ position: [x, lampY + 1.4, z], color: [1.0, 0.86, 0.55], size: 7.5, beacon: true });
  lights.push({ position: [x, lampY + 1.4, z], color: [1.0, 0.7, 0.3], size: 3.2 });
}

function buildWindFarm(mesh) {
  const farm = LANDMARKS.windfarm;
  for (let index = 0; index < farm.count; index += 1) {
    const angle = farm.heading * (Math.PI / 180);
    const x = farm.x + Math.cos(angle) * index * 95;
    const z = farm.z + Math.sin(angle) * index * 95;
    const ground = heightAt(x, z);
    addCylinderY(mesh, { x, y: ground, z, radius: 1.5, radiusTop: 0.8, height: 46, color: [0.78, 0.77, 0.70], sides: 8 });
    addBox(mesh, [x, ground + 46.4, z], [2.4, 2.0, 5.2], [0.72, 0.72, 0.68]);
    const rotor = createMesh();
    for (let blade = 0; blade < 3; blade += 1) {
      const bladeMesh = createMesh();
      addBox(bladeMesh, [0, 0, 12], [1.1, 0.3, 24], [0.85, 0.85, 0.82]);
      mergeMesh(rotor, bladeMesh, { roll: (blade * Math.PI * 2) / 3 });
    }
    mergeMesh(mesh, rotor, { position: [x, ground + 46.4, z + 2.6], roll: 0.4 });
  }
}

function buildWaterProps(mesh, lights) {
  for (const buoy of BUOYS) {
    const y = 0.2;
    addCylinderY(mesh, { x: buoy.x, y, z: buoy.z, radius: 1.2, radiusTop: 0.9, height: 2.6, color: buoy.color === 'red' ? COLORS.red : [0.12, 0.36, 0.24], sides: 8 });
    addCylinderY(mesh, { x: buoy.x, y: y + 2.6, z: buoy.z, radius: 0.5, radiusTop: 0.1, height: 1.6, color: [0.75, 0.73, 0.66], sides: 6 });
    lights.push({
      position: [buoy.x, 4.6, buoy.z],
      color: buoy.color === 'red' ? [1.0, 0.25, 0.18] : [0.25, 1.0, 0.5],
      size: 2.0,
    });
  }

  // Stone pier reaching into the bay.
  const harbour = LANDMARKS.harbour;
  const angle = (harbour.heading * Math.PI) / 180;
  for (let step = 0; step < 16; step += 1) {
    const distance = 30 + step * 11;
    const x = harbour.x + Math.sin(angle) * distance;
    const z = harbour.z - Math.cos(angle) * distance;
    addBox(mesh, [x, 1.7, z], [10, 1.6, 7], step % 2 === 0 ? [0.40, 0.38, 0.33] : [0.35, 0.34, 0.30]);
    if (step % 4 === 0) addCylinderY(mesh, { x, y: -1.2, z, radius: 0.7, height: 4, color: [0.28, 0.26, 0.23], sides: 6 });
  }
}

function buildRoad(mesh, points, width, color) {
  const samples = [];
  for (let index = 1; index < points.length; index += 1) {
    const [ax, az] = points[index - 1];
    const [bx, bz] = points[index];
    const segments = 22;
    for (let step = 0; step < segments; step += 1) {
      const t = step / segments;
      const x = ax + (bx - ax) * t;
      const z = az + (bz - az) * t;
      // A gentle S-curve so the road reads as built rather than ruled.
      const sway = Math.sin((index + t) * 2.2) * Math.min(80, Math.hypot(bx - ax, bz - az) * 0.18);
      samples.push([x + sway, z]);
    }
  }
  for (let index = 1; index < samples.length; index += 1) {
    const previous = samples[index - 1];
    const current = samples[index];
    const dx = current[0] - previous[0];
    const dz = current[1] - previous[1];
    const length = Math.hypot(dx, dz) || 1;
    const nx = (-dz / length) * width * 0.5;
    const nz = (dx / length) * width * 0.5;
    const a = [previous[0] + nx, heightAt(previous[0] + nx, previous[1] + nz) + 0.25, previous[1] + nz];
    const b = [current[0] + nx, heightAt(current[0] + nx, current[1] + nz) + 0.25, current[1] + nz];
    const c = [current[0] - nx, heightAt(current[0] - nx, current[1] - nz) + 0.25, current[1] - nz];
    const d = [previous[0] - nx, heightAt(previous[0] - nx, previous[1] - nz) + 0.25, previous[1] - nz];
    addQuad(mesh, a, b, c, d, color, [0, 1, 0]);
  }
}

/** Build every static prop once. Returns meshes plus points of light for the renderer. */
export function buildScenery() {
  const trees = createMesh();
  const buildings = createMesh();
  const lights = [];
  scatterTrees(trees);
  buildAirfield(buildings, lights);
  buildVillage(buildings, lights);
  buildLighthouse(buildings, lights);
  buildWindFarm(buildings);
  buildWaterProps(buildings, lights);
  buildRoad(buildings, [[-690, 930], [-560, 800], [-620, 690]], 6, [0.36, 0.30, 0.22]);
  buildRoad(buildings, [[-690, 960], [-1050, 1120], [-1500, 1180]], 5, [0.34, 0.29, 0.21]);
  buildRoad(buildings, [[-620, 690], [-300, 560], [120, 520]], 4.5, [0.34, 0.29, 0.21]);

  const runways = AIRSTRIPS.map(buildRunway);
  return {
    trees: finishMesh(trees),
    buildings: finishMesh(buildings),
    runways,
    lights,
  };
}
