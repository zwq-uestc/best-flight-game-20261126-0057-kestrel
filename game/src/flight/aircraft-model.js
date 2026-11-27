// The Kestrel K-7 model itself: a chunky bush aeroplane with a cream fuselage, ochre belly,
// teal cheatline, bubble canopy, fixed gear and a three-bladed propeller. Built from the same
// primitives as the scenery so it needs no asset files.

import {
  addBox, addConeZ, addCylinderY, addQuad, addTubeZ, addWing,
  createMesh, finishMesh, mergeMesh,
} from '../engine/mesh.js';

export const LIVERIES = [
  {
    id: 'kestrel',
    name: 'Survey cream',
    cream: [0.84, 0.79, 0.65],
    belly: [0.62, 0.38, 0.17],
    accent: [0.075, 0.30, 0.31],
    dark: [0.10, 0.11, 0.10],
    glass: [0.07, 0.13, 0.14],
    spinner: [0.78, 0.48, 0.16],
  },
  {
    id: 'rival-teal',
    name: 'Regatta teal',
    cream: [0.42, 0.72, 0.68],
    belly: [0.10, 0.36, 0.38],
    accent: [0.85, 0.55, 0.16],
    dark: [0.09, 0.12, 0.12],
    glass: [0.06, 0.12, 0.14],
    spinner: [0.86, 0.66, 0.24],
  },
  {
    id: 'rival-rust',
    name: 'Regatta rust',
    cream: [0.83, 0.55, 0.34],
    belly: [0.42, 0.14, 0.09],
    accent: [0.88, 0.82, 0.66],
    dark: [0.12, 0.10, 0.09],
    glass: [0.07, 0.12, 0.13],
    spinner: [0.20, 0.20, 0.19],
  },
];

function addVerticalFin(mesh, spec) {
  const { z0, z1, y0, y1, thickness, color, colorDark } = spec;
  const half = thickness / 2;
  const leadingRoot = z0;
  const trailingRoot = z1;
  const leadingTip = z0 + 0.55;
  const trailingTip = z1 - 0.75;
  addQuad(mesh,
    [half, y0, leadingRoot], [half, y0, trailingRoot], [half, y1, trailingTip], [half, y1, leadingTip],
    color, [1, 0, 0]);
  addQuad(mesh,
    [-half, y0, trailingRoot], [-half, y0, leadingRoot], [-half, y1, leadingTip], [-half, y1, trailingTip],
    color, [-1, 0, 0]);
  addQuad(mesh,
    [-half, y1, leadingTip], [half, y1, leadingTip], [half, y1, trailingTip], [-half, y1, trailingTip],
    colorDark, [0, 0.2, -1]);
  addQuad(mesh,
    [-half, y0, leadingRoot], [half, y0, leadingRoot], [half, y1, leadingTip], [-half, y1, leadingTip],
    color, [0, 0, -1]);
  addQuad(mesh,
    [half, y0, trailingRoot], [-half, y0, trailingRoot], [-half, y1, trailingTip], [half, y1, trailingTip],
    colorDark, [0, 0, 1]);
}

function addWheel(mesh, x, y, z, radius, width, color, hubColor) {
  const wheel = createMesh();
  addCylinderY(wheel, { x: 0, y: -width / 2, z: 0, radius, height: width, color, sides: 10, topColor: color });
  addCylinderY(wheel, { x: 0, y: -width / 2 - 0.02, z: 0, radius: radius * 0.42, height: width + 0.06, color: hubColor, sides: 8 });
  mergeMesh(mesh, wheel, { position: [x, y, z], roll: Math.PI / 2 });
}

/** Build the complete aeroplane. The propeller is returned apart so it can spin. */
export function buildKestrel(livery, options = {}) {
  const body = createMesh();
  const scale = options.scale ?? 1;

  // Fuselage: a lofted tube tapering to the tail.
  addTubeZ(body, [
    { z: -4.55, rx: 0.16, ry: 0.16 },
    { z: -4.25, rx: 0.56, ry: 0.55 },
    { z: -3.55, rx: 0.70, ry: 0.72 },
    { z: -2.70, rx: 0.70, ry: 0.80 },
    { z: -1.55, rx: 0.66, ry: 0.84 },
    { z: -0.10, rx: 0.62, ry: 0.80 },
    { z: 1.20, rx: 0.52, ry: 0.62 },
    { z: 2.50, rx: 0.36, ry: 0.44 },
    { z: 3.65, rx: 0.22, ry: 0.27 },
    { z: 4.75, rx: 0.08, ry: 0.11 },
  ], (angle) => {
    const upward = Math.sin(angle * Math.PI * 2);
    if (upward > 0.55) return livery.cream;
    if (upward < -0.3) return livery.belly;
    if (upward > -0.12 && upward < 0.2) return livery.accent;
    return livery.cream;
  }, 16, { capFront: true, capBack: true });

  // Cowling ring and exhaust
  addTubeZ(body, [
    { z: -4.02, rx: 0.73, ry: 0.72 }, { z: -3.86, rx: 0.74, ry: 0.73 },
  ], () => livery.dark, 16);
  addBox(body, [0.62, -0.18, -3.3], [0.22, 0.16, 0.9], livery.dark);

  // Spinner
  addConeZ(body, { z: -4.55, radius: 0.28, length: 0.55, color: livery.spinner, sides: 12, direction: -1 });

  // Bubble canopy sitting on the fuselage spine
  addTubeZ(body, [
    { z: -3.05, rx: 0.30, ry: 0.16, y: 0.55 },
    { z: -2.55, rx: 0.46, ry: 0.34, y: 0.60 },
    { z: -1.75, rx: 0.50, ry: 0.40, y: 0.62 },
    { z: -1.05, rx: 0.40, ry: 0.32, y: 0.60 },
    { z: -0.62, rx: 0.24, ry: 0.18, y: 0.58 },
  ], () => livery.glass, 10);
  // Canopy frame rails
  addBox(body, [0.47, 0.62, -1.8], [0.05, 0.06, 2.1], livery.cream);
  addBox(body, [-0.47, 0.62, -1.8], [0.05, 0.06, 2.1], livery.cream);

  // Wings: low, tapered, with dihedral and a little sweep.
  for (const side of [-1, 1]) {
    addWing(body, {
      root: [side * 0.52, -0.26, 0.15],
      tip: [side * 5.35, -0.30, 0.6],
      chordRoot: 2.0,
      chordTip: 1.15,
      thicknessRoot: 0.28,
      thicknessTip: 0.10,
      colorTop: livery.cream,
      colorBottom: livery.belly,
      dihedral: 0.3,
      sweep: 0.34,
      uvScale: 0.3,
    });
    addBox(body, [side * 5.33, 0.02, 0.55], [0.5, 0.09, 0.5], livery.accent);
    addBox(body, [side * 2.1, -0.02, 0.95], [0.9, 0.05, 0.2], livery.accent);
    // Wing struts
    addBox(body, [side * 1.55, -0.62, -0.45], [0.08, 0.5, 0.08], livery.dark);
    addBox(body, [side * 3.6, -0.72, -0.1], [0.07, 0.9, 0.07], livery.dark);
  }

  // Tailplane and fin
  addWing(body, {
    root: [0, 0.32, 4.15], tip: [1.95, 0.45, 4.35], chordRoot: 0.95, chordTip: 0.55,
    thicknessRoot: 0.14, thicknessTip: 0.06, colorTop: livery.cream, colorBottom: livery.belly, dihedral: 0.12,
  });
  addWing(body, {
    root: [0, 0.32, 4.15], tip: [-1.95, 0.45, 4.35], chordRoot: 0.95, chordTip: 0.55,
    thicknessRoot: 0.14, thicknessTip: 0.06, colorTop: livery.cream, colorBottom: livery.belly, dihedral: 0.12,
  });
  addVerticalFin(body, {
    z0: 3.1, z1: 4.85, y0: 0.1, y1: 2.05, thickness: 0.13,
    color: livery.cream, colorDark: livery.accent,
  });
  addBox(body, [0, 1.55, 4.35], [0.05, 0.9, 0.14], livery.accent);

  // Fixed gear: two main legs with wheels and a tailwheel.
  for (const side of [-1, 1]) {
    addBox(body, [side * 1.15, -1.05, -0.35], [0.12, 1.0, 0.16], livery.dark);
    addBox(body, [side * 1.55, -0.55, -0.32], [0.8, 0.09, 0.12], livery.dark);
    addWheel(body, side * 1.52, -1.62, -0.3, 0.36, 0.24, livery.dark, livery.cream);
  }
  addBox(body, [0, -0.62, 4.18], [0.09, 1.0, 0.09], livery.dark);
  addWheel(body, 0, -1.18, 4.18, 0.22, 0.16, livery.dark, livery.cream);

  // Antenna and pitot
  addBox(body, [0, 0.9, 0.9], [0.03, 0.55, 0.03], livery.dark);
  addBox(body, [1.6, -0.35, -1.2], [0.03, 0.03, 0.75], livery.dark);

  const prop = createMesh();
  for (let blade = 0; blade < 3; blade += 1) {
    const bladeMesh = createMesh();
    addBox(bladeMesh, [0, 0, 0.06], [0.16, 0.08, 0.12], livery.dark);
    // A blade: a thin tapered plank reaching up from the hub.
    addQuad(bladeMesh,
      [-0.09, 0.15, 0.02], [0.09, 0.15, 0.02], [0.05, 1.42, 0.10], [-0.05, 1.42, 0.10],
      livery.dark, [0, 0, 1]);
    addQuad(bladeMesh,
      [0.05, 1.42, 0.10], [-0.05, 1.42, 0.10], [-0.09, 0.15, 0.02], [0.09, 0.15, 0.02],
      livery.dark, [0, 0, -1]);
    mergeMesh(prop, bladeMesh, { roll: (blade * Math.PI * 2) / 3 });
  }

  const navLights = {
    left: finishMesh(singleBox([-5.3, 0.12, 0.7], [0.18, 0.12, 0.18])),
    right: finishMesh(singleBox([5.3, 0.12, 0.7], [0.18, 0.12, 0.18])),
    tail: finishMesh(singleBox([0, 0.95, 4.9], [0.12, 0.12, 0.12])),
  };

  return {
    body: finishMesh(body),
    prop: finishMesh(prop),
    navLights,
    nose: [0, 0.05, -4.9],
    scale,
  };
}

function singleBox(centre, size) {
  const mesh = createMesh();
  addBox(mesh, centre, size, [1, 1, 1]);
  return mesh;
}
