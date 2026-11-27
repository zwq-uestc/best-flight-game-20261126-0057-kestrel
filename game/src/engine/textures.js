// Procedural textures, painted once into canvases at boot: runway paint, cumulus puffs,
// smoke, sparks, surf, rain streaks and the propeller disc. Nothing is fetched.

import { mulberry32 } from '../core/math.js';

function canvasOf(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function speckle(context, width, height, count, seed, colors, maxRadius = 2.4) {
  const random = mulberry32(seed);
  for (let index = 0; index < count; index += 1) {
    context.fillStyle = colors[Math.floor(random() * colors.length)];
    context.globalAlpha = 0.08 + random() * 0.22;
    const radius = 0.5 + random() * maxRadius;
    context.beginPath();
    context.arc(random() * width, random() * height, radius, 0, Math.PI * 2);
    context.fill();
  }
  context.globalAlpha = 1;
}

function runwayDesignator(heading) {
  const rounded = Math.round(heading / 10) % 36;
  return String(rounded === 0 ? 36 : rounded).padStart(2, '0');
}

/**
 * A whole runway in one texture: length runs along U, width along V. Asphalt, gravel and
 * grass each get their own surface, and every strip gets threshold bars and painted numbers.
 */
export function makeRunwayTexture(strip) {
  const width = 1024;
  const height = 256;
  const canvas = canvasOf(width, height);
  const context = canvas.getContext('2d');
  const random = mulberry32(strip.length * 7 + strip.heading);

  if (strip.surface === 'asphalt') {
    const gradient = context.createLinearGradient(0, 0, 0, height);
    gradient.addColorStop(0, '#3c3a36');
    gradient.addColorStop(0.5, '#4b4842');
    gradient.addColorStop(1, '#3a3834');
    context.fillStyle = gradient;
    context.fillRect(0, 0, width, height);
    speckle(context, width, height, 2600, 5, ['#5a564e', '#2e2c29', '#68635a'], 1.6);
    // tar seams along the length
    for (let seam = 1; seam < 6; seam += 1) {
      context.fillStyle = 'rgba(28,26,24,0.35)';
      context.fillRect((seam / 6) * width, 0, 1.5, height);
    }
    // tyre marks at the touchdown zone
    for (let mark = 0; mark < 26; mark += 1) {
      context.strokeStyle = `rgba(20,18,16,${0.05 + random() * 0.12})`;
      context.lineWidth = 1 + random() * 3;
      const y = height * (0.25 + random() * 0.5);
      const x = width * (0.28 + random() * 0.14);
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(x + 120 + random() * 160, y + (random() - 0.5) * 5);
      context.stroke();
    }
  } else if (strip.surface === 'gravel') {
    context.fillStyle = '#6d6152';
    context.fillRect(0, 0, width, height);
    speckle(context, width, height, 4200, 9, ['#8a7c68', '#574c3f', '#7a6c5b', '#4a4137'], 2.6);
  } else {
    context.fillStyle = '#4e6236';
    context.fillRect(0, 0, width, height);
    for (let stripe = 0; stripe < 16; stripe += 1) {
      context.fillStyle = stripe % 2 === 0 ? 'rgba(108,132,74,0.35)' : 'rgba(58,74,42,0.25)';
      context.fillRect((stripe / 16) * width, 0, width / 16, height);
    }
    speckle(context, width, height, 1800, 13, ['#6f8449', '#3f5230', '#8a9a5c'], 2.2);
  }

  // Edge lines
  context.fillStyle = 'rgba(232,228,214,0.82)';
  context.fillRect(0, height * 0.06, width, 3);
  context.fillRect(0, height * 0.94 - 3, width, 3);

  // Threshold piano keys at both ends
  for (const end of [0, 1]) {
    const x0 = end === 0 ? 14 : width - 14 - 110;
    for (let key = 0; key < 6; key += 1) {
      const y = height * 0.16 + key * ((height * 0.68) / 6);
      context.fillRect(x0, y, 96, (height * 0.68) / 6 - 8);
    }
  }

  // Centreline dashes
  if (strip.surface !== 'grass') {
    context.fillStyle = 'rgba(226,222,208,0.72)';
    for (let dash = 0; dash < 17; dash += 1) {
      if (dash < 2 || dash > 14) continue;
      context.fillRect(width * 0.08 + dash * (width * 0.052), height * 0.485, width * 0.028, 5);
    }
  }

  // Painted designators, one at each end, facing the pilot on final
  const designator = runwayDesignator(strip.heading);
  const reciprocal = runwayDesignator(strip.heading + 180);
  context.save();
  context.fillStyle = 'rgba(238,234,220,0.9)';
  context.font = '700 58px "Bahnschrift", "DIN Alternate", "Arial Narrow", sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.translate(width * 0.155, height * 0.5);
  context.rotate(Math.PI / 2);
  context.fillText(designator, 0, 0);
  context.restore();
  context.save();
  context.fillStyle = 'rgba(238,234,220,0.9)';
  context.font = '700 58px "Bahnschrift", "DIN Alternate", "Arial Narrow", sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.translate(width * 0.845, height * 0.5);
  context.rotate(-Math.PI / 2);
  context.fillText(reciprocal, 0, 0);
  context.restore();

  return canvas;
}

/** A cumulus puff: several soft lobes with a lit crown and a shaded base. */
export function makeCloudTexture(size = 256) {
  const canvas = canvasOf(size, size);
  const context = canvas.getContext('2d');
  const random = mulberry32(421);
  for (let lobe = 0; lobe < 26; lobe += 1) {
    const x = size * (0.16 + random() * 0.68);
    const y = size * (0.24 + random() * 0.48);
    const radius = size * (0.07 + random() * 0.16);
    const gradient = context.createRadialGradient(x, y - radius * 0.25, radius * 0.1, x, y, radius);
    const shade = 0.55 + random() * 0.4;
    gradient.addColorStop(0, `rgba(255,255,255,${0.55 * shade})`);
    gradient.addColorStop(0.55, `rgba(236,242,244,${0.32 * shade})`);
    gradient.addColorStop(1, 'rgba(210,220,225,0)');
    context.fillStyle = gradient;
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fill();
  }
  // soft bottom shading
  const underside = context.createLinearGradient(0, size * 0.45, 0, size * 0.92);
  underside.addColorStop(0, 'rgba(120,135,145,0)');
  underside.addColorStop(1, 'rgba(90,105,118,0.28)');
  context.globalCompositeOperation = 'source-atop';
  context.fillStyle = underside;
  context.fillRect(0, 0, size, size);
  context.globalCompositeOperation = 'source-over';
  return canvas;
}

export function makeSmokeTexture(size = 128, seed = 91) {
  const canvas = canvasOf(size, size);
  const context = canvas.getContext('2d');
  const random = mulberry32(seed);
  for (let lobe = 0; lobe < 16; lobe += 1) {
    const x = size * (0.25 + random() * 0.5);
    const y = size * (0.25 + random() * 0.5);
    const radius = size * (0.12 + random() * 0.2);
    const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, `rgba(255,255,255,${0.22 + random() * 0.18})`);
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = gradient;
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fill();
  }
  return canvas;
}

export function makeGlowTexture(size = 64) {
  const canvas = canvasOf(size, size);
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.22, 'rgba(255,246,226,0.85)');
  gradient.addColorStop(0.55, 'rgba(255,196,120,0.28)');
  gradient.addColorStop(1, 'rgba(255,170,90,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  return canvas;
}

export function makeStreakTexture() {
  const canvas = canvasOf(32, 128);
  const context = canvas.getContext('2d');
  const gradient = context.createLinearGradient(0, 0, 0, 128);
  gradient.addColorStop(0, 'rgba(255,255,255,0)');
  gradient.addColorStop(0.4, 'rgba(226,238,245,0.5)');
  gradient.addColorStop(0.6, 'rgba(226,238,245,0.65)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = gradient;
  context.fillRect(12, 0, 8, 128);
  return canvas;
}

export function makeShadowTexture(size = 128) {
  const canvas = canvasOf(size, size);
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(0,0,0,0.55)');
  gradient.addColorStop(0.5, 'rgba(0,0,0,0.34)');
  gradient.addColorStop(1, 'rgba(0,0,0,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  return canvas;
}

/** Propeller disc: pale radial smears, used when the engine is spinning fast. */
export function makePropTexture(size = 128) {
  const canvas = canvasOf(size, size);
  const context = canvas.getContext('2d');
  const centre = size / 2;
  for (let blade = 0; blade < 60; blade += 1) {
    const angle = (blade / 60) * Math.PI * 2;
    context.strokeStyle = `rgba(245,242,230,${0.05 + (blade % 3) * 0.015})`;
    context.lineWidth = 1.6;
    context.beginPath();
    context.moveTo(centre, centre);
    context.lineTo(centre + Math.cos(angle) * centre * 0.94, centre + Math.sin(angle) * centre * 0.94);
    context.stroke();
  }
  const fade = context.createRadialGradient(centre, centre, centre * 0.1, centre, centre, centre);
  fade.addColorStop(0, 'rgba(60,60,60,0)');
  fade.addColorStop(0.7, 'rgba(230,226,210,0.05)');
  fade.addColorStop(0.95, 'rgba(255,252,238,0.14)');
  fade.addColorStop(1, 'rgba(255,252,238,0)');
  context.fillStyle = fade;
  context.beginPath();
  context.arc(centre, centre, centre, 0, Math.PI * 2);
  context.fill();
  return canvas;
}

/** Soft dark ellipse used to ground an aeroplane on the terrain it is flying over. */
