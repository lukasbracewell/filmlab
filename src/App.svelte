<script lang="ts">
  import { rawExtensions } from './lib/raw';
  import { STAGE_META } from './lib/engine/defaults';
  import { lab } from './lib/state.svelte';
  import Controls from './lib/ui/Controls.svelte';
  import StageRail from './lib/ui/StageRail.svelte';
  import Viewer from './lib/ui/Viewer.svelte';

  const meta = $derived(STAGE_META.find((s) => s.id === lab.activeStage)!);
  let previewPrinted = $state(false);
  const current = $derived(lab.stage(previewPrinted ? 'scan' : lab.activeStage));

  let comparing = $state(false);
  /** Nested dragenter/dragleave pairs, so the overlay does not flicker. */
  let dragDepth = $state(0);

  function firstImage(transfer: DataTransfer | null): File | null {
    for (const file of transfer?.files ?? []) {
      if (file.type.startsWith('image/') || rawExtensions.test(file.name)) return file;
    }
    return null;
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    dragDepth = 0;
    const file = firstImage(event.dataTransfer);
    if (file) lab.openFile(file);
  }

  const previousId = $derived.by(() => {
    const index = STAGE_META.findIndex((s) => s.id === lab.activeStage);
    return index > 0 ? STAGE_META[index - 1].id : null;
  });
  const compareStage = $derived(
    !previewPrinted && comparing && previousId ? lab.stage(previousId) : undefined,
  );
  const compareTitle = $derived(
    previousId ? STAGE_META.find((s) => s.id === previousId)!.title : '',
  );

  function onKey(event: KeyboardEvent) {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) {
      return;
    }
    const index = STAGE_META.findIndex((s) => s.id === lab.activeStage);
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
      lab.activeStage = STAGE_META[Math.min(STAGE_META.length - 1, index + 1)].id;
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
      lab.activeStage = STAGE_META[Math.max(0, index - 1)].id;
    } else if (event.key >= '1' && event.key <= '7') {
      lab.activeStage = STAGE_META[Number(event.key) - 1].id;
    } else if (event.key === 'c') {
      comparing = !comparing;
    }
  }
</script>

<svelte:window onkeydown={onKey} />

<div
  class="app"
  ondragenter={(e) => {
    if (e.dataTransfer?.types.includes('Files')) dragDepth += 1;
  }}
  ondragover={(e) => e.preventDefault()}
  ondragleave={() => (dragDepth = Math.max(0, dragDepth - 1))}
  ondrop={onDrop}
  role="application"
  aria-label="filmlab"
>
  <header class="top">
    <div class="brand">
      <span class="dot"></span>
      <strong>filmlab</strong>
      <span class="sub">spectral film simulation, one stage at a time</span>
    </div>
    <div class="stats mono">
      {#if lab.status === 'booting'}
        <span class="loading">loading {lab.progress}…</span>
      {:else}
        <span>{lab.sourceWidth}×{lab.sourceHeight}</span>
        <span>{lab.pixelSizeUm.toFixed(1)} µm/px</span>
        <span>AE {lab.autoExposureEv >= 0 ? '+' : ''}{lab.autoExposureEv.toFixed(2)} EV</span>
        <span class:busy={lab.status === 'rendering'}>{lab.totalMs.toFixed(0)} ms</span>
      {/if}
    </div>
  </header>

  {#if lab.error}
    <p class="error">{lab.error}</p>
  {/if}

  <main>
    <StageRail {lab} />

    <section class="centre">
      <Viewer
        bitmap={current?.bitmap}
        compare={compareStage?.bitmap}
        compareLabel={compareTitle}
        label={previewPrinted ? 'Printed result' : meta.title}
        busy={lab.status === 'rendering'}
      />
      <div class="hint">
        <button class:on={previewPrinted} aria-pressed={previewPrinted} onclick={() => (previewPrinted = !previewPrinted)}>
          {previewPrinted ? 'Return to stage preview' : 'Preview printed result'}
        </button>
        <button class:on={comparing && !previewPrinted} onclick={() => (comparing = !comparing)} disabled={!previousId || previewPrinted}>
          {comparing ? 'Comparing with previous stage' : 'Compare with previous stage'}
        </button>
        <span class="keys"
          >scroll to zoom · drag to pan · drop a photo to load it · <kbd>1</kbd>–<kbd>7</kbd>
          stages · <kbd>c</kbd> compare</span
        >
      </div>
    </section>

    <Controls {lab} />
  </main>

  {#if dragDepth > 0}
    <div class="drop">
      <div class="drop-card">Drop a photo to run it through the film</div>
    </div>
  {/if}
</div>

<style>
  .app {
    display: grid;
    grid-template-rows: auto 1fr;
    height: 100%;
    min-height: 0;
  }
  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 0 14px;
    height: 44px;
    background: var(--panel);
    border-bottom: 1px solid var(--line);
  }
  .brand {
    display: flex;
    align-items: baseline;
    gap: 8px;
  }
  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--accent);
    box-shadow: 0 0 10px var(--accent);
    align-self: center;
  }
  .brand strong {
    letter-spacing: 0.02em;
  }
  .sub {
    color: var(--dimmer);
    font-size: 11.5px;
  }
  .stats {
    display: flex;
    gap: 14px;
    color: var(--dimmer);
    font-size: 11.5px;
  }
  .stats .busy {
    color: var(--accent);
  }
  .loading {
    color: var(--accent);
  }
  .error {
    margin: 0;
    padding: 8px 14px;
    background: #43181c;
    color: #ffb4b4;
    font-size: 12px;
  }
  main {
    display: grid;
    grid-template-columns: var(--rail) minmax(0, 1fr) var(--panelw);
    min-height: 0;
  }
  .centre {
    display: grid;
    grid-template-rows: minmax(0, 1fr) auto;
    min-width: 0;
    min-height: 0;
  }
  .hint {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 7px 12px;
    border-top: 1px solid var(--line);
    background: var(--panel);
  }
  .hint button {
    padding: 3px 10px;
    border: 1px solid var(--line);
    border-radius: 5px;
    color: var(--dim);
    font-size: 12px;
  }
  .hint button:hover:not(:disabled) {
    color: var(--text);
  }
  .hint button.on {
    color: var(--accent);
    border-color: #e8a33d66;
    background: var(--accent-soft);
  }
  .hint button:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .keys {
    color: var(--dimmer);
    font-size: 11.5px;
  }
  kbd {
    font-family: ui-monospace, monospace;
    font-size: 10.5px;
    padding: 1px 4px;
    border: 1px solid var(--line);
    border-radius: 3px;
  }

  .drop {
    position: fixed;
    inset: 0;
    display: grid;
    place-items: center;
    background: #0d0e11cc;
    backdrop-filter: blur(2px);
    pointer-events: none;
    z-index: 10;
  }
  .drop-card {
    padding: 22px 34px;
    border: 2px dashed var(--accent);
    border-radius: 12px;
    background: var(--panel);
    color: var(--text);
    font-size: 14px;
  }

  @media (max-width: 1180px) {
    main {
      grid-template-columns: 180px minmax(0, 1fr) 300px;
    }
  }
</style>
