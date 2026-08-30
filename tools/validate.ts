/** Run the TypeScript engine on a fixed test chart under Node, so the result
 * can be diffed against upstream spektrafilm (tools/reference.py).
 *
 * Bundle + run:
 *   npx esbuild tools/validate.ts --bundle --platform=node --format=esm \
 *     --outfile=tmp/validate.mjs && node tmp/validate.mjs
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

class NodeImageData {
  width: number;
  height: number;
  data: Uint8ClampedArray;
  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.data = new Uint8ClampedArray(width * height * 4);
  }
}
(globalThis as any).ImageData ??= NodeImageData;

const { FilmLab } = await import('../src/lib/engine/pipeline');
const { defaultParams } = await import('../src/lib/engine/defaults');
const { applyFilmSpecifics } = await import('../src/lib/engine/specifics');
const { decodeFloat16 } = await import('../src/lib/engine/float16');
const { testChart, CHART_W, CHART_H } = await import('./chart');

const ROOT = resolve(import.meta.dirname, '..');
const D = (p: string) => resolve(ROOT, 'public/data', p);
const readJson = (p: string) => JSON.parse(readFileSync(D(p), 'utf8'));

const index = readJson('profiles/index.json') as { stock: string }[];
const profiles: Record<string, any> = {};
for (const entry of index) profiles[entry.stock] = readJson(`profiles/${entry.stock}.json`);

const lutBuffer = readFileSync(D('spectra-lut.f16'));
const spectraLut = decodeFloat16(
  new Uint16Array(lutBuffer.buffer, lutBuffer.byteOffset, lutBuffer.byteLength / 2),
);

const lab = new FilmLab({
  common: readJson('common.json'),
  spectraLut,
  spectraLutSize: Math.round(Math.sqrt(spectraLut.length / 81)),
  profiles,
  neutralFilters: readJson('neutral-filters.json'),
});

const params = defaultParams();
params.film.stock = process.argv[2] ?? params.film.stock;
params.enlarger.paperStock = process.argv[3] ?? params.enlarger.paperStock;
params.lutResolution = 0; // exact spectra, so LUT error stays out of the diff
params.camera.autoExposure = false;
params.film.halation.active = false;
params.film.dirCouplers.diffusionSizeUm = 0;
params.film.grain.active = false;
params.scanner.glare.active = false;
params.scanner.unsharpSigma = 0;
params.scanner.unsharpAmount = 0;
applyFilmSpecifics(params, profiles[params.film.stock]);

const result = lab.run({ width: CHART_W, height: CHART_H, data: testChart() }, params);
const linear = result.finalLinear!;
process.stdout.write(
  JSON.stringify({
    width: CHART_W,
    height: CHART_H,
    neutral: result.neutral,
    rgb: Array.from(linear, (v) => Math.round(v * 1e6) / 1e6),
    taps: Object.fromEntries(
      Object.entries(result.taps ?? {}).map(([k, v]) => [
        k,
        Array.from(v, (x) => Math.round(x * 1e6) / 1e6),
      ]),
    ),
  }),
);
