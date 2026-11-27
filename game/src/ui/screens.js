// The screens around the flying: title, sortie board, briefing with the route drawn on the
// chart, the debrief card, the pause menu and the controls sheet. Markup is built once and
// filled in; every button carries a data-action that the game loop listens for.

import { INK } from './hud.js';
import { CONTROLS } from '../core/config.js';
import { stripById } from '../world/geography.js';
import { formatClock } from '../game/progress.js';

function h(tag, attributes = {}, children = []) {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(attributes)) {
    if (key === 'class') element.className = value;
    else if (key === 'text') element.textContent = value;
    else if (key === 'html') element.innerHTML = value;
    else if (key.startsWith('on') && typeof value === 'function') element.addEventListener(key.slice(2), value);
    else if (value !== null && value !== undefined) element.setAttribute(key, value);
  }
  for (const child of [].concat(children)) {
    if (child) element.append(child);
  }
  return element;
}

function stars(count, total = 3) {
  const wrapper = h('span', { class: 'stars', 'aria-label': `${count} of ${total} stars` });
  for (let index = 0; index < total; index += 1) {
    wrapper.append(h('i', { class: index < count ? 'star on' : 'star' }));
  }
  return wrapper;
}

const WEATHER_LABEL = {
  dawn: 'Dawn · calm',
  day: 'Midday · trade winds',
  golden: 'Golden hour',
  overcast: 'Overcast · haze',
  storm: 'Storm · crosswind',
};

export function createScreens(root, handlers = {}) {
  const state = { name: 'none', focus: 0, items: [], data: {} };
  const layer = h('div', { class: 'layer' });
  root.append(layer);

  root.addEventListener('click', (event) => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const action = button.dataset.action;
    const index = Number(button.dataset.index ?? -1);
    if (Number.isInteger(index) && index >= 0) state.focus = index;
    reflectFocus();
    if (handlers.onAction) handlers.onAction(action, button.dataset);
  });

  function mount(children, name, focusable = []) {
    layer.replaceChildren(...children);
    state.name = name;
    state.items = focusable;
    state.focus = Math.min(state.focus, Math.max(0, focusable.length - 1));
    root.classList.add('visible');
    layer.classList.remove('fade');
    requestAnimationFrame(() => layer.classList.add('fade'));
    reflectFocus();
  }

  function reflectFocus() {
    // Focus order is the order mount() was given, not DOM order (the briefing's
    // Back button sits in the sheet head, before Start in the DOM). items may
    // be an HTMLCollection, so normalise to an array first.
    const nodes = state.items.length ? [...state.items] : [...layer.querySelectorAll('[data-focusable]')];
    nodes.forEach((node, index) => node.classList.toggle('is-focus', index === state.focus));
  }

  const screens = {
    get name() {
      return state.name;
    },
    get focusedAction() {
      const nodes = state.items.length ? [...state.items] : [...layer.querySelectorAll('[data-focusable]')];
      const node = nodes[state.focus];
      return node ? node.dataset.action : null;
    },
    get focusedButton() {
      const nodes = state.items.length ? [...state.items] : [...layer.querySelectorAll('[data-focusable]')];
      return nodes[state.focus] || null;
    },
    hide() {
      root.classList.remove('visible');
      layer.replaceChildren();
      state.name = 'none';
      state.items = [];
    },
    /** Arrow keys move between the buttons of the current screen. */
    move(delta) {
      if (state.items.length === 0) return false;
      state.focus = (state.focus + delta + state.items.length) % state.items.length;
      reflectFocus();
      if (handlers.onMove) handlers.onMove(state.focus);
      return true;
    },
    setFocus(index) {
      state.focus = index;
      reflectFocus();
    },

    title({ progress, best }) {
      const logbook = h('aside', { class: 'logbook' }, [
        h('p', { class: 'logbook-title', text: 'Flight log' }),
        h('dl', {}, [
          h('dt', { text: 'Sorties' }), h('dd', { text: String(progress.flights || 0) }),
          h('dt', { text: 'Stars' }), h('dd', {}, [stars(progress.stars || 0, 15)]),
          h('dt', { text: 'Best score' }), h('dd', { text: best ? String(best) : '—' }),
        ]),
      ]);

      const menu = h('nav', { class: 'menu' }, [
        h('button', { class: 'menu-item primary', 'data-action': 'begin', 'data-focusable': '1', 'data-index': '0' }, [
          h('span', { class: 'menu-label', text: 'Begin the career' }),
          h('span', { class: 'menu-hint', text: 'Fly the next unfinished sortie' }),
        ]),
        h('button', { class: 'menu-item', 'data-action': 'missions', 'data-focusable': '1', 'data-index': '1' }, [
          h('span', { class: 'menu-label', text: 'Sortie board' }),
          h('span', { class: 'menu-hint', text: 'Pick any strip you have earned' }),
        ]),
        h('button', { class: 'menu-item', 'data-action': 'controls', 'data-focusable': '1', 'data-index': '2' }, [
          h('span', { class: 'menu-label', text: 'Controls' }),
          h('span', { class: 'menu-hint', text: 'Keyboard, mouse and the panel' }),
        ]),
        h('button', { class: 'menu-item', 'data-action': 'sound', 'data-focusable': '1', 'data-index': '3' }, [
          h('span', { class: 'menu-label', text: 'Sound' }),
          h('span', { class: 'menu-hint', text: 'Engine, wind, radio' }),
        ]),
      ]);

      mount([
        h('div', { class: 'title-screen' }, [
          h('div', { class: 'title-copy' }, [
            h('p', { class: 'kicker', text: `Aurelia Reach · ${WEATHER_LABEL.dawn}` }),
            h('h1', { class: 'wordmark' }, [
              h('span', { text: 'Kestrel' }),
            ]),
            h('p', { class: 'subtitle', text: 'Skies of Aurelia' }),
            h('p', { class: 'lede', text: 'Five sorties in a bush aeroplane over an archipelago at the end of the day. Fly the rings, put the freight on the roofs, and land her on the strip you were given.' }),
            menu,
          ]),
          logbook,
        ]),
      ], 'title', menu.children);
      state.focus = 0;
      reflectFocus();
    },

    missions({ missions, progress, focus = 0 }) {
      const rows = missions.map((mission, index) => {
        const record = progress.missions[mission.id] || {};
        const unlocked = index === 0 || (progress.missions[missions[index - 1].id] || {}).complete;
        return h('button', {
          class: `sortie${unlocked ? '' : ' locked'}${record.complete ? ' flown' : ''}`,
          'data-action': unlocked ? 'brief' : 'locked',
          'data-id': mission.id,
          'data-index': String(index),
          'data-focusable': '1',
          disabled: unlocked ? null : 'disabled',
        }, [
          h('span', { class: 'sortie-number', text: String(mission.number).padStart(2, '0') }),
          h('span', { class: 'sortie-body' }, [
            h('span', { class: 'sortie-name', text: mission.name }),
            h('span', { class: 'sortie-tagline', text: unlocked ? mission.tagline : 'Complete the previous sortie to open this strip.' }),
          ]),
          h('span', { class: 'sortie-meta' }, [
            h('span', { class: 'chip', text: WEATHER_LABEL[mission.weather] || mission.weather }),
            h('span', { class: 'rev', text: mission.code }),
            unlocked
              ? stars(record.stars || 0)
              : h('span', { class: 'lock', text: 'Locked' }),
          ]),
        ]);
      });

      const sheet = h('div', { class: 'sheet wide' }, [
        h('header', { class: 'sheet-head' }, [
          h('div', {}, [
            h('p', { class: 'kicker', text: 'Sortie board' }),
            h('h2', { text: 'Five strips, one aeroplane' }),
          ]),
          h('button', { class: 'ghost', 'data-action': 'back', 'data-focusable': '1', 'data-index': String(rows.length), text: 'Back' }),
        ]),
        h('div', { class: 'sortie-list' }, rows),
      ]);
      mount([sheet], 'missions', rows.concat([sheet.querySelector('.ghost')]));
      state.focus = focus;
      reflectFocus();
    },

    briefing({ mission, progress, chart, drawRoute }) {
      const record = progress.missions[mission.id] || {};
      const map = h('canvas', { class: 'route-map', width: 720, height: 420 });
      requestAnimationFrame(() => drawRoute(map, mission, chart));

      const objectives = h('ol', { class: 'objectives' }, mission.tasks.map((task) => h('li', { text: task.text })));

      const sheet = h('div', { class: 'sheet briefing' }, [
        h('header', { class: 'sheet-head' }, [
          h('div', {}, [
            h('p', { class: 'kicker', text: `Sortie ${String(mission.number).padStart(2, '0')} · ${mission.code}` }),
            h('h2', { text: mission.name }),
            h('p', { class: 'tagline', text: mission.tagline }),
          ]),
          h('button', { class: 'ghost', 'data-action': 'back', 'data-focusable': '1', 'data-index': '1', text: 'Back' }),
        ]),
        h('div', { class: 'briefing-body' }, [
          h('div', { class: 'briefing-copy' }, [
            ...mission.brief.map((paragraph) => h('p', { text: paragraph })),
            h('p', { class: 'section-label', text: 'Objectives' }),
            objectives,
            h('p', { class: 'section-label', text: 'Pilot notes' }),
            h('ul', { class: 'tips' }, (mission.tips || []).map((tip) => h('li', { text: tip }))),
          ]),
          h('div', { class: 'briefing-side' }, [
            map,
            h('dl', { class: 'specs' }, [
              h('dt', { text: 'Weather' }), h('dd', { text: WEATHER_LABEL[mission.weather] || mission.weather }),
              h('dt', { text: 'Fuel' }),
              h('dd', { text: `${Math.round(mission.fuel)} L` }),
              h('dt', { text: 'Time' }),
              h('dd', { text: mission.timeLimit ? formatClock(mission.timeLimit) : '—' }),
              h('dt', { text: 'Best' }),
              h('dd', {}, [record.best ? h('span', { text: `${record.best} pts ` }) : h('span', { text: 'not flown ' }), stars(record.stars || 0)]),
            ]),
            h('button', {
              class: 'primary fly',
              'data-action': 'fly',
              'data-id': mission.id,
              'data-focusable': '1',
              'data-index': '0',
            }, [
              h('span', { text: 'Start the engine' }),
              h('span', { class: 'key', text: 'Enter' }),
            ]),
          ]),
        ]),
      ]);
      mount([sheet], 'briefing', [sheet.querySelector('.fly'), sheet.querySelector('.ghost')]);
      state.focus = 0;
      reflectFocus();
    },

    debrief({ mission, result, progress, hasNext, nextName }) {
      const rows = result.breakdown || [];
      const sheet = h('div', { class: 'sheet debrief' }, [
        h('header', { class: 'sheet-head' }, [
          h('div', {}, [
            h('p', { class: 'kicker', text: `Sortie ${String(mission.number).padStart(2, '0')} · ${mission.name}` }),
            h('h2', { class: result.complete ? 'win' : 'loss', text: result.complete ? 'Sortie complete' : 'Sortie lost' }),
            h('p', { class: 'tagline', text: result.complete ? (result.callout || mission.tagline) : result.reason }),
          ]),
          result.complete ? stars(result.stars) : h('span', { class: 'stamp', text: 'LOST' }),
        ]),
        h('div', { class: 'debrief-body' }, [
          h('div', { class: 'score-block' }, [
            h('p', { class: 'score', text: String(result.score || 0) }),
            h('p', { class: 'score-label', text: 'points' }),
            h('dl', { class: 'specs tight' }, rows.map((row) => [h('dt', { text: row.label }), h('dd', { text: row.value })]).flat()),
          ]),
          h('div', { class: 'debrief-actions' }, [
            hasNext
              ? h('button', { class: 'primary', 'data-action': 'next', 'data-focusable': '1', 'data-index': '0' }, [
                h('span', { text: `Next: ${nextName}` }),
                h('span', { class: 'key', text: 'Enter' }),
              ])
              : null,
            h('button', { class: hasNext ? 'ghost' : 'primary', 'data-action': 'retry', 'data-id': mission.id, 'data-focusable': '1', 'data-index': hasNext ? '1' : '0' }, [
              h('span', { text: 'Fly it again' }),
              h('span', { class: 'key', text: 'R' }),
            ]),
            h('button', { class: 'ghost', 'data-action': 'missions', 'data-focusable': '1', 'data-index': hasNext ? '2' : '1', text: 'Sortie board' }),
            h('button', { class: 'ghost', 'data-action': 'title', 'data-focusable': '1', 'data-index': hasNext ? '3' : '2', text: 'Main menu' }),
          ]),
          h('p', { class: 'logbook-note', text: `Logbook: ${Object.keys(progress.missions || {}).length} of 5 strips flown · ${progress.stars || 0} stars` }),
        ]),
      ]);
      mount([sheet], 'debrief', [...sheet.querySelectorAll('[data-focusable]')]);
      state.focus = 0;
      reflectFocus();
    },

    pause({ mission }) {
      const panel = h('div', { class: 'sheet pause' }, [
        h('p', { class: 'kicker', text: mission ? mission.name : 'Paused' }),
        h('h2', { text: 'Paused' }),
        h('div', { class: 'pause-actions' }, [
          h('button', { class: 'primary', 'data-action': 'resume', 'data-focusable': '1', 'data-index': '0' }, [
            h('span', { text: 'Resume' }), h('span', { class: 'key', text: 'Esc' }),
          ]),
          h('button', { class: 'ghost', 'data-action': 'controls', 'data-focusable': '1', 'data-index': '1', text: 'Controls' }),
          h('button', { class: 'ghost', 'data-action': 'restart', 'data-focusable': '1', 'data-index': '2', text: 'Restart sortie' }),
          h('button', { class: 'ghost', 'data-action': 'quit', 'data-focusable': '1', 'data-index': '3', text: 'Abandon to menu' }),
        ]),
      ]);
      mount([panel], 'pause', [...panel.querySelectorAll('[data-focusable]')]);
      state.focus = 0;
      reflectFocus();
    },

    controls() {
      const rows = CONTROLS.map((entry) => [entry.key, entry.action]);
      const sheet = h('div', { class: 'sheet controls' }, [
        h('header', { class: 'sheet-head' }, [
          h('div', {}, [
            h('p', { class: 'kicker', text: 'Controls' }),
            h('h2', { text: 'How the Kestrel answers' }),
          ]),
          h('button', { class: 'ghost', 'data-action': 'back', 'data-focusable': '1', 'data-index': '0', text: 'Back' }),
        ]),
        h('div', { class: 'key-grid' }, rows.map(([key, action]) => h('div', { class: 'key-row' }, [
          h('kbd', { text: key }),
          h('span', { text: action }),
        ]))),
        h('p', { class: 'hint-line', text: 'The throttle is your altitude budget: trade speed for height, never the other way round. Below 52 knots the wing stops flying.' }),
      ]);
      mount([sheet], 'controls', [...sheet.querySelectorAll('[data-focusable]')]);
      state.focus = 0;
      reflectFocus();
    },
  };

  return screens;
}

/**
 * Draw the sortie's route on the pilot's chart: the departure strip, every ring, the drop
 * marks and the strip it ends on, joined by a dashed line.
 */
export function drawRouteMap(canvas, mission, chart) {
  if (!canvas || !chart) return;
  const context = canvas.getContext('2d');
  const width = canvas.width;
  const height = canvas.height;
  const half = chart.worldSize / 2;
  const project = (x, z) => [
    ((x + half) / chart.worldSize) * width,
    ((z + half) / chart.worldSize) * height,
  ];

  context.clearRect(0, 0, width, height);
  context.drawImage(chart.canvas, 0, 0, width, height);
  context.fillStyle = 'rgba(16,20,24,0.22)';
  context.fillRect(0, 0, width, height);

  // Grid lines every two kilometres, like a printed chart.
  context.strokeStyle = 'rgba(244,234,214,0.12)';
  context.lineWidth = 1;
  for (let step = 1; step < 6; step += 1) {
    const px = (step / 6) * width;
    context.beginPath();
    context.moveTo(px, 0);
    context.lineTo(px, height);
    context.stroke();
    const py = (step / 6) * height;
    context.beginPath();
    context.moveTo(0, py);
    context.lineTo(width, py);
    context.stroke();
  }

  const start = stripById(mission.startStrip);
  const points = [project(start.x, start.z)];
  for (const task of mission.tasks) {
    if (task.kind === 'ring' || task.kind === 'drop') {
      const [x, , z] = task.at || task.zone;
      points.push(project(x, z));
    }
    if (task.kind === 'land') {
      const strip = stripById(task.strip);
      points.push(project(strip.x, strip.z));
    }
  }

  context.save();
  context.setLineDash([9, 7]);
  context.strokeStyle = 'rgba(242,169,68,0.85)';
  context.lineWidth = 2.5;
  context.beginPath();
  points.forEach(([x, y], index) => {
    if (index === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  });
  context.stroke();
  context.restore();

  let ringIndex = 0;
  for (const task of mission.tasks) {
    if (task.kind === 'ring') {
      const [x, , z] = task.at;
      const [px, py] = project(x, z);
      context.beginPath();
      context.arc(px, py, 9, 0, Math.PI * 2);
      context.strokeStyle = INK.amber;
      context.lineWidth = 2.5;
      context.stroke();
      ringIndex += 1;
      context.fillStyle = INK.ivory;
      context.font = '600 14px "Liberation Sans", sans-serif';
      context.fillText(String(ringIndex), px + 14, py + 5);
    }
    if (task.kind === 'drop') {
      const [x, , z] = task.zone;
      const [px, py] = project(x, z);
      context.strokeStyle = INK.ivory;
      context.lineWidth = 2.5;
      context.strokeRect(px - 8, py - 8, 16, 16);
    }
  }

  const label = (text, x, y, color) => {
    context.font = '700 13px "Liberation Sans", sans-serif';
    context.fillStyle = 'rgba(10,13,17,0.72)';
    const metrics = context.measureText(text);
    context.fillRect(x - 4, y - 13, metrics.width + 8, 18);
    context.fillStyle = color;
    context.fillText(text, x, y);
  };

  const startPoint = project(start.x, start.z);
  context.beginPath();
  context.arc(startPoint[0], startPoint[1], 7, 0, Math.PI * 2);
  context.fillStyle = INK.green;
  context.fill();
  label(start.name.toUpperCase(), startPoint[0] + 12, startPoint[1] - 8, INK.green);

  const landing = mission.tasks.find((task) => task.kind === 'land');
  if (landing) {
    const strip = stripById(landing.strip);
    const point = project(strip.x, strip.z);
    context.save();
    context.translate(point[0], point[1]);
    context.rotate(-(strip.heading * Math.PI) / 180);
    context.fillStyle = INK.amber;
    context.fillRect(-3, -14, 6, 28);
    context.restore();
    label(strip.name.toUpperCase(), point[0] + 12, point[1] + 16, INK.amber);
  }

  context.fillStyle = 'rgba(244,234,214,0.55)';
  context.font = '600 12px "Liberation Sans", sans-serif';
  context.fillText('AURELIA REACH · 12 KM SQUARE', 14, height - 14);
}
