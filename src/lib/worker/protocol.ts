/** Messages between the UI thread and the simulation worker. */

import type { Img, Params, ProfileIndexEntry, StageId } from '../engine/types';

export type ToWorker =
  | { type: 'init' }
  | { type: 'load'; bitmap: ImageBitmap; maxSize: number; token: number }
  | { type: 'loadRaw'; image: Img; maxSize: number; token: number }
  | { type: 'export'; params: Params; token: number }
  | { type: 'run'; params: Params; token: number };

export interface StagePreview {
  id: StageId;
  bitmap: ImageBitmap;
  ms: number;
}

export type FromWorker =
  | { type: 'exported'; blob: Blob }
  | { type: 'progress'; label: string }
  | { type: 'ready'; profiles: ProfileIndexEntry[]; illuminants: string[] }
  | { type: 'loaded'; token: number; width: number; height: number }
  | {
      type: 'result';
      token: number;
      stages: StagePreview[];
      pixelSizeUm: number;
      autoExposureEv: number;
      neutral: [number, number, number];
      totalMs: number;
    }
  | { type: 'error'; message: string };
