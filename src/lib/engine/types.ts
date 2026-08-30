/** Shared types for the film simulation engine. */

/** Interleaved RGB float image. `data.length === width * height * 3`. */
export interface Img {
  width: number;
  height: number;
  data: Float32Array;
}

export interface ProfileInfo {
  stock: string;
  name: string;
  /** 'negative' | 'positive' */
  type: string;
  /** 'filming' | 'printing' */
  stage: string;
  antihalation: string;
  /** 'still' | 'cine' */
  use: string;
  targetPrint: string | null;
  referenceIlluminant: string;
  viewingIlluminant: string;
}

export interface ProfileData {
  /** [81][3] log10 spectral sensitivity */
  logSensitivity: number[][];
  /** [81][3] spectral density of one unit of each dye */
  channelDensity: number[][];
  /** [81] spectral density of the unexposed support (the orange mask) */
  baseDensity: number[];
  /** [256] log10 exposure axis of the characteristic curves */
  logExposure: number[];
  /** [256][3] characteristic (D-logE) curves */
  densityCurves: number[][];
  /** erf4 bandpass window params: [c_uv, sigma_uv, c_ir, sigma_ir] */
  hanatosWindowParams: number[];
  /** The sum-of-normal-CDFs fit the print stage actually develops against. */
  densityCurvesModel: DensityCurvesModel;
}

/** Three sub-layers per channel, each a normal CDF in log exposure. */
export interface DensityCurvesModel {
  /** [3 channels][3 layers] */
  centers: number[][];
  amplitudes: number[][];
  sigmas: number[][];
}

export interface Profile {
  info: ProfileInfo;
  data: ProfileData;
}

export interface ProfileIndexEntry {
  stock: string;
  name: string;
  stage: string;
  type: string;
  targetPrint: string | null;
}

export interface CommonSpectra {
  wavelengths: number[];
  /** [81][3] CIE 1931 2-degree colour matching functions */
  cmfs: number[][];
  illuminants: Record<string, number[]>;
  illuminantXy: Record<string, [number, number]>;
  /** [81][3] dichroic C/M/Y transmittances of the enlarger head */
  dichroics: number[][];
}

/** Neutral enlarger filtration: paper -> illuminant -> film -> [c, m, y] */
export type NeutralFilters = Record<
  string,
  Record<string, Record<string, [number, number, number]>>
>;

// ---------------------------------------------------------------- parameters

export interface CameraParams {
  autoExposure: boolean;
  exposureEv: number;
  lensBlurUm: number;
  filmFormatMm: number;
}

export interface HalationParams {
  active: boolean;
  scatterAmount: number;
  scatterSpatialScale: number;
  halationAmount: number;
  halationSpatialScale: number;
  scatterCoreUm: [number, number, number];
  scatterTailUm: [number, number, number];
  scatterTailWeight: [number, number, number];
  boostEv: number;
  boostRange: number;
  protectEv: number;
  halationStrength: [number, number, number];
  halationFirstSigmaUm: [number, number, number];
  halationNBounces: number;
  halationBounceDecay: number;
  halationRenormalize: boolean;
}

export interface DirCouplersParams {
  active: boolean;
  amount: number;
  inhibitionSamelayer: number;
  inhibitionInterlayer: number;
  gammaSamelayerRgb: [number, number, number];
  gammaInterlayerRToGb: [number, number];
  gammaInterlayerGToRb: [number, number];
  gammaInterlayerBToRg: [number, number];
  diffusionSizeUm: number;
  diffusionTailUm: number;
  diffusionTailWeight: number;
}

export interface GrainParams {
  active: boolean;
  /** Mean area of one silver-halide crystal; sets how many land in a pixel. */
  particleAreaUm2: number;
  /** Per-layer multiplier on that area — blue-sensitive crystals are largest. */
  particleScale: [number, number, number];
  /** Fog: density the layer carries before any exposure. */
  densityMin: [number, number, number];
  /** 1 saturates development (quiet highlights); lower keeps grain lively. */
  uniformity: [number, number, number];
  /** Dye-cloud spread around each developed crystal, in pixels. */
  blur: number;
  /** Scales the whole fluctuation without touching the mean density. */
  amount: number;
  seed: number;
}

export interface FilmParams {
  stock: string;
  /**
   * How the developed negative is previewed. 'negative' is the physical truth
   * — low contrast and orange, because that is what the film holds.
   * 'inverted' normalises it out the way a film scanner does, which is the only
   * way to judge the detail actually recorded.
   */
  preview: 'negative' | 'inverted';
  densityCurveGamma: [number, number, number];
  halation: HalationParams;
  dirCouplers: DirCouplersParams;
  grain: GrainParams;
}

export interface EnlargerParams {
  paperStock: string;
  illuminant: string;
  printExposure: number;
  /** Kodak CC units for the dichroic head. */
  cFilter: number;
  mFilter: number;
  yFilter: number;
  /** Look up neutral C/M/Y for the film+paper pair instead of using the values above. */
  autoNeutralFilters: boolean;
  mFilterShift: number;
  yFilterShift: number;
  preflashExposure: number;
}

/** The coupled-gamma morph on the paper's fitted curves. Identity at defaults. */
export interface PaperParams {
  active: boolean;
  gamma: number;
  gammaFast: number;
  gammaSlow: number;
  gammaRed: number;
  gammaGreen: number;
  gammaBlue: number;
  /** 0..1: bends every sub-layer toward a Gumbel shape, softening highlights. */
  developerExhaustion: number;
}

export interface GlareParams {
  active: boolean;
  percent: number;
  roughness: number;
  blur: number;
}

export interface ScannerParams {
  viewingIlluminant: string;
  glare: GlareParams;
  unsharpSigma: number;
  unsharpAmount: number;
  lensBlur: number;
  /** Reinhard-knee chroma compression towards the output cube. */
  gamutCompress: boolean;
}

export interface Params {
  camera: CameraParams;
  film: FilmParams;
  enlarger: EnlargerParams;
  paper: PaperParams;
  scanner: ScannerParams;
  /** Long edge, in pixels, the simulation runs at. */
  workingSize: number;
  /** Grid size of the two spectral 3D LUTs; 0 evaluates the spectra exactly. */
  lutResolution: number;
}

export type StageId =
  | 'input'
  | 'camera'
  | 'filmExposure'
  | 'filmDevelop'
  | 'printExposure'
  | 'printDevelop'
  | 'scan';

export interface StageOutput {
  id: StageId;
  /** sRGB-encoded 8-bit preview of this stage. */
  preview: ImageData;
  /** How the preview was produced, for the UI to explain. */
  note: string;
  ms: number;
}
