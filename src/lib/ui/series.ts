/** One line on a {@link Plot}. */
export interface Series {
  /** Paired x/y samples; a non-finite y breaks the line, leaving a gap. */
  x: number[];
  y: number[];
  color: string;
  /** Fill under the curve — used for illuminant spectra. */
  fill?: boolean;
  dash?: boolean;
}
