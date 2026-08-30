/** Small colour-science helpers: matrices, adaptation, transfer functions. */

export type Mat3 = Float64Array; // row-major 3x3

export function mat3(values: number[]): Mat3 {
  return Float64Array.from(values);
}

export function matMul(a: Mat3, b: Mat3): Mat3 {
  const out = new Float64Array(9);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      out[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
    }
  }
  return out;
}

export function matInv(m: Mat3): Mat3 {
  const [a, b, c, d, e, f, g, h, i] = m;
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  const s = 1 / det;
  return Float64Array.from([
    (e * i - f * h) * s, (c * h - b * i) * s, (b * f - c * e) * s,
    (f * g - d * i) * s, (a * i - c * g) * s, (c * d - a * f) * s,
    (d * h - e * g) * s, (b * g - a * h) * s, (a * e - b * d) * s,
  ]);
}

export function matApply(m: Mat3, v: [number, number, number]): [number, number, number] {
  return [
    m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
    m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
    m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
  ];
}

/** sRGB / Rec.709 primaries, D65 white. */
export const SRGB_TO_XYZ = mat3([
  0.4123907992659595, 0.35758433938387796, 0.18048078840183429,
  0.21263900587151036, 0.7151686787677559, 0.07219231536073371,
  0.019330818715591851, 0.11919477979462599, 0.9505321522496607,
]);
export const XYZ_TO_SRGB = matInv(SRGB_TO_XYZ);

export const D65_XY: [number, number] = [0.3127, 0.329];

/** CAT16 (Li et al. 2017) cone response matrix. */
export const CAT16 = mat3([
  0.401288, 0.650173, -0.051461,
  -0.250268, 1.204414, 0.045854,
  -0.002079, 0.048952, 0.953127,
]);

/** CAT02 — colour-science's default adaptation transform. */
export const CAT02 = mat3([
  0.7328, 0.4296, -0.1624,
  -0.7036, 1.6975, 0.0061,
  0.003, 0.0136, 0.9834,
]);

/** Normalized XYZ (Y = 1) for a chromaticity. */
export function xyToXYZ(xy: [number, number]): [number, number, number] {
  const [x, y] = xy;
  return [x / y, 1, (1 - x - y) / y];
}

/** Von Kries style chromatic adaptation matrix in the given cone space. */
export function adaptationMatrix(
  sourceXy: [number, number],
  targetXy: [number, number],
  cone: Mat3 = CAT16,
): Mat3 {
  const ws = matApply(cone, xyToXYZ(sourceXy));
  const wt = matApply(cone, xyToXYZ(targetXy));
  const diag = mat3([wt[0] / ws[0], 0, 0, 0, wt[1] / ws[1], 0, 0, 0, wt[2] / ws[2]]);
  return matMul(matInv(cone), matMul(diag, cone));
}

export function srgbDecode(v: number): number {
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

export function srgbEncode(v: number): number {
  if (v <= 0.0031308) return v * 12.92;
  return 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
}

const DECODE_LUT = Float32Array.from({ length: 256 }, (_, i) => srgbDecode(i / 255));

export function srgbDecodeByte(b: number): number {
  return DECODE_LUT[b];
}

/** 8-bit sRGB encode with a 1024-entry lookup — fast enough for per-pixel use. */
const ENCODE_LUT = new Uint8ClampedArray(4096);
for (let i = 0; i < 4096; i++) {
  ENCODE_LUT[i] = Math.round(srgbEncode(i / 4095) * 255);
}

export function srgbEncodeByte(v: number): number {
  if (!(v > 0)) return 0;
  if (v >= 1) return 255;
  return ENCODE_LUT[(v * 4095) | 0];
}
