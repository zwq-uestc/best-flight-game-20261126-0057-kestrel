// Two cameras that never fight the pilot: a chase view that eases behind the aeroplane and
// leans into turns, and a cockpit view that sits in the pilot's head. Both can shake.

import { CAMERA } from '../core/config.js';
import {
  clamp, damp, DEG, mat4, mat4LookAt, mat4Multiply, mat4Perspective, projectPoint, rotateEuler,
} from '../core/math.js';

export function createCamera() {
  return {
    position: [0, 20, 0],
    target: [0, 20, -30],
    up: [0, 1, 0],
    fov: CAMERA.fovChase,
    shake: 0,
    shakePhase: 0,
    view: mat4(),
    projection: mat4(),
    viewProjection: mat4(),
    right: [1, 0, 0],
    camUp: [0, 1, 0],
    forward: [0, 0, -1],
    mode: 'chase',
    initialized: false,
  };
}

export function addCameraShake(camera, amount) {
  camera.shake = Math.min(CAMERA.maxShake, camera.shake + amount);
}

/** Place the camera for this frame. `aircraft` supplies position and attitude. */
export function updateCamera(camera, aircraft, mode, dt, options = {}) {
  const yaw = -aircraft.heading;
  const pitch = aircraft.pitch;
  const roll = -aircraft.bank;
  const isCockpit = mode === 'cockpit';
  const offset = isCockpit ? CAMERA.cockpitOffset : (options.chaseOffset || CAMERA.chaseOffset);
  const localOffset = rotateEuler(offset, yaw, pitch * (isCockpit ? 1 : 0.72), roll * (isCockpit ? 1 : 0.42));
  const desired = [
    aircraft.position[0] + localOffset[0],
    aircraft.position[1] + localOffset[1],
    aircraft.position[2] + localOffset[2],
  ];
  const forward = rotateEuler([0, 0, -1], yaw, aircraft.pitch, 0);
  const lookAhead = isCockpit ? CAMERA.cockpitLookAhead : (options.lookAhead || CAMERA.chaseLookAhead);
  const desiredTarget = [
    desired[0] + forward[0] * lookAhead,
    desired[1] + forward[1] * lookAhead + (isCockpit ? 0 : 1.4),
    desired[2] + forward[2] * lookAhead,
  ];

  if (!camera.initialized || options.snap) {
    camera.position = desired;
    camera.target = desiredTarget;
    camera.initialized = true;
  } else {
    const lag = isCockpit ? 16 : CAMERA.chaseLag;
    camera.position[0] = damp(camera.position[0], desired[0], lag, dt);
    camera.position[1] = damp(camera.position[1], desired[1], lag * 1.15, dt);
    camera.position[2] = damp(camera.position[2], desired[2], lag, dt);
    camera.target[0] = damp(camera.target[0], desiredTarget[0], lag * 1.4, dt);
    camera.target[1] = damp(camera.target[1], desiredTarget[1], lag * 1.3, dt);
    camera.target[2] = damp(camera.target[2], desiredTarget[2], lag * 1.4, dt);
  }

  // Cockpit up vector rolls with the aeroplane; the chase camera keeps the horizon readable.
  const upRoll = isCockpit ? roll : roll * 0.55;
  const up = rotateEuler([0, 1, 0], isCockpit ? yaw : yaw * 0.35, isCockpit ? pitch * 0.6 : 0, upRoll);
  camera.up = up;

  if (camera.shake > 0.0005) {
    camera.shakePhase += dt * 28;
    const amount = camera.shake * (isCockpit ? 0.55 : 1);
    camera.position[0] += Math.sin(camera.shakePhase * 1.7) * amount;
    camera.position[1] += Math.sin(camera.shakePhase * 2.3 + 1.1) * amount;
    camera.position[2] += Math.cos(camera.shakePhase * 1.9 + 2.4) * amount;
    camera.target[0] += Math.sin(camera.shakePhase * 1.3 + 0.6) * amount * 0.25;
    camera.target[1] += Math.cos(camera.shakePhase * 2.1) * amount * 0.25;
    camera.shake = Math.max(0, camera.shake - camera.shake * CAMERA.shakeDecay * dt - dt * 0.02);
  }

  const fovTarget = isCockpit ? CAMERA.fovCockpit : CAMERA.fovChase;
  camera.fov = damp(camera.fov, fovTarget + clamp(aircraft.speed - 55, 0, 40) * 0.06, 4, dt);
  camera.mode = mode;
  return camera;
}

/** Rebuild the matrices once the viewport is known. */
export function updateCameraMatrices(camera, width, height) {
  const aspect = width / Math.max(1, height);
  mat4Perspective(camera.projection, camera.fov, aspect, 0.4, 16000);
  mat4LookAt(camera.view, camera.position, camera.target, camera.up);
  mat4Multiply(camera.viewProjection, camera.projection, camera.view);
  camera.right = [camera.view[0], camera.view[4], camera.view[8]];
  camera.camUp = [camera.view[1], camera.view[5], camera.view[9]];
  camera.forward = [-camera.view[2], -camera.view[6], -camera.view[10]];
  return camera;
}

/** Project a world point to pixels; null when it is behind the camera. */
export function worldToScreen(camera, point, width, height) {
  const projected = projectPoint(camera.viewProjection, point);
  if (!projected) return null;
  return {
    x: (projected.x * 0.5 + 0.5) * width,
    y: (1 - (projected.y * 0.5 + 0.5)) * height,
    depth: projected.w,
  };
}
