// The panel the pilot flies behind. Two faces of the same instrument set: a glass HUD for
// the chase view (heading ribbon, speed and altitude tapes, attitude ladder, mission strip,
// moving map) and an analogue dashboard for the cockpit view — brass bezels, cream dials and
// amber needles. Everything is drawn on a 2D canvas over the WebGL scene, in CSS pixels.

import { clamp, wrap360, DEG, RAD } from '../core/math.js';
import { UNITS } from '../core/config.js';
import { drawChartWindow, chartPoint } from './chart.js';

export const INK = {
  ivory: '#f4ead6',
  dim: 'rgba(244,234,214,0.62)',
  faint: 'rgba(244,234,214,0.30)',
  amber: '#f2a944',
  brass: '#c9a25a',
  brassDark: '#7a5f2e',
  red: '#e66044',
  green: '#96c98d',
  panel: 'rgba(14,18,22,0.80)',
  panelSoft: 'rgba(14,18,22,0.46)',
  bezel: '#221d17',
  cream: '#efe4cc',
};

const FACE = '"Liberation Sans", "DejaVu Sans", system-ui, sans-serif';
const NUM = '"DejaVu Sans Mono", "Liberation Mono", ui-monospace, monospace';

function text(context, string, x, y, options = {}) {
  const size = options.size || 12;
  context.save();
  context.font = `${options.weight || 500} ${size}px ${options.family || FACE}`;
  context.fillStyle = options.color || INK.ivory;
  context.textAlign = options.align || 'left';
  context.textBaseline = options.baseline || 'alphabetic';
  context.letterSpacing = `${options.tracking || 0}px`;
  if (options.shadow) {
    context.shadowColor = options.shadow;
    context.shadowBlur = options.blur ?? 8;
  }
  context.fillText(string, x, y);
  context.restore();
}

function rule(context, x1, y1, x2, y2, color, width = 1) {
  context.strokeStyle = color;
  context.lineWidth = width;
  context.beginPath();
  context.moveTo(x1, y1);
  context.lineTo(x2, y2);
  context.stroke();
}

/** A softly lit plate: the backing every glass readout sits on. */
function plate(context, x, y, width, height, options = {}) {
  const radius = options.radius ?? 3;
  context.save();
  context.beginPath();
  context.roundRect(x, y, width, height, radius);
  const gradient = context.createLinearGradient(x, y, x, y + height);
  gradient.addColorStop(0, options.top || 'rgba(12,16,20,0.86)');
  gradient.addColorStop(1, options.bottom || 'rgba(10,13,17,0.66)');
  context.fillStyle = gradient;
  context.fill();
  if (options.border !== false) {
    context.strokeStyle = options.borderColor || 'rgba(201,162,90,0.42)';
    context.lineWidth = 1;
    context.stroke();
  }
  context.restore();
}

/** Small capitalised label with wide tracking, the way instrument legends are printed. */
function legend(context, string, x, y, options = {}) {
  text(context, string.toUpperCase(), x, y, {
    size: options.size || 9,
    color: options.color || INK.dim,
    weight: 600,
    tracking: options.tracking ?? 1.4,
    align: options.align,
    family: FACE,
    baseline: options.baseline,
  });
}

export function createHud(canvas) {
  const context = canvas.getContext('2d');
  const state = {
    canvas,
    context,
    width: 0,
    height: 0,
    dpr: 1,
    scale: 1,
    time: 0,
    flightPath: { x: 0, y: 0 },
  };
  return {
    state,
    /** Resize the backing store and scale everything to CSS pixels. */
    resize(dpr) {
      state.dpr = dpr;
      state.width = canvas.width / dpr;
      state.height = canvas.height / dpr;
      state.scale = clamp(state.height / 800, 0.62, 1.5);
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
    },
    clear() {
      context.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
      context.clearRect(0, 0, state.width, state.height);
    },
    draw(view) {
      state.time += view.dt || 0;
      state.width = view.width;
      state.height = view.height;
      state.scale = clamp(view.height / 800, 0.62, 1.5);
      context.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
      context.clearRect(0, 0, state.width, state.height);
      if (view.mode === 'cockpit') drawCockpit(state, view);
      else drawGlass(state, view);
      drawOverlays(state, view);
    },
  };
}

/* ------------------------------------------------------------------ shared instruments */

function isOnGround(aircraft) {
  return aircraft.onGround && !aircraft.crashed;
}

function airspeedKnots(aircraft) {
  return aircraft.speed * UNITS.knots;
}

function altitudeFeet(aircraft) {
  return Math.max(0, aircraft.position[1]) * UNITS.feet;
}

function climbFeet(aircraft) {
  return aircraft.verticalSpeed * UNITS.feet;
}

/** The compass card: a ring of degrees that turns under a fixed lubber line. */
function compassCard(context, x, y, radius, heading, options = {}) {
  context.save();
  context.translate(x, y);
  context.beginPath();
  context.arc(0, 0, radius, 0, Math.PI * 2);
  const face = context.createRadialGradient(0, -radius * 0.35, radius * 0.1, 0, 0, radius);
  face.addColorStop(0, '#f7eeda');
  face.addColorStop(1, '#d9c9a6');
  context.fillStyle = face;
  context.fill();
  context.lineWidth = radius * 0.11;
  context.strokeStyle = '#2a231b';
  context.stroke();
  context.rotate(-heading * DEG);
  for (let degree = 0; degree < 360; degree += 10) {
    const angle = degree * DEG - Math.PI / 2;
    const major = degree % 30 === 0;
    const medium = true;
    const inner = radius * (major ? 0.70 : 0.80);
    context.strokeStyle = major ? '#221d17' : '#4a4238';
    context.lineWidth = major ? radius * 0.035 : radius * 0.02;
    context.beginPath();
    context.moveTo(Math.cos(angle) * inner, Math.sin(angle) * inner);
    context.lineTo(Math.cos(angle) * radius * 0.93, Math.sin(angle) * radius * 0.93);
    context.stroke();
    if (major) {
      const label = degree === 0 ? 'N' : degree === 90 ? 'E' : degree === 180 ? 'S' : degree === 270 ? 'W' : String(degree / 10).padStart(2, '0');
      text(context, label, Math.cos(angle) * radius * 0.58, Math.sin(angle) * radius * 0.58 + radius * 0.055, {
        size: radius * (label.length > 1 ? 0.14 : 0.18),
        weight: 700,
        align: 'center',
        color: '#1d1913',
        family: FACE,
      });
    }
  }
  context.restore();

  // Fixed aeroplane silhouette and lubber line.
  context.save();
  context.translate(x, y);
  context.strokeStyle = INK.amber;
  context.lineWidth = Math.max(1.4, radius * 0.06);
  context.beginPath();
  context.moveTo(-radius * 0.15, radius * 0.30);
  context.lineTo(0, radius * 0.19);
  context.lineTo(radius * 0.15, radius * 0.30);
  context.stroke();
  context.beginPath();
  context.moveTo(0, -radius * 0.40);
  context.lineTo(-radius * 0.09, -radius * 0.60);
  context.lineTo(radius * 0.09, -radius * 0.60);
  context.closePath();
  context.fillStyle = INK.amber;
  context.fill();
  context.restore();
}

/** A generic round dial with an arc of ticks, a needle and a printed legend. */
function roundDial(context, x, y, radius, spec) {
  context.save();
  context.translate(x, y);
  context.beginPath();
  context.arc(0, 0, radius, 0, Math.PI * 2);
  const face = context.createRadialGradient(0, -radius * 0.4, radius * 0.05, 0, 0, radius);
  face.addColorStop(0, '#faf2e2');
  face.addColorStop(0.72, '#eee2c8');
  face.addColorStop(1, '#cfbe9b');
  context.fillStyle = face;
  context.fill();
  context.lineWidth = Math.max(2, radius * 0.12);
  context.strokeStyle = '#241e17';
  context.stroke();
  context.beginPath();
  context.arc(0, 0, radius * 0.88, 0, Math.PI * 2);
  context.strokeStyle = 'rgba(40,33,26,0.30)';
  context.lineWidth = 1;
  context.stroke();

  const start = spec.startAngle ?? -140;
  const end = spec.endAngle ?? 140;
  const ticks = spec.ticks ?? 10;
  const span = end - start;
  for (let index = 0; index <= ticks; index += 1) {
    const t = index / ticks;
    const angle = (start + span * t) * DEG;
    const major = index % (spec.majorEvery ?? 2) === 0;
    const inner = radius * (major ? 0.70 : 0.79);
    context.strokeStyle = spec.danger && spec.danger(t) ? '#a8332a' : '#2a231b';
    context.lineWidth = major ? radius * 0.04 : radius * 0.024;
    context.beginPath();
    context.moveTo(Math.cos(angle) * inner, Math.sin(angle) * inner);
    context.lineTo(Math.cos(angle) * radius * 0.87, Math.sin(angle) * radius * 0.87);
    context.stroke();
    if (major && spec.labels) {
      const label = spec.labels(t);
      if (label) {
        text(context, label, Math.cos(angle) * radius * 0.56, Math.sin(angle) * radius * 0.56 + radius * 0.055, {
          size: radius * 0.155, weight: 700, align: 'center', color: '#241f18', family: FACE, tracking: 0.2,
        });
      }
    }
  }

  if (spec.arcColor) {
    context.beginPath();
    context.arc(0, 0, radius * 0.94, spec.arcFrom * DEG, spec.arcTo * DEG);
    context.strokeStyle = spec.arcColor;
    context.lineWidth = radius * 0.06;
    context.stroke();
  }

  const value = clamp(spec.value ?? 0, 0, 1);
  const needleAngle = (start + span * value) * DEG;
  context.save();
  context.rotate(needleAngle);
  context.beginPath();
  context.moveTo(-radius * 0.14, 0);
  context.lineTo(0, -radius * 0.038);
  context.lineTo(radius * 0.82, 0);
  context.lineTo(0, radius * 0.038);
  context.closePath();
  context.fillStyle = '#cf4a2c';
  context.fill();
  context.restore();
  context.beginPath();
  context.arc(0, 0, radius * 0.1, 0, Math.PI * 2);
  context.fillStyle = '#2b241c';
  context.fill();

  if (spec.legend) {
    text(context, spec.legend, 0, radius * 0.26, {
      size: radius * 0.115, weight: 700, align: 'center', color: 'rgba(58,49,40,0.72)', tracking: 0.8,
    });
  }
  // A single glass highlight across the top of the lens.
  context.beginPath();
  context.ellipse(-radius * 0.18, -radius * 0.44, radius * 0.5, radius * 0.22, -0.5, 0, Math.PI * 2);
  context.fillStyle = 'rgba(255,255,255,0.16)';
  context.fill();
  context.restore();
}

/** Artificial horizon: a sky/earth ball that rolls and pitches with the aeroplane. */
function attitudeDial(context, x, y, radius, aircraft) {
  context.save();
  context.translate(x, y);
  context.beginPath();
  context.arc(0, 0, radius, 0, Math.PI * 2);
  context.clip();
  context.rotate(-aircraft.bank);
  const pitchOffset = clamp(aircraft.pitch * RAD, -40, 40) * radius * 0.028;
  context.save();
  context.translate(0, pitchOffset);
  context.fillStyle = '#4a7fa0';
  context.fillRect(-radius * 2, -radius * 3, radius * 4, radius * 3);
  context.fillStyle = '#6d5638';
  context.fillRect(-radius * 2, 0, radius * 4, radius * 3);
  context.strokeStyle = '#f4ead6';
  context.lineWidth = Math.max(1.2, radius * 0.03);
  context.beginPath();
  context.moveTo(-radius * 2, 0);
  context.lineTo(radius * 2, 0);
  context.stroke();
  // Pitch bars every ten degrees.
  for (let mark = -30; mark <= 30; mark += 10) {
    if (mark === 0) continue;
    const offset = -mark * radius * 0.028;
    const half = radius * (mark === 0 ? 0.5 : 0.28);
    context.strokeStyle = 'rgba(244,234,214,0.85)';
    context.lineWidth = Math.max(1, radius * 0.018);
    context.beginPath();
    context.moveTo(-half, offset);
    context.lineTo(half, offset);
    context.stroke();
  }
  context.restore();
  context.restore();

  context.save();
  context.translate(x, y);
  context.beginPath();
  context.arc(0, 0, radius, 0, Math.PI * 2);
  context.lineWidth = Math.max(2, radius * 0.1);
  context.strokeStyle = '#28211a';
  context.stroke();
  // Fixed aircraft wings.
  context.strokeStyle = INK.amber;
  context.lineWidth = Math.max(2, radius * 0.075);
  context.beginPath();
  context.moveTo(-radius * 0.62, 0);
  context.lineTo(-radius * 0.24, 0);
  context.lineTo(-radius * 0.12, radius * 0.12);
  context.moveTo(radius * 0.62, 0);
  context.lineTo(radius * 0.24, 0);
  context.lineTo(radius * 0.12, radius * 0.12);
  context.stroke();
  context.beginPath();
  context.arc(0, 0, radius * 0.07, 0, Math.PI * 2);
  context.fillStyle = INK.amber;
  context.fill();
  // Bank pointer on the scale above the ball.
  context.restore();
}

/* ------------------------------------------------------------------ glass HUD (chase) */

function drawGlass(state, view) {
  const { context, width, height } = state;
  const s = state.scale;
  state.panelTop = height;
  drawAttitudeLadder(state, view);
  drawHeadingRibbon(context, view, s, width);
  drawSpeedTape(context, view, s, height);
  drawAltitudeTape(context, view, s, width, height);
  drawMissionStrip(context, view, s);
  drawEngineCluster(context, view, s, height);
  drawMovingMap(context, view, s, width, height);
  drawFlightpathMarker(context, view, s, width, height);
  if (view.nav) drawWaypoint(context, view, s, width, height);
}

function drawHeadingRibbon(context, view, s, width) {
  const aircraft = view.aircraft;
  const heading = wrap360(aircraft.heading * RAD);
  const tapeWidth = 460 * s;
  const tapeHeight = 34 * s;
  const x = width / 2 - tapeWidth / 2;
  const y = 18 * s;

  context.save();
  plate(context, x - 12 * s, y - 8 * s, tapeWidth + 24 * s, tapeHeight + 30 * s, { radius: 4 * s });
  context.beginPath();
  context.rect(x, y, tapeWidth, tapeHeight);
  context.clip();

  const pixelsPerDegree = tapeWidth / 90;
  const firstTick = Math.floor((heading - 46) / 5) * 5;
  for (let degree = firstTick; degree <= heading + 46; degree += 5) {
    const offset = (degree - heading) * pixelsPerDegree;
    const px = width / 2 + offset;
    if (px < x - 10 || px > x + tapeWidth + 10) continue;
    const shown = ((degree % 360) + 360) % 360;
    const major = shown % 30 === 0;
    const medium = shown % 10 === 0;
    const fade = 1 - Math.min(1, Math.abs(offset) / (tapeWidth * 0.52));
    context.globalAlpha = 0.25 + fade * 0.75;
    context.strokeStyle = major ? INK.ivory : 'rgba(244,234,214,0.55)';
    context.lineWidth = major ? 1.6 : 1;
    context.beginPath();
    context.moveTo(px, y + tapeHeight - (major ? 12 : medium ? 8 : 5) * s);
    context.lineTo(px, y + tapeHeight);
    context.stroke();
    if (major) {
      const label = shown === 0 ? 'N' : shown === 90 ? 'E' : shown === 180 ? 'S' : shown === 270 ? 'W' : String(shown / 10).padStart(2, '0');
      text(context, label, px, y + tapeHeight - 16 * s, {
        size: 12 * s, weight: 700, align: 'center', color: INK.ivory, family: FACE, tracking: 0.5,
      });
    }
  }
  context.restore();

  // Amber caret and the digital readout under the tape.
  context.save();
  context.beginPath();
  context.moveTo(width / 2, y + tapeHeight + 2 * s);
  context.lineTo(width / 2 - 5 * s, y + tapeHeight + 9 * s);
  context.lineTo(width / 2 + 5 * s, y + tapeHeight + 9 * s);
  context.closePath();
  context.fillStyle = INK.amber;
  context.fill();
  context.restore();

  const degrees = Math.round(heading) % 360;
  text(context, `${String(degrees).padStart(3, '0')}°`, width / 2, y + tapeHeight + 25 * s, {
    size: 15 * s, weight: 700, align: 'center', color: INK.ivory, family: NUM, tracking: 1.5,
  });

  if (view.nav) {
    const bearing = wrap360(view.nav.bearing);
    let delta = bearing - heading;
    if (delta > 180) delta -= 360;
    if (delta < -180) delta += 360;
    if (Math.abs(delta) <= 45) {
      const px = width / 2 + delta * pixelsPerDegree;
      context.save();
      context.beginPath();
      context.moveTo(px, y + 2 * s);
      context.lineTo(px - 5 * s, y - 6 * s);
      context.lineTo(px + 5 * s, y - 6 * s);
      context.closePath();
      context.fillStyle = INK.brass;
      context.fill();
      context.restore();
    } else {
      const side = delta > 0 ? 1 : -1;
      const px = width / 2 + side * (tapeWidth / 2 - 6 * s);
      context.save();
      context.beginPath();
      context.moveTo(px, y + 8 * s);
      context.lineTo(px + side * 7 * s, y + 14 * s);
      context.lineTo(px, y + 20 * s);
      context.closePath();
      context.fillStyle = INK.brass;
      context.fill();
      context.restore();
    }
  }
}

function tapeScales(context, x, y, width, height, spec, s) {
  context.save();
  plate(context, x, y, width, height, { radius: 3 });
  context.beginPath();
  context.rect(x, y, width, height);
  context.clip();
  const pixelsPerUnit = height / spec.span;
  const start = spec.value - spec.span / 2;
  const step = spec.step;
  for (let value = Math.ceil(start / step) * step; value <= spec.value + spec.span / 2; value += step) {
    const py = y + height - (value - start) * pixelsPerUnit;
    const major = Math.abs(value % (step * 2)) < 0.001;
    const fade = 1 - Math.min(1, Math.abs(py - (y + height / 2)) / (height * 0.55));
    context.globalAlpha = 0.2 + fade * 0.8;
    context.strokeStyle = spec.side === 'right' ? INK.ivory : INK.ivory;
    context.lineWidth = major ? 1.5 : 1;
    const tickLength = major ? 13 : 7;
    if (spec.side === 'right') {
      context.beginPath();
      context.moveTo(x + 2, py);
      context.lineTo(x + 2 + tickLength, py);
      context.stroke();
    } else {
      context.beginPath();
      context.moveTo(x + width - 2, py);
      context.lineTo(x + width - 2 - tickLength, py);
      context.stroke();
    }
    if (major && spec.labels) {
      const label = spec.labels(value);
      if (label) {
        text(context, label, spec.side === 'right' ? x + 20 : x + width - 20, py + 4, {
          size: 11 * s, weight: 600, align: spec.side === 'right' ? 'left' : 'right', color: INK.dim, family: NUM,
        });
      }
    }
  }
  context.restore();
}

function drawSpeedTape(context, view, s, height) {
  const aircraft = view.aircraft;
  const knots = airspeedKnots(aircraft);
  const width = 62 * s;
  const tapeHeight = 240 * s;
  const x = 26 * s;
  const y = height / 2 - tapeHeight / 2;
  tapeScales(context, x, y, width, tapeHeight, {
    value: knots,
    span: 120,
    step: 10,
    side: 'right',
    labels: (value) => (value >= 0 ? String(Math.round(value)) : ''),
  }, s);

  context.save();
  plate(context, x + width - 4 * s, height / 2 - 20 * s, 96 * s, 40 * s, { radius: 3, borderColor: INK.amber });
  context.restore();
  text(context, String(Math.round(knots)).padStart(3, '0'), x + width + 8 * s, height / 2 + 7 * s, {
    size: 24 * s, weight: 700, color: INK.ivory, family: NUM, tracking: 1,
  });
  legend(context, 'kts', x + width + 68 * s, height / 2 + 8 * s, { size: 8 * s });

  // Stall band: everything on the tape below the stall speed is painted red.
  const stall = 52;
  const pixelsPerKnot = tapeHeight / 120;
  const stallY = y + tapeHeight - (stall - (knots - 60)) * pixelsPerKnot;
  const bandTop = Math.max(y, Math.min(stallY, y + tapeHeight));
  if (bandTop < y + tapeHeight) {
    context.save();
    context.globalAlpha = 0.34;
    context.fillStyle = INK.red;
    context.fillRect(x, bandTop, width, y + tapeHeight - bandTop);
    context.globalAlpha = 0.9;
    context.fillRect(x, bandTop, 2.5 * s, y + tapeHeight - bandTop);
    context.restore();
  }
  legend(context, 'airspeed', x + width / 2 - 12 * s, y - 8 * s, { size: 8 * s });
}

function drawAltitudeTape(context, view, s, screenWidth, height) {
  const aircraft = view.aircraft;
  const feet = altitudeFeet(aircraft);
  const tapeWidth = 62 * s;
  const tapeHeight = 240 * s;
  const x = screenWidth - 26 * s - tapeWidth;
  const y = height / 2 - tapeHeight / 2;
  tapeScales(context, x, y, tapeWidth, tapeHeight, {
    value: feet,
    span: 2000,
    step: 100,
    side: 'left',
    labels: (value) => (value >= 0 ? String(Math.round(value)) : ''),
  }, s);

  context.save();
  plate(context, x - 96 * s + 4 * s, height / 2 - 20 * s, 96 * s, 40 * s, { radius: 3, borderColor: INK.amber });
  context.restore();
  text(context, String(Math.round(feet)).padStart(4, '0'), x - 8 * s, height / 2 + 7 * s, {
    size: 24 * s, weight: 700, color: INK.ivory, family: NUM, align: 'right', tracking: 1,
  });
  legend(context, 'ft', x - 78 * s, height / 2 + 8 * s, { size: 8 * s });
  legend(context, 'altitude', x + tapeWidth / 2 - 14 * s, y - 8 * s, { size: 8 * s });

  // Vertical speed: a short bar with a pointer beside the tape.
  const climb = climbFeet(aircraft);
  const barX = x + tapeWidth + 10 * s;
  const barHeight = 150 * s;
  const barY = height / 2 - barHeight / 2;
  context.save();
  context.fillStyle = 'rgba(10,13,17,0.55)';
  context.fillRect(barX, barY, 7 * s, barHeight);
  const centre = barY + barHeight / 2;
  const norm = clamp(climb / 2000, -1, 1);
  context.fillStyle = Math.abs(norm) > 0.7 ? INK.amber : INK.brass;
  const barTop = norm > 0 ? centre - norm * (barHeight / 2) : centre;
  context.fillRect(barX, barTop, 7 * s, Math.abs(norm) * (barHeight / 2));
  rule(context, barX - 3 * s, centre, barX + 10 * s, centre, 'rgba(244,234,214,0.6)', 1);
  context.restore();
  text(context, `${climb >= 0 ? '+' : '\u2212'}${Math.abs(Math.round(climb / 10) * 10)}`, barX + 14 * s, height / 2 + 4 * s, {
    size: 10 * s, weight: 600, color: INK.dim, family: NUM,
  });
  legend(context, 'vs fpm', barX + 12 * s, barY + barHeight + 12 * s, { size: 7.5 * s });
}

/** A faint horizon line and ten-degree pitch bars drawn over the scene. */
function drawAttitudeLadder(state, view) {
  const { context, width, height } = state;
  const s = state.scale;
  const aircraft = view.aircraft;
  const cx = width / 2;
  const cy = height * 0.47;
  const pitch = aircraft.pitch * RAD;
  const offsetPerDegree = 9.5 * s;

  context.save();
  context.translate(cx, cy);
  context.rotate(-aircraft.bank);
  context.globalAlpha = 0.34;
  for (let mark = -30; mark <= 30; mark += 10) {
    const y = (pitch - mark) * offsetPerDegree;
    if (Math.abs(y) > height * 0.42) continue;
    const half = mark === 0 ? width * 0.24 : Math.abs(mark) % 20 === 0 ? width * 0.07 : width * 0.045;
    context.strokeStyle = mark === 0 ? 'rgba(244,234,214,0.75)' : 'rgba(244,234,214,0.5)';
    context.lineWidth = mark === 0 ? 2 : 1.2;
    if (mark === 0) {
      context.beginPath();
      context.moveTo(-half, y);
      context.lineTo(-half * 0.28, y);
      context.moveTo(half * 0.28, y);
      context.lineTo(half, y);
      context.stroke();
    } else {
      context.beginPath();
      context.moveTo(-half, y);
      context.lineTo(half, y);
      context.stroke();
      context.globalAlpha = 0.28;
      text(context, String(Math.abs(mark)), half + 10 * s, y + 4 * s, {
        size: 9 * s, align: 'left', color: INK.ivory, family: NUM,
      });
      context.globalAlpha = 0.34;
    }
  }
  context.restore();

  // Roll scale.
  context.save();
  context.translate(cx, cy);
  context.globalAlpha = 0.45;
  context.strokeStyle = INK.ivory;
  context.lineWidth = 1.4;
  const radius = 168 * s;
  for (const angle of [0, 10, 20, 30, 45, 60, -10, -20, -30, -45, -60]) {
    const radians = (angle - 90) * DEG;
    const length = Math.abs(angle) % 30 === 0 ? 12 : 7;
    context.beginPath();
    context.moveTo(Math.cos(radians) * radius, Math.sin(radians) * radius);
    context.lineTo(Math.cos(radians) * (radius + length * s), Math.sin(radians) * (radius + length * s));
    context.stroke();
  }
  context.restore();
}

function drawFlightpathMarker(context, view, s, width, height) {
  const aircraft = view.aircraft;
  const cx = width / 2 + clamp(aircraft.rudder * 60, -50, 50) * s;
  const cy = height * 0.47 + (aircraft.pitch * RAD - aircraft.verticalSpeed * 0.9) * -2.2 * s;
  context.save();
  context.globalAlpha = 0.75;
  context.strokeStyle = INK.brass;
  context.lineWidth = 1.6 * s;
  context.beginPath();
  context.arc(cx, cy, 7 * s, 0, Math.PI * 2);
  context.stroke();
  context.beginPath();
  context.moveTo(cx - 16 * s, cy);
  context.lineTo(cx - 7 * s, cy);
  context.moveTo(cx + 7 * s, cy);
  context.lineTo(cx + 16 * s, cy);
  context.moveTo(cx, cy - 7 * s);
  context.lineTo(cx, cy - 14 * s);
  context.stroke();
  context.restore();
}

/* ------------------------------------------------------------------ panels */

function drawMissionStrip(context, view, s) {
  const mission = view.mission;
  if (!mission) return;
  const x = 22 * s;
  const y = 60 * s;
  const width = 268 * s;
  const height = 96 * s;
  plate(context, x, y, width, height, { radius: 4 });
  context.save();
  context.fillStyle = 'rgba(201,162,90,0.9)';
  context.fillRect(x, y, 3 * s, height);
  context.restore();
  legend(context, `mission ${mission.number} · ${mission.code}`, x + 14 * s, y + 18 * s, { size: 8.5 * s, color: INK.brass });
  text(context, mission.name, x + 14 * s, y + 38 * s, { size: 17 * s, weight: 700, color: INK.ivory });
  text(context, mission.objective, x + 14 * s, y + 58 * s, { size: 11.5 * s, color: INK.dim });
  const pips = mission.steps || [];
  for (let index = 0; index < pips.length; index += 1) {
    const px = x + 15 * s + index * 15 * s;
    const py = y + 76 * s;
    context.beginPath();
    context.arc(px, py, 4 * s, 0, Math.PI * 2);
    context.fillStyle = pips[index].done ? INK.green : 'rgba(244,234,214,0.22)';
    context.fill();
  }
  if (mission.steps && mission.steps.length) {
    const next = mission.steps.find((step) => !step.done);
    text(context, next ? next.text : 'All objectives met', x + 15 * s + mission.steps.length * 15 * s + 4 * s, y + 80 * s, {
      size: 10 * s, color: next ? INK.ivory : INK.green, weight: 600,
    });
  }
  if (mission.clock) {
    text(context, mission.clock, x + width - 14 * s, y + 18 * s, {
      size: 12 * s, weight: 700, color: INK.ivory, family: NUM, align: 'right',
    });
  }
}

function drawEngineCluster(context, view, s, height) {
  const aircraft = view.aircraft;
  const x = 22 * s;
  const width = 210 * s;
  const y = height - 96 * s;
  plate(context, x, y, width, 74 * s, { radius: 4 });

  const fuel = clamp(aircraft.fuel / Math.max(1, aircraft.fuelCapacity), 0, 1);
  const damage = clamp(aircraft.damage / 100, 0, 1);
  const bars = [
    { label: 'fuel', value: fuel, color: fuel < 0.16 ? INK.red : fuel < 0.33 ? INK.amber : INK.green },
    { label: 'airframe', value: 1 - damage, color: damage > 0.7 ? INK.red : damage > 0.35 ? INK.amber : INK.green },
    { label: 'power', value: clamp(aircraft.throttle, 0, 1), color: INK.brass },
  ];
  for (let index = 0; index < bars.length; index += 1) {
    const bar = bars[index];
    const by = y + 16 * s + index * 20 * s;
    legend(context, bar.label, x + 12 * s, by + 7 * s, { size: 8 * s, tracking: 1.1 });
    const bx = x + 66 * s;
    const bw = 96 * s;
    context.fillStyle = 'rgba(244,234,214,0.14)';
    context.fillRect(bx, by, bw, 6 * s);
    context.fillStyle = bar.color;
    context.fillRect(bx, by, bw * bar.value, 6 * s);
    text(context, `${Math.round(bar.value * 100)}%`, x + width - 12 * s, by + 8 * s, {
      size: 10 * s, weight: 600, color: INK.ivory, family: NUM, align: 'right',
    });
  }
  if (aircraft.engineRunning === false) {
    text(context, 'ENGINE OUT', x + 12 * s, y - 8 * s, { size: 11 * s, weight: 700, color: INK.red, tracking: 1.2 });
  }
}

function drawMovingMap(context, view, s, width, height) {
  if (!view.chart) return;
  const size = 176 * s;
  const x = width - size - 22 * s;
  const y = height - size * 0.78 - 22 * s;
  const mapHeight = size * 0.78;
  plate(context, x, y, size, mapHeight, { radius: 4 });
  const window = drawChartWindow(context, view.chart, {
    x: x + 2, y: y + 2, width: size - 4, height: mapHeight - 4,
  }, {
    zoom: 2.1,
    focus: [view.aircraft.position[0], 0, view.aircraft.position[2]],
    tint: 'rgba(18,22,26,0.28)',
  });

  const toMap = (point) => {
    const [px, py] = chartPoint(view.chart, point[0], point[2]);
    return window.toWindow(px, py);
  };

  for (const ring of view.rings || []) {
    const [px, py] = toMap(ring.position);
    context.beginPath();
    context.arc(px, py, 3.2 * s, 0, Math.PI * 2);
    context.fillStyle = ring.status === 'passed' ? 'rgba(150,201,141,0.9)' : ring.status === 'next' ? INK.amber : 'rgba(244,234,214,0.45)';
    context.fill();
  }
  for (const drop of view.drops || []) {
    const [px, py] = toMap(drop.position);
    context.strokeStyle = drop.hit ? INK.green : INK.ivory;
    context.lineWidth = 1.2 * s;
    context.strokeRect(px - 3 * s, py - 3 * s, 6 * s, 6 * s);
  }

  const [ax, ay] = toMap(view.aircraft.position);
  context.save();
  context.translate(ax, ay);
  context.rotate(view.aircraft.heading);
  context.beginPath();
  context.moveTo(0, -6 * s);
  context.lineTo(4.5 * s, 5 * s);
  context.lineTo(0, 2.5 * s);
  context.lineTo(-4.5 * s, 5 * s);
  context.closePath();
  context.fillStyle = INK.ivory;
  context.fill();
  context.restore();

  legend(context, 'chart · 12 km', x + 8 * s, y + mapHeight - 7 * s, { size: 7.5 * s });
  context.save();
  context.translate(x + size - 16 * s, y + 16 * s);
  context.beginPath();
  context.moveTo(0, -7 * s);
  context.lineTo(4 * s, 4 * s);
  context.lineTo(-4 * s, 4 * s);
  context.closePath();
  context.fillStyle = INK.brass;
  context.fill();
  text(context, 'N', 0, 14 * s, { size: 8 * s, align: 'center', color: INK.brass, weight: 700 });
  context.restore();
}

function drawWaypoint(context, view, s, width, height) {
  const nav = view.nav;
  const projected = view.project ? view.project(nav.position) : null;
  if (projected && projected.visible) {
    const x = projected.x;
    const y = projected.y;
    const size = clamp(1600 / Math.max(60, nav.distance), 7, 22) * s;
    context.save();
    context.strokeStyle = INK.amber;
    context.lineWidth = 1.8 * s;
    context.beginPath();
    context.moveTo(x, y - size);
    context.lineTo(x + size, y);
    context.lineTo(x, y + size);
    context.lineTo(x - size, y);
    context.closePath();
    context.stroke();
    context.restore();
    text(context, nav.label, x, y - size - 8 * s, { size: 10 * s, align: 'center', color: INK.amber, weight: 600, tracking: 1 });
    text(context, `${(nav.distance / 1852).toFixed(1)} nm`, x, y + size + 13 * s, {
      size: 10 * s, align: 'center', color: INK.ivory, family: NUM,
    });
  } else {
    // Off screen: an arrow at the edge pointing the way.
    const cx = width / 2;
    const cy = height / 2;
    const dx = Math.sin(nav.bearing * DEG);
    const dy = -Math.cos(nav.bearing * DEG);
    const radius = Math.min(width, height) * 0.33;
    const x = cx + dx * radius;
    const y = cy + dy * radius;
    context.save();
    context.translate(x, y);
    context.rotate(Math.atan2(dy, dx) + Math.PI / 2);
    context.beginPath();
    context.moveTo(0, -10 * s);
    context.lineTo(8 * s, 8 * s);
    context.lineTo(-8 * s, 8 * s);
    context.closePath();
    context.fillStyle = 'rgba(242,169,68,0.85)';
    context.fill();
    context.restore();
    text(context, `${(nav.distance / 1852).toFixed(1)} nm`, x, y + 22 * s, {
      size: 10 * s, align: 'center', color: INK.ivory, family: NUM,
    });
  }
  void height;
}

/* ------------------------------------------------------------------ cockpit */

function drawCockpit(state, view) {
  const { context } = state;
  const width = view.width;
  const height = view.height;
  const s = state.scale;
  const aircraft = view.aircraft;
  const panelHeight = Math.max(232 * s, height * 0.288);
  const panelTop = height - panelHeight;
  state.panelTop = panelTop;
  const curve = 12 * s;

  // Canopy rail across the top of the windscreen.
  const rail = context.createLinearGradient(0, 0, 0, 26 * s);
  rail.addColorStop(0, 'rgba(10,9,8,0.98)');
  rail.addColorStop(1, 'rgba(10,9,8,0.55)');
  context.fillStyle = rail;
  context.fillRect(0, 0, width, 22 * s);
  rule(context, 0, 22 * s, width, 22 * s, 'rgba(201,162,90,0.28)', 1);

  // Windscreen posts: narrow, angled, warm on the inside edge.
  for (const side of [-1, 1]) {
    context.save();
    context.beginPath();
    const outer = side < 0 ? 0 : width;
    context.moveTo(outer, 0);
    context.lineTo(outer + side * width * 0.062, 22 * s);
    context.lineTo(outer + side * width * 0.030, panelTop + curve);
    context.lineTo(outer, panelTop + curve);
    context.closePath();
    context.fillStyle = '#0c0b0a';
    context.fill();
    context.strokeStyle = 'rgba(201,162,90,0.16)';
    context.lineWidth = 1;
    context.stroke();
    context.restore();
  }

  // Glare shield, then the leather panel itself.
  const shield = context.createLinearGradient(0, panelTop - 30 * s, 0, panelTop + 6 * s);
  shield.addColorStop(0, 'rgba(20,17,14,0)');
  shield.addColorStop(1, 'rgba(16,14,12,0.96)');
  context.fillStyle = shield;
  context.fillRect(0, panelTop - 30 * s, width, 34 * s);

  const panel = context.createLinearGradient(0, panelTop, 0, height);
  panel.addColorStop(0, '#2a241d');
  panel.addColorStop(0.22, '#1d1915');
  panel.addColorStop(1, '#100e0c');
  context.fillStyle = panel;
  context.beginPath();
  context.moveTo(0, panelTop + curve);
  context.quadraticCurveTo(width * 0.5, panelTop - curve, width, panelTop + curve);
  context.lineTo(width, height);
  context.lineTo(0, height);
  context.closePath();
  context.fill();
  context.strokeStyle = 'rgba(201,162,90,0.34)';
  context.lineWidth = 1.5 * s;
  context.beginPath();
  context.moveTo(0, panelTop + curve);
  context.quadraticCurveTo(width * 0.5, panelTop - curve, width, panelTop + curve);
  context.stroke();

  // Instrument layout: two rows of dials, sized to the window.
  const radius = clamp(Math.min(48 * s, width / 16), 24, 58);
  const gap = radius * 0.5;
  const centre = width * 0.5;
  const mainY = panelTop + curve + radius + 34 * s;
  const stepX = radius * 2 + gap;
  const leftX = centre - stepX * 2.5;

  const dials = [
    () => roundDial(context, leftX, mainY, radius, {
      value: clamp(airspeedKnots(aircraft), 0, 180) / 180,
      labels: (t) => String(Math.round(t * 18) * 10),
      majorEvery: 1,
      ticks: 6,
      startAngle: -150,
      endAngle: 150,
      legend: 'KNOTS',
      danger: (t) => t < 0.29,
    }),
    () => attitudeDial(context, leftX + stepX, mainY, radius, aircraft),
    () => roundDial(context, leftX + stepX * 2, mainY, radius, {
      value: clamp(altitudeFeet(aircraft) / 6000, 0, 1),
      labels: (t) => String(Math.round(t * 6)),
      majorEvery: 1,
      ticks: 6,
      startAngle: -130,
      endAngle: 130,
      legend: 'ALT ×1000',
    }),
    () => compassCard(context, leftX + stepX * 3, mainY, radius, wrap360(aircraft.heading * RAD)),
    () => roundDial(context, leftX + stepX * 4, mainY, radius, {
      value: clamp((climbFeet(aircraft) + 1500) / 3000, 0, 1),
      labels: () => '',
      majorEvery: 2,
      ticks: 8,
      startAngle: -150,
      endAngle: 150,
      legend: 'CLIMB',
    }),
    () => roundDial(context, leftX + stepX * 5, mainY, radius, {
      value: clamp(aircraft.rpm / 2800, 0, 1),
      labels: (t) => String(Math.round(t * 4) * 7 / 10).replace('.0', ''),
      majorEvery: 2,
      ticks: 8,
      startAngle: -150,
      endAngle: 150,
      legend: 'RPM ×100',
    }),
  ];
  dials.forEach((draw) => draw());

  // Small gauges under the middle of the panel.
  const smallRadius = radius * 0.55;
  const smallY = mainY + radius + smallRadius + 10 * s;
  const fuel = clamp(aircraft.fuel / Math.max(1, aircraft.fuelCapacity), 0, 1);
  const airframe = 1 - clamp(aircraft.damage / 100, 0, 1);
  roundDial(context, centre - smallRadius * 2.6, smallY, smallRadius, {
    value: airframe,
    labels: () => '',
    ticks: 8,
    startAngle: -140,
    endAngle: 140,
    legend: 'AIRFRAME',
    danger: (t) => t < 0.3,
  });
  roundDial(context, centre - smallRadius * 0.9, smallY, smallRadius, {
    value: fuel,
    labels: () => '',
    ticks: 8,
    startAngle: -140,
    endAngle: 140,
    legend: 'FUEL',
    danger: (t) => t < 0.18,
  });
  roundDial(context, centre + smallRadius * 0.9, smallY, smallRadius, {
    value: clamp(aircraft.throttle, 0, 1),
    labels: () => '',
    ticks: 8,
    startAngle: -140,
    endAngle: 140,
    legend: 'POWER',
  });
  roundDial(context, centre + smallRadius * 2.6, smallY, smallRadius, {
    value: clamp(-climbFeet(aircraft) / 1500 + 0.5, 0, 1),
    labels: () => '',
    ticks: 8,
    startAngle: -140,
    endAngle: 140,
    legend: 'SINK',
  });

  // Placards above and below the cluster.
  text(context, 'KESTREL K-7', centre, panelTop + 24 * s, {
    size: 10 * s, weight: 700, color: 'rgba(201,162,90,0.8)', align: 'center', tracking: 3.6,
  });
  text(context, 'AURELIA REACH  ·  G-AK 7 1', width - 18 * s, height - 10 * s, {
    size: 8.5 * s, color: 'rgba(244,234,214,0.26)', align: 'right', tracking: 2.0,
  });
  text(context, 'KEEP HER FLYING', 18 * s, height - 10 * s, {
    size: 8.5 * s, color: 'rgba(244,234,214,0.26)', align: 'left', tracking: 2.0,
  });

  // Control yoke at the bottom edge, drawn as a silhouette so the panel reads as a cockpit.
  const yokeY = height - 4 * s;
  context.save();
  context.strokeStyle = 'rgba(10,9,8,0.92)';
  context.lineWidth = 13 * s;
  context.lineCap = 'round';
  context.beginPath();
  context.moveTo(centre - radius * 2.2, yokeY + 12 * s);
  context.lineTo(centre + radius * 2.2, yokeY + 12 * s);
  context.stroke();
  context.lineWidth = 10 * s;
  context.beginPath();
  context.moveTo(centre, yokeY + 12 * s);
  context.lineTo(centre, yokeY - 26 * s);
  context.stroke();
  context.restore();

  // Vignette so the eye stays in the windscreen.
  const vignette = context.createRadialGradient(width / 2, height * 0.42, height * 0.28, width / 2, height * 0.5, height * 0.98);
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, 'rgba(0,0,0,0.40)');
  context.fillStyle = vignette;
  context.fillRect(0, 0, width, height);

  drawMissionStrip(context, view, s);
  drawMovingMap(context, view, s, width, panelTop - 16 * s);
  if (view.nav) drawWaypoint(context, view, s, width, height);
}

/* ------------------------------------------------------------------ overlays */

function drawOverlays(state, view) {
  const { context, width, height } = state;
  const s = state.scale;

  if (view.nav && view.nav.bearing !== undefined && view.mode === 'chase') {
    // The nav readout sits under the altitude tape, opposite the mission strip.
    const x = width - 188 * s;
    const y = 60 * s;
    plate(context, x, y, 166 * s, 62 * s, { radius: 4 });
    legend(context, view.nav.label, x + 12 * s, y + 17 * s, { size: 8.5 * s, color: INK.brass });
    text(context, `${(view.nav.distance / 1852).toFixed(1)} nm`, x + 12 * s, y + 38 * s, {
      size: 19 * s, weight: 700, color: INK.ivory, family: NUM,
    });
    text(context, `BRG ${String(Math.round(wrap360(view.nav.bearing))).padStart(3, '0')}°`, x + 12 * s, y + 53 * s, {
      size: 10 * s, color: INK.dim, family: NUM, tracking: 0.6,
    });
  }

  // Warnings stack above the engine cluster.
  const warnings = view.warnings || [];
  for (let index = 0; index < warnings.length; index += 1) {
    const warning = warnings[index];
    const y = height - 118 * s - index * 22 * s;
    const blink = warning.level === 'critical' ? 0.55 + 0.45 * Math.sin(state.time * 12) : 1;
    context.save();
    context.globalAlpha = blink;
    const label = warning.text;
    context.font = `700 ${13 * s}px ${FACE}`;
    context.letterSpacing = `${1.6 * s}px`;
    const textWidth = context.measureText(label).width;
    plate(context, width / 2 - textWidth / 2 - 12 * s, y - 16 * s, textWidth + 24 * s, 24 * s, {
      radius: 3, borderColor: warning.level === 'critical' ? 'rgba(230,96,68,0.8)' : 'rgba(242,169,68,0.6)',
    });
    text(context, label, width / 2, y + 1 * s, {
      size: 13 * s, weight: 700, align: 'center', color: warning.level === 'critical' ? INK.red : INK.amber, tracking: 1.6,
    });
    context.restore();
  }

  // Radio calls and mission messages.
  const message = view.message;
  if (message && message.text) {
    const alpha = clamp(message.life ?? 1, 0, 1);
    context.save();
    context.globalAlpha = alpha;
    context.font = `600 ${14 * s}px ${FACE}`;
    context.letterSpacing = '0.4px';
    const messageWidth = Math.min(width * 0.7, context.measureText(message.text).width + 48 * s);
    const y = view.mode === 'cockpit' ? (state.panelTop || height) - 46 * s : 126 * s;
    plate(context, width / 2 - messageWidth / 2, y - 20 * s, messageWidth, 34 * s, { radius: 4 });
    text(context, message.text, width / 2, y + 2 * s, {
      size: 14 * s, weight: 600, align: 'center', color: message.tone === 'bad' ? INK.red : message.tone === 'good' ? INK.green : INK.ivory,
    });
    if (message.speaker) {
      legend(context, message.speaker, width / 2 - messageWidth / 2 + 12 * s, y - 6 * s, { size: 7.5 * s, color: INK.brass });
    }
    context.restore();
  }
}

export { attitudeDial, roundDial, compassCard, plate, text, legend, rule };
