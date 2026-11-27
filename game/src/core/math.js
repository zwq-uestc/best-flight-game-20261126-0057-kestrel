// Small, dependency-free maths for a flight game: scalars, 3-vectors, 4x4 matrices,
// angle helpers, a seeded generator and the value noise that carves Aurelia's islands.
// Everything allocates only when a function says so (mat4*/vec3* return fresh arrays).

export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;
export const RAD = 180 / Math.PI;

export function clamp(value, low, high) {
  return value < low ? low : value > high ? high : value;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function inverseLerp(a, b, value) {
  return a === b ? 0 : (value - a) / (b - a);
}

export function smoothstep(edge0, edge1, value) {
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Frame-rate independent easing toward a target: the fraction covered in `dt` seconds. */
export function damp(current, target, rate, dt) {
  return lerp(current, target, 1 - Math.exp(-rate * dt));
}

export function moveToward(current, target, maxDelta) {
  if (Math.abs(target - current) <= maxDelta) return target;
  return current + Math.sign(target - current) * maxDelta;
}

export function wrap360(degrees) {
  return ((degrees % 360) + 360) % 360;
}

export function wrap180(degrees) {
  let value = wrap360(degrees);
  if (value > 180) value -= 360;
  return value;
}

/** Shortest signed difference from `a` to `b`, in degrees. */
export function angleDelta(a, b) {
  return wrap180(b - a);
}

export function angleLerp(a, b, t) {
  return a + angleDelta(a, b) * t;
}

export function vec3(x = 0, y = 0, z = 0) {
  return [x, y, z];
}

export function add3(a, b) {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

export function sub3(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

export function scale3(a, s) {
  return [a[0] * s, a[1] * s, a[2] * s];
}

export function dot3(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function cross3(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

export function length3(a) {
  return Math.hypot(a[0], a[1], a[2]);
}

export function normalize3(a) {
  const length = length3(a) || 1;
  return [a[0] / length, a[1] / length, a[2] / length];
}

export function distance2D(ax, az, bx, bz) {
  return Math.hypot(ax - bx, az - bz);
}

/** Heading in degrees (0 = north = -Z, 90 = east = +X) of a direction. */
export function headingOf(dx, dz) {
  return wrap360(Math.atan2(dx, -dz) * RAD);
}

/** Unit forward vector for a compass heading in degrees. */
export function forwardOfHeading(heading) {
  const radians = heading * DEG;
  return [Math.sin(radians), 0, -Math.cos(radians)];
}

export function mulberry32(seed) {
  let state = seed >>> 0;
  return function random() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash2(x, z, seed = 0) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(seed | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function fade(t) {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/** Smooth value noise in [-1, 1]; `scale` is world metres per lattice cell. */
export function valueNoise2(x, z, seed = 0, scale = 1) {
  const px = x / scale;
  const pz = z / scale;
  const x0 = Math.floor(px);
  const z0 = Math.floor(pz);
  const tx = fade(px - x0);
  const tz = fade(pz - z0);
  const a = hash2(x0, z0, seed);
  const b = hash2(x0 + 1, z0, seed);
  const c = hash2(x0, z0 + 1, seed);
  const d = hash2(x0 + 1, z0 + 1, seed);
  const top = a + (b - a) * tx;
  const bottom = c + (d - c) * tx;
  return (top + (bottom - top) * tz) * 2 - 1;
}

/** Four octaves of value noise, roughly [-1, 1]. */
export function fbm2(x, z, seed = 0, scale = 600, octaves = 4) {
  let sum = 0;
  let amplitude = 0.55;
  let frequency = 1;
  let total = 0;
  for (let octave = 0; octave < octaves; octave += 1) {
    sum += valueNoise2(x, z, seed + octave * 101, scale / frequency) * amplitude;
    total += amplitude;
    amplitude *= 0.5;
    frequency *= 2.03;
  }
  return sum / total;
}

/** Ridged noise makes mountain crests instead of rolling hills. */
export function ridged2(x, z, seed = 0, scale = 900, octaves = 4) {
  let sum = 0;
  let amplitude = 0.55;
  let frequency = 1;
  let total = 0;
  for (let octave = 0; octave < octaves; octave += 1) {
    const n = 1 - Math.abs(valueNoise2(x, z, seed + octave * 37, scale / frequency));
    sum += n * n * amplitude;
    total += amplitude;
    amplitude *= 0.5;
    frequency *= 2.07;
  }
  return sum / total;
}

// ---------------------------------------------------------------------------
// Matrices are column-major Float32Array(16), the order WebGL expects.

export function mat4() {
  const m = new Float32Array(16);
  m[0] = 1;
  m[5] = 1;
  m[10] = 1;
  m[15] = 1;
  return m;
}

export function mat4Identity(out) {
  out.fill(0);
  out[0] = 1;
  out[5] = 1;
  out[10] = 1;
  out[15] = 1;
  return out;
}

export function mat4Perspective(out, fovYDegrees, aspect, near, far) {
  const f = 1 / Math.tan((fovYDegrees * DEG) / 2);
  out.fill(0);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) / (near - far);
  out[11] = -1;
  out[14] = (2 * far * near) / (near - far);
  return out;
}

export function mat4LookAt(out, eye, target, up) {
  const zx = eye[0] - target[0];
  const zy = eye[1] - target[1];
  const zz = eye[2] - target[2];
  let zl = Math.hypot(zx, zy, zz) || 1;
  const zaxis = [zx / zl, zy / zl, zz / zl];
  const xaxis = normalize3(cross3(up, zaxis));
  const yaxis = cross3(zaxis, xaxis);
  out[0] = xaxis[0];
  out[1] = yaxis[0];
  out[2] = zaxis[0];
  out[3] = 0;
  out[4] = xaxis[1];
  out[5] = yaxis[1];
  out[6] = zaxis[1];
  out[7] = 0;
  out[8] = xaxis[2];
  out[9] = yaxis[2];
  out[10] = zaxis[2];
  out[11] = 0;
  out[12] = -dot3(xaxis, eye);
  out[13] = -dot3(yaxis, eye);
  out[14] = -dot3(zaxis, eye);
  out[15] = 1;
  return out;
}

export function mat4Multiply(out, a, b) {
  for (let column = 0; column < 4; column += 1) {
    const b0 = b[column * 4];
    const b1 = b[column * 4 + 1];
    const b2 = b[column * 4 + 2];
    const b3 = b[column * 4 + 3];
    out[column * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
    out[column * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
    out[column * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    out[column * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
  return out;
}

/** Build a model matrix from yaw (about Y), pitch (about X), roll (about Z), then translate. */
export function mat4FromEuler(out, yaw, pitch, roll, position, scale = 1) {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);

  // R = Ry * Rx * Rz; the aircraft's nose points down local -Z.
  const m00 = cy * cr + sy * sp * sr;
  const m01 = -cy * sr + sy * sp * cr;
  const m02 = sy * cp;
  const m10 = cp * sr;
  const m11 = cp * cr;
  const m12 = -sp;
  const m20 = -sy * cr + cy * sp * sr;
  const m21 = sy * sr + cy * sp * cr;
  const m22 = cy * cp;

  out[0] = m00 * scale;
  out[1] = m10 * scale;
  out[2] = m20 * scale;
  out[3] = 0;
  out[4] = m01 * scale;
  out[5] = m11 * scale;
  out[6] = m21 * scale;
  out[7] = 0;
  out[8] = m02 * scale;
  out[9] = m12 * scale;
  out[10] = m22 * scale;
  out[11] = 0;
  out[12] = position[0];
  out[13] = position[1];
  out[14] = position[2];
  out[15] = 1;
  return out;
}

/** Rotate a local vector by an Euler yaw/pitch/roll triple (radians). */
export function rotateEuler(v, yaw, pitch, roll) {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);
  // Rz
  const x1 = v[0] * cr - v[1] * sr;
  const y1 = v[0] * sr + v[1] * cr;
  const z1 = v[2];
  // Rx
  const x2 = x1;
  const y2 = y1 * cp - z1 * sp;
  const z2 = y1 * sp + z1 * cp;
  // Ry
  return [x2 * cy + z2 * sy, y2, -x2 * sy + z2 * cy];
}

/** Project a world point through a view-projection matrix; w <= 0 is behind the camera. */
export function projectPoint(matrix, point) {
  const x = point[0];
  const y = point[1];
  const z = point[2];
  const w = matrix[3] * x + matrix[7] * y + matrix[11] * z + matrix[15];
  if (w <= 0.0001) return null;
  return {
    x: (matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12]) / w,
    y: (matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13]) / w,
    z: (matrix[2] * x + matrix[6] * y + matrix[10] * z + matrix[14]) / w,
    w,
  };
}
