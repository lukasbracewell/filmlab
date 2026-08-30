/** Spectral upsampling (Hanatos 2025) and the scene -> film-raw transform.
 *
 * Port of `spektrafilm.utils.spectral_upsampling`. The expensive part —
 * turning a chromaticity into a full 81-band irradiance spectrum and
 * integrating it against the emulsion's spectral sensitivities — collapses
 * into a 2D lookup table over the (tri2quad-warped) chromaticity plane, so
 * the per-pixel hot path is one bilinear fetch plus a scale by brightness.
 */

import type { CommonSpectra, Img, Profile } from './types';
import { CAT16, SRGB_TO_XYZ, adaptationMatrix, matMul, type Mat3 } from './color';

export const N_BANDS = 81;

/** Abramowitz & Stegun 7.1.26 — max abs error 1.5e-7. */
export function erf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t +
      0.254829592) *
      t *
      Math.exp(-ax * ax);
  return sign * y;
}

/** The `erf4` bandpass window: one UV edge and one IR edge, shared by all layers. */
export function erf4Window(wavelengths: number[], params: number[]): Float64Array {
  const [cUv, sigmaUv, cIr, sigmaIr] = params;
  const SQRT2 = Math.SQRT2;
  const out = new Float64Array(wavelengths.length);
  for (let i = 0; i < wavelengths.length; i++) {
    const w = wavelengths[i];
    const up = 0.5 * (1 + erf((w - cUv) / (sigmaUv * SQRT2)));
    const down = 0.5 * (1 - erf((w - cIr) / (sigmaIr * SQRT2)));
    out[i] = up * down;
  }
  return out;
}

/** 10 ** logSensitivity, flattened to [band * 3 + channel]. */
export function sensitivityFromProfile(profile: Profile): Float64Array {
  const ls = profile.data.logSensitivity;
  const out = new Float64Array(N_BANDS * 3);
  for (let b = 0; b < N_BANDS; b++) {
    for (let c = 0; c < 3; c++) {
      const v = ls[b][c];
      out[b * 3 + c] = Number.isFinite(v) ? Math.pow(10, v) : 0;
    }
  }
  return out;
}

/**
 * Collapse the 192x192x81 irradiance-spectrum LUT against a set of spectral
 * sensitivities into a 192x192x3 raw-response LUT.
 *
 * When `applyWindow` is set the profile's erf4 bandpass is folded in, then
 * renormalized per channel against the reference illuminant so the film's
 * white balance is untouched (as `compute_hanatos2025_tc_lut` does).
 */
export function buildTcLut(
  spectraLut: Float32Array,
  lutSize: number,
  sensitivity: Float64Array,
  opts: { window?: Float64Array; referenceIlluminant?: Float64Array } = {},
): Float32Array {
  const { window, referenceIlluminant } = opts;
  const sens = new Float64Array(sensitivity);

  if (window && referenceIlluminant) {
    for (let c = 0; c < 3; c++) {
      let withWindow = 0;
      let without = 0;
      for (let b = 0; b < N_BANDS; b++) {
        const s = sensitivity[b * 3 + c] * referenceIlluminant[b];
        withWindow += s * window[b];
        without += s;
      }
      const norm = without > 0 ? withWindow / without : 1;
      for (let b = 0; b < N_BANDS; b++) {
        sens[b * 3 + c] = (sensitivity[b * 3 + c] * window[b]) / norm;
      }
    }
  }

  const n = lutSize * lutSize;
  const out = new Float32Array(n * 3);
  for (let p = 0; p < n; p++) {
    const base = p * N_BANDS;
    let r = 0;
    let g = 0;
    let b2 = 0;
    for (let b = 0; b < N_BANDS; b++) {
      const e = spectraLut[base + b];
      r += e * sens[b * 3];
      g += e * sens[b * 3 + 1];
      b2 += e * sens[b * 3 + 2];
    }
    out[p * 3] = r;
    out[p * 3 + 1] = g;
    out[p * 3 + 2] = b2;
  }
  return out;
}

/** Mitchell-Netravali kernel with B = C = 1/3, as upstream's LUT sampler uses. */
function mitchell(t: number): number {
  const x = Math.abs(t);
  const B = 1 / 3;
  const C = 1 / 3;
  if (x < 1) {
    return (
      (1 / 6) *
      ((12 - 9 * B - 6 * C) * x * x * x + (-18 + 12 * B + 6 * C) * x * x + (6 - 2 * B))
    );
  }
  if (x < 2) {
    return (
      (1 / 6) *
      ((-B - 6 * C) * x * x * x + (6 * B + 30 * C) * x * x + (-12 * B - 48 * C) * x + (8 * B + 24 * C))
    );
  }
  return 0;
}

function reflectIndex(i: number, size: number): number {
  if (i < 0) return -i;
  if (i >= size) return 2 * (size - 1) - i;
  return i;
}

/** xy chromaticity -> the LUT's square parametrisation of the visible triangle. */
export function tri2quad(x: number, y: number): [number, number] {
  const qy = y / Math.max(1 - x, 1e-10);
  const qx = (1 - x) * (1 - x);
  return [Math.min(1, Math.max(0, qx)), Math.min(1, Math.max(0, qy))];
}

/** Matrix taking linear sRGB straight to XYZ adapted to the film's reference white. */
export function sceneToFilmXyzMatrix(common: CommonSpectra, referenceIlluminant: string): Mat3 {
  const refXy = common.illuminantXy[referenceIlluminant] ?? common.illuminantXy.D55;
  const adapt = adaptationMatrix([0.3127, 0.329], refXy, CAT16);
  return matMul(adapt, SRGB_TO_XYZ);
}

/**
 * Scene linear RGB -> per-layer raw exposure on the film.
 *
 * Each pixel is projected to a chromaticity plus a brightness scalar; the
 * chromaticity picks a metameric smooth reflectance spectrum out of the LUT
 * (already integrated against the emulsion's sensitivities) and the brightness
 * scales it back up. This is what makes the simulation spectral: two colours
 * that look identical to a camera but differ in spectrum still land on
 * different silver-halide layers.
 */
export function rgbToFilmRaw(
  img: Img,
  tcLut: Float32Array,
  lutSize: number,
  toXyz: Mat3,
): Img {
  const { width, height, data } = img;
  const out = new Float32Array(data.length);
  const scale = lutSize - 1;
  const wx = new Float64Array(4);
  const wy = new Float64Array(4);
  for (let i = 0; i < data.length; i += 3) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const X = toXyz[0] * r + toXyz[1] * g + toXyz[2] * b;
    const Y = toXyz[3] * r + toXyz[4] * g + toXyz[5] * b;
    const Z = toXyz[6] * r + toXyz[7] * g + toXyz[8] * b;
    let sum = X + Y + Z;
    if (!(sum > 1e-10)) sum = 1e-10;
    const [qx, qy] = tri2quad(X / sum, Y / sum);

    const fx = qx * scale;
    const fy = qy * scale;
    let x0: number;
    let tx: number;
    if (fx >= scale) {
      x0 = scale - 1;
      tx = 1;
    } else {
      x0 = fx | 0;
      tx = fx - x0;
    }
    let y0: number;
    let ty: number;
    if (fy >= scale) {
      y0 = scale - 1;
      ty = 1;
    } else {
      y0 = fy | 0;
      ty = fy - y0;
    }
    wx[0] = mitchell(tx + 1);
    wx[1] = mitchell(tx);
    wx[2] = mitchell(tx - 1);
    wx[3] = mitchell(tx - 2);
    wy[0] = mitchell(ty + 1);
    wy[1] = mitchell(ty);
    wy[2] = mitchell(ty - 1);
    wy[3] = mitchell(ty - 2);

    let acc0 = 0;
    let acc1 = 0;
    let acc2 = 0;
    let weightSum = 0;
    for (let a = 0; a < 4; a++) {
      const xi = reflectIndex(x0 - 1 + a, lutSize) * lutSize;
      const wxa = wx[a];
      for (let b2 = 0; b2 < 4; b2++) {
        const yj = reflectIndex(y0 - 1 + b2, lutSize);
        const weight = wxa * wy[b2];
        weightSum += weight;
        const base = (xi + yj) * 3;
        acc0 += weight * tcLut[base];
        acc1 += weight * tcLut[base + 1];
        acc2 += weight * tcLut[base + 2];
      }
    }
    const norm = weightSum !== 0 ? 1 / weightSum : 0;
    const bright = Number.isFinite(sum) ? sum * norm : 0;
    out[i] = acc0 * bright;
    out[i + 1] = acc1 * bright;
    out[i + 2] = acc2 * bright;
  }
  return { width, height, data: out };
}
