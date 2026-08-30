/** Decoding for the packed irradiance-spectrum LUT.
 *
 * Kept apart from `assets.ts` so the Node validation harness can use it
 * without pulling in Vite's `import.meta.env`.
 */

/** IEEE-754 binary16 -> float32, for the packed irradiance-spectrum LUT. */
export function decodeFloat16(input: Uint16Array): Float32Array {
  const out = new Float32Array(input.length);
  for (let i = 0; i < input.length; i++) {
    const h = input[i];
    const sign = (h & 0x8000) >> 15;
    const exponent = (h & 0x7c00) >> 10;
    const fraction = h & 0x03ff;
    let value: number;
    if (exponent === 0) {
      value = fraction * Math.pow(2, -24);
    } else if (exponent === 0x1f) {
      value = fraction ? NaN : Infinity;
    } else {
      value = (fraction + 1024) * Math.pow(2, exponent - 25);
    }
    out[i] = sign ? -value : value;
  }
  return out;
}
