/** Per-stock parameter overrides, mirroring `_apply_film_specifics`.
 *
 * The profile carries physical measurements; these are the render-side
 * priors spektrafilm seeds from a stock's tags (positive vs negative
 * chemistry, base material, anti-halation layer) before the user touches
 * anything.
 */

import type { Params, Profile } from './types';

const HALATION_PRESETS: Record<
  string,
  { sigma: [number, number, number]; strength: [number, number, number] }
> = {
  'still|strong': { sigma: [65, 65, 65], strength: [0.015, 0.005, 0.0] },
  'still|weak': { sigma: [65, 65, 65], strength: [0.08, 0.02, 0.0] },
  'still|no': { sigma: [65, 65, 65], strength: [0.3, 0.1, 0.015] },
  'cine|strong': { sigma: [50, 50, 50], strength: [0.015, 0.005, 0.0] },
  'cine|weak': { sigma: [50, 50, 50], strength: [0.08, 0.02, 0.0] },
  'cine|no': { sigma: [50, 50, 50], strength: [0.3, 0.1, 0.015] },
};

/** Mutates `params` in place; returns it for convenience. */
export function applyFilmSpecifics(params: Params, film: Profile): Params {
  const dir = params.film.dirCouplers;
  if (film.info.type === 'positive') {
    dir.gammaSamelayerRgb = [0.12, 0.08, 0.06];
    dir.gammaInterlayerRToGb = [0.12, 0.06];
    dir.gammaInterlayerGToRb = [0.08, 0.06];
    dir.gammaInterlayerBToRg = [0.06, 0.06];
  } else {
    dir.gammaSamelayerRgb = [0.336, 0.319, 0.273];
    dir.gammaInterlayerRToGb = [0.353, 0.302];
    dir.gammaInterlayerGToRb = [0.154, 0.353];
    dir.gammaInterlayerBToRg = [0.168, 0.226];
  }

  if (film.info.stock === 'fujifilm_velvia_100') {
    dir.gammaSamelayerRgb = [0.108, 0.072, 0.054];
    dir.gammaInterlayerRToGb = [0.108, 0.054];
    dir.gammaInterlayerGToRb = [0.072, 0.054];
    dir.gammaInterlayerBToRg = [0.054, 0.054];
  } else if (film.info.stock === 'fujifilm_provia_100f') {
    dir.gammaSamelayerRgb = [0.156, 0.104, 0.078];
    dir.gammaInterlayerRToGb = [0.156, 0.078];
    dir.gammaInterlayerGToRb = [0.104, 0.078];
    dir.gammaInterlayerBToRg = [0.078, 0.078];
  }

  const preset = HALATION_PRESETS[`${film.info.use}|${film.info.antihalation}`];
  if (preset) {
    params.film.halation.halationFirstSigmaUm = [...preset.sigma];
    params.film.halation.halationStrength = [...preset.strength];
  }
  return params;
}
