/// <reference lib="webworker" />
/** Runs the simulation off the UI thread and ships back one bitmap per stage. */

import { loadAssets } from '../engine/assets';
import { FilmLab, type Assets } from '../engine/pipeline';
import { srgbDecodeByte } from '../engine/color';
import type { Img, ProfileIndexEntry } from '../engine/types';
import type { FromWorker, StagePreview, ToWorker } from './protocol';

let lab: FilmLab | null = null;
let assets: Assets | null = null;
let profiles: ProfileIndexEntry[] = [];
/** The source photo, already decoded to linear light at working resolution. */
let source: Img | null = null;

const post = (message: FromWorker, transfer: Transferable[] = []) =>
  (self as unknown as Worker).postMessage(message, transfer);

/** Draw the bitmap down to `maxSize` on its long edge and decode to linear. */
function toLinearImage(bitmap: ImageBitmap, maxSize: number): Img {
  const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0, width, height);
  const pixels = ctx.getImageData(0, 0, width, height).data;
  const data = new Float32Array(width * height * 3);
  for (let i = 0, j = 0; i < data.length; i += 3, j += 4) {
    data[i] = srgbDecodeByte(pixels[j]);
    data[i + 1] = srgbDecodeByte(pixels[j + 1]);
    data[i + 2] = srgbDecodeByte(pixels[j + 2]);
  }
  return { width, height, data };
}

self.onmessage = async (event: MessageEvent<ToWorker>) => {
  const message = event.data;
  try {
    if (message.type === 'init') {
      const loaded = await loadAssets((label) => post({ type: 'progress', label }));
      assets = loaded.assets;
      profiles = loaded.index;
      lab = new FilmLab(assets);
      post({
        type: 'ready',
        profiles,
        illuminants: Object.keys(assets.common.illuminants),
      });
      return;
    }

    if (message.type === 'load') {
      source = toLinearImage(message.bitmap, message.maxSize);
      message.bitmap.close();
      post({
        type: 'loaded',
        token: message.token,
        width: source.width,
        height: source.height,
      });
      return;
    }

    if (message.type === 'run') {
      if (!lab || !source) return;
      const result = lab.run(source, message.params);
      const stages: StagePreview[] = [];
      const transfer: Transferable[] = [];
      for (const stage of result.stages) {
        const bitmap = await createImageBitmap(stage.preview);
        stages.push({ id: stage.id, bitmap, ms: stage.ms });
        transfer.push(bitmap);
      }
      post(
        {
          type: 'result',
          token: message.token,
          stages,
          pixelSizeUm: result.pixelSizeUm,
          autoExposureEv: result.autoExposureEv,
          neutral: result.neutral,
          totalMs: result.totalMs,
        },
        transfer,
      );
    }
  } catch (error) {
    post({ type: 'error', message: error instanceof Error ? error.message : String(error) });
  }
};
