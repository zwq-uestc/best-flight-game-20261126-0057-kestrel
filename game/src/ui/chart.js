// The pilot's chart: the same height field that builds the islands, re-read as a printed
// coastal map for the instrument panel's moving map. Parchment land, ink sea, one contour
// line every fifty metres, and a hand-drawn hatching along the coast.

const LAND = [
  { at: 0, color: [228, 214, 176] },
  { at: 0.04, color: [200, 189, 148] },
  { at: 0.12, color: [186, 178, 133] },
  { at: 0.3, color: [168, 156, 116] },
  { at: 0.55, color: [148, 133, 106] },
  { at: 1, color: [126, 116, 100] },
];

const SEA = [
  { at: 0, color: [146, 176, 168] },
  { at: 0.35, color: [96, 140, 148] },
  { at: 1, color: [52, 92, 110] },
];

function sampleRamp(ramp, t) {
  const value = Math.min(1, Math.max(0, t));
  for (let index = 1; index < ramp.length; index += 1) {
    if (value <= ramp[index].at) {
      const low = ramp[index - 1];
      const high = ramp[index];
      const k = (value - low.at) / Math.max(1e-5, high.at - low.at);
      return [
        low.color[0] + (high.color[0] - low.color[0]) * k,
        low.color[1] + (high.color[1] - low.color[1]) * k,
        low.color[2] + (high.color[2] - low.color[2]) * k,
      ];
    }
  }
  return ramp[ramp.length - 1].color;
}

/** Pixels of the chart, built once from the height texture the water shader already uses. */
export function buildChart(heightMap) {
  const { data, width, height, size } = heightMap;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  const image = context.createImageData(width, height);
  const pixels = image.data;
  const heights = new Float32Array(width * height);

  for (let index = 0; index < width * height; index += 1) {
    const land = data[index * 4] / 255 * 600;
    const sea = -(data[index * 4 + 1] / 255) * 70;
    heights[index] = land > 0.6 ? land : sea;
  }

  for (let row = 0; row < height; row += 1) {
    for (let column = 0; column < width; column += 1) {
      const index = row * width + column;
      const value = heights[index];
      let color;
      if (value > 0.6) {
        color = sampleRamp(LAND, value / 560);
        const band = Math.floor(value / 50);
        const above = heights[index - (row > 0 ? width : 0)] ?? value;
        if (Math.abs(above - value) > 0.5 && Math.floor(above / 50) !== band) {
          color = [118, 104, 84];
        }
      } else {
        color = sampleRamp(SEA, Math.min(1, -value / 60));
        // A pale rim of shallows hugging every beach.
        if (value > -2.2) color = [148, 172, 160];
      }
      const offset = index * 4;
      pixels[offset] = color[0];
      pixels[offset + 1] = color[1];
      pixels[offset + 2] = color[2];
      pixels[offset + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  return { canvas, width, height, worldSize: size, center: heightMap.center || [0, 0] };
}

/** World metres to chart pixels. */
export function chartPoint(chart, x, z) {
  const half = chart.worldSize / 2;
  return [
    ((x + half - chart.center[0]) / chart.worldSize) * chart.width,
    ((z + half - chart.center[1]) / chart.worldSize) * chart.height,
  ];
}

/**
 * Draw a piece of the chart into a rectangular window. `zoom` of 1 shows the whole reach;
 * larger numbers crop in on the point given.
 */
export function drawChartWindow(context, chart, window, options = {}) {
  const { x, y, width, height } = window;
  const zoom = options.zoom || 1;
  const focus = options.focus || [0, 0];
  const spanX = chart.width / zoom;
  const spanY = chart.height / zoom;
  const [focusX, focusY] = chartPoint(chart, focus[0], focus[2] ?? focus[1]);
  const left = Math.min(chart.width - spanX, Math.max(0, focusX - spanX / 2));
  const top = Math.min(chart.height - spanY, Math.max(0, focusY - spanY / 2));

  context.save();
  context.beginPath();
  context.rect(x, y, width, height);
  context.clip();
  context.imageSmoothingEnabled = true;
  context.drawImage(chart.canvas, left, top, spanX, spanY, x, y, width, height);
  if (options.tint) {
    context.fillStyle = options.tint;
    context.fillRect(x, y, width, height);
  }
  context.restore();
  return {
    toWindow(px, py) {
      return [
        x + ((px - left) / spanX) * width,
        y + ((py - top) / spanY) * height,
      ];
    },
  };
}
