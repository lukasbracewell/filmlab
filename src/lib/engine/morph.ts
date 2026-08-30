/** Print-paper characteristic curves as a fitted sum of normal CDFs.
 *
 * spektrafilm develops the print against the *model*, not the tabulated
 * curve, which is what makes the paper's contrast steerable: each of the
 * three sub-layers is a CDF with a center (speed) and sigma (contrast), and
 * scaling both by 1/gamma is an exact contrast change that leaves the layer's
 * amplitude — its share of D_max — untouched.
 *
 * Port of `spektrafilm.utils.morph_curves` (the "s023 coupled-gamma morph").
 */

import { erf } from './spectral';
import type { DensityCurvesModel, PaperParams } from './types';

const SIGMA_FLOOR = 0.05;
const GUMBEL_LOCATION = -Math.log(Math.log(2));
const GUMBEL_WIDTH = 0.5 * Math.log(2) * Math.sqrt(2 * Math.PI);

function normCdf(z: number): number {
  return 0.5 * (1 + erf(z / Math.SQRT2));
}

function gumbelMatchedCdf(z: number): number {
  return Math.exp(-Math.exp(-(z / GUMBEL_WIDTH + GUMBEL_LOCATION)));
}

function layerCdf(z: number, positive: boolean, gumbelMix: number): number {
  const zs = positive ? -z : z;
  const cdf = normCdf(zs);
  if (gumbelMix > 0) return (1 - gumbelMix) * cdf + gumbelMix * gumbelMatchedCdf(zs);
  return cdf;
}

function channelDensity(
  x: number,
  centers: number[],
  amplitudes: number[],
  sigmas: number[],
  positive: boolean,
  gumbelMix: number,
): number {
  let total = 0;
  for (let i = 0; i < centers.length; i++) {
    total += amplitudes[i] * layerCdf((x - centers[i]) / sigmas[i], positive, gumbelMix);
  }
  return total;
}

/** Ascending centre order: fastest (lowest threshold) layer first. */
function speedLayerIndices(centers: number[]): [number, number, number] {
  const order = centers.map((v, i) => [v, i] as const).sort((a, b) => a[0] - b[0]);
  return [order[0][1], order[(order.length / 2) | 0][1], order[order.length - 1][1]];
}

/**
 * Developer exhaustion bends every sub-layer toward a Gumbel-shaped CDF; this
 * finds the common horizontal shift that keeps D(0) where it was, so the
 * control changes shape without moving midgray.
 */
function exhaustionCenterOffset(
  centers: number[],
  amplitudes: number[],
  sigmas: number[],
  positive: boolean,
  gumbelMix: number,
): number {
  if (gumbelMix === 0) return 0;
  const targetD0 = channelDensity(0, centers, amplitudes, sigmas, positive, 0);
  const residual = (offset: number) =>
    channelDensity(
      0,
      centers.map((c) => c + offset),
      amplitudes,
      sigmas,
      positive,
      gumbelMix,
    ) - targetD0;

  if (Math.abs(residual(0)) <= 1e-12) return 0;
  let lo = -0.25;
  let hi = 0.25;
  let rLo = residual(lo);
  let rHi = residual(hi);
  for (let expand = 0; expand < 12; expand++) {
    if (rLo === 0) return lo;
    if (rHi === 0) return hi;
    if (rLo * rHi < 0) {
      // Bisection stands in for scipy's brentq; 60 halvings of a 0.5-wide
      // bracket land well inside the 1e-10 tolerance upstream asks for.
      for (let i = 0; i < 60; i++) {
        const mid = 0.5 * (lo + hi);
        const rMid = residual(mid);
        if (rLo * rMid <= 0) {
          hi = mid;
          rHi = rMid;
        } else {
          lo = mid;
          rLo = rMid;
        }
      }
      return 0.5 * (lo + hi);
    }
    lo *= 2;
    hi *= 2;
    rLo = residual(lo);
    rHi = residual(hi);
  }
  return 0;
}

/** Evaluate the (optionally morphed) print curves on `logExposure`. */
export function printCurves(
  logExposure: Float64Array,
  model: DensityCurvesModel,
  morph: PaperParams,
  profileType: string,
): Float64Array {
  const positive = profileType === 'positive';
  const out = new Float64Array(logExposure.length * 3);
  const channelGamma = [morph.gammaRed, morph.gammaGreen, morph.gammaBlue];

  for (let c = 0; c < 3; c++) {
    let centers = [...model.centers[c]];
    let amplitudes = [...model.amplitudes[c]];
    let sigmas = [...model.sigmas[c]];
    let gumbelMix = 0;

    if (morph.active) {
      const [iFast, iMid, iSlow] = speedLayerIndices(centers);
      const base = morph.gamma * channelGamma[c];
      const gFast = base * morph.gammaFast;
      const gSlow = base * morph.gammaSlow;
      const apply = (i: number, g: number) => {
        sigmas[i] = Math.max(sigmas[i] / g, SIGMA_FLOOR);
        centers[i] = centers[i] / g;
      };
      apply(iFast, gFast);
      apply(iMid, gSlow);
      apply(iSlow, gSlow);
      gumbelMix = morph.developerExhaustion;
      const offset = exhaustionCenterOffset(centers, amplitudes, sigmas, positive, gumbelMix);
      centers = centers.map((v) => v + offset);
    }

    for (let k = 0; k < logExposure.length; k++) {
      out[k * 3 + c] = channelDensity(
        logExposure[k],
        centers,
        amplitudes,
        sigmas,
        positive,
        gumbelMix,
      );
    }
  }
  return out;
}
