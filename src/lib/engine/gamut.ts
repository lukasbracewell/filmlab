/** Gamut compression, both ends of the pipeline.
 *
 * Input side: chromaticities outside the visible spectral locus have no
 * physical spectrum, so Hanatos upsampling extrapolates garbage there. A
 * radial Reinhard knee toward the locus, baked once into the film's 2D LUT,
 * keeps the per-pixel path free of it.
 *
 * Output side: the dye set reaches colours sRGB cannot show. Chroma is
 * reduced at constant OkLab lightness and hue against a bisected C_max(L, h)
 * table for the output cube, with a one-sided roll-off above diffuse white so
 * the result lands inside [0, 1] without a hard clip.
 */

import type { Img } from './types';
import { tri2quad } from './spectral';

export interface Knee {
  threshold: number;
  limit: number;
  power: number;
}

export const DEFAULT_KNEE: Knee = { threshold: 0, limit: 1, power: 6 };
export const DEFAULT_LIGHTNESS_KNEE: Knee = { threshold: 0.7, limit: 1, power: 2.2 };

export function reinhardKnee(d: number, k: Knee): number {
  if (d <= k.threshold) return d;
  const scale = k.limit - k.threshold;
  const x = (d - k.threshold) / scale;
  const y = x / Math.pow(1 + Math.pow(x, k.power), 1 / k.power);
  return k.threshold + scale * y;
}

// ------------------------------------------------------------- input side

/** The closed CIE 1931 2-degree spectral locus polygon, 380..700 nm at 5 nm. */
export function spectralLocusXy(cmfs: number[][]): Float64Array {
  const n = 65; // 380 + 64 * 5 == 700 nm
  const out = new Float64Array((n + 1) * 2);
  for (let i = 0; i < n; i++) {
    const [X, Y, Z] = cmfs[i];
    const total = Math.max(X + Y + Z, 1e-12);
    out[i * 2] = X / total;
    out[i * 2 + 1] = Y / total;
  }
  out[n * 2] = out[0];
  out[n * 2 + 1] = out[1];
  return out;
}

/** Distance from `origin` along a unit direction to the polygon boundary. */
function rayPolygonDistance(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  poly: Float64Array,
): number {
  const count = poly.length / 2 - 1;
  let tMin = Infinity;
  for (let k = 0; k < count; k++) {
    const ax = poly[k * 2];
    const ay = poly[k * 2 + 1];
    const ex = poly[(k + 1) * 2] - ax;
    const ey = poly[(k + 1) * 2 + 1] - ay;
    const denom = dx * ey - dy * ex;
    if (Math.abs(denom) <= 1e-12) continue;
    const px = ox - ax;
    const py = oy - ay;
    const t = (-px * ey + py * ex) / denom;
    const s = (-px * dy + py * dx) / denom;
    if (t > 1e-9 && s >= 0 && s <= 1 && t < tMin) tMin = t;
  }
  return tMin;
}

/** `_quad2tri`: the LUT's square parametrisation back to xy. */
function quad2tri(x: number, y: number): [number, number] {
  const s = Math.sqrt(x);
  return [1 - s, y * s];
}

/**
 * Bake the input compression into a tc LUT: `new[xy] = old[compress(xy)]`.
 * Bilinear resample with edge clamping, matching upstream's `mode="nearest"`.
 */
export function remapTcLutForCompression(
  tcLut: Float32Array,
  size: number,
  whiteXy: [number, number],
  locus: Float64Array,
  knee: Knee = DEFAULT_KNEE,
): Float32Array {
  const out = new Float32Array(tcLut.length);
  const last = size - 1;
  for (let i = 0; i < size; i++) {
    for (let j = 0; j < size; j++) {
      const [x, y] = quad2tri(i / last, j / last);
      // radial compression toward the locus around the film's white
      const deltaX = x - whiteXy[0];
      const deltaY = y - whiteXy[1];
      const dist = Math.hypot(deltaX, deltaY);
      let sx = i / last;
      let sy = j / last;
      if (dist >= 1e-9) {
        const dirX = deltaX / dist;
        const dirY = deltaY / dist;
        const boundary = rayPolygonDistance(whiteXy[0], whiteXy[1], dirX, dirY, locus);
        if (Number.isFinite(boundary) && boundary > 1e-12) {
          const compressed = reinhardKnee(dist / boundary, knee) * boundary;
          [sx, sy] = tri2quad(whiteXy[0] + dirX * compressed, whiteXy[1] + dirY * compressed);
        }
      }
      const fx = Math.min(Math.max(sx, 0), 1) * last;
      const fy = Math.min(Math.max(sy, 0), 1) * last;
      let x0 = Math.min(fx | 0, last - 1);
      let y0 = Math.min(fy | 0, last - 1);
      const tx = fx - x0;
      const ty = fy - y0;
      const dst = (i * size + j) * 3;
      for (let c = 0; c < 3; c++) {
        const v00 = tcLut[(x0 * size + y0) * 3 + c];
        const v01 = tcLut[(x0 * size + y0 + 1) * 3 + c];
        const v10 = tcLut[((x0 + 1) * size + y0) * 3 + c];
        const v11 = tcLut[((x0 + 1) * size + y0 + 1) * 3 + c];
        out[dst + c] =
          v00 * (1 - tx) * (1 - ty) + v01 * (1 - tx) * ty + v10 * tx * (1 - ty) + v11 * tx * ty;
      }
    }
  }
  return out;
}

// ------------------------------------------------------------ output side

// OkLab, defined directly against linear sRGB (Ottosson 2020).
function linearSrgbToOklab(r: number, g: number, b: number): [number, number, number] {
  const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
  const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
  const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;
  const l_ = Math.cbrt(l);
  const m_ = Math.cbrt(m);
  const s_ = Math.cbrt(s);
  return [
    0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_,
    1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_,
    0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_,
  ];
}

function oklabToLinearSrgb(L: number, a: number, b: number): [number, number, number] {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

const N_L = 64;
const N_H = 720;
const N_BISECT = 18;
const L_MIN = 0.02;
const L_MAX = 1.0;

let cMaxTable: Float32Array | null = null;

/** Largest in-gamut OkLab chroma at each (L, h), by bisection. */
function buildCMaxTable(): Float32Array {
  const table = new Float32Array(N_L * N_H);
  for (let li = 0; li < N_L; li++) {
    const L = L_MIN + ((L_MAX - L_MIN) * li) / (N_L - 1);
    for (let hi_ = 0; hi_ < N_H; hi_++) {
      const h = -Math.PI + (2 * Math.PI * hi_) / N_H;
      const cosh = Math.cos(h);
      const sinh = Math.sin(h);
      let lo = 0;
      let hi = 0.5;
      for (let it = 0; it < N_BISECT; it++) {
        const mid = (lo + hi) * 0.5;
        const [r, g, b] = oklabToLinearSrgb(L, mid * cosh, mid * sinh);
        const inGamut =
          r >= -1e-6 && r <= 1 + 1e-6 && g >= -1e-6 && g <= 1 + 1e-6 && b >= -1e-6 && b <= 1 + 1e-6;
        if (inGamut) lo = mid;
        else hi = mid;
      }
      table[li * N_H + hi_] = lo;
    }
  }
  return table;
}

function cMaxLookup(L: number, h: number): number {
  const table = cMaxTable ?? (cMaxTable = buildCMaxTable());
  const Lc = Math.min(Math.max(L, L_MIN), L_MAX);
  const lIdx = ((Lc - L_MIN) / (L_MAX - L_MIN)) * (N_L - 1);
  let lLo = Math.min(Math.max(Math.floor(lIdx), 0), N_L - 2);
  const lFrac = lIdx - lLo;
  const hStep = (2 * Math.PI) / N_H;
  const hIdx = (h + Math.PI) / hStep;
  const hFloor = Math.floor(hIdx);
  const hLo = ((hFloor % N_H) + N_H) % N_H;
  const hHi = (hLo + 1) % N_H;
  const hFrac = hIdx - hFloor;
  const v00 = table[lLo * N_H + hLo];
  const v01 = table[lLo * N_H + hHi];
  const v10 = table[(lLo + 1) * N_H + hLo];
  const v11 = table[(lLo + 1) * N_H + hHi];
  return (
    v00 * (1 - lFrac) * (1 - hFrac) +
    v01 * (1 - lFrac) * hFrac +
    v10 * lFrac * (1 - hFrac) +
    v11 * lFrac * hFrac
  );
}

/** OkLch chroma reduction plus a one-sided lightness roll-off. In place. */
export function compressRgbOklch(
  img: Img,
  opts: { knee?: Knee; lightness?: Knee | null } = {},
): void {
  const knee = opts.knee ?? DEFAULT_KNEE;
  const lightness = opts.lightness === undefined ? DEFAULT_LIGHTNESS_KNEE : opts.lightness;
  const d = img.data;
  for (let i = 0; i < d.length; i += 3) {
    let [L, a, b] = linearSrgbToOklab(d[i], d[i + 1], d[i + 2]);
    if (!Number.isFinite(L)) {
      d[i] = d[i + 1] = d[i + 2] = 0;
      continue;
    }
    if (lightness) L = reinhardKnee(L, lightness);
    const C = Math.hypot(a, b);
    const h = Math.atan2(b, a);
    const cMax = Math.max(cMaxLookup(L, h), 1e-9);
    const cNew = reinhardKnee(C / cMax, knee) * cMax;
    const [r, g, bb] = oklabToLinearSrgb(L, cNew * Math.cos(h), cNew * Math.sin(h));
    d[i] = r;
    d[i + 1] = g;
    d[i + 2] = bb;
  }
}
