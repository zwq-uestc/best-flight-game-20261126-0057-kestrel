// The geography of the Aurelia Reach: six islands, a canyon cut through a ridge, five
// airstrips and the landmarks that make the coast recognisable from the air. Distances are
// metres, headings are degrees clockwise from north, and the sea is y = 0 everywhere.

export const WORLD_SIZE = 12000;
export const SEA_LEVEL = 0;

export const ISLANDS = [
  {
    id: 'cormorant',
    name: 'Cormorant',
    x: 0, z: -200, rx: 1900, rz: 1400, rot: 0.22,
    peak: 165, profile: 'hill', seed: 11, detail: 1.0, beach: 1.0,
  },
  {
    id: 'gull',
    name: 'Gull Rock',
    x: 2900, z: 1250, rx: 560, rz: 500, rot: 0.6,
    peak: 92, profile: 'hill', seed: 23, detail: 0.8, beach: 0.8,
  },
  {
    id: 'ash',
    name: 'Ash Point',
    x: -2700, z: 300, rx: 780, rz: 620, rot: -0.35,
    peak: 155, profile: 'cliff', seed: 37, detail: 0.9, beach: 0.4,
  },
  {
    id: 'terrace',
    name: 'Terrace',
    x: 1650, z: 2600, rx: 880, rz: 720, rot: 0.15,
    peak: 262, profile: 'hill', seed: 41, detail: 1.1, beach: 0.9,
  },
  {
    id: 'roost',
    name: "Kestrel's Roost",
    x: -2200, z: -1600, rx: 700, rz: 580, rot: 0.5,
    peak: 332, profile: 'mesa', seed: 53, detail: 0.85, beach: 0.3,
  },
  {
    id: 'sable',
    name: 'Sable Peak',
    x: 1200, z: -2400, rx: 950, rz: 840, rot: -0.2,
    peak: 545, profile: 'volcano', seed: 67, detail: 1.15, beach: 0.6,
  },
  {
    id: 'narrows',
    name: 'The Narrows',
    x: 2000, z: -150, rx: 1220, rz: 340, rot: 0.35,
    peak: 218, profile: 'ridge', seed: 79, detail: 1.0, beach: 0.5,
  },
  {
    id: 'skerry-west',
    name: 'The Sisters',
    x: -1150, z: 1650, rx: 150, rz: 120, rot: 0.3,
    peak: 26, profile: 'hill', seed: 83, detail: 0.6, beach: 1.0,
  },
  {
    id: 'skerry-east',
    name: 'Red Skerry',
    x: 2050, z: -780, rx: 190, rz: 150, rot: -0.4,
    peak: 38, profile: 'cliff', seed: 89, detail: 0.6, beach: 0.6,
  },
  {
    id: 'skerry-south',
    name: 'The Hogsback',
    x: 620, z: 1900, rx: 260, rz: 130, rot: 0.9,
    peak: 44, profile: 'ridge', seed: 97, detail: 0.6, beach: 0.9,
  },
];

/** A narrow gorge through the Narrows, carved after the islands are built. */
export const CANYON = {
  from: [980, -520],
  to: [3000, 220],
  width: 132,
  depth: 168,
  lift: -18,
};

export const AIRSTRIPS = [
  {
    id: 'cormorant', name: 'Cormorant Field', code: 'ACF',
    x: -740, z: 620, heading: 95, length: 900, width: 34,
    surface: 'asphalt', elevation: null, towerOffset: 190, hangarOffset: 150,
  },
  {
    id: 'ash', name: 'Ash Point', code: 'ASH',
    x: -2680, z: 250, heading: 298, length: 640, width: 24,
    surface: 'gravel', elevation: null,
  },
  {
    id: 'gull', name: 'Gull Rock', code: 'GUL',
    x: 2870, z: 1290, heading: 24, length: 580, width: 22,
    surface: 'gravel', elevation: null,
  },
  {
    id: 'terrace', name: 'Upper Terrace', code: 'TER',
    x: 1520, z: 2440, heading: 124, length: 620, width: 26,
    surface: 'grass', elevation: null,
  },
  {
    id: 'roost', name: "Kestrel's Roost", code: 'ROS',
    x: -2190, z: -1585, heading: 58, length: 520, width: 20,
    surface: 'gravel', elevation: null,
  },
];

export const LANDMARKS = {
  village: { name: 'Saltmarsh', x: -690, z: 960, radius: 240 },
  harbour: { x: -560, z: 1070, heading: 20 },
  lighthouse: { name: 'Beacon Point', x: -120, z: 1010 },
  windfarm: { x: -430, z: -640, heading: 74, count: 3 },
  oldPier: { x: 300, z: 1140, heading: 96 },
};

/** Water landmarks that double as scale cues: buoys and a fishing boat. */
export const BUOYS = [
  { x: -220, z: 1320, color: 'red' },
  { x: 60, z: 1480, color: 'green' },
  { x: 880, z: 1310, color: 'red' },
  { x: 2350, z: 880, color: 'green' },
  { x: -1550, z: 1150, color: 'red' },
];

export const BOAT = { x: -320, z: 1290, heading: 62 };

export function stripById(id) {
  return AIRSTRIPS.find((strip) => strip.id === id) || AIRSTRIPS[0];
}

/** Local (along-runway, across-runway) coordinates of a world point for a strip. */
export function stripLocal(strip, x, z) {
  const radians = (strip.heading * Math.PI) / 180;
  const forwardX = Math.sin(radians);
  const forwardZ = -Math.cos(radians);
  const rightX = Math.cos(radians);
  const rightZ = Math.sin(radians);
  const dx = x - strip.x;
  const dz = z - strip.z;
  return {
    along: dx * forwardX + dz * forwardZ,
    across: dx * rightX + dz * rightZ,
    forwardX,
    forwardZ,
    rightX,
    rightZ,
  };
}

/** World position of a point given along/across runway coordinates. */
export function stripWorld(strip, along, across) {
  const radians = (strip.heading * Math.PI) / 180;
  return [
    strip.x + Math.sin(radians) * along + Math.cos(radians) * across,
    0,
    strip.z + -Math.cos(radians) * along + Math.sin(radians) * across,
  ];
}
