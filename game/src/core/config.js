// The numbers that decide how the Kestrel feels. Metres, seconds and radians throughout;
// speeds are metres per second, and the HUD converts to knots for the pilot.

export const FLIGHT = {
  gravity: 9.81,
  maxThrust: 10.4,
  dragCoefficient: 0.00112,
  rollingResistance: 0.35,
  stallSpeed: 27,
  maxSpeed: 116,
  pitchRate: 1.15,
  rollRate: 2.55,
  rudderRate: 0.42,
  pitchLimit: 1.18,
  bankLimit: 1.42,
  takeoffSpeed: 32,
  rotateSpeed: 28,
  fuelBurnIdle: 0.035,
  fuelBurnFull: 0.52,
  gLimit: 8.2,
  maxLandingSink: 4.6,
  wheelHeight: 1.15,
  controlSmoothing: 5.5,
};

export const CAMERA = {
  chaseOffset: [0.0, 4.35, 19.5],
  chaseLookAhead: 40,
  chaseLag: 7.2,
  cockpitOffset: [0.0, 1.02, -0.55],
  cockpitLookAhead: 40,
  fovChase: 61,
  fovCockpit: 69,
  shakeDecay: 3.2,
  maxShake: 0.55,
};

export const CONTROLS = [
  { key: '↑ / ↓', action: 'Pitch down / up' },
  { key: '← / →', action: 'Roll left / right' },
  { key: 'W / S', action: 'Throttle up / down' },
  { key: 'A / D', action: 'Rudder left / right' },
  { key: 'B', action: 'Wheel brakes' },
  { key: 'F / Space', action: 'Drop canister or ring action' },
  { key: 'C', action: 'Chase / cockpit view' },
  { key: 'Mouse drag', action: 'Steer with the pointer' },
  { key: 'Wheel', action: 'Throttle with the mouse wheel' },
  { key: 'Esc / P', action: 'Pause' },
  { key: 'M', action: 'Mute sound' },
  { key: 'H', action: 'Toggle flight hints' },
];

export const UNITS = {
  knots: 1.943844,
  feet: 3.28084,
};
