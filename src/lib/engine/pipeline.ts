/** The staged film-simulation pipeline.
 *
 * A port of spektrafilm's runtime (filming -> printing -> scanning), reduced
 * to what a browser can run interactively and instrumented so every
 * intermediate is renderable. The physical chain is:
 *
 *   scene light -> spectra -> film layer exposures -> silver + dye densities
 *   -> enlarger light through the negative -> paper layer exposures
 *   -> paper dye densities -> light to the eye -> XYZ -> sRGB
 */

import { exponentialBlur, cloneImg, gaussianBlur, unsharpMask } from './blur';
import {
  CAT02,
  XYZ_TO_SRGB,
  adaptationMatrix,
  matMul,
  srgbEncodeByte,
  type Mat3,
} from './color';
import {
  curvesBeforeDirCouplers,
  dirCouplersMatrix,
  inhibitedLogExposure,
} from './couplers';
import {
  exposureToDensity,
  flatten2,
  maxPerChannel,
  minPerChannel,
  normalizeCurves,
} from './curves';
import { compressRgbOklch, remapTcLutForCompression, spectralLocusXy } from './gamut';
import { applyGrain } from './grain';
import { printCurves } from './morph';
import { applyFn3D, applyLut3D, buildLut3D, type Lut3D } from './lut3d';
import {
  N_BANDS,
  buildTcLut,
  erf4Window,
  rgbToFilmRaw,
  sceneToFilmXyzMatrix,
  sensitivityFromProfile,
} from './spectral';
import type {
  CommonSpectra,
  GlareParams,
  HalationParams,
  Img,
  NeutralFilters,
  Params,
  Profile,
  StageId,
} from './types';

export const MIDGRAY = 0.184;
const LOG10 = Math.LN10;

/** A spectral stage: the exact function plus, optionally, its baked cube. */
interface SpectralOp {
  fn: (c: number, m: number, y: number, out: Float64Array) => void;
  lut: Lut3D | null;
}

function applySpectral(img: Img, op: SpectralOp): Img {
  return op.lut ? applyLut3D(img, op.lut) : applyFn3D(img, op.fn);
}

export interface Assets {
  common: CommonSpectra;
  spectraLut: Float32Array;
  spectraLutSize: number;
  profiles: Record<string, Profile>;
  neutralFilters: NeutralFilters;
}

export interface StageResult {
  id: StageId;
  preview: ImageData;
  ms: number;
}

export interface RunResult {
  stages: StageResult[];
  width: number;
  height: number;
  pixelSizeUm: number;
  autoExposureEv: number;
  neutral: [number, number, number];
  totalMs: number;
  /** Final linear sRGB, kept only when `run` is asked for it (validation). */
  finalLinear?: Float32Array;
  /** Raw intermediates at the named pipeline taps, for the validation harness. */
  taps?: Record<string, Float32Array>;
}

// ------------------------------------------------------------------ helpers

function log10Image(img: Img): Img {
  const d = img.data;
  const out = new Float32Array(d.length);
  for (let i = 0; i < d.length; i++) {
    const v = d[i] > 0 ? d[i] : 0;
    out[i] = Math.log(v + 1e-10) / LOG10;
  }
  return { width: img.width, height: img.height, data: out };
}

function scaleImage(img: Img, factor: number): void {
  if (factor === 1) return;
  const d = img.data;
  for (let i = 0; i < d.length; i++) d[i] *= factor;
}

/** Center-weighted metering, matching `measure_autoexposure_ev`. */
function autoExposureEv(img: Img): number {
  const { width: w, height: h, data } = img;
  const long = Math.max(w, h);
  const sigma = 0.2;
  const inv2s2 = 1 / (2 * sigma * sigma);
  let sum = 0;
  let wsum = 0;
  for (let y = 0; y < h; y++) {
    const ny = (y / h - 0.5) * (h / long);
    for (let x = 0; x < w; x++) {
      const nx = (x / w - 0.5) * (w / long);
      const weight = Math.exp(-(nx * nx + ny * ny) * inv2s2);
      const i = (y * w + x) * 3;
      // Rec.709 luminance == XYZ Y for linear sRGB.
      const Y = 0.2126390059 * data[i] + 0.7151686788 * data[i + 1] + 0.0721923154 * data[i + 2];
      sum += Y * weight;
      wsum += weight;
    }
  }
  const exposure = sum / wsum / MIDGRAY;
  if (!(exposure > 0) || !Number.isFinite(exposure)) return 0;
  return -Math.log2(exposure);
}

/** `boost_highlights`: reconstruct pre-clip irradiance above a protected level. */
function boostHighlights(img: Img, boostEv: number, boostRange: number, protectEv: number): void {
  if (!(boostEv > 0)) return;
  const d = img.data;
  let maxRaw = 0;
  for (let i = 0; i < d.length; i++) if (d[i] > maxRaw) maxRaw = d[i];
  if (!(maxRaw > 0)) return;
  const a = Math.max(1e-6, boostRange) * 12;
  const rawX0 = MIDGRAY * Math.pow(2, protectEv);
  if (rawX0 >= maxRaw) return;
  const target = maxRaw * Math.pow(2, boostEv);
  const dxMax = (maxRaw - rawX0) / maxRaw;
  const shapeMax = Math.exp(a * dxMax) - a * dxMax - 1;
  if (!(shapeMax > 0)) return;
  const boostScale = ((target - maxRaw) / shapeMax) / maxRaw;
  const invMax = 1 / maxRaw;
  for (let i = 0; i < d.length; i++) {
    const x = d[i];
    if (x <= rawX0) continue;
    const dx = (x - rawX0) * invMax;
    d[i] = x + maxRaw * boostScale * (Math.exp(a * dx) - a * dx - 1);
  }
}

/** In-emulsion scatter plus back-reflection halation, in that order. */
function applyHalation(raw: Img, halation: HalationParams, pixelSizeUm: number): Img {
  if (!halation.active) return raw;
  const px = (v: number[], scale: number): [number, number, number] => [
    (v[0] * scale) / pixelSizeUm,
    (v[1] * scale) / pixelSizeUm,
    (v[2] * scale) / pixelSizeUm,
  ];

  const sAmount = halation.scatterAmount;
  const sigmaCore = px(halation.scatterCoreUm, halation.scatterSpatialScale);
  const lambdaTail = px(halation.scatterTailUm, halation.scatterSpatialScale);
  if (sAmount > 0 && (Math.max(...sigmaCore) > 0 || Math.max(...lambdaTail) > 0)) {
    const core = gaussianBlur(cloneImg(raw), sigmaCore);
    const tail = exponentialBlur(cloneImg(raw), lambdaTail);
    const w = halation.scatterTailWeight;
    const d = raw.data;
    for (let i = 0; i < d.length; i += 3) {
      for (let c = 0; c < 3; c++) {
        const scattered = (1 - w[c]) * core.data[i + c] + w[c] * tail.data[i + c];
        d[i + c] = (1 - sAmount) * d[i + c] + sAmount * scattered;
      }
    }
  }

  const aTot = halation.halationStrength.map((v) => v * halation.halationAmount);
  const sigmaH = px(halation.halationFirstSigmaUm, halation.halationSpatialScale);
  const n = Math.max(0, Math.round(halation.halationNBounces));
  if (n >= 1 && Math.max(...aTot) > 0 && Math.max(...sigmaH) > 0) {
    const rho = halation.halationBounceDecay;
    const decay: number[] = [];
    let decaySum = 0;
    for (let k = 1; k <= n; k++) {
      const v = Math.pow(rho, k - 1);
      decay.push(v);
      decaySum += v;
    }
    const acc = new Float32Array(raw.data.length);
    for (let k = 1; k <= n; k++) {
      const wk = decay[k - 1] / decaySum;
      const sk = Math.sqrt(k);
      const blurred = gaussianBlur(cloneImg(raw), [
        sigmaH[0] * sk,
        sigmaH[1] * sk,
        sigmaH[2] * sk,
      ]);
      for (let i = 0; i < acc.length; i++) acc[i] += wk * blurred.data[i];
    }
    const d = raw.data;
    for (let i = 0; i < d.length; i += 3) {
      for (let c = 0; c < 3; c++) d[i + c] = d[i + c] + aTot[c] * acc[i + c];
    }
    if (halation.halationRenormalize) {
      for (let i = 0; i < d.length; i += 3) {
        for (let c = 0; c < 3; c++) d[i + c] /= 1 + aTot[c];
      }
    }
  }
  return raw;
}

function lognormalField(
  width: number,
  height: number,
  mean: number,
  std: number,
  seed: number,
): Float32Array {
  const out = new Float32Array(width * height);
  let a = seed >>> 0;
  const rnd = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const varRatio = (std * std) / (mean * mean);
  const sigma = Math.sqrt(Math.log(1 + varRatio));
  const mu = Math.log(mean) - 0.5 * sigma * sigma;
  for (let i = 0; i < out.length; i += 2) {
    const u = Math.max(rnd(), 1e-12);
    const v = rnd();
    const r = Math.sqrt(-2 * Math.log(u));
    out[i] = Math.exp(mu + sigma * r * Math.cos(2 * Math.PI * v));
    if (i + 1 < out.length) out[i + 1] = Math.exp(mu + sigma * r * Math.sin(2 * Math.PI * v));
  }
  return out;
}

/** Veiling glare: a little of the viewing light scattered uniformly onto the print. */
function addGlare(xyz: Img, illuminantXyz: [number, number, number], glare: GlareParams): void {
  if (!glare.active || !(glare.percent > 0)) return;
  const field = lognormalField(
    xyz.width,
    xyz.height,
    glare.percent,
    glare.roughness * glare.percent,
    0x9e3779b9,
  );
  const img: Img = {
    width: xyz.width,
    height: xyz.height,
    data: new Float32Array(field.length * 3),
  };
  for (let i = 0; i < field.length; i++) {
    img.data[i * 3] = field[i];
    img.data[i * 3 + 1] = field[i];
    img.data[i * 3 + 2] = field[i];
  }
  if (glare.blur > 0) gaussianBlur(img, [glare.blur, glare.blur, glare.blur]);
  const d = xyz.data;
  for (let i = 0; i < d.length; i += 3) {
    const g = img.data[i] / 100;
    d[i] += g * illuminantXyz[0];
    d[i + 1] += g * illuminantXyz[1];
    d[i + 2] += g * illuminantXyz[2];
  }
}

/** Reference for the scanner-style negative preview. */
interface NegativeInversion {
  /** Linear RGB the negative shows where the scene was midgray. */
  midgray: [number, number, number];
  /** The film's own contrast, so the inversion undoes exactly what it did. */
  gamma: number;
}

/**
 * Invert a negative the way a film scanner does: measure each channel against
 * what the negative reads at scene midgray, then undo the film's gamma. The
 * orange mask divides out because it sits in the reference too.
 *
 * This changes nothing about the simulation — it is a way to *look* at the
 * stage-4 data. A colour negative is genuinely low contrast and orange; the
 * detail is all there, and the print stage recovers it.
 */
function invertNegative(img: Img, reference: NegativeInversion): void {
  const exponent = 1 / Math.max(reference.gamma, 0.05);
  const d = img.data;
  for (let i = 0; i < d.length; i += 3) {
    for (let c = 0; c < 3; c++) {
      const ratio = reference.midgray[c] / Math.max(d[i + c], 1e-9);
      d[i + c] = MIDGRAY * Math.pow(Math.max(ratio, 1e-9), exponent);
    }
  }
}

/** Average slope of the characteristic curves across their straight section. */
function curveGamma(curves: Float64Array, logExposure: Float64Array): number {
  const n = logExposure.length;
  const mean = new Float64Array(n);
  let dMax = 0;
  for (let i = 0; i < n; i++) {
    mean[i] = (curves[i * 3] + curves[i * 3 + 1] + curves[i * 3 + 2]) / 3;
    if (mean[i] > dMax) dMax = mean[i];
  }
  const at = (target: number) => {
    for (let i = 1; i < n; i++) {
      if (mean[i] >= target) {
        const span = mean[i] - mean[i - 1];
        const t = span > 1e-9 ? (target - mean[i - 1]) / span : 0;
        return logExposure[i - 1] + t * (logExposure[i] - logExposure[i - 1]);
      }
    }
    return logExposure[n - 1];
  };
  const lo = at(0.25 * dMax);
  const hi = at(0.75 * dMax);
  return hi > lo ? (0.5 * dMax) / (hi - lo) : 0.6;
}

function toImageData(img: Img, transform: (v: number, c: number) => number): ImageData {
  const { width, height, data } = img;
  const out = new ImageData(width, height);
  const px = out.data;
  for (let i = 0, j = 0; i < data.length; i += 3, j += 4) {
    px[j] = srgbEncodeByte(transform(data[i], 0));
    px[j + 1] = srgbEncodeByte(transform(data[i + 1], 1));
    px[j + 2] = srgbEncodeByte(transform(data[i + 2], 2));
    px[j + 3] = 255;
  }
  return out;
}

// ---------------------------------------------------------------- the engine

interface SpectralTables {
  cmfs: Float64Array; // [band*3 + c]
  dichroics: Float64Array; // [band*3 + cmy]
}

function flattenCommon(common: CommonSpectra): SpectralTables {
  return { cmfs: flatten2(common.cmfs), dichroics: flatten2(common.dichroics) };
}

/** Enlarger head: dichroic C/M/Y wedges dialled in Kodak CC units. */
function filteredIlluminant(
  source: number[],
  dichroics: Float64Array,
  cc: [number, number, number],
): Float64Array {
  const t = cc.map((v) => Math.pow(10, -v / 100));
  const out = new Float64Array(N_BANDS);
  for (let b = 0; b < N_BANDS; b++) {
    let total = 1;
    for (let f = 0; f < 3; f++) {
      total *= 1 - (1 - dichroics[b * 3 + f]) * (1 - t[f]);
    }
    out[b] = source[b] * total;
  }
  return out;
}

export class FilmLab {
  private assets: Assets;
  private tables: SpectralTables;
  private tcLutCache = new Map<string, Float32Array>();
  private locus: Float64Array | null = null;
  /** Linear sRGB of the most recent render, kept for the validation harness. */
  private lastLinear: Float32Array | undefined;

  constructor(assets: Assets) {
    this.assets = assets;
    this.tables = flattenCommon(assets.common);
  }

  private tcLut(film: Profile): Float32Array {
    const key = film.info.stock;
    let lut = this.tcLutCache.get(key);
    if (lut) return lut;
    const sens = sensitivityFromProfile(film);
    const window = erf4Window(this.assets.common.wavelengths, film.data.hanatosWindowParams);
    const refIllum = Float64Array.from(
      this.assets.common.illuminants[film.info.referenceIlluminant] ??
        this.assets.common.illuminants.D55,
    );
    lut = buildTcLut(this.assets.spectraLut, this.assets.spectraLutSize, sens, {
      window,
      referenceIlluminant: refIllum,
    });
    // Input gamut compression is baked in once, per film, exactly as
    // `compute_hanatos2025_tc_lut` does — the per-pixel path never sees it.
    this.locus ??= spectralLocusXy(this.assets.common.cmfs);
    const whiteXy =
      this.assets.common.illuminantXy[film.info.referenceIlluminant] ??
      this.assets.common.illuminantXy.D55;
    lut = remapTcLutForCompression(lut, this.assets.spectraLutSize, whiteXy, this.locus);
    this.tcLutCache.set(key, lut);
    return lut;
  }

  /** cmy dye densities -> spectral density of the whole layer stack. */
  private spectralDensity(
    channelDensity: Float64Array,
    baseDensity: number[],
    c: number,
    m: number,
    y: number,
    out: Float64Array,
  ): void {
    for (let b = 0; b < N_BANDS; b++) {
      out[b] =
        c * channelDensity[b * 3] +
        m * channelDensity[b * 3 + 1] +
        y * channelDensity[b * 3 + 2] +
        baseDensity[b];
    }
  }

  run(input: Img, params: Params): RunResult {
    const t_all = performance.now();
    const { common } = this.assets;
    const film = this.assets.profiles[params.film.stock];
    const paper = this.assets.profiles[params.enlarger.paperStock];
    const stages: StageResult[] = [];
    const taps: Record<string, Float32Array> = {};
    const stage = <T>(id: StageId, fn: () => [T, ImageData]): T => {
      const t0 = performance.now();
      const [value, preview] = fn();
      stages.push({ id, preview, ms: performance.now() - t0 });
      return value;
    };

    // -- 0. the scene as captured ----------------------------------------
    stage('input', () => [null, toImageData(input, (v) => v)]);

    // -- 1. camera: metering and the lens --------------------------------
    let aeEv = 0;
    const scene = stage('camera', () => {
      const img = cloneImg(input);
      if (params.camera.autoExposure) {
        aeEv = autoExposureEv(img);
        scaleImage(img, Math.pow(2, aeEv));
      }
      return [img, toImageData(img, (v) => v)];
    });

    const pixelSizeUm = (params.camera.filmFormatMm * 1000) / Math.max(scene.width, scene.height);

    // -- 2. film exposure: spectra hit three sensitised layers ------------
    const tcLut = this.tcLut(film);
    const toXyz = sceneToFilmXyzMatrix(common, film.info.referenceIlluminant);
    const logRawFilm = stage('filmExposure', () => {
      const raw = rgbToFilmRaw(scene, tcLut, this.assets.spectraLutSize, toXyz);
      scaleImage(raw, Math.pow(2, params.camera.exposureEv));
      const hal = params.film.halation;
      boostHighlights(raw, hal.boostEv, hal.boostRange, hal.protectEv);
      if (params.camera.lensBlurUm > 0) {
        const s = params.camera.lensBlurUm / pixelSizeUm;
        gaussianBlur(raw, [s, s, s]);
      }
      applyHalation(raw, hal, pixelSizeUm);
      const preview = toImageData(raw, (v) => v * MIDGRAY);
      const logRaw = log10Image(raw);
      taps.log_e_film = logRaw.data;
      return [logRaw, preview];
    });

    // -- 3. development: curves, DIR couplers, grain ----------------------
    const rawCurves = flatten2(film.data.densityCurves);
    const normCurves = normalizeCurves(rawCurves);
    const logExposure = Float64Array.from(film.data.logExposure);
    const filmChannelDensity = flatten2(film.data.channelDensity);
    const filmDensityMax = maxPerChannel(normCurves);

    const negativeOp = this.buildScanOp(
      filmChannelDensity,
      film.data.baseDensity,
      common.illuminants[film.info.viewingIlluminant],
      [
        -params.film.grain.densityMin[0],
        -params.film.grain.densityMin[1],
        -params.film.grain.densityMin[2],
      ],
      maxPerChannel(rawCurves),
      params.lutResolution,
    );
    const negToSrgb = this.xyzToSrgbMatrix(film.info.viewingIlluminant);
    // Reference the inspect view measures against: what the negative reads
    // where the scene was midgray, and the film's own contrast.
    const negativeInversion =
      params.film.preview === 'inverted'
        ? {
            midgray: this.negativeMidgrayRgb(
              film,
              normCurves,
              logExposure,
              params,
              negativeOp,
              negToSrgb,
            ),
            gamma: curveGamma(normCurves, logExposure),
          }
        : undefined;

    const cmyFilm = stage('filmDevelop', () => {
      let density = exposureToDensity(
        logRawFilm,
        logExposure,
        normCurves,
        params.film.densityCurveGamma,
      );
      const dir = params.film.dirCouplers;
      if (dir.active) {
        const matrix = dirCouplersMatrix(dir);
        const positive = film.info.type === 'positive';
        const curves0 = curvesBeforeDirCouplers(normCurves, logExposure, matrix, positive);
        const diffusionPx = dir.diffusionSizeUm > 0 ? dir.diffusionSizeUm / pixelSizeUm : 0;
        const tailPx = dir.diffusionSizeUm > 0 ? dir.diffusionTailUm / pixelSizeUm : 0;
        const logRaw0 = inhibitedLogExposure(
          logRawFilm,
          density,
          matrix,
          filmDensityMax,
          diffusionPx,
          tailPx,
          dir.diffusionTailWeight,
          positive,
        );
        density = exposureToDensity(logRaw0, logExposure, curves0, params.film.densityCurveGamma);
      }
      applyGrain(density, pixelSizeUm, params.film.grain, filmDensityMax);
      taps.cmy_film = density.data;
      const preview = this.renderThroughLut(
        density,
        negativeOp,
        negToSrgb,
        negativeInversion ? { invert: negativeInversion } : null,
      );
      return [density, preview];
    });

    // -- 4. the enlarger: printing the negative onto paper ----------------
    const neutral = this.neutralFilters(params, film, paper);
    const enlargerSource = common.illuminants[params.enlarger.illuminant] ?? common.illuminants['TH-KG3'];
    const printIlluminant = filteredIlluminant(enlargerSource, this.tables.dichroics, [
      neutral[0],
      neutral[1] + params.enlarger.mFilterShift,
      neutral[2] + params.enlarger.yFilterShift,
    ]);
    const paperSens = sensitivityFromProfile(paper);
    const midgrayFactor = this.printMidgrayFactor(
      params,
      film,
      rawCurves,
      logExposure,
      filmChannelDensity,
      tcLut,
      toXyz,
      printIlluminant,
      paperSens,
    );

    const enlargerDens = new Float64Array(N_BANDS);
    const enlargerFn = (c: number, m: number, y: number, out: Float64Array) => {
      const dens = enlargerDens;
      this.spectralDensity(filmChannelDensity, film.data.baseDensity, c, m, y, dens);
      let r = 0;
      let g = 0;
      let b = 0;
      for (let k = 0; k < N_BANDS; k++) {
        const light = Math.pow(10, -dens[k]) * printIlluminant[k];
        r += light * paperSens[k * 3];
        g += light * paperSens[k * 3 + 1];
        b += light * paperSens[k * 3 + 2];
      }
      out[0] = Math.log10(Math.max(r * midgrayFactor, 0) + 1e-10);
      out[1] = Math.log10(Math.max(g * midgrayFactor, 0) + 1e-10);
      out[2] = Math.log10(Math.max(b * midgrayFactor, 0) + 1e-10);
    };
    const cmyFilmMin: [number, number, number] = [
      -params.film.grain.densityMin[0],
      -params.film.grain.densityMin[1],
      -params.film.grain.densityMin[2],
    ];
    const enlargerOp: SpectralOp = {
      fn: enlargerFn,
      lut:
        params.lutResolution > 0
          ? buildLut3D(enlargerFn, cmyFilmMin, maxPerChannel(rawCurves), params.lutResolution)
          : null,
    };

    const logRawPrint = stage('printExposure', () => {
      const logRaw = applySpectral(cmyFilm, enlargerOp);
      const d = logRaw.data;
      const scale = params.enlarger.printExposure;
      for (let i = 0; i < d.length; i++) d[i] = Math.pow(10, d[i]) * scale;
      const raw: Img = { width: logRaw.width, height: logRaw.height, data: d };
      const preview = toImageData(raw, (v) => v * MIDGRAY);
      const logRawPrintImg = log10Image(raw);
      taps.log_e_print = logRawPrintImg.data;
      return [logRawPrintImg, preview];
    });

    // -- 5. paper development --------------------------------------------
    const paperLogExposure = Float64Array.from(paper.data.logExposure);
    const paperCurves = printCurves(
      paperLogExposure,
      paper.data.densityCurvesModel,
      params.paper,
      paper.info.type,
    );
    const paperChannelDensity = flatten2(paper.data.channelDensity);
    const printScanOp = this.buildScanOp(
      paperChannelDensity,
      paper.data.baseDensity,
      common.illuminants[paper.info.viewingIlluminant],
      minPerChannel(paperCurves),
      maxPerChannel(paperCurves),
      params.lutResolution,
    );
    const printToSrgb = this.xyzToSrgbMatrix(paper.info.viewingIlluminant);

    const cmyPrint = stage('printDevelop', () => {
      const density = exposureToDensity(logRawPrint, paperLogExposure, paperCurves, [1, 1, 1]);
      taps.cmy_print = density.data;
      const preview = this.renderThroughLut(density, printScanOp, printToSrgb, null);
      return [density, preview];
    });

    // -- 6. viewing / scanning the print ---------------------------------
    const illumXyz = this.illuminantXyz(paper.info.viewingIlluminant);
    let finalLinear: Float32Array | undefined;
    stage('scan', () => {
      const preview = this.renderThroughLut(cmyPrint, printScanOp, printToSrgb, {
        glare: params.scanner.glare,
        illumXyz,
        lensBlur: params.scanner.lensBlur,
        unsharpSigma: params.scanner.unsharpSigma,
        unsharpAmount: params.scanner.unsharpAmount,
        gamutCompress: params.scanner.gamutCompress,
      });
      finalLinear = this.lastLinear;
      return [null, preview];
    });

    return {
      stages,
      width: input.width,
      height: input.height,
      pixelSizeUm,
      autoExposureEv: aeEv,
      neutral,
      totalMs: performance.now() - t_all,
      finalLinear,
      taps,
    };
  }

  // ------------------------------------------------------------- internals

  private neutralFilters(
    params: Params,
    film: Profile,
    paper: Profile,
  ): [number, number, number] {
    if (!params.enlarger.autoNeutralFilters) {
      return [params.enlarger.cFilter, params.enlarger.mFilter, params.enlarger.yFilter];
    }
    const found =
      this.assets.neutralFilters?.[paper.info.stock]?.[params.enlarger.illuminant]?.[
        film.info.stock
      ];
    if (found) return [found[0], found[1], found[2]];
    return [params.enlarger.cFilter, params.enlarger.mFilter, params.enlarger.yFilter];
  }

  /**
   * Normalise print exposure so a scene midgray lands on paper midgray.
   *
   * Mirrors `_compute_exposure_factor_midgray` with spektrafilm's defaults
   * (compensation and normalisation both on): the reference is a midgray
   * patch carried through the camera's exposure compensation.
   */
  private printMidgrayFactor(
    params: Params,
    film: Profile,
    rawCurves: Float64Array,
    logExposure: Float64Array,
    filmChannelDensity: Float64Array,
    tcLut: Float32Array,
    toXyz: Mat3,
    printIlluminant: Float64Array,
    paperSens: Float64Array,
  ): number {
    const value = MIDGRAY * Math.pow(2, params.camera.exposureEv);
    const patch: Img = { width: 1, height: 1, data: Float32Array.of(value, value, value) };
    const raw = rgbToFilmRaw(patch, tcLut, this.assets.spectraLutSize, toXyz);
    const logRaw = log10Image(raw);
    const density = exposureToDensity(
      logRaw,
      logExposure,
      rawCurves,
      params.film.densityCurveGamma,
    );
    const dens = new Float64Array(N_BANDS);
    this.spectralDensity(
      filmChannelDensity,
      film.data.baseDensity,
      density.data[0],
      density.data[1],
      density.data[2],
      dens,
    );
    let logSum = 0;
    for (let c = 0; c < 3; c++) {
      let acc = 0;
      for (let b = 0; b < N_BANDS; b++) {
        acc += Math.pow(10, -dens[b]) * printIlluminant[b] * paperSens[b * 3 + c];
      }
      logSum += Math.log(Math.max(acc, 1e-10));
    }
    return 1 / Math.exp(logSum / 3);
  }

  /** The negative's linear RGB where the scene was midgray. */
  private negativeMidgrayRgb(
    film: Profile,
    normCurves: Float64Array,
    logExposure: Float64Array,
    params: Params,
    op: SpectralOp,
    toSrgb: Mat3,
  ): [number, number, number] {
    const value = MIDGRAY * Math.pow(2, params.camera.exposureEv);
    const patch: Img = { width: 1, height: 1, data: Float32Array.of(value, value, value) };
    const raw = rgbToFilmRaw(
      patch,
      this.tcLut(film),
      this.assets.spectraLutSize,
      this.toXyzFor(film),
    );
    const density = exposureToDensity(
      log10Image(raw),
      logExposure,
      normCurves,
      params.film.densityCurveGamma,
    );
    const logXyz = applySpectral(density, op);
    const X = Math.pow(10, logXyz.data[0]);
    const Y = Math.pow(10, logXyz.data[1]);
    const Z = Math.pow(10, logXyz.data[2]);
    return [
      toSrgb[0] * X + toSrgb[1] * Y + toSrgb[2] * Z,
      toSrgb[3] * X + toSrgb[4] * Y + toSrgb[5] * Z,
      toSrgb[6] * X + toSrgb[7] * Y + toSrgb[8] * Z,
    ];
  }

  private toXyzFor(film: Profile): Mat3 {
    return sceneToFilmXyzMatrix(this.assets.common, film.info.referenceIlluminant);
  }

  /** cmy densities -> log10 XYZ under a viewing illuminant, as a 3D LUT. */
  private buildScanOp(
    channelDensity: Float64Array,
    baseDensity: number[],
    illuminant: number[],
    min: [number, number, number],
    max: [number, number, number],
    size: number,
  ): SpectralOp {
    const { cmfs } = this.tables;
    let norm = 0;
    for (let b = 0; b < N_BANDS; b++) norm += illuminant[b] * cmfs[b * 3 + 1];
    const dens = new Float64Array(N_BANDS);
    const fn = (c: number, m: number, y: number, out: Float64Array) => {
      this.spectralDensity(channelDensity, baseDensity, c, m, y, dens);
      let X = 0;
      let Y = 0;
      let Z = 0;
      for (let b = 0; b < N_BANDS; b++) {
        const light = Math.pow(10, -dens[b]) * illuminant[b];
        X += light * cmfs[b * 3];
        Y += light * cmfs[b * 3 + 1];
        Z += light * cmfs[b * 3 + 2];
      }
      out[0] = Math.log10(Math.max(X / norm, 0) + 1e-10);
      out[1] = Math.log10(Math.max(Y / norm, 0) + 1e-10);
      out[2] = Math.log10(Math.max(Z / norm, 0) + 1e-10);
    };
    return { fn, lut: size > 0 ? buildLut3D(fn, min, max, size) : null };
  }

  private illuminantXyz(name: string): [number, number, number] {
    const illuminant = this.assets.common.illuminants[name];
    const { cmfs } = this.tables;
    let norm = 0;
    const xyz: [number, number, number] = [0, 0, 0];
    for (let b = 0; b < N_BANDS; b++) norm += illuminant[b] * cmfs[b * 3 + 1];
    for (let b = 0; b < N_BANDS; b++) {
      for (let c = 0; c < 3; c++) xyz[c] += (illuminant[b] * cmfs[b * 3 + c]) / norm;
    }
    return xyz;
  }

  private xyzToSrgbMatrix(viewingIlluminant: string): Mat3 {
    const xy =
      this.assets.common.illuminantXy[viewingIlluminant] ?? this.assets.common.illuminantXy.D50;
    return matMul(XYZ_TO_SRGB, adaptationMatrix(xy, [0.3127, 0.329], CAT02));
  }

  private renderThroughLut(
    density: Img,
    op: SpectralOp,
    toSrgb: Mat3,
    finish: {
      invert?: NegativeInversion;
      glare?: GlareParams;
      illumXyz?: [number, number, number];
      lensBlur?: number;
      unsharpSigma?: number;
      unsharpAmount?: number;
      gamutCompress?: boolean;
    } | null,
  ): ImageData {
    const logXyz = applySpectral(density, op);
    const d = logXyz.data;
    for (let i = 0; i < d.length; i++) d[i] = Math.pow(10, d[i]);
    if (finish?.glare && finish.illumXyz) addGlare(logXyz, finish.illumXyz, finish.glare);
    for (let i = 0; i < d.length; i += 3) {
      const X = d[i];
      const Y = d[i + 1];
      const Z = d[i + 2];
      d[i] = toSrgb[0] * X + toSrgb[1] * Y + toSrgb[2] * Z;
      d[i + 1] = toSrgb[3] * X + toSrgb[4] * Y + toSrgb[5] * Z;
      d[i + 2] = toSrgb[6] * X + toSrgb[7] * Y + toSrgb[8] * Z;
    }
    if (finish?.invert) invertNegative(logXyz, finish.invert);
    if (finish) {
      if (finish.gamutCompress) compressRgbOklch(logXyz);
      const lensBlur = finish.lensBlur ?? 0;
      if (lensBlur > 0) gaussianBlur(logXyz, [lensBlur, lensBlur, lensBlur]);
      unsharpMask(logXyz, finish.unsharpSigma ?? 0, finish.unsharpAmount ?? 0);
    }
    this.lastLinear = logXyz.data;
    return toImageData(logXyz, (v) => v);
  }
}
