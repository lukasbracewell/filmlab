/** 3D LUT over CMY dye densities.
 *
 * Both spectral stages after the negative — printing through the enlarger and
 * viewing/scanning the finished print — are pure per-pixel functions of the
 * three dye densities. Evaluating 81 wavelengths per pixel would dominate the
 * frame time, so they are baked into a small cube and trilinearly sampled,
 * which is what spektrafilm's `use_enlarger_lut` / `use_scanner_lut` do.
 */

import type { Img } from './types';

export interface Lut3D {
  size: number;
  min: [number, number, number];
  scale: [number, number, number];
  data: Float32Array;
}

export function buildLut3D(
  fn: (c: number, m: number, y: number, out: Float64Array) => void,
  min: [number, number, number],
  max: [number, number, number],
  size: number,
): Lut3D {
  const data = new Float32Array(size * size * size * 3);
  const tmp = new Float64Array(3);
  const step: [number, number, number] = [
    (max[0] - min[0]) / (size - 1),
    (max[1] - min[1]) / (size - 1),
    (max[2] - min[2]) / (size - 1),
  ];
  let p = 0;
  for (let i = 0; i < size; i++) {
    const c = min[0] + i * step[0];
    for (let j = 0; j < size; j++) {
      const m = min[1] + j * step[1];
      for (let k = 0; k < size; k++) {
        fn(c, m, min[2] + k * step[2], tmp);
        data[p++] = tmp[0];
        data[p++] = tmp[1];
        data[p++] = tmp[2];
      }
    }
  }
  return {
    size,
    min,
    scale: [
      step[0] !== 0 ? 1 / step[0] : 0,
      step[1] !== 0 ? 1 / step[1] : 0,
      step[2] !== 0 ? 1 / step[2] : 0,
    ],
    data,
  };
}

export function applyLut3D(img: Img, lut: Lut3D): Img {
  const { size, min, scale, data: L } = lut;
  const last = size - 1;
  const src = img.data;
  const out = new Float32Array(src.length);
  const strideI = size * size * 3;
  const strideJ = size * 3;
  for (let i = 0; i < src.length; i += 3) {
    let fi = (src[i] - min[0]) * scale[0];
    let fj = (src[i + 1] - min[1]) * scale[1];
    let fk = (src[i + 2] - min[2]) * scale[2];
    if (!(fi > 0)) fi = 0;
    else if (fi > last) fi = last;
    if (!(fj > 0)) fj = 0;
    else if (fj > last) fj = last;
    if (!(fk > 0)) fk = 0;
    else if (fk > last) fk = last;
    let i0 = fi | 0;
    let j0 = fj | 0;
    let k0 = fk | 0;
    if (i0 === last) i0 = last - 1;
    if (j0 === last) j0 = last - 1;
    if (k0 === last) k0 = last - 1;
    const ti = fi - i0;
    const tj = fj - j0;
    const tk = fk - k0;
    const b = i0 * strideI + j0 * strideJ + k0 * 3;
    const b1 = b + strideI;
    for (let c = 0; c < 3; c++) {
      const c00 = L[b + c] * (1 - tk) + L[b + 3 + c] * tk;
      const c01 = L[b + strideJ + c] * (1 - tk) + L[b + strideJ + 3 + c] * tk;
      const c10 = L[b1 + c] * (1 - tk) + L[b1 + 3 + c] * tk;
      const c11 = L[b1 + strideJ + c] * (1 - tk) + L[b1 + strideJ + 3 + c] * tk;
      const c0 = c00 * (1 - tj) + c01 * tj;
      const c1 = c10 * (1 - tj) + c11 * tj;
      out[i + c] = c0 * (1 - ti) + c1 * ti;
    }
  }
  return { width: img.width, height: img.height, data: out };
}

/** Evaluate the spectral function per pixel, skipping the LUT entirely. */
export function applyFn3D(
  img: Img,
  fn: (c: number, m: number, y: number, out: Float64Array) => void,
): Img {
  const src = img.data;
  const out = new Float32Array(src.length);
  const tmp = new Float64Array(3);
  for (let i = 0; i < src.length; i += 3) {
    fn(src[i], src[i + 1], src[i + 2], tmp);
    out[i] = tmp[0];
    out[i + 1] = tmp[1];
    out[i + 2] = tmp[2];
  }
  return { width: img.width, height: img.height, data: out };
}
