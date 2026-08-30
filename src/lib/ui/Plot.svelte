<script lang="ts">
  /** A small line plot for the measured data behind a stage: spectral
   * sensitivities, dye densities, characteristic curves. */

  import type { Series } from './series';

  interface Props {
    series: Series[];
    xLabel: string;
    yLabel: string;
    xTicks?: number[];
    yRange?: [number, number];
    xRange?: [number, number];
    height?: number;
    caption?: string;
  }

  let {
    series,
    xLabel,
    yLabel,
    xTicks,
    yRange,
    xRange,
    height = 108,
    caption,
  }: Props = $props();

  const W = 300;
  const PAD = { l: 30, r: 6, t: 8, b: 16 };

  const bounds = $derived.by(() => {
    // Gaps in the measured data arrive as NaN; they must not poison the range.
    const inRange = (x: number) =>
      !xRange || (x >= xRange[0] && x <= xRange[1]);
    const xs: number[] = [];
    const ys: number[] = [];
    for (const s of series) {
      for (let i = 0; i < s.x.length; i++) {
        if (!Number.isFinite(s.y[i]) || !inRange(s.x[i])) continue;
        xs.push(s.x[i]);
        ys.push(s.y[i]);
      }
    }
    const x0 = xRange?.[0] ?? (xs.length ? Math.min(...xs) : 0);
    const x1 = xRange?.[1] ?? (xs.length ? Math.max(...xs) : 1);
    let y0 = yRange?.[0] ?? (ys.length ? Math.min(...ys) : 0);
    let y1 = yRange?.[1] ?? (ys.length ? Math.max(...ys) : 1);
    if (y1 - y0 < 1e-9) y1 = y0 + 1;
    return { x0, x1, y0, y1 };
  });

  const sx = (v: number) =>
    PAD.l + ((v - bounds.x0) / (bounds.x1 - bounds.x0)) * (W - PAD.l - PAD.r);
  const sy = (v: number) =>
    height - PAD.b - ((v - bounds.y0) / (bounds.y1 - bounds.y0)) * (height - PAD.t - PAD.b);

  function path(s: Series): string {
    let d = '';
    let pen = 'M';
    for (let i = 0; i < s.x.length; i++) {
      const y = s.y[i];
      if (!Number.isFinite(y)) {
        pen = 'M';
        continue;
      }
      d += `${pen}${sx(s.x[i]).toFixed(2)} ${sy(y).toFixed(2)}`;
      pen = 'L';
    }
    return d;
  }

  function area(s: Series): string {
    const line = path(s);
    if (!line) return '';
    return `${line}L${sx(s.x[s.x.length - 1]).toFixed(2)} ${sy(bounds.y0).toFixed(2)}L${sx(
      s.x[0],
    ).toFixed(2)} ${sy(bounds.y0).toFixed(2)}Z`;
  }
</script>

<figure>
  <svg viewBox="0 0 {W} {height}" role="img" aria-label="{yLabel} against {xLabel}">
    <line class="axis" x1={PAD.l} y1={height - PAD.b} x2={W - PAD.r} y2={height - PAD.b} />
    <line class="axis" x1={PAD.l} y1={PAD.t} x2={PAD.l} y2={height - PAD.b} />
    {#each xTicks ?? [] as tick (tick)}
      <line class="grid" x1={sx(tick)} y1={PAD.t} x2={sx(tick)} y2={height - PAD.b} />
      <text class="tick" x={sx(tick)} y={height - 5} text-anchor="middle">{tick}</text>
    {/each}
    <text class="tick" x={PAD.l - 4} y={PAD.t + 6} text-anchor="end">
      {bounds.y1.toFixed(bounds.y1 >= 10 ? 0 : 1)}
    </text>
    <text class="tick" x={PAD.l - 4} y={height - PAD.b} text-anchor="end">
      {bounds.y0.toFixed(bounds.y0 >= 10 || bounds.y0 <= -10 ? 0 : 1)}
    </text>
    {#each series as s, i (i)}
      {#if s.fill}
        <path d={area(s)} fill={s.color} opacity="0.14" />
      {/if}
      <path
        d={path(s)}
        fill="none"
        stroke={s.color}
        stroke-width="1.4"
        stroke-dasharray={s.dash ? '3 2' : undefined}
      />
    {/each}
  </svg>
  <figcaption>
    <span class="axes">
      <span>{yLabel}</span>
      <span>{xLabel}</span>
    </span>
    {#if caption}<span class="note">{caption}</span>{/if}
  </figcaption>
</figure>

<style>
  figure {
    margin: 4px 0 10px;
  }
  svg {
    display: block;
    width: 100%;
    background: #0f1115;
    border: 1px solid var(--line-soft);
    border-radius: 6px;
  }
  .axis {
    stroke: var(--line);
    stroke-width: 1;
  }
  .grid {
    stroke: var(--line-soft);
    stroke-width: 1;
  }
  .tick {
    fill: var(--dimmer);
    font-size: 7px;
    font-family: ui-monospace, monospace;
  }
  figcaption {
    display: grid;
    gap: 4px;
    padding-top: 3px;
    color: var(--dimmer);
    font-size: 10.5px;
  }
  .axes {
    display: flex;
    justify-content: space-between;
  }
  .note {
    font-size: 11px;
    line-height: 1.5;
  }
</style>
