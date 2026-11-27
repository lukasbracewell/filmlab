import { defaultParams } from './engine/defaults';
import type { Params } from './engine/types';

export interface PresetEntry { name: string; params: Params }

function recipe(name: string, film: string, paper: string, tune: (p: Params) => void): PresetEntry {
  const params = defaultParams();
  params.film.stock = film;
  params.enlarger.paperStock = paper;
  tune(params);
  return { name, params };
}

/** User-selected keepers plus the newly checked recipes. No Vision blue looks. */
export function bundledPresets(): PresetEntry[] {
  return [
    recipe('KEEP 02 Portra Warm', 'kodak_portra_400', 'kodak_endura_premier', p => { p.camera.exposureEv = .05; p.film.dirCouplers.amount = .82; p.film.dirCouplers.inhibitionSamelayer = .88; p.film.dirCouplers.inhibitionInterlayer = .94; p.film.halation.halationAmount = 1.1; }),
    recipe('KEEP 04 Gold Sun', 'kodak_gold_200', 'kodak_endura_premier', p => { p.camera.exposureEv = .1; p.film.densityCurveGamma = [1.04,1.02,.98]; p.film.dirCouplers.amount = .72; p.film.dirCouplers.gammaSamelayerRgb = [.30,.28,.24]; }),
    recipe('KEEP 06 C200 Clean', 'fujifilm_c200', 'fujifilm_crystal_archive_typeii', p => { p.film.densityCurveGamma = [1.08,1.06,1.04]; p.film.grain.particleScale = [1.1,1.0,1.5]; p.film.grain.amount = .8; }),
    recipe('KEEP 07 C200 Cyan', 'fujifilm_c200', 'kodak_endura_premier', p => { p.film.dirCouplers.amount = 1.25; p.film.dirCouplers.inhibitionInterlayer = 1.18; p.film.dirCouplers.gammaInterlayerRToGb = [.40,.28]; }),
    recipe('KEEP 09 Xtra Amber', 'fujifilm_xtra_400', 'fujifilm_crystal_archive_typeii', p => { p.film.dirCouplers.amount = .78; p.film.dirCouplers.gammaInterlayerRToGb = [.42,.25]; p.film.halation.halationAmount = 1.12; }),
    recipe('KEEP 19 Ultramax Flash', 'kodak_ultramax_400', 'kodak_endura_premier', p => { p.camera.exposureEv = -.15; p.film.halation.halationAmount = 1.55; p.film.dirCouplers.amount = .9; }),
    recipe('KEEP 20 Endura Cinematic', 'kodak_portra_800', 'kodak_2393', p => { p.camera.exposureEv = -.25; p.enlarger.mFilterShift = 3; p.enlarger.yFilterShift = 2; p.film.dirCouplers.amount = 1.08; p.film.dirCouplers.diffusionSizeUm = 28; p.film.dirCouplers.diffusionTailWeight = .09; }),
    recipe('NEW 21 Portra Clear Detail', 'kodak_portra_400', 'kodak_portra_endura', p => { p.camera.lensBlurUm = .4; p.film.densityCurveGamma = [1.04,1.03,1.02]; p.film.dirCouplers.amount = .96; }),
    recipe('NEW 22 Portra Window Glow', 'kodak_portra_400', 'kodak_endura_premier', p => { p.camera.lensBlurUm = .55; p.film.halation.halationAmount = 1.25; p.film.halation.halationSpatialScale = 1.3; p.film.dirCouplers.amount = .94; }),
    recipe('NEW 26 C200 Soft Chrome', 'fujifilm_c200', 'fujifilm_crystal_archive_typeii', p => { p.camera.lensBlurUm = .45; p.film.densityCurveGamma = [.96,.96,.98]; p.film.halation.halationAmount = 1.15; }),
    recipe('NEW 27 C200 Low Contrast', 'fujifilm_c200', 'kodak_endura_premier', p => { p.camera.exposureEv = .2; p.camera.lensBlurUm = .65; p.film.densityCurveGamma = [.84,.86,.88]; }),
    recipe('NEW 29 Xtra IR Warm', 'fujifilm_xtra_400', 'kodak_endura_premier', p => { p.camera.exposureEv = -.1; p.camera.lensBlurUm = .35; p.film.halation.halationAmount = 1.35; p.film.dirCouplers.amount = .78; }),
    recipe('NEW 33 Ektar Softbox', 'kodak_ektar_100', 'kodak_portra_endura', p => { p.camera.lensBlurUm = .5; p.film.halation.halationAmount = 1.28; p.film.halation.halationSpatialScale = 1.25; p.film.densityCurveGamma = [1.02,1.01,1.0]; }),
    recipe('NEW 34 Ultramax Clean Flash', 'kodak_ultramax_400', 'kodak_endura_premier', p => { p.camera.exposureEv = -.2; p.camera.lensBlurUm = .3; p.film.densityCurveGamma = [1.06,1.04,1.02]; }),
    recipe('NEW 35 Ultramax Brown Shadow', 'kodak_ultramax_400', 'kodak_ultra_endura', p => { p.camera.exposureEv = -.12; p.camera.lensBlurUm = .45; p.film.halation.halationAmount = 1.25; p.film.dirCouplers.amount = .82; p.film.dirCouplers.inhibitionSamelayer = .9; }),
    recipe('NEW 36 Portra 160 Fine Grain', 'kodak_portra_160', 'kodak_endura_premier', p => { p.camera.lensBlurUm = .2; p.film.grain.particleScale = [1,.9,1.6]; p.film.grain.amount = .65; }),
    recipe('NEW 38 Gold Supra Depth', 'kodak_gold_200', 'kodak_supra_endura', p => { p.camera.lensBlurUm = .35; p.film.halation.halationAmount = 1.15; p.film.densityCurveGamma = [1.1,1.08,1.05]; }),
    recipe('NEW 39 C200 Ultra Endura', 'fujifilm_c200', 'kodak_ultra_endura', p => { p.camera.exposureEv = .08; p.camera.lensBlurUm = .5; p.film.dirCouplers.amount = .86; p.film.densityCurveGamma = [1.04,1.03,1.02]; }),
  ];
}
