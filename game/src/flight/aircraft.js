// The Kestrel K-7: a light, forgiving bush aeroplane with a real energy budget. Thrust, drag
// and gravity trade along the nose; bank turns the aeroplane; the wing gives up below the
// stall speed. Ground contact, landings and crashes all read from the same few numbers.

import { FLIGHT } from '../core/config.js';
import {
  clamp, damp, DEG, RAD, moveToward, wrap180,
} from '../core/math.js';
import { heightAt, stripUnder } from '../world/terrain.js';
import { stripLocal } from '../world/geography.js';

export function createAircraft(options = {}) {
  const aircraft = {
    position: [0, 0, 0],
    heading: 0,        // radians clockwise from north
    pitch: 0,          // radians, nose up positive
    bank: 0,           // radians, right wing down positive
    speed: 0,
    verticalSpeed: 0,
    throttle: 0,
    throttleTarget: 0,
    aileron: 0,
    elevator: 0,
    rudder: 0,
    brake: 0,
    rpm: 0,
    propAngle: 0,
    fuel: 160,
    fuelCapacity: 160,
    damage: 0,
    gLoad: 1,
    onGround: true,
    crashed: false,
    stall: false,
    stallTimer: 0,
    overspeed: false,
    engineRunning: true,
    wind: [0, 0],
    windVertical: 0,
    turbulence: 0,
    groundType: 'grass',
    touchdown: null,
    flightTime: 0,
    airborneTime: 0,
    distance: 0,
    lastContact: null,
    model: new Float32Array(16),
    ...options,
  };
  aircraft.position = [...aircraft.position];
  return aircraft;
}

export function resetAircraft(aircraft, start) {
  aircraft.position = [...start.position];
  aircraft.heading = (start.heading ?? 0) * DEG;
  aircraft.pitch = (start.pitch ?? 0) * DEG;
  aircraft.bank = (start.bank ?? 0) * DEG;
  aircraft.speed = start.speed ?? 0;
  aircraft.verticalSpeed = 0;
  aircraft.throttle = start.throttle ?? 0;
  aircraft.throttleTarget = aircraft.throttle;
  aircraft.aileron = 0;
  aircraft.elevator = 0;
  aircraft.rudder = 0;
  aircraft.brake = 0;
  aircraft.rpm = aircraft.throttle * 2000 + 650;
  aircraft.fuel = start.fuel ?? aircraft.fuelCapacity;
  aircraft.damage = start.damage ?? 0;
  aircraft.gLoad = 1;
  aircraft.onGround = start.onGround ?? false;
  aircraft.crashed = false;
  aircraft.stall = false;
  aircraft.stallTimer = 0;
  aircraft.touchdown = null;
  aircraft.flightTime = 0;
  aircraft.airborneTime = 0;
  aircraft.distance = 0;
  aircraft.groundType = start.groundType ?? 'grass';
  aircraft.model = new Float32Array(16);
}

/** Advance the Kestrel one step. Returns the events other systems care about. */
export function updateAircraft(aircraft, input, dt) {
  const events = {};
  if (aircraft.crashed) return events;

  // Smooth the controls so the aeroplane answers firmly but never snaps.
  const smoothing = 1 - Math.exp(-FLIGHT.controlSmoothing * dt);
  aircraft.aileron += (input.roll - aircraft.aileron) * smoothing;
  aircraft.elevator += (input.pitch - aircraft.elevator) * smoothing;
  aircraft.rudder += (input.yaw - aircraft.rudder) * smoothing;
  aircraft.brake += ((input.brake ? 1 : 0) - aircraft.brake) * smoothing;
  aircraft.throttleTarget = clamp(input.throttle, 0, 1);
  aircraft.throttle = moveToward(aircraft.throttle, aircraft.throttleTarget, 1.15 * dt);

  aircraft.engineRunning = aircraft.fuel > 0.01;
  const engineTarget = aircraft.engineRunning ? 620 + aircraft.throttle * 2180 : 0;
  aircraft.rpm = damp(aircraft.rpm, engineTarget, 2.4, dt);
  aircraft.propAngle += (aircraft.rpm / 60) * Math.PI * 2 * dt;

  const stallFactor = clamp((aircraft.speed - FLIGHT.stallSpeed * 0.68) / (FLIGHT.stallSpeed * 0.6), 0, 1);
  aircraft.stall = aircraft.speed < FLIGHT.stallSpeed && !aircraft.onGround;
  if (aircraft.stall) aircraft.stallTimer += dt;
  else aircraft.stallTimer = 0;

  const authority = 0.28 + 0.72 * stallFactor;

  if (!aircraft.onGround) {
    aircraft.pitch += aircraft.elevator * FLIGHT.pitchRate * authority * dt;
    // A stalled wing lets the nose fall through even with the stick back.
    if (aircraft.stall) aircraft.pitch -= (1 - stallFactor) * 0.55 * dt;
    aircraft.pitch = clamp(aircraft.pitch, -FLIGHT.pitchLimit, FLIGHT.pitchLimit);

    aircraft.bank += aircraft.aileron * FLIGHT.rollRate * (0.55 + 0.45 * authority) * dt;
    if (Math.abs(aircraft.aileron) < 0.05) aircraft.bank = damp(aircraft.bank, aircraft.bank, 0.6, dt);
    aircraft.bank = clamp(aircraft.bank, -FLIGHT.bankLimit, FLIGHT.bankLimit);

    const turnRate = (FLIGHT.gravity * Math.tan(aircraft.bank)) / Math.max(aircraft.speed, 20);
    aircraft.heading += turnRate * Math.cos(aircraft.pitch) * dt;
    aircraft.heading += aircraft.rudder * FLIGHT.rudderRate * authority * dt;
  } else {
    aircraft.pitch = damp(aircraft.pitch, 0.055, 3.2, dt);
    aircraft.bank = damp(aircraft.bank, 0, 5.5, dt);
    if (aircraft.speed > 1.2) aircraft.heading += aircraft.rudder * 0.55 * dt * clamp(aircraft.speed / 22, 0.15, 1);
  }

  // Thrust against drag and the component of gravity along the nose.
  const thrust = aircraft.engineRunning ? FLIGHT.maxThrust * aircraft.throttle : 0;
  const drag = FLIGHT.dragCoefficient * aircraft.speed * aircraft.speed + 0.012 * aircraft.speed;
  const gravityAlong = aircraft.onGround ? 0 : FLIGHT.gravity * Math.sin(aircraft.pitch);
  const rolling = aircraft.onGround ? (aircraft.brake * 5.4 + FLIGHT.rollingResistance + aircraft.speed * 0.06) : 0;
  const acceleration = thrust - drag - gravityAlong - rolling;
  aircraft.speed = clamp(aircraft.speed + acceleration * dt, 0, FLIGHT.maxSpeed + 10);

  const horizontal = aircraft.speed * Math.cos(aircraft.pitch);
  const groundSpeed = Math.hypot(horizontal, aircraft.verticalSpeed);
  aircraft.distance += groundSpeed * dt;

  const forwardX = Math.sin(aircraft.heading);
  const forwardZ = -Math.cos(aircraft.heading);
  aircraft.position[0] += forwardX * horizontal * dt + aircraft.wind[0] * dt;
  aircraft.position[2] += forwardZ * horizontal * dt + aircraft.wind[1] * dt;

  if (!aircraft.onGround) {
    const desiredSink = aircraft.speed * Math.sin(aircraft.pitch) - aircraft.speed * (1 - Math.cos(aircraft.bank)) * 0.22;
    aircraft.verticalSpeed = damp(aircraft.verticalSpeed, desiredSink, 5.2, dt);
    aircraft.verticalSpeed += (Math.random() - 0.5) * aircraft.turbulence * 1.4 * dt;
    aircraft.position[1] += aircraft.verticalSpeed * dt;
    aircraft.airborneTime += dt;
  }

  aircraft.flightTime += dt;
  if (!aircraft.onGround) {
    const gTurn = Math.abs(aircraft.aileron) * 2.2 + Math.abs(aircraft.elevator) * 1.6;
    aircraft.gLoad = damp(aircraft.gLoad, 1 / Math.max(0.25, Math.cos(aircraft.bank)) + gTurn, 4, dt);
  } else {
    aircraft.gLoad = damp(aircraft.gLoad, 1, 6, dt);
  }
  aircraft.overspeed = aircraft.speed > FLIGHT.maxSpeed - 8;
  if (aircraft.overspeed) aircraft.damage = Math.min(100, aircraft.damage + dt * 2.5);
  if (aircraft.gLoad > FLIGHT.gLimit) aircraft.damage = Math.min(100, aircraft.damage + dt * 4);

  aircraft.fuel = Math.max(0, aircraft.fuel - (FLIGHT.fuelBurnIdle + aircraft.throttle * FLIGHT.fuelBurnFull) * dt);

  const groundY = heightAt(aircraft.position[0], aircraft.position[2]);
  const water = groundY < 0.4;

  if (!aircraft.onGround) {
    if (water && aircraft.position[1] < 1.9) {
      crash(aircraft, events, 'splash');
    } else if (aircraft.position[1] <= groundY + FLIGHT.wheelHeight) {
      touchdown(aircraft, events, groundY, water);
    }
  } else {
    aircraft.position[1] = groundY + FLIGHT.wheelHeight;
    aircraft.verticalSpeed = 0;
    const strip = stripUnder(aircraft.position[0], aircraft.position[2], 8);
    aircraft.groundType = strip ? strip.strip.surface : 'grass';
    if (strip) {
      const local = stripLocal(strip.strip, aircraft.position[0], aircraft.position[2]);
      aircraft.heading = damp(aircraft.heading, strip.strip.heading * DEG, 1.6 * clamp(aircraft.speed / 20, 0, 1), dt);
      if (Math.abs(local.across) > strip.strip.width / 2 + 10 && aircraft.speed > 6) {
        aircraft.damage = Math.min(100, aircraft.damage + dt * 5);
      }
    }
    // The pilot rotates: back pressure on the stick above sixty knots lifts the nose.
    if (aircraft.speed > FLIGHT.rotateSpeed && aircraft.elevator > 0.12) {
      aircraft.pitch += 0.85 * dt;
    }
    if (aircraft.speed > FLIGHT.takeoffSpeed && aircraft.pitch > 0.05) {
      aircraft.onGround = false;
      aircraft.position[1] = groundY + FLIGHT.wheelHeight + 0.25;
      aircraft.verticalSpeed = 0.9;
      events.takeoff = true;
    }
    // Static friction only holds a parked aeroplane with the throttle closed; with power on
    // she rolls from a standstill like anything else.
    if (aircraft.throttle < 0.02 && aircraft.speed < 0.6) aircraft.speed = 0;
  }

  if (aircraft.damage >= 100) crash(aircraft, events, 'structural');
  aircraft.position[1] = Math.max(aircraft.position[1], -2);

  return events;
}

function touchdown(aircraft, events, groundY, water) {
  const sink = Math.max(0, -aircraft.verticalSpeed);
  const bankDegrees = Math.abs(aircraft.bank) * RAD;
  const strip = stripUnder(aircraft.position[0], aircraft.position[2], 4);
  const headingError = strip ? Math.abs(wrap180(aircraft.heading * RAD - strip.strip.heading)) : 180;
  const onRunway = Boolean(strip) && headingError < 22;

  if (water) {
    crash(aircraft, events, 'splash');
    return;
  }
  if (sink > FLIGHT.maxLandingSink || bankDegrees > 16 || aircraft.pitch < -0.22) {
    crash(aircraft, events, sink > FLIGHT.maxLandingSink ? 'hard-landing' : 'ground-strike');
    return;
  }

  let quality = onRunway ? 'good' : 'rough';
  let damage = 0;
  if (onRunway) {
    damage = Math.max(0, sink - 1.6) * 6 + headingError * 0.35;
    quality = sink < 1.4 ? 'butter' : sink < 2.6 ? 'good' : 'firm';
  } else {
    damage = 4 + Math.max(0, sink - 1.4) * 9;
    quality = strip ? 'rough' : 'field';
  }
  aircraft.damage = Math.min(100, aircraft.damage + damage);
  aircraft.onGround = true;
  aircraft.position[1] = groundY + FLIGHT.wheelHeight;
  aircraft.verticalSpeed = 0;
  aircraft.bank = damp(aircraft.bank, 0, 8, 0.2);
  aircraft.touchdown = {
    sink,
    quality,
    strip: strip ? strip.strip.name : null,
    damage,
    headingError,
    at: [aircraft.position[0], aircraft.position[1], aircraft.position[2]],
  };
  events.touchdown = aircraft.touchdown;
  if (sink > 2.6) events.bounce = true;
}

function crash(aircraft, events, reason) {
  aircraft.crashed = true;
  aircraft.engineRunning = false;
  aircraft.speed = 0;
  aircraft.verticalSpeed = 0;
  events.crash = { reason, at: [...aircraft.position] };
}

