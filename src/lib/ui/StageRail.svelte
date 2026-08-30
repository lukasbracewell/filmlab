<script lang="ts">
  import { STAGE_META } from '../engine/defaults';
  import type { Lab } from '../state.svelte';

  interface Props {
    lab: Lab;
  }
  let { lab }: Props = $props();

  /** Draw each stage's preview into a small canvas for the rail. */
  function thumb(node: HTMLCanvasElement, bitmap: ImageBitmap | undefined) {
    const paint = (image: ImageBitmap | undefined) => {
      const ctx = node.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, node.width, node.height);
      if (!image) return;
      const scale = Math.max(node.width / image.width, node.height / image.height);
      const w = image.width * scale;
      const h = image.height * scale;
      ctx.drawImage(image, (node.width - w) / 2, (node.height - h) / 2, w, h);
    };
    paint(bitmap);
    return { update: paint };
  }
</script>

<nav>
  <h2>Pipeline</h2>
  <ol>
    {#each STAGE_META as meta, i (meta.id)}
      {@const stage = lab.stage(meta.id)}
      <li>
        <button
          class:active={lab.activeStage === meta.id}
          onclick={() => (lab.activeStage = meta.id)}
        >
          <canvas width="64" height="44" use:thumb={stage?.bitmap}></canvas>
          <span class="text">
            <span class="head">
              <span class="idx mono">{String(i + 1).padStart(2, '0')}</span>
              {#if stage}<span class="ms mono">{stage.ms.toFixed(0)} ms</span>{/if}
            </span>
            <span class="title">{meta.title}</span>
            <span class="sub">{meta.subtitle}</span>
          </span>
        </button>
        {#if i < STAGE_META.length - 1}<span class="link"></span>{/if}
      </li>
    {/each}
  </ol>
</nav>

<style>
  nav {
    display: flex;
    flex-direction: column;
    min-height: 0;
    background: var(--panel);
    border-right: 1px solid var(--line);
  }
  h2 {
    margin: 0;
    padding: 14px 14px 8px;
    font-size: 11px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--dimmer);
    font-weight: 600;
  }
  ol {
    list-style: none;
    margin: 0;
    padding: 0 8px 16px;
    overflow-y: auto;
    min-height: 0;
  }
  li {
    position: relative;
  }
  button {
    display: flex;
    gap: 10px;
    align-items: center;
    width: 100%;
    padding: 6px;
    border-radius: 8px;
    border: 1px solid transparent;
    text-align: left;
  }
  button:hover {
    background: var(--panel-2);
  }
  button.active {
    background: var(--accent-soft);
    border-color: #e8a33d55;
  }
  canvas {
    width: 64px;
    height: 44px;
    border-radius: 4px;
    background: #0a0b0e;
    flex: none;
    image-rendering: auto;
  }
  .text {
    display: grid;
    gap: 1px;
    min-width: 0;
  }
  .head {
    display: flex;
    justify-content: space-between;
    gap: 8px;
  }
  .idx,
  .ms {
    font-size: 10px;
    color: var(--dimmer);
  }
  .title {
    font-size: 12.5px;
    color: var(--text);
  }
  .sub {
    font-size: 11px;
    color: var(--dim);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  button.active .idx {
    color: var(--accent);
  }
  .link {
    display: block;
    margin-left: 44px;
    width: 1px;
    height: 6px;
    background: var(--line);
  }
</style>
