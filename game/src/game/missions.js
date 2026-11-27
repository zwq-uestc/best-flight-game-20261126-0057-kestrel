// The five sorties of the Aurelia Reach and the rules that decide whether one is flown:
// take off, thread the rings, put the canisters on the roofs, and land the aeroplane on the
// strip you were told to land on. A task list is walked in order; the run reports itself.

import { heightAt, stripUnder } from '../world/terrain.js';
import { stripById } from '../world/geography.js';
import { UNITS } from '../core/config.js';

/** Every sortie: a start strip, a weather preset, a fuel load and an ordered task list. */
export const MISSIONS = [
  {
    id: 'first-light',
    number: 1,
    name: 'First Light',
    code: 'ACF → ACF',
    tagline: 'A circuit of Cormorant to shake the aeroplane out.',
    weather: 'dawn',
    startStrip: 'cormorant',
    fuel: 118,
    timeLimit: 330,
    par: 210,
    brief: [
      'The tower wants the Kestrel airborne and back on the ground inside one circuit before the morning freight run leaves.',
      'Open the throttle to the stop, hold the centreline, and rotate at sixty knots. On downwind keep the nose down and let the aeroplane fly itself round.',
    ],
    tips: ['Rotate at 60 kt', 'Keep the bank under 30° on downwind'],
    tasks: [
      { kind: 'takeoff', text: 'Lift off from Cormorant Field', callout: 'Positive climb — now bank east and keep her climbing.' },
      { kind: 'ring', at: [-260, 95, 520], radius: 36, text: 'First ring, east of the field', callout: 'Clean through. Keep the circle going.' },
      { kind: 'ring', at: [340, 110, 760], radius: 36, text: 'Second ring over Saltmarsh bay', callout: 'Nice line. One more on the downwind leg.' },
      { kind: 'ring', at: [-120, 90, 180], radius: 36, text: 'Third ring, turning back to the field', callout: 'That is the circuit. Cormorant is ahead and low.' },
      { kind: 'land', strip: 'cormorant', maxSink: 3.2, text: 'Land back on Cormorant Field', callout: 'Smooth. The freight can go.' },
    ],
  },
  {
    id: 'narrows',
    number: 2,
    name: 'The Narrows Run',
    code: 'ACF → GUL',
    tagline: 'Thread the gorge, clear the ridge, land at Gull Rock.',
    weather: 'day',
    startStrip: 'cormorant',
    fuel: 168,
    timeLimit: 300,
    par: 195,
    brief: [
      'A film crew is waiting at Gull Rock and the only way to be there before the light goes is the gorge through the Narrows.',
      'Five rings mark the gorge floor. Fly them low, one after another, then pull up over the east shoulder and drop onto Gull Rock gravel.',
    ],
    tips: ['The gorge is 70 m wide', 'Keep 150 kt in hand for the pull-up'],
    tasks: [
      { kind: 'takeoff', text: 'Take off and turn east', callout: 'East — the gorge mouth is eight kilometres out.' },
      { kind: 'ring', at: [1010, 78, -520], radius: 34, text: 'Gorge mouth, first ring', callout: 'In the gorge. Hold the centreline.' },
      { kind: 'ring', at: [1420, 72, -430], radius: 34, text: 'Second ring, low over the gorge floor', callout: 'Steady through the narrows.' },
      { kind: 'ring', at: [1860, 70, -330], radius: 34, text: 'Third ring under the bridge rock', callout: 'Halfway. Keep her off the walls.' },
      { kind: 'ring', at: [2300, 74, -230], radius: 34, text: 'Fourth ring, canyon bend', callout: 'Last one in the gorge — come up over the shoulder.' },
      { kind: 'ring', at: [2700, 120, 380], radius: 40, text: 'Fifth ring, out over the bay', callout: 'Gull Rock is four kilometres ahead.' },
      { kind: 'land', strip: 'gull', maxSink: 3.0, text: 'Land at Gull Rock', callout: 'The crew got their shot.' },
    ],
  },
  {
    id: 'saltmarsh',
    number: 3,
    name: 'Saltmarsh Supply',
    code: 'ACF → ACF',
    tagline: 'Two canisters on the roofs, and the storm is coming in.',
    weather: 'overcast',
    startStrip: 'cormorant',
    fuel: 104,
    timeLimit: 300,
    par: 180,
    brief: [
      'The village store took water in the night. Two canisters, one on the school roof at Saltmarsh and one on the harbour pier.',
      'Come in low and slow over each mark — below four hundred feet, gear down, throttle back — and put the load on the mark. Then get home before the weather closes.',
    ],
    tips: ['Release below 400 ft, under 100 kt', 'Two canisters per mark'],
    tasks: [
      { kind: 'takeoff', text: 'Take off and climb to the village', callout: 'Saltmarsh is south-east of the field.' },
      { kind: 'drop', zone: [-690, 0, 960], radius: 62, maxAltitude: 130, canisters: 2, text: 'Drop a canister on Saltmarsh school', callout: 'On the roof. One more at the pier.' },
      { kind: 'drop', zone: [-560, 0, 1070], radius: 58, maxAltitude: 130, canisters: 2, text: 'Drop a canister on the harbour pier', callout: 'Both loads delivered.' },
      { kind: 'land', strip: 'cormorant', maxSink: 3.0, text: 'Get back onto Cormorant Field', callout: 'Home before the rain.' },
    ],
  },
  {
    id: 'ash-point',
    number: 4,
    name: 'Ash Point Weather',
    code: 'ACF → ASH',
    tagline: 'A gusting crosswind and a short gravel strip on a cliff.',
    weather: 'storm',
    startStrip: 'cormorant',
    fuel: 132,
    timeLimit: 360,
    par: 230,
    brief: [
      'The doctor has to reach Ash Point before dark and the only aircraft still flying is yours. Thirty knots of crosswind, rain, and a six-hundred-metre gravel strip with the sea at the far end.',
      'Keep the approach fast, fly the aeroplane all the way to the ground, and do not let the gust put you off the centreline. Any landing you walk away from counts.',
    ],
    tips: ['Approach at 85 kt, one notch of power in reserve', 'Into-wind turn onto final'],
    tasks: [
      { kind: 'takeoff', text: 'Take off into the weather', callout: 'West, over the water. Hold your heading in the gusts.' },
      { kind: 'ring', at: [-120, 95, 1010], radius: 42, text: 'Overfly Beacon Point lighthouse', callout: 'Beacon Point. Turn west for Ash Point.' },
      { kind: 'ring', at: [-1400, 120, 700], radius: 46, text: 'Ring over the Sisters', callout: 'Ash Point is ahead in the murk.' },
      { kind: 'land', strip: 'ash', maxSink: 3.6, text: 'Land at Ash Point', callout: 'Everyone is on the ground. Well flown.' },
    ],
  },
  {
    id: 'high-terrace',
    number: 5,
    name: 'High Terrace',
    code: 'ACF → TER',
    tagline: 'A long ferry west of the peaks on a thin tank.',
    weather: 'golden',
    startStrip: 'cormorant',
    fuel: 96,
    timeLimit: 420,
    par: 285,
    brief: [
      'Upper Terrace has been cut off for a week. One tank, one aeroplane, one landing: eleven kilometres in the golden hour with just enough fuel if you fly her properly.',
      'Lean the mixture by flying at three-quarter throttle, take the last two rings on the way in, and do not go around — there is nothing left for a second pass.',
    ],
    tips: ['Cruise at 70% power', 'Terrace is a 620 m grass strip at 260 m'],
    tasks: [
      { kind: 'takeoff', text: 'Take off with the last of the light', callout: 'Climb to a thousand feet and settle her down.' },
      { kind: 'ring', at: [620, 140, 1900], radius: 42, text: 'Ring over the Hogsback', callout: 'Halfway and the fuel is holding. Good.' },
      { kind: 'ring', at: [1150, 160, 2300], radius: 42, text: 'Ring above Terrace village', callout: 'Terrace below you. They lit the strip.' },
      { kind: 'land', strip: 'terrace', maxSink: 3.2, text: 'Land at Upper Terrace', callout: 'Cut off no longer. That is the run done.' },
    ],
  },
];

export function missionById(id) {
  return MISSIONS.find((mission) => mission.id === id) || MISSIONS[0];
}

/**
 * Turn the reported geometry into world coordinates: rings get a height above the ground,
 * drop zones get their surface height, and every task gets a stable id.
 */
export function prepareMission(mission) {
  const tasks = mission.tasks.map((task, index) => {
    if (task.kind === 'ring') {
      const [x, agl, z] = task.at;
      return { ...task, id: index, position: [x, heightAt(x, z) + agl, z], status: 'pending' };
    }
    if (task.kind === 'drop') {
      const [x, , z] = task.zone;
      return { ...task, id: index, position: [x, heightAt(x, z), z], status: 'pending', remaining: task.canisters };
    }
    return { ...task, id: index, status: 'pending' };
  });
  return { ...mission, tasks };
}

/** A live attempt at one sortie. */
export function createRun(mission, start) {
  return {
    mission,
    tasks: mission.tasks.map((task) => ({ ...task, status: 'pending', remaining: task.canisters })),
    cursor: 0,
    elapsed: 0,
    started: false,
    complete: false,
    failed: false,
    failReason: '',
    lastSink: 0,
    lastQuality: '',
    landings: [],
    drops: [],
    ringsPassed: 0,
    events: [],
    score: 0,
    stars: 0,
    start,
  };
}

function finish(run, reason) {
  if (run.complete || run.failed) return;
  run.failed = true;
  run.failReason = reason;
  run.events.push({ type: 'failed', reason });
}

function advance(run, task) {
  task.status = 'done';
  if (task.callout) run.events.push({ type: 'callout', text: task.callout, tone: 'good' });
  run.events.push({ type: 'task', task });
  run.cursor += 1;
  if (run.cursor >= run.tasks.length) completeRun(run);
}

function completeRun(run) {
  run.complete = true;
  run.score = scoreRun(run);
  run.stars = run.score >= 1650 ? 3 : run.score >= 1150 ? 2 : 1;
  run.events.push({ type: 'complete', score: run.score, stars: run.stars });
}

/** Points: tasks, fuel and airframe left, time against par, and how the last landing read. */
export function scoreRun(run) {
  if (!run.complete) return 0;
  const mission = run.mission;
  const aircraft = run.aircraft || { fuel: 0, fuelCapacity: 1, damage: 0 };
  const tasks = 620 + run.tasks.length * 92;
  const fuelBonus = Math.round(190 * Math.min(1, aircraft.fuel / Math.max(1, mission.fuel)));
  const airframeBonus = Math.round(180 * (1 - Math.min(1, aircraft.damage / 100)));
  const timeLeft = Math.max(0, mission.par - run.elapsed);
  const timeBonus = Math.round(Math.min(240, timeLeft * 3.2));
  const landingBonus = run.lastQuality === 'butter' ? 160 : run.lastQuality === 'good' ? 95 : run.lastQuality === 'firm' ? 40 : 0;
  return tasks + fuelBonus + airframeBonus + timeBonus + landingBonus;
}

function horizontalDistance(aircraft, point) {
  return Math.hypot(aircraft.position[0] - point[0], aircraft.position[2] - point[2]);
}

/**
 * Walk the task list forward against the aeroplane. Returns the events this step produced:
 * ring passes, a canister away, a landing read, a failed sortie or a completed one.
 */
export function updateRun(run, context) {
  const { aircraft, dt, events, pressed } = context;
  run.aircraft = aircraft;
  if (run.complete || run.failed) return run.events.splice(0, run.events.length);
  run.elapsed += dt;
  const finished = run.events.splice(0, run.events.length);

  if (events && events.crash) {
    finish(run, `The Kestrel is down — ${describeCrash(events.crash.reason)}.`);
    return finished.concat(run.events.splice(0, run.events.length));
  }
  const mission = run.mission;
  if (mission.timeLimit && run.elapsed > mission.timeLimit) {
    finish(run, 'Out of time — the light has gone.');
    return finished.concat(run.events.splice(0, run.events.length));
  }
  if (aircraft.engineRunning === false && aircraft.onGround && aircraft.speed < 1.5 && hasFuel(aircraft) === false) {
    finish(run, 'Dry tanks, and not on a runway.');
    return finished.concat(run.events.splice(0, run.events.length));
  }

  const task = run.tasks[run.cursor];
  if (!task) return finished;
  if (task.status === 'pending' && run.cursor === 0 && aircraft.onGround === false && task.kind === 'takeoff') {
    run.started = true;
  }

  if (task.kind === 'takeoff') {
    if (!aircraft.onGround && aircraft.speed > 34) advance(run, task);
  } else if (task.kind === 'ring') {
    if (!aircraft.onGround && distance3(aircraft.position, task.position) < (task.radius || 34)) {
      run.ringsPassed += 1;
      advance(run, task);
    }
  } else if (task.kind === 'drop') {
    const altitude = aircraft.position[1] - task.position[1];
    const distance = horizontalDistance(aircraft, task.position);
    const tooHigh = altitude > task.maxAltitude;
    const tooFast = aircraft.speed * UNITS.knots > 150;
    if (pressed && task.remaining > 0) {
      if (distance < task.radius * 2.2 && !tooHigh && !tooFast) {
        task.remaining -= 1;
        if (distance < task.radius) {
          run.drops.push({ position: task.position, hit: true });
          run.events.push({ type: 'drop', hit: true, position: aircraft.position.slice() });
          advance(run, task);
        } else {
          run.drops.push({ position: aircraft.position.slice(), hit: false });
          run.events.push({ type: 'drop', hit: false, position: aircraft.position.slice() });
          if (task.remaining === 0) finish(run, 'Both canisters missed the mark.');
        }
      } else if (tooHigh) {
        run.events.push({ type: 'message', text: 'Too high for the drop — get under four hundred feet.', tone: 'warn' });
      } else if (tooFast) {
        run.events.push({ type: 'message', text: 'Too fast for the drop — slow her down.', tone: 'warn' });
      } else if (distance < task.radius * 5) {
        run.events.push({ type: 'message', text: 'Not over the mark yet — line her up.', tone: 'warn' });
      } else {
        run.events.push({ type: 'message', text: 'Nothing below worth hitting. Fly the marker.', tone: 'warn' });
      }
    }
  } else if (task.kind === 'land') {
    if (events && events.touchdown) {
      // Grass beside the runway still counts as arriving; the centreline does not.
      const strip = stripUnder(aircraft.position[0], aircraft.position[2], 18);
      const rightStrip = strip && strip.strip.id === task.strip;
      const target = stripById(task.strip);
      if (rightStrip && events.touchdown.sink <= (task.maxSink || 3.4)) {
        run.lastSink = events.touchdown.sink;
        run.lastQuality = events.touchdown.quality;
        advance(run, task);
      } else if (rightStrip) {
        finish(run, `You put her down at ${events.touchdown.sink.toFixed(1)} m/s — that is a wrecked undercarriage.`);
      } else if (strip) {
        finish(run, `That is ${strip.strip.name}, not ${target.name}. Read the plate before you turn base.`);
      } else {
        finish(run, `You are down in a field, not at ${target.name}.`);
      }
    }
  }

  return finished.concat(run.events.splice(0, run.events.length));
}

function hasFuel(aircraft) {
  return aircraft.fuel > 0.01;
}

function distance3(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function describeCrash(reason) {
  if (reason === 'splash') return 'into the sea';
  if (reason === 'hard-landing') return 'a landing that broke her back';
  if (reason === 'ground-strike') return 'a wingtip in the ground';
  return 'structural failure';
}

/** The line the HUD shows for the task the pilot is on now. */
export function currentTask(run) {
  return run.tasks[run.cursor] || null;
}

/** Where the nose should point: the next ring, the next drop, or the runway. */
export function navigationTarget(run) {
  const task = currentTask(run);
  if (!task) return null;
  if (task.kind === 'ring' || task.kind === 'drop') {
    return { label: task.kind === 'ring' ? 'RING' : 'DROP', position: task.position, task };
  }
  if (task.kind === 'land') {
    const strip = stripById(task.strip);
    const position = [strip.x, strip.elevation || 0, strip.z];
    // Point at the threshold rather than the middle of the strip.
    const heading = (strip.heading * Math.PI) / 180;
    const along = strip.length / 2 + 120;
    return {
      label: strip.name.toUpperCase(),
      position: [strip.x - Math.sin(heading) * along, (strip.elevation || 0) + 6, strip.z + Math.cos(heading) * along],
      task,
      strip,
    };
  }
  return null;
}

