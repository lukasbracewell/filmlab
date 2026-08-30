/** Default parameters — spektrafilm's own defaults unless noted. */

import type { Params } from './types';

export function defaultParams(): Params {
  return {
    workingSize: 1100,
    lutResolution: 40,
    camera: {
      autoExposure: true,
      exposureEv: 0,
      lensBlurUm: 0,
      filmFormatMm: 35,
    },
    film: {
      stock: 'kodak_portra_400',
      preview: 'negative',
      densityCurveGamma: [1, 1, 1],
      halation: {
        active: true,
        scatterAmount: 1,
        scatterSpatialScale: 1,
        halationAmount: 1,
        halationSpatialScale: 1,
        scatterCoreUm: [2.2, 2.0, 1.6],
        scatterTailUm: [9.3, 9.7, 9.1],
        scatterTailWeight: [0.78, 0.65, 0.67],
        boostEv: 0,
        boostRange: 0.3,
        protectEv: 4,
        halationStrength: [0.05, 0.015, 0.0],
        halationFirstSigmaUm: [65, 65, 65],
        halationNBounces: 3,
        halationBounceDecay: 0.5,
        halationRenormalize: true,
      },
      dirCouplers: {
        active: true,
        amount: 1,
        inhibitionSamelayer: 1,
        inhibitionInterlayer: 1,
        gammaSamelayerRgb: [0.341, 0.324, 0.273],
        gammaInterlayerRToGb: [0.355, 0.305],
        gammaInterlayerGToRb: [0.154, 0.358],
        gammaInterlayerBToRg: [0.171, 0.225],
        diffusionSizeUm: 20,
        diffusionTailUm: 200,
        diffusionTailWeight: 0.06,
      },
      grain: {
        active: true,
        particleAreaUm2: 0.2,
        particleScale: [1.6, 1.6, 3.2],
        densityMin: [0.03, 0.03, 0.03],
        uniformity: [0.97, 0.99, 0.97],
        blur: 0.65,
        amount: 1,
        seed: 1,
      },
    },
    enlarger: {
      paperStock: 'kodak_portra_endura',
      illuminant: 'TH-KG3',
      printExposure: 1,
      cFilter: 0,
      mFilter: 65,
      yFilter: 55,
      autoNeutralFilters: true,
      mFilterShift: 0,
      yFilterShift: 0,
      preflashExposure: 0,
    },
    paper: {
      active: true,
      gamma: 1,
      gammaFast: 1,
      gammaSlow: 1,
      gammaRed: 1,
      gammaGreen: 1,
      gammaBlue: 1,
      developerExhaustion: 0,
    },
    scanner: {
      viewingIlluminant: 'D50',
      glare: { active: true, percent: 0.03, roughness: 0.7, blur: 0.5 },
      unsharpSigma: 0.7,
      unsharpAmount: 0.7,
      lensBlur: 0,
      gamutCompress: true,
    },
  };
}

export const STAGE_META: {
  id: import('./types').StageId;
  title: string;
  subtitle: string;
  blurb: string;
}[] = [
  {
    id: 'input',
    title: 'Original scene',
    subtitle: 'linear sRGB',
    blurb:
      'The uploaded image, decoded to linear light. Everything downstream treats these numbers as radiance falling on the film plane, not as pixels.',
  },
  {
    id: 'camera',
    title: 'Camera',
    subtitle: 'metering + lens',
    blurb:
      'Center-weighted metering places the scene on the emulsion’s midgray, then optional lens blur. Still scene-referred light; nothing photographic has happened yet.',
  },
  {
    id: 'filmExposure',
    title: 'Film exposure',
    subtitle: 'spectra → three layer exposures',
    blurb:
      'Each pixel becomes a smooth reflectance spectrum, which is integrated against the stock’s measured spectral sensitivities. Halation and in-emulsion scatter spread bright light sideways. The preview shows the raw layer exposures as if they were RGB.',
  },
  {
    id: 'filmDevelop',
    title: 'Film development',
    subtitle: 'density curves, DIR couplers, grain',
    blurb:
      'Exposure maps through the D-logE curves into cyan/magenta/yellow dye densities. DIR couplers diffuse inhibitor between layers and sideways — most of colour negative’s saturation and edge sharpness. The preview is the developed negative, orange mask and all.',
  },
  {
    id: 'printExposure',
    title: 'Enlarger',
    subtitle: 'negative → paper exposure',
    blurb:
      'Tungsten-halogen light through a dichroic C/M/Y head, through the negative’s dye stack, onto the paper’s own spectral sensitivities. The filter pack is what makes the print neutral.',
  },
  {
    id: 'printDevelop',
    title: 'Paper development',
    subtitle: 'paper density curves',
    blurb:
      'The paper’s characteristic curves — much steeper than film’s — turn the low-contrast negative back into a positive with real blacks.',
  },
  {
    id: 'scan',
    title: 'Viewing the print',
    subtitle: 'dye densities → XYZ → sRGB',
    blurb:
      'The print is lit by a viewing illuminant, transmitted through the paper dyes, integrated against the CIE observer, and converted to sRGB with veiling glare and gamut compression.',
  },
];
