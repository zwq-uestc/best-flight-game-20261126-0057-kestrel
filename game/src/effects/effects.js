// Particle effects: tyre dust, water spray, crash fire, smoke columns, gate sparks and the
// thin vapour off the wingtips in a hard turn. Pure data; the renderer draws them.

import { clamp } from '../core/math.js';

const KINDS = {
  smoke: { texture: 'smoke', additive: false, gravity: 1.6, drag: 0.5, sizeGrow: 26, color: [0.20, 0.20, 0.20], alpha: 0.55 },
  fire: { texture: 'glow', additive: true, gravity: -1.2, drag: 2.2, sizeGrow: 18, color: [1.0, 0.55, 0.16], alpha: 0.9 },
  dust: { texture: 'smoke', additive: false, gravity: 0.4, drag: 1.6, sizeGrow: 16, color: [0.55, 0.47, 0.34], alpha: 0.5 },
  spray: { texture: 'smoke', additive: false, gravity: 2.6, drag: 1.1, sizeGrow: 11, color: [0.82, 0.90, 0.92], alpha: 0.5 },
  spark: { texture: 'glow', additive: true, gravity: 4.5, drag: 0.4, sizeGrow: -0.4, color: [1.0, 0.78, 0.36], alpha: 0.9 },
  trail: { texture: 'smoke', additive: false, gravity: 0.2, drag: 0.35, sizeGrow: 9, color: [0.94, 0.96, 0.98], alpha: 0.28 },
  debris: { texture: 'smoke', additive: false, gravity: 9.8, drag: 0.05, sizeGrow: -0.2, color: [0.30, 0.27, 0.23], alpha: 0.9 },
};

export function createEffects() {
  return { particles: [], time: 0 };
}

export function emitBurst(effects, kind, position, count, options = {}) {
  const random = Math.random;
  for (let index = 0; index < count; index += 1) {
    const speed = (options.speed ?? 12) * (0.35 + random());
    const spread = options.spread ?? Math.PI * 2;
    const angle = random() * spread - spread / 2 + (options.direction ?? 0);
    const elevation = (random() - 0.3) * (options.lift ?? 0.9);
    emit(effects, kind, [
      position[0] + (random() - 0.5) * (options.radius ?? 3),
      position[1] + (random() - 0.5) * (options.radius ?? 3),
      position[2] + (random() - 0.5) * (options.radius ?? 3),
    ], {
      velocity: [Math.cos(angle) * speed * Math.cos(elevation), Math.sin(elevation) * speed, Math.sin(angle) * speed * Math.cos(elevation)],
      life: (options.life ?? 1.4) * (0.6 + random() * 0.8),
      size: (options.size ?? 3) * (0.6 + random() * 0.8),
      color: options.color,
    });
  }
}

export function emit(effects, kind, position, options = {}) {
  const preset = KINDS[kind] || KINDS.smoke;
  effects.particles.push({
    kind,
    preset,
    position: [...position],
    velocity: options.velocity ? [...options.velocity] : [0, 1, 0],
    life: options.life ?? 1.2,
    maxLife: options.life ?? 1.2,
    size: options.size ?? 3,
    color: options.color || preset.color,
    alpha: options.alpha ?? preset.alpha,
    rotation: Math.random() * Math.PI,
  });
}

export function updateEffects(effects, dt, wind = [0, 0]) {
  effects.time += dt;
  const particles = effects.particles;
  for (let index = particles.length - 1; index >= 0; index -= 1) {
    const particle = particles[index];
    const preset = particle.preset;
    particle.life -= dt;
    if (particle.life <= 0) {
      particles.splice(index, 1);
      continue;
    }
    particle.position[0] += (particle.velocity[0] + wind[0] * 0.4) * dt;
    particle.position[1] += particle.velocity[1] * dt;
    particle.position[2] += (particle.velocity[2] + wind[1] * 0.4) * dt;
    particle.velocity[1] -= preset.gravity * dt;
    const damping = Math.max(0, 1 - preset.drag * dt);
    particle.velocity[0] *= damping;
    particle.velocity[2] *= damping;
    particle.size = Math.max(0.3, particle.size + preset.sizeGrow * dt);
  }
  if (particles.length > 700) particles.splice(0, particles.length - 700);
}

/** The visible sprites this frame, grouped by blend mode and texture. */
export function collectSprites(effects) {
  const alpha = [];
  const additive = [];
  for (const particle of effects.particles) {
    const lifeRatio = clamp(particle.life / particle.maxLife, 0, 1);
    const fade = particle.preset.additive ? lifeRatio : Math.min(1, lifeRatio * 1.6);
    const sprite = {
      center: particle.position,
      size: particle.size,
      color: particle.color,
      alpha: particle.alpha * fade,
      texture: particle.preset.texture,
    };
    if (particle.preset.additive) additive.push(sprite);
    else alpha.push(sprite);
  }
  return { alpha, additive };
}
