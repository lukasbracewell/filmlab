/** Characteristic (D-logE) curve handling. */

import type { Img } from './types';

/** Flatten a [K][3] table to a K*3 Float64Array. */
export function flatten2(rows: number[][]): Float64Array {
  const out = new Float64Array(rows.length * 3);
  for (let k = 0; k < rows.length; k++) {
    out[k * 3] = rows[k][0];
    out[k * 3 + 1] = rows[k][1];
    out[k * 3 + 2] = rows[k][2];
  }
  return out;
}

export function minPerChannel(curves: Float64Array): [number, number, number] {
  const k = curves.length / 3;
  const m: [number, number, number] = [Infinity, Infinity, Infinity];
  for (let i = 0; i < k; i++) {
    for (let c = 0; c < 3; c++) if (curves[i * 3 + c] < m[c]) m[c] = curves[i * 3 + c];
  }
  return m;
}

export function maxPerChannel(curves: Float64Array): [number, number, number] {
  const k = curves.length / 3;
  const m: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < k; i++) {
    for (let c = 0; c < 3; c++) if (curves[i * 3 + c] > m[c]) m[c] = curves[i * 3 + c];
  }
  return m;
}

/** curves - min(curves), per channel — the density above base the dyes contribute. */
export function normalizeCurves(curves: Float64Array): Float64Array {
  const min = minPerChannel(curves);
  const out = new Float64Array(curves.length);
  for (let i = 0; i < curves.length; i += 3) {
    out[i] = curves[i] - min[0];
    out[i + 1] = curves[i + 1] - min[1];
    out[i + 2] = curves[i + 2] - min[2];
  }
  return out;
}

/** np.interp on a non-uniform, ascending x axis, clamped at both ends. */
export function interp1d(x: number, xs: Float64Array, ys: Float64Array): number {
  const n = xs.length;
  if (x <= xs[0]) return ys[0];
  if (x >= xs[n - 1]) return ys[n - 1];
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] <= x) lo = mid;
    else hi = mid;
  }
  const dx = xs[hi] - xs[lo];
  if (dx === 0) return ys[hi];
  return ys[lo] + ((x - xs[lo]) / dx) * (ys[hi] - ys[lo]);
}

/**
 * Map a log-exposure image onto the emulsion's density curves.
 *
 * The log-exposure axis is uniform (linspace), so the sample index is a plain
 * affine map. `gamma` divides that axis per channel, which is how spektrafilm
 * expresses a contrast change without refitting the curve.
 */
export function exposureToDensity(
  logRaw: Img,
  logExposure: Float64Array,
  curves: Float64Array,
  gamma: [number, number, number],
  out?: Float32Array,
): Img {
  const n = logExposure.length;
  const x0 = logExposure[0];
  const step = (logExposure[n - 1] - logExposure[0]) / (n - 1);
  const data = logRaw.data;
  const dst = out ?? new Float32Array(data.length);
  for (let c = 0; c < 3; c++) {
    // x axis is logExposure / gamma, so index = (x * gamma - x0) / step.
    const g = gamma[c];
    const inv = g / step;
    const off = -x0 / step;
    for (let i = c; i < data.length; i += 3) {
      let f = data[i] * inv + off;
      if (f <= 0) {
        dst[i] = curves[c];
        continue;
      }
      if (f >= n - 1) {
        dst[i] = curves[(n - 1) * 3 + c];
        continue;
      }
      const k = f | 0;
      const t = f - k;
      const a = curves[k * 3 + c];
      dst[i] = a + t * (curves[(k + 1) * 3 + c] - a);
    }
  }
  return { width: logRaw.width, height: logRaw.height, data: dst };
}
