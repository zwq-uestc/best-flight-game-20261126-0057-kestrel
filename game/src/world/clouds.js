// A field of cumulus puffs, clustered over the ridges and the open water. The renderer
// turns these into billboards and lets the weather decide how low and how dark they sit.

import { mulberry32 } from '../core/math.js';

export function createCloudField(seed = 311) {
  const random = mulberry32(seed);
  const puffs = [];
  const clusters = 16;
  for (let cluster = 0; cluster < clusters; cluster += 1) {
    const angle = random() * Math.PI * 2;
    const radius = Math.sqrt(random()) * 5200;
    const centreX = Math.cos(angle) * radius;
    const centreZ = Math.sin(angle) * radius * 0.9;
    const altitude = random();
    const lobes = 3 + Math.floor(random() * 3);
    for (let lobe = 0; lobe < lobes; lobe += 1) {
      const size = 260 + random() * 460;
      puffs.push({
        x: centreX + (random() - 0.5) * 420,
        z: centreZ + (random() - 0.5) * 340,
        altitude,
        yOffset: (random() - 0.5) * 140,
        size,
        stretch: 0.5 + random() * 0.2,
        alpha: 0.34 + random() * 0.30,
        rotation: random() * Math.PI,
      });
    }
  }
  return puffs;
}
