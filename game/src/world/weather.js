// Five skies over the same islands. Each preset is a complete lighting rig: sun direction and
// colour, ambient, fog, cloud tint, sea colour, wind, turbulence and rain.

function direction(x, y, z) {
  const length = Math.hypot(x, y, z) || 1;
  return [x / length, y / length, z / length];
}

export const WEATHER = {
  dawn: {
    id: 'dawn',
    label: 'Dawn · calm',
    sunDir: direction(0.88, 0.13, 0.34),
    sunColor: [2.30, 1.42, 0.92],
    zenith: [0.055, 0.115, 0.225],
    horizon: [0.96, 0.62, 0.40],
    skyAmbient: [0.24, 0.28, 0.36],
    groundAmbient: [0.11, 0.10, 0.08],
    fogColor: [0.58, 0.43, 0.35],
    fogDensity: 0.000115,
    cloudiness: 0.42,
    cloudColor: [1.0, 0.88, 0.79],
    cloudBase: 720,
    cloudScale: 1.0,
    waterDeep: [0.020, 0.105, 0.165],
    waterShallow: [0.10, 0.34, 0.35],
    wind: [2.2, 0.8],
    turbulence: 0.45,
    rain: 0,
    glow: 0.55,
  },
  day: {
    id: 'day',
    label: 'Midday · trade winds',
    sunDir: direction(0.42, 0.78, 0.30),
    sunColor: [1.85, 1.72, 1.52],
    zenith: [0.045, 0.145, 0.330],
    horizon: [0.62, 0.76, 0.90],
    skyAmbient: [0.26, 0.34, 0.45],
    groundAmbient: [0.11, 0.11, 0.10],
    fogColor: [0.60, 0.72, 0.84],
    fogDensity: 0.000085,
    cloudiness: 0.5,
    cloudColor: [1.0, 1.0, 0.99],
    cloudBase: 860,
    cloudScale: 1.1,
    waterDeep: [0.018, 0.115, 0.235],
    waterShallow: [0.09, 0.42, 0.46],
    wind: [4.0, -1.6],
    turbulence: 0.8,
    rain: 0,
    glow: 0.10,
  },
  golden: {
    id: 'golden',
    label: 'Golden hour · long shadows',
    sunDir: direction(-0.86, 0.17, 0.40),
    sunColor: [2.35, 1.45, 0.78],
    zenith: [0.048, 0.090, 0.185],
    horizon: [0.98, 0.56, 0.28],
    skyAmbient: [0.20, 0.22, 0.29],
    groundAmbient: [0.10, 0.085, 0.07],
    fogColor: [0.62, 0.39, 0.25],
    fogDensity: 0.000105,
    cloudiness: 0.36,
    cloudColor: [1.0, 0.83, 0.68],
    cloudBase: 800,
    cloudScale: 1.0,
    waterDeep: [0.020, 0.095, 0.150],
    waterShallow: [0.095, 0.315, 0.325],
    wind: [3.2, 1.2],
    turbulence: 0.65,
    rain: 0,
    glow: 0.5,
  },
  overcast: {
    id: 'overcast',
    label: 'Overcast · mountain haze',
    sunDir: direction(0.18, 0.58, -0.30),
    sunColor: [0.92, 0.95, 0.98],
    zenith: [0.105, 0.140, 0.175],
    horizon: [0.46, 0.52, 0.56],
    skyAmbient: [0.26, 0.29, 0.32],
    groundAmbient: [0.10, 0.10, 0.10],
    fogColor: [0.44, 0.49, 0.52],
    fogDensity: 0.00016,
    cloudiness: 0.9,
    cloudColor: [0.60, 0.64, 0.66],
    cloudBase: 560,
    cloudScale: 1.3,
    waterDeep: [0.030, 0.105, 0.135],
    waterShallow: [0.09, 0.28, 0.30],
    wind: [7.5, -2.8],
    turbulence: 1.3,
    rain: 0,
    glow: 0.3,
  },
  storm: {
    id: 'storm',
    label: 'Storm · crosswind',
    sunDir: direction(-0.35, 0.32, -0.62),
    sunColor: [0.60, 0.63, 0.66],
    zenith: [0.045, 0.060, 0.082],
    horizon: [0.24, 0.29, 0.32],
    skyAmbient: [0.17, 0.19, 0.22],
    groundAmbient: [0.07, 0.075, 0.08],
    fogColor: [0.21, 0.26, 0.29],
    fogDensity: 0.00023,
    cloudiness: 1.0,
    cloudColor: [0.30, 0.34, 0.36],
    cloudBase: 420,
    cloudScale: 1.6,
    waterDeep: [0.020, 0.075, 0.095],
    waterShallow: [0.055, 0.185, 0.205],
    wind: [12.0, -4.5],
    turbulence: 2.6,
    rain: 1,
    glow: 0.7,
  },
};

export function getWeather(id) {
  return WEATHER[id] || WEATHER.day;
}

/** Slowly wandering gusts, so the same wind never feels like a constant. */
export function windAt(weather, time) {
  const gust = Math.sin(time * 0.31) * 0.6 + Math.sin(time * 0.83 + 1.7) * 0.4;
  return [
    weather.wind[0] * (1 + gust * 0.35),
    weather.wind[1] * (1 + gust * 0.35),
  ];
}
