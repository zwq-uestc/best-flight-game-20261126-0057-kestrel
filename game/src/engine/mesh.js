// Geometry cooked in JavaScript and uploaded once: boxes, tubes, wings, cones, tori and
// spheres, plus a merge helper so hundreds of trees or a whole hangar cost one draw call.
// Every vertex carries position, normal, colour and UV; models are flat-shaded on purpose.

export function createMesh() {
  return { positions: [], normals: [], colors: [], uvs: [], indices: [] };
}

export function addVertex(mesh, position, normal, color, uv) {
  mesh.positions.push(position[0], position[1], position[2]);
  mesh.normals.push(normal[0], normal[1], normal[2]);
  mesh.colors.push(color[0], color[1], color[2]);
  mesh.uvs.push(uv ? uv[0] : 0, uv ? uv[1] : 0);
  return mesh.positions.length / 3 - 1;
}

export function addTriangle(mesh, a, b, c, color, uvs) {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = normalize(cross(ab, ac));
  const first = mesh.positions.length / 3;
  addVertex(mesh, a, n, color, uvs && uvs[0]);
  addVertex(mesh, b, n, color, uvs && uvs[1]);
  addVertex(mesh, c, n, color, uvs && uvs[2]);
  mesh.indices.push(first, first + 1, first + 2);
}

/** A quad in CCW winding; `hint` flips it so the visible face points the way it should. */
export function addQuad(mesh, a, b, c, d, color, hint, uvScale = 1) {
  let normal = normalize(cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [d[0] - a[0], d[1] - a[1], d[2] - a[2]]));
  if (hint && normal[0] * hint[0] + normal[1] * hint[1] + normal[2] * hint[2] < 0) {
    const swap = b;
    b = d;
    d = swap;
    normal = [-normal[0], -normal[1], -normal[2]];
  }
  const width = distance(a, b) * uvScale;
  const height = distance(a, d) * uvScale;
  const first = mesh.positions.length / 3;
  const uvA = [0, 0];
  const uvB = [width, 0];
  const uvC = [width, height];
  const uvD = [0, height];
  addVertex(mesh, a, normal, color, uvA);
  addVertex(mesh, b, normal, color, uvB);
  addVertex(mesh, c, normal, color, uvC);
  addVertex(mesh, d, normal, color, uvD);
  mesh.indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
}

export function addBox(mesh, centre, size, color, options = {}) {
  const [cx, cy, cz] = centre;
  const [hx, hy, hz] = [size[0] / 2, size[1] / 2, size[2] / 2];
  const top = options.topColor || color;
  const bottom = options.bottomColor || color;
  const p = [
    [cx + hx, cy - hy, cz - hz], [cx + hx, cy + hy, cz - hz], [cx + hx, cy + hy, cz + hz], [cx + hx, cy - hy, cz + hz],
    [cx - hx, cy + hy, cz - hz], [cx - hx, cy - hy, cz - hz], [cx - hx, cy - hy, cz + hz], [cx - hx, cy + hy, cz + hz],
    [cx - hx, cy + hy, cz + hz], [cx + hx, cy + hy, cz + hz], [cx + hx, cy + hy, cz - hz], [cx - hx, cy + hy, cz - hz],
    [cx - hx, cy - hy, cz - hz], [cx + hx, cy - hy, cz - hz], [cx + hx, cy - hy, cz + hz], [cx - hx, cy - hy, cz + hz],
    [cx + hx, cy - hy, cz - hz], [cx - hx, cy - hy, cz - hz], [cx - hx, cy + hy, cz - hz], [cx + hx, cy + hy, cz - hz],
    [cx - hx, cy - hy, cz + hz], [cx + hx, cy - hy, cz + hz], [cx + hx, cy + hy, cz + hz], [cx - hx, cy + hy, cz + hz],
  ];
  addQuad(mesh, p[0], p[1], p[2], p[3], color, [1, 0, 0]);
  addQuad(mesh, p[4], p[5], p[6], p[7], color, [-1, 0, 0]);
  addQuad(mesh, p[8], p[9], p[10], p[11], top, [0, 1, 0]);
  addQuad(mesh, p[12], p[13], p[14], p[15], bottom, [0, -1, 0]);
  addQuad(mesh, p[16], p[17], p[18], p[19], color, [0, 0, -1]);
  addQuad(mesh, p[20], p[21], p[22], p[23], color, [0, 0, 1]);
}

/**
 * A fuselage-like tube along Z. Each section is {z, rx, ry, y?}; `colorAt(angle, section)`
 * returns the vertex colour, letting the belly and spine be painted differently.
 */
export function addTubeZ(mesh, sections, colorAt, sides = 14, options = {}) {
  const rings = [];
  for (const section of sections) {
    const ring = [];
    for (let side = 0; side <= sides; side += 1) {
      const angle = (side / sides) * Math.PI * 2;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const position = [cos * (section.rx ?? section.r), (sin * (section.ry ?? section.r)) + (section.y ?? 0), section.z];
      const normal = normalize([cos / (section.rx ?? section.r), sin / (section.ry ?? section.r), 0]);
      ring.push({ position, normal, angle, color: colorAt(side === sides ? 0 : side / sides, section) });
    }
    rings.push(ring);
  }
  for (let sectionIndex = 0; sectionIndex < sections.length - 1; sectionIndex += 1) {
    const front = rings[sectionIndex];
    const back = rings[sectionIndex + 1];
    for (let side = 0; side < sides; side += 1) {
      const a = front[side];
      const b = front[side + 1];
      const c = back[side + 1];
      const d = back[side];
      const first = mesh.positions.length / 3;
      addVertex(mesh, a.position, a.normal, a.color, [side / sides, front[0].position[2]]);
      addVertex(mesh, b.position, b.normal, b.color, [(side + 1) / sides, front[0].position[2]]);
      addVertex(mesh, c.position, c.normal, c.color, [(side + 1) / sides, back[0].position[2]]);
      addVertex(mesh, d.position, d.normal, d.color, [side / sides, back[0].position[2]]);
      mesh.indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
    }
  }
  if (options.capFront) {
    const ring = rings[0];
    const centre = [0, sections[0].y ?? 0, sections[0].z];
    for (let side = 0; side < sides; side += 1) {
      addTriangle(mesh, centre, ring[side].position, ring[side + 1].position, ring[side].color);
    }
  }
  if (options.capBack) {
    const ring = rings[rings.length - 1];
    const last = sections[sections.length - 1];
    const centre = [0, last.y ?? 0, last.z];
    for (let side = 0; side < sides; side += 1) {
      addTriangle(mesh, centre, ring[side + 1].position, ring[side].position, ring[side].color);
    }
  }
}

/** A tapered wing (or tailplane): flat surfaces plus leading and trailing edges. */
export function addWing(mesh, spec) {
  const {
    root, tip, chordRoot, chordTip, thicknessRoot, thicknessTip,
    colorTop, colorBottom, sweep = 0, dihedral = 0, uvScale = 0.25,
  } = spec;
  const rootLeading = [root[0], root[1], root[2] - chordRoot / 2];
  const rootTrailing = [root[0], root[1], root[2] + chordRoot / 2];
  const tipLeading = [tip[0], tip[1] + dihedral, tip[2] - chordTip / 2 - sweep];
  const tipTrailing = [tip[0], tip[1] + dihedral, tip[2] + chordTip / 2 - sweep];
  const top = thicknessRoot / 2;
  const tipTop = thicknessTip / 2;
  const up = [0, 1, 0];
  const down = [0, -1, 0];

  addQuad(mesh,
    [rootLeading[0], rootLeading[1] + top, rootLeading[2]],
    [rootTrailing[0], rootTrailing[1] + top, rootTrailing[2]],
    [tipTrailing[0], tipTrailing[1] + tipTop, tipTrailing[2]],
    [tipLeading[0], tipLeading[1] + tipTop, tipLeading[2]], colorTop, up, uvScale);
  addQuad(mesh,
    [rootTrailing[0], rootTrailing[1] - top, rootTrailing[2]],
    [rootLeading[0], rootLeading[1] - top, rootLeading[2]],
    [tipLeading[0], tipLeading[1] - tipTop, tipLeading[2]],
    [tipTrailing[0], tipTrailing[1] - tipTop, tipTrailing[2]], colorBottom, down, uvScale);
  addQuad(mesh,
    [rootLeading[0], rootLeading[1] + top, rootLeading[2]],
    [tipLeading[0], tipLeading[1] + tipTop, tipLeading[2]],
    [tipLeading[0], tipLeading[1] - tipTop, tipLeading[2]],
    [rootLeading[0], rootLeading[1] - top, rootLeading[2]], colorBottom, [0, 0, -1], uvScale);
  addQuad(mesh,
    [rootTrailing[0], rootTrailing[1] - top, rootTrailing[2]],
    [tipTrailing[0], tipTrailing[1] - tipTop, tipTrailing[2]],
    [tipTrailing[0], tipTrailing[1] + tipTop, tipTrailing[2]],
    [rootTrailing[0], rootTrailing[1] + top, rootTrailing[2]], colorBottom, [0, 0, 1], uvScale);
  addQuad(mesh,
    [tipLeading[0], tipLeading[1] + tipTop, tipLeading[2]],
    [tipTrailing[0], tipTrailing[1] + tipTop, tipTrailing[2]],
    [tipTrailing[0], tipTrailing[1] - tipTop, tipTrailing[2]],
    [tipLeading[0], tipLeading[1] - tipTop, tipLeading[2]], colorTop, [Math.sign(tip[0] - root[0]), 0, 0], uvScale);
}

export function addCylinderY(mesh, spec) {
  const { x, y, z, radius, height, color, topColor = color, sides = 12, radiusTop = radius } = spec;
  const rings = [];
  for (let side = 0; side <= sides; side += 1) {
    const angle = (side / sides) * Math.PI * 2;
    rings.push([x + Math.cos(angle) * radius, z + Math.sin(angle) * radius, angle]);
  }
  for (let side = 0; side < sides; side += 1) {
    const a = rings[side];
    const b = rings[side + 1];
    const bottomA = [a[0], y, a[1]];
    const bottomB = [b[0], y, b[1]];
    const topA = [x + Math.cos(a[2]) * radiusTop, y + height, z + Math.sin(a[2]) * radiusTop];
    const topB = [x + Math.cos(b[2]) * radiusTop, y + height, z + Math.sin(b[2]) * radiusTop];
    addQuad(mesh, bottomA, topA, topB, bottomB, color,
      [Math.cos((a[2] + b[2]) / 2), 0, Math.sin((a[2] + b[2]) / 2)], 0.2);
    addTriangle(mesh, [x, y + height, z], topA, topB, topColor);
  }
}

export function addConeZ(mesh, spec) {
  const { z, y = 0, radius, length, color, sides = 12, direction = -1 } = spec;
  const baseZ = z;
  const tipZ = z + length * direction;
  for (let side = 0; side < sides; side += 1) {
    const a = (side / sides) * Math.PI * 2;
    const b = ((side + 1) / sides) * Math.PI * 2;
    addTriangle(mesh,
      [0, y, tipZ],
      [Math.cos(a) * radius, y + Math.sin(a) * radius, baseZ],
      [Math.cos(b) * radius, y + Math.sin(b) * radius, baseZ], color);
  }
}

export function addDiscZ(mesh, spec) {
  const { z, radius, color, sides = 24, y = 0, flip = false } = spec;
  for (let side = 0; side < sides; side += 1) {
    const a = (side / sides) * Math.PI * 2;
    const b = ((side + 1) / sides) * Math.PI * 2;
    if (flip) {
      addTriangle(mesh, [0, y, z], [Math.cos(b) * radius, y + Math.sin(b) * radius, z], [Math.cos(a) * radius, y + Math.sin(a) * radius, z], color);
    } else {
      addTriangle(mesh, [0, y, z], [Math.cos(a) * radius, y + Math.sin(a) * radius, z], [Math.cos(b) * radius, y + Math.sin(b) * radius, z], color);
    }
  }
}

export function addSphere(mesh, centre, radius, color, segments = 10, squash = 1) {
  for (let latitude = 0; latitude < segments; latitude += 1) {
    const phi0 = (latitude / segments) * Math.PI;
    const phi1 = ((latitude + 1) / segments) * Math.PI;
    for (let longitude = 0; longitude < segments; longitude += 1) {
      const theta0 = (longitude / segments) * Math.PI * 2;
      const theta1 = ((longitude + 1) / segments) * Math.PI * 2;
      const point = (phi, theta) => [
        centre[0] + radius * Math.sin(phi) * Math.cos(theta),
        centre[1] + radius * Math.cos(phi) * squash,
        centre[2] + radius * Math.sin(phi) * Math.sin(theta),
      ];
      addQuad(mesh, point(phi0, theta0), point(phi1, theta0), point(phi1, theta1), point(phi0, theta1), color);
    }
  }
}

/** Copy `source` into `target`, optionally moved, turned, scaled or mirrored. */
export function mergeMesh(target, source, transform = {}) {
  const yaw = transform.yaw || 0;
  const roll = transform.roll || 0;
  const pitch = transform.pitch || 0;
  const scale = transform.scale ?? 1;
  const scaleY = transform.scaleY ?? scale;
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const cosR = Math.cos(roll);
  const sinR = Math.sin(roll);
  const cosP = Math.cos(pitch);
  const sinP = Math.sin(pitch);
  const offset = target.positions.length / 3;
  const position = transform.position || [0, 0, 0];
  for (let index = 0; index < source.positions.length; index += 3) {
    let x = source.positions[index] * scale;
    let y = source.positions[index + 1] * scaleY;
    let z = source.positions[index + 2] * scale;
    // roll about Z, pitch about X, yaw about Y
    let x1 = x * cosR - y * sinR;
    let y1 = x * sinR + y * cosR;
    const z1 = z;
    const y2 = y1 * cosP - z1 * sinP;
    const z2 = y1 * sinP + z1 * cosP;
    x = x1 * cosY + z2 * sinY;
    z = -x1 * sinY + z2 * cosY;
    target.positions.push(x + position[0], y2 + position[1], z + position[2]);

    let nx = source.normals[index];
    let ny = source.normals[index + 1];
    let nz = source.normals[index + 2];
    let nx1 = nx * cosR - ny * sinR;
    let ny1 = nx * sinR + ny * cosR;
    const ny2 = ny1 * cosP - nz * sinP;
    const nz2 = ny1 * sinP + nz * cosP;
    nx = nx1 * cosY + nz2 * sinY;
    nz = -nx1 * sinY + nz2 * cosY;
    target.normals.push(nx, ny2, nz);
  }
  const count = source.positions.length / 3;
  for (let index = 0; index < count; index += 1) {
    target.colors.push(source.colors[index * 3], source.colors[index * 3 + 1], source.colors[index * 3 + 2]);
    target.uvs.push(source.uvs[index * 2] || 0, source.uvs[index * 2 + 1] || 0);
  }
  for (const index of source.indices) target.indices.push(index + offset);
}

export function finishMesh(mesh) {
  return {
    positions: new Float32Array(mesh.positions),
    normals: new Float32Array(mesh.normals),
    colors: new Float32Array(mesh.colors),
    uvs: new Float32Array(mesh.uvs),
    indices: new Uint32Array(mesh.indices),
  };
}

export function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

export function normalize(v) {
  const d = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / d, v[1] / d, v[2] / d];
}

function distance(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}
