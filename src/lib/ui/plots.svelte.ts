/** Turn the loaded profile data into plot series. */

import { dirCouplersMatrix } from '../engine/couplers';
import { printCurves } from '../engine/morph';
import { erf4Window } from '../engine/spectral';
import type { CommonSpectra, DirCouplersParams, PaperParams, Profile } from '../engine/types';
import type { Series } from './series';

export const RGB_COLORS = ['#f2585b', '#5bce7a', '#5b9df2'];
export const CMY_COLORS = ['#4fd1c5', '#e06fb0', '#e5c452'];

function column(rows: number[][], channel: number): number[] {
  return rows.map((row) => row[channel]);
}

/** log10 spectral sensitivity of the three sensitised layers. */
export function sensitivitySeries(profile: Profile, wavelengths: number[]): Series[] {
  return [0, 1, 2].map((c) => ({
    x: wavelengths,
    y: column(profile.data.logSensitivity, c).map((v) => (v < -6 ? NaN : v)),
    color: RGB_COLORS[c],
  }));
}

/** The erf4 bandpass the profile applies to its own sensitivities. */
export function windowSeries(profile: Profile, wavelengths: number[]): Series[] {
  const window = erf4Window(wavelengths, profile.data.hanatosWindowParams);
  return [{ x: wavelengths, y: Array.from(window), color: '#8b93a3', dash: true }];
}

/** Spectral density of one unit of each imaging dye, plus the support. */
export function dyeSeries(profile: Profile, wavelengths: number[]): Series[] {
  // Bands outside the measured window are baked as an opaque base density;
  // show them as gaps rather than as a reading of zero.
  const measured = profile.data.baseDensity.map((v) => v <= 10);
  const dyes: Series[] = [0, 1, 2].map((c) => ({
    x: wavelengths,
    y: column(profile.data.channelDensity, c).map((v, b) => (measured[b] ? v : NaN)),
    color: CMY_COLORS[c],
  }));
  dyes.push({
    x: wavelengths,
    y: profile.data.baseDensity.map((v, b) => (measured[b] ? v : NaN)),
    color: '#e8a33d',
    dash: true,
  });
  return dyes;
}

/** Measured D-logE curves. */
export function characteristicSeries(profile: Profile): Series[] {
  const x = profile.data.logExposure;
  return [0, 1, 2].map((c) => ({
    x,
    y: column(profile.data.densityCurves, c),
    color: CMY_COLORS[c],
  }));
}

/** The paper's curves as the morph currently shapes them, over the fitted base. */
export function paperCurveSeries(profile: Profile, morph: PaperParams): Series[] {
  const logExposure = Float64Array.from(profile.data.logExposure);
  const base = printCurves(
    logExposure,
    profile.data.densityCurvesModel,
    { ...morph, active: false },
    profile.info.type,
  );
  const shaped = printCurves(logExposure, profile.data.densityCurvesModel, morph, profile.info.type);
  const x = profile.data.logExposure;
  const series: Series[] = [];
  for (let c = 0; c < 3; c++) {
    series.push({ x, y: Array.from({ length: x.length }, (_, k) => base[k * 3 + c]), color: '#3a414e' });
  }
  for (let c = 0; c < 3; c++) {
    series.push({
      x,
      y: Array.from({ length: x.length }, (_, k) => shaped[k * 3 + c]),
      color: CMY_COLORS[c],
    });
  }
  return series;
}

/** The enlarger lamp before and after the dichroic filter pack. */
export function enlargerSeries(
  common: CommonSpectra,
  illuminant: string,
  cmy: [number, number, number],
): Series[] {
  const source = common.illuminants[illuminant] ?? common.illuminants['TH-KG3'];
  const transmit = cmy.map((v) => Math.pow(10, -v / 100));
  const filtered = source.map((value, b) => {
    let total = 1;
    for (let f = 0; f < 3; f++) {
      total *= 1 - (1 - common.dichroics[b][f]) * (1 - transmit[f]);
    }
    return value * total;
  });
  return [
    { x: common.wavelengths, y: source, color: '#4a515e', dash: true },
    { x: common.wavelengths, y: filtered, color: '#e8a33d', fill: true },
  ];
}

/** Donor row, receiver column — the numbers behind the interlayer effect. */
export function couplerMatrix(params: DirCouplersParams): number[][] {
  const flat = dirCouplersMatrix(params);
  return [0, 1, 2].map((row) => [0, 1, 2].map((col) => flat[row * 3 + col]));
}
