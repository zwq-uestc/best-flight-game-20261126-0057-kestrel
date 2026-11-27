// Kestrel — Skies of Aurelia.
// The frame loop and the game around it: boot the reach, run the menus, fly a sortie,
// score it, and keep the logbook. Simulation is fixed-step; the scene is drawn once a frame;
// the instrument panel reads the aeroplane's own numbers.

import { clamp, DEG, RAD, wrap360 } from './core/math.js';
import { FLIGHT } from './core/config.js';
import { createInput } from './core/input.js';
import { resizeCanvas } from './engine/gl.js';
import { createRenderer } from './engine/renderer.js';
import {
  addCameraShake, createCamera, updateCamera, updateCameraMatrices, worldToScreen,
} from './engine/camera.js';
import {
  createAircraft, resetAircraft, updateAircraft,
} from './flight/aircraft.js';
import {
  buildHeightTexture, buildTerrainMesh, heightAt,
} from './world/terrain.js';
import { buildScenery } from './world/scenery.js';
import { createCloudField } from './world/clouds.js';
import { getWeather, windAt } from './world/weather.js';
import { AIRSTRIPS, stripById, stripWorld } from './world/geography.js';
import {
  collectSprites, createEffects, emitBurst, updateEffects,
} from './effects/effects.js';
import { createAudio } from './audio/audio.js';
import { createHud } from './ui/hud.js';
import { buildChart } from './ui/chart.js';
import { createScreens, drawRouteMap } from './ui/screens.js';
import {
  MISSIONS, createRun, currentTask, missionById, navigationTarget, prepareMission, updateRun,
} from './game/missions.js';
import {
  formatClock, isComplete, isUnlocked, loadProgress, nextMission, recordResult, saveProgress,
} from './game/progress.js';

const dom = {
  boot: document.getElementById('boot'),
  bootStatus: document.getElementById('boot-status'),
  bootFill: document.getElementById('boot-fill'),
  world: document.getElementById('world'),
  hud: document.getElementById('hud'),
  ui: document.getElementById('ui'),
  live: document.getElementById('live'),
};

const scene = {
  aircraft: createAircraft({ fuelCapacity: 200 }),
  camera: createCamera(),
  effects: createEffects(),
  weather: getWeather('dawn'),
  gates: [],
  time: 0,
  ready: false,
  debugCamera: null,
};

const app = {
  mode: 'boot',
  paused: false,
  mission: null,
  run: null,
  result: null,
  progress: loadProgress(),
  view: 'chase',
  message: null,
  cinematic: true,
  returnTo: 'title',
  time: 0,
  endTimer: 0,
};

const input = createInput(dom.world);
const renderer = createRenderer(dom.world);
const hud = createHud(dom.hud);
const audio = createAudio();
const screens = createScreens(dom.ui, { onAction: handleAction, onMove: () => audio.cue('ui-move') });
let chart = null;

/* ------------------------------------------------------------------ boot */

function setBoot(text, fraction) {
  if (dom.bootStatus) dom.bootStatus.textContent = text;
  if (dom.bootFill) dom.bootFill.style.width = `${Math.round(fraction * 100)}%`;
}

function nextFrame() {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

async function buildWorld() {
  setBoot('Raising the islands…', 0.06);
  await nextFrame();
  const terrain = buildTerrainMesh(384);
  setBoot('Filling the channels…', 0.38);
  await nextFrame();
  const heightMap = buildHeightTexture(320);
  setBoot('Planting the pine woods…', 0.58);
  await nextFrame();
  const scenery = buildScenery();
  setBoot('Inking the chart…', 0.74);
  await nextFrame();
  chart = buildChart(heightMap);
  renderer.init({ terrain, scenery, heightMap, clouds: createCloudField(311) });
  setBoot('Starting the engine…', 0.92);
  await nextFrame();
}

/* ------------------------------------------------------------------ screens */

function showTitle() {
  hud.clear();
  app.mode = 'title';
  app.cinematic = true;
  app.run = null;
  app.mission = null;
  placeCinematic();
  audio.setMusic('menu');
  const best = MISSIONS.reduce((top, mission) => {
    const record = app.progress.missions[mission.id];
    return record && record.best > top ? record.best : top;
  }, 0);
  screens.title({ progress: app.progress, best });
}

function showMissions() {
  hud.clear();
  app.mode = 'missions';
  audio.setMusic('menu');
  screens.missions({ missions: MISSIONS, progress: app.progress, focus: 0 });
}

function showBriefing(missionId) {
  const mission = prepareMission(missionById(missionId));
  hud.clear();
  app.mode = 'briefing';
  app.mission = mission;
  audio.setMusic('briefing');
  screens.briefing({
    mission,
    progress: app.progress,
    chart,
    drawRoute: drawRouteMap,
  });
}

function showControls() {
  app.returnTo = app.mode;
  hud.clear();
  app.mode = 'controls';
  screens.controls();
}

function showPause() {
  app.paused = true;
  app.mode = 'paused';
  screens.pause({ mission: app.mission });
}

function resumeFlight() {
  app.paused = false;
  app.mode = 'flight';
  screens.hide();
}

function handleAction(action, data) {
  audio.unlock();
  switch (action) {
    case 'begin': {
      const mission = nextMission(app.progress);
      audio.cue('ui-select');
      showBriefing(mission.id);
      break;
    }
    case 'missions':
      audio.cue('ui-select');
      showMissions();
      break;
    case 'brief':
      audio.cue('ui-select');
      showBriefing(data.id);
      break;
    case 'fly':
      audio.cue('ui-select');
      startSortie(data.id);
      break;
    case 'locked':
      audio.cue('ui-back');
      break;
    case 'back':
      audio.cue('ui-back');
      if (app.returnTo === 'paused' && screens.name === 'controls') {
        showPause();
        break;
      }
      if (app.mode === 'controls' && app.returnTo === 'paused') showPause();
      else if (app.mode === 'controls') showTitle();
      else if (screens.name === 'briefing') showMissions();
      else showTitle();
      break;
    case 'controls':
      showControls();
      break;
    case 'sound': {
      const muted = audio.toggleMute();
      audio.cue('ui-select');
      screens.title({ progress: app.progress, best: bestScore() });
      const item = document.querySelector('[data-action="sound"] .menu-hint');
      if (item) item.textContent = muted ? 'Muted — press again to listen' : 'Engine, wind, radio';
      break;
    }
    case 'resume':
      audio.cue('ui-back');
      resumeFlight();
      break;
    case 'restart':
      audio.cue('ui-select');
      app.paused = false;
      startSortie(app.mission.id);
      break;
    case 'retry':
      startSortie(data.id || app.mission.id);
      break;
    case 'quit':
      audio.cue('ui-back');
      app.paused = false;
      screens.hide();
      showTitle();
      break;
    case 'title':
      audio.cue('ui-back');
      showTitle();
      break;
    case 'next': {
      const next = nextMission(app.progress);
      showBriefing(next.id);
      break;
    }
    default:
      break;
  }
}

function bestScore() {
  return MISSIONS.reduce((top, mission) => {
    const record = app.progress.missions[mission.id];
    return record && record.best > top ? record.best : top;
  }, 0);
}

/* ------------------------------------------------------------------ sorties */

function startSortie(missionId) {
  const mission = prepareMission(missionById(missionId));
  const strip = stripById(mission.startStrip);
  const start = stripWorld(strip, -strip.length / 2 + 40, 0);
  app.mission = mission;
  app.result = null;
  app.mode = 'flight';
  app.paused = false;
  app.cinematic = false;
  app.endTimer = 0;
  app.message = null;
  app.run = createRun(mission, start);
  scene.weather = getWeather(mission.weather);
  scene.effects = createEffects();
  scene.aircraft.fuelCapacity = mission.fuel;
  resetAircraft(scene.aircraft, {
    position: [start[0], strip.elevation + FLIGHT.wheelHeight, start[2]],
    heading: strip.heading,
    speed: 0,
    throttle: 0,
    fuel: mission.fuel,
    onGround: true,
  });
  input.setThrottle(0);
  scene.camera.initialized = false;
  scene.debugCamera = null;
  scene.gates = buildGates(mission, app.run);
  screens.hide();
  audio.setMusic('flight');
  audio.cue('engine-start');
  say(`${strip.name}: cleared for departure. Throttle up and hold the centreline.`, 'neutral');
  dom.live.textContent = `Sortie started: ${mission.name}.`;
}

function buildGates(mission, run) {
  const gates = [];
  mission.tasks.forEach((task, index) => {
    if (task.kind !== 'ring') return;
    const runTask = run.tasks[index];
    let status = 'pending';
    if (runTask.status === 'done') status = 'passed';
    else if (index === run.cursor) status = 'next';
    gates.push({
      position: task.position,
      heading: task.heading || 0,
      radius: task.radius || 34,
      status,
    });
  });
  return gates;
}

function say(text, tone = 'neutral', speaker = '') {
  app.message = { text, tone, speaker, life: 1, hold: 4.2 };
  if (dom.live) dom.live.textContent = text;
}

function endSortie() {
  const run = app.run;
  const mission = app.mission;
  const aircraft = scene.aircraft;
  const complete = run.complete;
  const breakdown = complete
    ? [
      { label: 'Objectives', value: `${run.tasks.filter((task) => task.status === 'done').length} / ${run.tasks.length}` },
      { label: 'Fuel left', value: `${Math.round(aircraft.fuel)} L` },
      { label: 'Airframe', value: `${Math.round(100 - aircraft.damage)}%` },
      { label: 'Time', value: formatClock(run.elapsed) },
      { label: 'Landing', value: landingWords(run.lastQuality) },
    ]
    : [
      { label: 'Reason', value: run.failReason || 'Sortie lost' },
      { label: 'Objectives', value: `${run.tasks.filter((task) => task.status === 'done').length} / ${run.tasks.length}` },
      { label: 'Time', value: formatClock(run.elapsed) },
    ];
  const result = {
    complete,
    score: complete ? run.score : 0,
    stars: complete ? run.stars : 0,
    elapsed: run.elapsed,
    reason: run.failReason,
    breakdown,
    callout: complete ? run.tasks[run.tasks.length - 1].callout : '',
  };
  app.result = result;
  app.mode = 'debrief';
  recordResult(app.progress, mission, result);
  saveProgress(app.progress);
  const next = MISSIONS[mission.number] ? MISSIONS[mission.number] : null;
  const hasNext = Boolean(next && isUnlocked(app.progress, next.number - 1));
  audio.setMusic('result');
  audio.cue(complete ? 'mission-complete' : 'mission-failed');
  screens.debrief({
    mission,
    result,
    progress: app.progress,
    hasNext,
    nextName: next ? next.name : '',
  });
  app.cinematic = false;
}

function landingWords(quality) {
  if (quality === 'butter') return 'Butter';
  if (quality === 'good') return 'Good';
  if (quality === 'firm') return 'Firm';
  if (quality === 'rough') return 'Rough field';
  return '—';
}

/* ------------------------------------------------------------------ simulation */

const controls = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: false };

function stepFlight(dt) {
  const aircraft = scene.aircraft;
  scene.time += dt;

  const pressed = app.actionPressed;
  app.actionPressed = false;

  const live = input.read(dt);
  controls.pitch = live.pitch;
  controls.roll = live.roll;
  controls.yaw = live.yaw;
  controls.throttle = live.throttle;
  controls.brake = live.brake;

  const wind = windAt(scene.weather, scene.time);
  aircraft.wind = wind;
  aircraft.turbulence = scene.weather.turbulence * (1 + Math.sin(scene.time * 0.7) * 0.35);

  const events = updateAircraft(aircraft, controls, dt);
  handleFlightEvents(events, pressed);

  if (app.run && app.mode === 'flight') {
    const missionEvents = updateRun(app.run, {
      aircraft, dt, events, pressed,
    });
    handleMissionEvents(missionEvents);
    scene.gates = buildGates(app.mission, app.run);
  }
  updateEffects(scene.effects, dt, wind);

  if (app.run && (app.run.complete || app.run.failed) && app.mode === 'flight') {
    app.endTimer += dt;
    if (app.endTimer > (app.run.complete ? 1.6 : 2.4)) endSortie();
  }
}

function handleFlightEvents(events, pressed) {
  const aircraft = scene.aircraft;
  if (events.takeoff) {
    audio.cue('takeoff');
    say('Airborne. Keep the nose down and let her accelerate.', 'good', 'Tower');
  }
  if (events.touchdown) {
    const touchdown = events.touchdown;
    const quality = touchdown.quality;
    audio.cue(quality === 'butter' ? 'touchdown-butter' : quality === 'firm' ? 'touchdown-firm' : 'touchdown-hard');
    addCameraShake(scene.camera, quality === 'butter' ? 0.05 : quality === 'firm' ? 0.12 : 0.24);
    emitBurst(scene.effects, 'dust', [aircraft.position[0], aircraft.position[1] - 1, aircraft.position[2]], 14, {
      speed: 5, size: 2.4, life: 1.1, radius: 2,
    });
    say(`${landingWords(quality)} landing — ${touchdown.sink.toFixed(1)} m/s, ${touchdown.strip || 'off-strip'}.`, quality === 'butter' ? 'good' : 'neutral');
  }
  if (events.crash) {
    audio.cue('crash');
    addCameraShake(scene.camera, 0.5);
    emitBurst(scene.effects, 'fire', events.crash.at, 34, { speed: 9, size: 5, life: 2.2, lift: 1.4 });
    emitBurst(scene.effects, 'debris', events.crash.at, 20, { speed: 14, size: 2.6, life: 2.4 });
  }
  if (aircraft.stallTimer > 0.4) warn('warning-stall', 1.2);
  if (aircraft.fuel > 0 && aircraft.fuel < 14) warn('warning-fuel', 2.6);
  if (aircraft.damage > 62) warn('warning-damage', 3.4);
  if (pressed) {
    // Only the drop missions use the release; everything else gets a soft click.
    if (!app.run || !currentTask(app.run) || currentTask(app.run).kind !== 'drop') audio.cue('ui-move');
  }
}

let lastWarn = {};

function warn(cue, cooldown) {
  const now = scene.time;
  if (lastWarn[cue] && now - lastWarn[cue] < cooldown) return;
  lastWarn[cue] = now;
  audio.cue(cue);
}

function handleMissionEvents(events) {
  for (const event of events) {
    if (event.type === 'callout') {
      say(event.text, 'good', 'Tower');
      audio.cue('ring-pass');
    } else if (event.type === 'message') {
      say(event.text, event.tone, 'Tower');
    } else if (event.type === 'drop') {
      if (event.hit) {
        audio.cue('canister-hit');
        emitBurst(scene.effects, 'spark', event.position, 14, { speed: 6, size: 1.6, life: 0.9 });
      } else {
        audio.cue('canister-drop');
        say('Canister away — that one missed the mark.', 'bad');
      }
    } else if (event.type === 'complete') {
      say('Sortie complete. Bring her in.', 'good', 'Tower');
    } else if (event.type === 'failed') {
      say(event.reason, 'bad', 'Tower');
    }
  }
}

/* ------------------------------------------------------------------ cinematic */

function placeCinematic() {
  app.cinematic = true;
  const aircraft = scene.aircraft;
  resetAircraft(aircraft, {
    position: [1500, 330, 700],
    heading: 268,
    speed: 62,
    throttle: 0.6,
    fuel: 150,
    onGround: false,
  });
  aircraft.bank = 0.2;
  scene.camera.initialized = false;
  scene.gates = [];
  scene.effects = createEffects();
  scene.weather = getWeather('dawn');
}

function stepCinematic(dt) {
  const aircraft = scene.aircraft;
  scene.time += dt;
  const target = 300;
  aircraft.bank = 0.30;
  aircraft.pitch = clamp((target - aircraft.position[1]) * 0.006 + 0.012, -0.09, 0.12);
  aircraft.throttle = 0.62;
  aircraft.throttleTarget = 0.62;
  aircraft.engineRunning = true;
  aircraft.fuel = 150;
  aircraft.onGround = false;
  aircraft.wind = windAt(scene.weather, scene.time);
  aircraft.turbulence = 0.4;
  updateAircraft(aircraft, { pitch: 0, roll: 0, yaw: 0, throttle: 0.62, brake: false }, dt);
  updateEffects(scene.effects, dt, aircraft.wind);
  const cruise = [Math.sin(scene.time * 0.16) * 7, 6.2, 24];
  updateCamera(scene.camera, aircraft, 'chase', dt, { chaseOffset: cruise, lookAhead: 46 });
}

/* ------------------------------------------------------------------ render */

function frame() {
  requestAnimationFrame(frame);
  const now = performance.now();
  const dt = Math.min(0.05, (now - (frame.last || now - 16)) / 1000) || 0.016;
  frame.last = now;
  if (!scene.ready) return;

  drainActions();

  if (app.cinematic) stepCinematic(dt);
  else if (!app.paused && app.mode === 'flight') stepFlight(dt);
  else scene.time += dt;

  render(dt);
  updateAudio(dt);
}

function render(dt) {
  resizeCanvas(dom.world, 2);
  resizeCanvas(dom.hud, 2);
  const dpr = dom.world.width / Math.max(1, dom.world.clientWidth);
  hud.resize(dpr);
  const width = dom.world.width;
  const height = dom.world.height;

  if (scene.debugCamera) {
    scene.camera.position = [...scene.debugCamera.position];
    scene.camera.target = [...scene.debugCamera.target];
    scene.camera.up = [0, 1, 0];
    scene.camera.fov = scene.debugCamera.fov || 60;
  } else if (!app.cinematic) {
    updateCamera(scene.camera, scene.aircraft, app.view, dt);
  }
  updateCameraMatrices(scene.camera, width, height);

  renderer.draw({
    camera: scene.camera,
    weather: scene.weather,
    time: scene.time,
    width,
    height,
    aspect: width / Math.max(1, height),
    planes: [{ aircraft: scene.aircraft, livery: 'kestrel', hidden: app.view === 'cockpit' }],
    gates: scene.gates,
    effects: collectSprites(scene.effects),
    dt,
  });

  const flying = app.mode === 'flight' || app.mode === 'paused';
  if (!flying) {
    hud.clear();
    return;
  }
  const viewWidth = dom.hud.width / dpr;
  const viewHeight = dom.hud.height / dpr;
  const project = (point) => {
    const projected = worldToScreen(scene.camera, point, width, height);
    if (!projected) return null;
    return { x: projected.x / dpr, y: projected.y / dpr, visible: projected.depth > 0 };
  };
  hud.draw({
    dt,
    dpr,
    width: viewWidth,
    height: viewHeight,
    mode: app.view,
    aircraft: scene.aircraft,
    project,
    chart,
    ringTasks: app.run ? app.run.tasks : [],
    rings: app.run ? app.run.tasks.filter((task) => task.kind === 'ring') : [],
    drops: app.run ? app.run.drops : [],
    mission: app.run ? hudMission() : null,
    nav: app.run ? hudNav() : null,
    warnings: buildWarnings(),
    message: hudMessage(),
  });
}

function hudMission() {
  const mission = app.mission;
  const run = app.run;
  const task = currentTask(run);
  return {
    number: mission.number,
    code: mission.code,
    name: mission.name,
    objective: task ? task.text : 'Sortie complete',
    steps: run.tasks.map((entry) => ({ done: entry.status === 'done', text: entry.text })),
    clock: mission.timeLimit
      ? `${formatClock(Math.max(0, mission.timeLimit - run.elapsed))} left`
      : formatClock(run.elapsed),
  };
}

function hudNav() {
  const target = navigationTarget(app.run);
  if (!target) return null;
  const aircraft = scene.aircraft;
  const dx = target.position[0] - aircraft.position[0];
  const dz = target.position[2] - aircraft.position[2];
  const distance = Math.hypot(dx, dz);
  const bearing = wrap360(Math.atan2(dx, -dz) * RAD);
  return { label: target.label, position: target.position, distance, bearing, strip: target.strip };
}

function buildWarnings() {
  const aircraft = scene.aircraft;
  const warnings = [];
  if (aircraft.crashed) warnings.push({ text: 'AIRFRAME LOST', level: 'critical' });
  else {
    if (aircraft.stall && aircraft.stallTimer > 0.5) warnings.push({ text: 'STALL — LOWER THE NOSE', level: 'critical' });
    if (aircraft.engineRunning === false) warnings.push({ text: 'ENGINE OUT — GLIDE HER', level: 'critical' });
    if (aircraft.fuel > 0 && aircraft.fuel / Math.max(1, aircraft.fuelCapacity) < 0.16) warnings.push({ text: 'FUEL LOW', level: 'warn' });
    if (aircraft.damage > 60) warnings.push({ text: 'AIRFRAME DAMAGE', level: 'warn' });
    if (aircraft.overspeed) warnings.push({ text: 'OVERSPEED', level: 'warn' });
  }
  return warnings.slice(0, 3);
}

function hudMessage() {
  if (!app.message) return null;
  const message = app.message;
  return { text: message.text, tone: message.tone, speaker: message.speaker, life: clamp(message.life, 0, 1) };
}

function updateAudio(dt) {
  const aircraft = scene.aircraft;
  audio.update(dt, {
    rpm: aircraft.rpm,
    throttle: aircraft.throttle,
    running: aircraft.engineRunning,
    speed: aircraft.speed,
    windSpeed: Math.hypot(scene.weather.wind[0], scene.weather.wind[1]),
    onGround: aircraft.onGround,
    stall: aircraft.stall,
    overspeed: aircraft.overspeed,
    fuel: aircraft.fuel,
    fuelFraction: aircraft.fuel / Math.max(1, aircraft.fuelCapacity),
    damage: aircraft.damage,
    altitude: aircraft.position[1],
  });
  audio.setAmbience({
    wind: clamp(aircraft.speed / 90, 0, 1) * 0.8 + 0.15,
    rain: scene.weather.rain,
    storm: scene.weather.turbulence > 1.5 ? 1 : 0,
    altitudeMetres: aircraft.position[1],
  });
  if (app.message) {
    app.message.life -= dt / Math.max(0.6, app.message.hold || 4);
    if (app.message.life <= 0) app.message = null;
  }
}

/* ------------------------------------------------------------------ input routing */

function drainActions() {
  const actions = input.takeActions();
  if (actions.length === 0) return;
  if (app.mode === 'flight' && !app.paused) {
    for (const action of actions) {
      if (action === 'pause') showPause();
      else if (action === 'camera') {
        app.view = app.view === 'chase' ? 'cockpit' : 'chase';
        scene.camera.initialized = false;
        audio.cue('ui-move');
        dom.live.textContent = app.view === 'cockpit' ? 'Cockpit view.' : 'Chase view.';
      } else if (action === 'action') app.actionPressed = true;
      else if (action === 'mute') {
        const muted = audio.toggleMute();
        say(muted ? 'Sound off.' : 'Sound on.');
      } else if (action === 'restart') startSortie(app.mission.id);
      else if (action === 'help') say('Bank with the arrows, throttle on W and S, F drops a canister.', 'neutral');
    }
    return;
  }
  for (const action of actions) {
    if (action === 'pause' || action === 'back') handleAction('back');
    else if (action === 'confirm') activateFocus();
    else if (action.startsWith('select-')) {
      const index = Number(action.slice(-1)) - 1;
      screens.setFocus(index);
      activateFocus();
    }
  }
}

function activateFocus() {
  const button = screens.focusedButton;
  if (!button) return;
  button.click();
}

window.addEventListener('keydown', (event) => {
  if (app.mode === 'flight' && !app.paused) return;
  if (app.mode === 'boot' || app.mode === 'debrief') {
    if (event.code === 'Enter' && app.mode === 'debrief') activateFocus();
    return;
  }
  if (event.code === 'ArrowDown' || event.code === 'ArrowRight') {
    screens.move(1);
    event.preventDefault();
  } else if (event.code === 'ArrowUp' || event.code === 'ArrowLeft') {
    screens.move(-1);
    event.preventDefault();
  } else if (event.code === 'Escape') {
    handleAction('back');
  } else if (event.code === 'Enter') {
    activateFocus();
    event.preventDefault();
  }
});

/* ------------------------------------------------------------------ boot the game */

async function start() {
  try {
    await buildWorld();
    scene.ready = true;
    scene.aircraft.fuelCapacity = 150;
    placeCinematic();
    if (dom.boot) dom.boot.classList.add('hidden');
    showTitle();
    dom.live.textContent = 'Kestrel ready. Press Enter to begin the career.';
    exposeForTests();
    window.__ready = true;
  } catch (error) {
    setBoot(`Kestrel could not start: ${error.message}`, 0);
    console.error(error);
  }
}

/** A small, honest surface for automated play tests and screenshots. */
function exposeForTests() {
  window.__kestrel = {
    app,
    scene,
    hud,
    screens,
    audio,
    missions: MISSIONS,
    progress: app.progress,
    heightAt,
    strips: AIRSTRIPS,
    stripWorld,
    stripById,
    startSortie,
    showTitle,
    showBriefing,
    setView(view) {
      app.view = view;
      scene.camera.initialized = false;
    },
    setWeather(id) {
      scene.weather = getWeather(id);
    },
    setDebugCamera(position, target, fov) {
      scene.debugCamera = { position: [...position], target: [...target], fov };
    },
    clearDebugCamera() {
      scene.debugCamera = null;
    },
    press(action = 'action') {
      if (action === 'action') app.actionPressed = true;
    },
    /**
     * Run the simulation forward without waiting for real frames. The animation loop keeps
     * drawing, so a screenshot taken afterwards shows the state this call produced.
     */
    advance(seconds, step = 1 / 60) {
      const total = Math.max(0, Math.min(1200, seconds));
      for (let elapsed = 0; elapsed < total; elapsed += step) {
        if (app.cinematic) stepCinematic(step);
        else if (!app.paused && app.mode === 'flight') stepFlight(step);
        else scene.time += step;
      }
    },
    teleport(x, z, altitude, headingDeg, speed) {
      const aircraft = scene.aircraft;
      aircraft.position[0] = x;
      aircraft.position[2] = z;
      aircraft.position[1] = altitude;
      aircraft.heading = (headingDeg || 0) * DEG;
      aircraft.speed = speed || 60;
      aircraft.verticalSpeed = 0;
      aircraft.onGround = false;
      aircraft.crashed = false;
      aircraft.pitch = 0.02;
      aircraft.bank = 0;
      scene.camera.initialized = false;
    },
    setThrottle(value) {
      input.setThrottle(value);
    },
    /** Put the Kestrel three metres over a threshold, sinking gently, for landing tests. */
    lineUp(stripId, sink = 1.1) {
      const strip = stripById(stripId);
      const point = stripWorld(strip, -strip.length / 2 + 30, 0);
      const aircraft = scene.aircraft;
      const radians = strip.heading * DEG;
      // Crab into the crosswind the way a pilot would, so the ground track stays on the strip.
      const across = scene.weather.wind[0] * Math.cos(radians) + scene.weather.wind[1] * Math.sin(radians);
      const crab = Math.atan2(-across, 44);
      aircraft.position = [point[0], strip.elevation + FLIGHT.wheelHeight + 2.2, point[2]];
      aircraft.heading = radians + crab;
      // A shallow nose-down attitude so the model descends onto the strip at the sink asked for.
      aircraft.pitch = -Math.asin(clamp(sink / 44, 0, 0.4));
      aircraft.bank = 0;
      aircraft.speed = 44;
      aircraft.verticalSpeed = -sink;
      aircraft.onGround = false;
      aircraft.crashed = false;
      aircraft.throttle = 0.15;
      scene.camera.initialized = false;
      return { at: aircraft.position.slice(), strip: strip.id };
    },
    state() {
      const aircraft = scene.aircraft;
      return {
        mode: app.mode,
        paused: app.paused,
        view: app.view,
        position: aircraft.position.map((value) => Math.round(value * 10) / 10),
        speed: Math.round(aircraft.speed * 10) / 10,
        heading: Math.round(wrap360(aircraft.heading * RAD)),
        fuel: Math.round(aircraft.fuel * 10) / 10,
        damage: Math.round(aircraft.damage),
        onGround: aircraft.onGround,
        crashed: aircraft.crashed,
        task: app.run ? (currentTask(app.run) || {}).text : null,
        cursor: app.run ? app.run.cursor : -1,
        elapsed: app.run ? Math.round(app.run.elapsed * 10) / 10 : 0,
        complete: app.run ? app.run.complete : false,
        failed: app.run ? app.run.failed : false,
        failReason: app.run ? app.run.failReason : '',
        score: app.run ? app.run.score : 0,
        stars: app.run ? app.run.stars : 0,
        strips: AIRSTRIPS.map((strip) => strip.id),
        unlocked: MISSIONS.map((mission, index) => isUnlocked(app.progress, index)),
        flown: MISSIONS.map((mission) => isComplete(app.progress, mission.id)),
      };
    },
  };
}

requestAnimationFrame(frame);
start();
