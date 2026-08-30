/** Separable spatial filters used by halation, DIR-coupler diffusion and grain.
 *
 * Large gaussians use the three-box-pass approximation (Kovesi 2010), which is
 * O(1) per pixel regardless of sigma. Below ~1.5 px that approximation cannot
 * represent the kernel at all — its smallest non-trivial box is already wider
 * than the intended blur — so small sigmas use a real separable kernel. Most of
 * the pipeline's blurs (grain dye clouds, coupler diffusion, unsharp) land in
 * that small range, where getting the width right visibly matters.
 *
 * The exponential filter is the exact normalized two-sided exponential, applied
 * as a forward/backward IIR pair.
 */

import type { Img } from './types';

function boxSizesForGauss(sigma: number, n: number): number[] {
  const wIdeal = Math.sqrt((12 * sigma * sigma) / n + 1);
  let wl = Math.floor(wIdeal);
  if (wl % 2 === 0) wl--;
  const wu = wl + 2;
  const mIdeal =
    (12 * sigma * sigma - n * wl * wl - 4 * n * wl - 3 * n) / (-4 * wl - 4);
  const m = Math.round(mIdeal);
  const sizes: number[] = [];
  for (let i = 0; i < n; i++) sizes.push(i < m ? wl : wu);
  return sizes;
}

/** One horizontal box pass over a single channel of an interleaved image. */
function boxH(src: Float32Array, dst: Float32Array, w: number, h: number, ch: number, r: number) {
  const iarr = 1 / (r + r + 1);
  for (let y = 0; y < h; y++) {
    const row = y * w * 3 + ch;
    let ti = row;
    let li = row;
    let ri = row + r * 3;
    const fv = src[row];
    const lv = src[row + (w - 1) * 3];
    let val = (r + 1) * fv;
    for (let j = 0; j < r; j++) val += src[row + j * 3];
    for (let j = 0; j <= r; j++) {
      val += src[ri] - fv;
      dst[ti] = val * iarr;
      ri += 3;
      ti += 3;
    }
    for (let j = r + 1; j < w - r; j++) {
      val += src[ri] - src[li];
      dst[ti] = val * iarr;
      ri += 3;
      li += 3;
      ti += 3;
    }
    for (let j = w - r; j < w; j++) {
      val += lv - src[li];
      dst[ti] = val * iarr;
      li += 3;
      ti += 3;
    }
  }
}

/** One vertical box pass over a single channel of an interleaved image. */
function boxV(src: Float32Array, dst: Float32Array, w: number, h: number, ch: number, r: number) {
  const iarr = 1 / (r + r + 1);
  const stride = w * 3;
  for (let x = 0; x < w; x++) {
    const col = x * 3 + ch;
    let ti = col;
    let li = col;
    let ri = col + r * stride;
    const fv = src[col];
    const lv = src[col + (h - 1) * stride];
    let val = (r + 1) * fv;
    for (let j = 0; j < r; j++) val += src[col + j * stride];
    for (let j = 0; j <= r; j++) {
      val += src[ri] - fv;
      dst[ti] = val * iarr;
      ri += stride;
      ti += stride;
    }
    for (let j = r + 1; j < h - r; j++) {
      val += src[ri] - src[li];
      dst[ti] = val * iarr;
      ri += stride;
      li += stride;
      ti += stride;
    }
    for (let j = h - r; j < h; j++) {
      val += lv - src[li];
      dst[ti] = val * iarr;
      li += stride;
      ti += stride;
    }
  }
}

/** Below this the box approximation over-blurs; use a real kernel instead. */
const BOX_MIN_SIGMA = 1.5;
/** Sigmas under this are a no-op at pixel scale. */
const MIN_SIGMA = 0.06;

function gaussianKernel(sigma: number): Float32Array {
  const radius = Math.max(1, Math.ceil(3 * sigma));
  const kernel = new Float32Array(2 * radius + 1);
  const denom = 2 * sigma * sigma;
  let sum = 0;
  for (let i = -radius; i <= radius; i++) {
    const v = Math.exp((-i * i) / denom);
    kernel[i + radius] = v;
    sum += v;
  }
  for (let i = 0; i < kernel.length; i++) kernel[i] /= sum;
  return kernel;
}

/** Separable convolution of one channel with `kernel`, clamping at the edges. */
function convolve(
  src: Float32Array,
  dst: Float32Array,
  w: number,
  h: number,
  ch: number,
  kernel: Float32Array,
) {
  const radius = (kernel.length - 1) / 2;
  const stride = w * 3;
  const tmp = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = y * stride + ch;
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let k = -radius; k <= radius; k++) {
        const xi = Math.min(w - 1, Math.max(0, x + k));
        acc += kernel[k + radius] * src[row + xi * 3];
      }
      tmp[y * w + x] = acc;
    }
  }
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      let acc = 0;
      for (let k = -radius; k <= radius; k++) {
        const yi = Math.min(h - 1, Math.max(0, y + k));
        acc += kernel[k + radius] * tmp[yi * w + x];
      }
      dst[y * stride + x * 3 + ch] = acc;
    }
  }
}

/** Gaussian blur with an independent sigma (in pixels) per channel. In place. */
export function gaussianBlur(img: Img, sigmas: [number, number, number]): Img {
  const { width: w, height: h } = img;
  const tmp = new Float32Array(img.data.length);
  const scratch = new Float32Array(img.data.length);
  scratch.set(img.data);
  for (let ch = 0; ch < 3; ch++) {
    const sigma = sigmas[ch];
    if (!(sigma > MIN_SIGMA)) continue;
    if (sigma < BOX_MIN_SIGMA) {
      convolve(scratch, tmp, w, h, ch, gaussianKernel(sigma));
      for (let i = ch; i < scratch.length; i += 3) scratch[i] = tmp[i];
      continue;
    }
    for (const size of boxSizesForGauss(sigma, 3)) {
      const r = (size - 1) / 2;
      if (r < 1) continue;
      boxH(scratch, tmp, w, h, ch, r);
      boxV(tmp, scratch, w, h, ch, r);
    }
  }
  img.data.set(scratch);
  return img;
}

/** Normalized two-sided exponential filter, decay constant lambda in pixels. */
export function exponentialBlur(img: Img, lambdas: [number, number, number]): Img {
  const { width: w, height: h, data } = img;
  const stride = w * 3;
  const line = new Float32Array(Math.max(w, h));
  const fwd = new Float32Array(Math.max(w, h));
  const bwd = new Float32Array(Math.max(w, h));

  for (let ch = 0; ch < 3; ch++) {
    const lambda = lambdas[ch];
    if (!(lambda > 0.05)) continue;
    const a = Math.exp(-1 / lambda);
    const c = (1 - a) / (1 + a);

    for (let y = 0; y < h; y++) {
      const base = y * stride + ch;
      for (let x = 0; x < w; x++) line[x] = data[base + x * 3];
      fwd[0] = line[0] / (1 - a);
      for (let x = 1; x < w; x++) fwd[x] = line[x] + a * fwd[x - 1];
      bwd[w - 1] = line[w - 1] / (1 - a);
      for (let x = w - 2; x >= 0; x--) bwd[x] = line[x] + a * bwd[x + 1];
      for (let x = 0; x < w; x++) data[base + x * 3] = c * (fwd[x] + bwd[x] - line[x]);
    }
    for (let x = 0; x < w; x++) {
      const base = x * 3 + ch;
      for (let y = 0; y < h; y++) line[y] = data[base + y * stride];
      fwd[0] = line[0] / (1 - a);
      for (let y = 1; y < h; y++) fwd[y] = line[y] + a * fwd[y - 1];
      bwd[h - 1] = line[h - 1] / (1 - a);
      for (let y = h - 2; y >= 0; y--) bwd[y] = line[y] + a * bwd[y + 1];
      for (let y = 0; y < h; y++) data[base + y * stride] = c * (fwd[y] + bwd[y] - line[y]);
    }
  }
  return img;
}

export function cloneImg(img: Img): Img {
  return { width: img.width, height: img.height, data: new Float32Array(img.data) };
}

export function emptyLike(img: Img): Img {
  return { width: img.width, height: img.height, data: new Float32Array(img.data.length) };
}

/** Unsharp mask: out = in + amount * (in - blur(in)). */
export function unsharpMask(img: Img, sigma: number, amount: number): Img {
  if (!(sigma > 0) || !(amount > 0)) return img;
  const blurred = gaussianBlur(cloneImg(img), [sigma, sigma, sigma]);
  const d = img.data;
  const b = blurred.data;
  for (let i = 0; i < d.length; i++) d[i] = d[i] + amount * (d[i] - b[i]);
  return img;
}
