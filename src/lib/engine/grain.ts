/** Silver-halide grain.
 *
 * spektrafilm draws, per pixel and per layer, a Poisson number of grains and
 * then a Binomial number of developed ones. Thinning a Poisson by a Binomial
 * is again Poisson, so the developed count is exactly
 * `Poisson(n_particles * p / saturation)`. At any sane working resolution the
 * rate is in the thousands, where the Gaussian limit is indistinguishable
 * from the real draw and costs one normal deviate instead of two loops.
 */

import { gaussianBlur } from './blur';
import type { GrainParams, Img } from './types';

/** mulberry32 — small, fast, reproducible. */
function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function applyGrain(
  densityCmy: Img,
  pixelSizeUm: number,
  grain: GrainParams,
  densityMaxCurves: [number, number, number],
): Img {
  if (!grain.active || !(grain.particleAreaUm2 > 0)) return densityCmy;

  const pixelArea = pixelSizeUm * pixelSizeUm;
  const d = densityCmy.data;
  const rng = makeRng(grain.seed);
  // `amount` scales the fluctuation only; the mean stays on the D-logE curve,
  // so dialling grain up never shifts exposure or colour.
  const amount = grain.amount;

  for (let c = 0; c < 3; c++) {
    const dMin = grain.densityMin[c];
    const dMax = densityMaxCurves[c] + dMin;
    const particleArea = grain.particleAreaUm2 * grain.particleScale[c];
    const nParticles = pixelArea / particleArea;
    const odParticle = dMax / nParticles;
    const uniformity = grain.uniformity[c];

    let spare = 0;
    let hasSpare = false;
    for (let i = c; i < d.length; i += 3) {
      const density = d[i] + dMin;
      let p = density / dMax;
      if (p < 1e-6) p = 1e-6;
      else if (p > 1 - 1e-6) p = 1 - 1e-6;
      const saturation = 1 - p * uniformity * (1 - 1e-6);
      // mean = density, var = density * odParticle * saturation
      const sd = amount * Math.sqrt(density * odParticle * saturation);
      let z: number;
      if (hasSpare) {
        z = spare;
        hasSpare = false;
      } else {
        const u = Math.max(rng(), 1e-12);
        const v = rng();
        const r = Math.sqrt(-2 * Math.log(u));
        z = r * Math.cos(2 * Math.PI * v);
        spare = r * Math.sin(2 * Math.PI * v);
        hasSpare = true;
      }
      d[i] = Math.max(density + sd * z, 0) - dMin;
    }
  }

  if (grain.blur > 0.4) {
    gaussianBlur(densityCmy, [grain.blur, grain.blur, grain.blur]);
  }
  return densityCmy;
}
