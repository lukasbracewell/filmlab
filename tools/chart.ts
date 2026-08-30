/** A deterministic test chart: a neutral ramp, primaries/secondaries at three
 * exposures, and a spread of saturated hues. Both the TypeScript engine and
 * the Python reference are fed exactly these linear sRGB values.
 */

const RAMP = [0.002, 0.01, 0.03, 0.07, 0.12, 0.184, 0.28, 0.45, 0.7, 1.0, 1.6, 3.0];

const HUES: [number, number, number][] = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
  [1, 1, 0],
  [0, 1, 1],
  [1, 0, 1],
  [0.8, 0.35, 0.25], // caucasian skin-ish
  [0.35, 0.5, 0.2], // foliage
  [0.15, 0.25, 0.6], // sky
  [0.9, 0.75, 0.5], // warm highlight
  [0.05, 0.08, 0.12], // shadow
  [0.6, 0.05, 0.02], // deep red
];

const SCALES = [0.05, 0.184, 0.7];

export const CHART_W = 12;
export const CHART_H = 4;

export function testChart(): Float32Array {
  const data = new Float32Array(CHART_W * CHART_H * 3);
  for (let x = 0; x < CHART_W; x++) {
    const i = x * 3;
    data[i] = data[i + 1] = data[i + 2] = RAMP[x];
  }
  for (let row = 0; row < 3; row++) {
    const scale = SCALES[row];
    for (let x = 0; x < CHART_W; x++) {
      const i = ((row + 1) * CHART_W + x) * 3;
      const hue = HUES[x];
      const norm = Math.max(hue[0], hue[1], hue[2]);
      for (let c = 0; c < 3; c++) data[i + c] = (hue[c] / norm) * scale;
    }
  }
  return data;
}
