/** Fetching and decoding the baked spektrafilm data. */

import type {
  Assets,
} from './pipeline';
import { decodeFloat16 } from './float16';
import type {
  CommonSpectra,
  NeutralFilters,
  Profile,
  ProfileIndexEntry,
} from './types';

// Resolved against the app's base URL: relative paths in a worker would
// otherwise resolve against the worker script's own location.
const BASE = `${import.meta.env.BASE_URL}data`;

async function json<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}/${path}`);
  if (!res.ok) throw new Error(`failed to load ${path}: ${res.status}`);
  return (await res.json()) as T;
}

export async function loadProfileIndex(): Promise<ProfileIndexEntry[]> {
  return json<ProfileIndexEntry[]>('profiles/index.json');
}

export async function loadAssets(
  onProgress?: (label: string) => void,
): Promise<{ assets: Assets; index: ProfileIndexEntry[] }> {
  onProgress?.('profile index');
  const index = await loadProfileIndex();

  onProgress?.('spectral data');
  const [common, neutralFilters] = await Promise.all([
    json<CommonSpectra>('common.json'),
    json<NeutralFilters>('neutral-filters.json'),
  ]);

  onProgress?.('film + paper profiles');
  const loaded = await Promise.all(
    index.map((entry) => json<Profile>(`profiles/${entry.stock}.json`)),
  );
  const profiles: Record<string, Profile> = {};
  for (const profile of loaded) profiles[profile.info.stock] = profile;

  onProgress?.('irradiance spectra LUT (5.7 MB)');
  const res = await fetch(`${BASE}/spectra-lut.f16`);
  if (!res.ok) throw new Error(`failed to load spectra LUT: ${res.status}`);
  const buffer = await res.arrayBuffer();
  const spectraLut = decodeFloat16(new Uint16Array(buffer));
  const nBands = 81;
  const spectraLutSize = Math.round(Math.sqrt(spectraLut.length / nBands));

  return {
    assets: { common, spectraLut, spectraLutSize, profiles, neutralFilters },
    index,
  };
}
