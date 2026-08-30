/** DIR (developer inhibitor releasing) couplers.
 *
 * Where a layer forms a lot of density it releases inhibitor, which diffuses
 * sideways and into the neighbouring layers and suppresses development there.
 * Self-inhibition sharpens local contrast (adjacency / edge effects);
 * cross-layer inhibition subtracts density from the channels that are *not*
 * dominant, which is where most of colour negative film's saturation
 * comes from.
 */

import { exponentialBlur, gaussianBlur } from './blur';
import { interp1d } from './curves';
import type { DirCouplersParams, Img } from './types';

/** Row = donor layer releasing inhibitor, column = layer being inhibited. */
export function dirCouplersMatrix(p: DirCouplersParams): Float64Array {
  const m = new Float64Array(9);
  m[0] = p.gammaSamelayerRgb[0] * p.inhibitionSamelayer;
  m[4] = p.gammaSamelayerRgb[1] * p.inhibitionSamelayer;
  m[8] = p.gammaSamelayerRgb[2] * p.inhibitionSamelayer;
  m[1] += p.gammaInterlayerRToGb[0] * p.inhibitionInterlayer;
  m[2] += p.gammaInterlayerRToGb[1] * p.inhibitionInterlayer;
  m[3] += p.gammaInterlayerGToRb[0] * p.inhibitionInterlayer;
  m[5] += p.gammaInterlayerGToRb[1] * p.inhibitionInterlayer;
  m[6] += p.gammaInterlayerBToRg[0] * p.inhibitionInterlayer;
  m[7] += p.gammaInterlayerBToRg[1] * p.inhibitionInterlayer;
  for (let i = 0; i < 9; i++) m[i] *= p.amount;
  return m;
}

/**
 * Undo the couplers' effect on the published characteristic curves.
 *
 * The datasheet curves already include the couplers, so to reproduce them for
 * a grey ramp the simulation has to develop against the *pre-coupler* curves
 * and let the coupler model put the contrast back.
 */
export function curvesBeforeDirCouplers(
  curves: Float64Array,
  logExposure: Float64Array,
  matrix: Float64Array,
  positive: boolean,
): Float64Array {
  const n = logExposure.length;
  const silver = new Float64Array(curves.length);
  if (positive) {
    const dmax = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < n; i++)
      for (let c = 0; c < 3; c++) if (curves[i * 3 + c] > dmax[c]) dmax[c] = curves[i * 3 + c];
    for (let i = 0; i < n; i++)
      for (let c = 0; c < 3; c++) silver[i * 3 + c] = dmax[c] - curves[i * 3 + c];
  } else {
    silver.set(curves);
  }

  const out = new Float64Array(curves.length);
  const shifted = new Float64Array(n);
  const values = new Float64Array(n);
  for (let c = 0; c < 3; c++) {
    for (let i = 0; i < n; i++) {
      let inhibit = 0;
      for (let k = 0; k < 3; k++) inhibit += silver[i * 3 + k] * matrix[k * 3 + c];
      shifted[i] = logExposure[i] - inhibit;
      values[i] = positive ? -curves[i * 3 + c] : curves[i * 3 + c];
    }
    // `shifted` stays ascending as long as inhibition does not out-run the
    // exposure step; guard so interp1d's binary search keeps working.
    for (let i = 1; i < n; i++) if (shifted[i] <= shifted[i - 1]) shifted[i] = shifted[i - 1] + 1e-9;
    for (let i = 0; i < n; i++) {
      const v = interp1d(logExposure[i], shifted, values);
      out[i * 3 + c] = positive ? -v : v;
    }
  }
  return out;
}

/**
 * Subtract the diffused inhibitor from the log exposure that the developer
 * actually sees.
 */
export function inhibitedLogExposure(
  logRaw: Img,
  densityCmy: Img,
  matrix: Float64Array,
  densityMax: [number, number, number],
  diffusionSizePx: number,
  diffusionTailPx: number,
  tailWeight: number,
  positive: boolean,
): Img {
  const n = logRaw.data.length;
  const corr = new Float32Array(n);
  const d = densityCmy.data;
  for (let i = 0; i < n; i += 3) {
    const s0 = positive ? densityMax[0] - d[i] : d[i];
    const s1 = positive ? densityMax[1] - d[i + 1] : d[i + 1];
    const s2 = positive ? densityMax[2] - d[i + 2] : d[i + 2];
    corr[i] = s0 * matrix[0] + s1 * matrix[3] + s2 * matrix[6];
    corr[i + 1] = s0 * matrix[1] + s1 * matrix[4] + s2 * matrix[7];
    corr[i + 2] = s0 * matrix[2] + s1 * matrix[5] + s2 * matrix[8];
  }

  let field: Img = { width: logRaw.width, height: logRaw.height, data: corr };
  if (diffusionSizePx > 0) {
    const core = { width: field.width, height: field.height, data: new Float32Array(corr) };
    gaussianBlur(core, [diffusionSizePx, diffusionSizePx, diffusionSizePx]);
    if (tailWeight > 0 && diffusionTailPx > 0) {
      const tail = { width: field.width, height: field.height, data: corr };
      exponentialBlur(tail, [diffusionTailPx, diffusionTailPx, diffusionTailPx]);
      for (let i = 0; i < n; i++) {
        core.data[i] = (1 - tailWeight) * core.data[i] + tailWeight * tail.data[i];
      }
    }
    field = core;
  }

  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = logRaw.data[i] - field.data[i];
  return { width: logRaw.width, height: logRaw.height, data: out };
}
