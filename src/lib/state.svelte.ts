/** App state: the parameter tree, the worker, and the rendered stages. */

import { defaultParams } from './engine/defaults';
import { applyFilmSpecifics } from './engine/specifics';
import type {
  CommonSpectra,
  Params,
  Profile,
  ProfileIndexEntry,
  StageId,
} from './engine/types';
import type { FromWorker, StagePreview, ToWorker } from './worker/protocol';
import PipelineWorker from './worker/pipeline.worker?worker';

export interface SampleEntry {
  id: string;
  title: string;
  credit: string;
  file: string;
}

export class Lab {
  params = $state<Params>(defaultParams());
  profiles = $state<ProfileIndexEntry[]>([]);
  illuminants = $state<string[]>([]);
  samples = $state<SampleEntry[]>([]);
  /** The two profiles currently loaded, so the panels can plot their data. */
  filmProfile = $state<Profile | null>(null);
  paperProfile = $state<Profile | null>(null);
  common = $state<CommonSpectra | null>(null);

  stages = $state<StagePreview[]>([]);
  activeStage = $state<StageId>('scan');

  status = $state<'booting' | 'ready' | 'rendering'>('booting');
  progress = $state('starting up');
  error = $state<string | null>(null);

  sourceName = $state('');
  sourceWidth = $state(0);
  sourceHeight = $state(0);
  pixelSizeUm = $state(0);
  autoExposureEv = $state(0);
  neutral = $state<[number, number, number]>([0, 0, 0]);
  totalMs = $state(0);

  #worker: Worker;
  #bitmap: ImageBitmap | null = null;
  #token = 0;
  #loadedAt = -1;
  #timer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.#worker = new PipelineWorker();
    this.#worker.onmessage = (event: MessageEvent<FromWorker>) => this.#receive(event.data);
    this.#send({ type: 'init' });
    void this.#loadSampleIndex();
  }

  get filmStocks(): ProfileIndexEntry[] {
    return this.profiles.filter((p) => p.stage === 'filming');
  }

  get paperStocks(): ProfileIndexEntry[] {
    return this.profiles.filter((p) => p.stage === 'printing');
  }

  stage(id: StageId): StagePreview | undefined {
    return this.stages.find((s) => s.id === id);
  }

  /** Swap the film stock, re-seeding the render priors upstream ties to it. */
  async setFilm(stock: string) {
    this.params.film.stock = stock;
    const profile = await this.#fetchProfile(stock);
    this.filmProfile = profile;
    applyFilmSpecifics(this.params, profile);
    if (
      profile.info.targetPrint &&
      this.paperStocks.some((p) => p.stock === profile.info.targetPrint)
    ) {
      await this.setPaper(profile.info.targetPrint);
    }
    this.render();
  }

  async setPaper(stock: string) {
    this.params.enlarger.paperStock = stock;
    this.paperProfile = await this.#fetchProfile(stock);
    this.render();
  }

  async openFile(file: File) {
    const bitmap = await createImageBitmap(file);
    this.#setSource(bitmap, file.name);
  }

  async openSample(sample: SampleEntry) {
    const response = await fetch(`${import.meta.env.BASE_URL}samples/${sample.file}`);
    const bitmap = await createImageBitmap(await response.blob());
    this.#setSource(bitmap, sample.title);
  }

  /** Coalesce the slider storm into one render per animation-frame-ish tick. */
  render(delay = 90) {
    if (this.#timer) clearTimeout(this.#timer);
    this.#timer = setTimeout(() => {
      this.#timer = null;
      this.#dispatchRun();
    }, delay);
  }

  // ------------------------------------------------------------- internals

  #send(message: ToWorker, transfer: Transferable[] = []) {
    this.#worker.postMessage(message, transfer);
  }

  #setSource(bitmap: ImageBitmap, name: string) {
    this.#bitmap?.close();
    this.#bitmap = bitmap;
    this.sourceName = name;
    this.#loadedAt = -1;
    this.render(0);
  }

  #dispatchRun() {
    if (this.status === 'booting' || !this.#bitmap) return;
    this.status = 'rendering';
    const token = ++this.#token;
    if (this.#loadedAt !== this.params.workingSize) {
      this.#loadedAt = this.params.workingSize;
      // ImageBitmaps are consumed on transfer, so hand over a clone.
      void createImageBitmap(this.#bitmap).then((copy) => {
        this.#send({ type: 'load', bitmap: copy, maxSize: this.params.workingSize, token }, [copy]);
        this.#send({ type: 'run', params: $state.snapshot(this.params), token });
      });
      return;
    }
    this.#send({ type: 'run', params: $state.snapshot(this.params), token });
  }

  async #loadSampleIndex() {
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}samples/index.json`);
      this.samples = await response.json();
    } catch {
      this.samples = [];
    }
  }

  #profileCache = new Map<string, Promise<Profile>>();

  #fetchProfile(stock: string): Promise<Profile> {
    let request = this.#profileCache.get(stock);
    if (!request) {
      request = fetch(`${import.meta.env.BASE_URL}data/profiles/${stock}.json`).then((r) =>
        r.json(),
      );
      this.#profileCache.set(stock, request);
    }
    return request;
  }

  #receive(message: FromWorker) {
    switch (message.type) {
      case 'progress':
        this.progress = message.label;
        break;
      case 'ready': {
        this.profiles = message.profiles;
        this.illuminants = message.illuminants;
        this.status = 'ready';
        void this.#bootstrap();
        break;
      }
      case 'loaded':
        this.sourceWidth = message.width;
        this.sourceHeight = message.height;
        break;
      case 'result': {
        if (message.token !== this.#token) {
          for (const stage of message.stages) stage.bitmap.close();
          break;
        }
        for (const stage of this.stages) stage.bitmap.close();
        this.stages = message.stages;
        this.pixelSizeUm = message.pixelSizeUm;
        this.autoExposureEv = message.autoExposureEv;
        this.neutral = message.neutral;
        this.totalMs = message.totalMs;
        this.status = 'ready';
        break;
      }
      case 'error':
        this.error = message.message;
        this.status = 'ready';
        break;
    }
  }

  async #bootstrap() {
    void fetch(`${import.meta.env.BASE_URL}data/common.json`)
      .then((r) => r.json())
      .then((common) => (this.common = common));
    const profile = await this.#fetchProfile(this.params.film.stock);
    this.filmProfile = profile;
    this.paperProfile = await this.#fetchProfile(this.params.enlarger.paperStock);
    applyFilmSpecifics(this.params, profile);
    const sample = this.samples.find((s) => s.id === 'photo') ?? this.samples[0];
    if (sample) await this.openSample(sample);
  }
}

export const lab = new Lab();
