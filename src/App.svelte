<script lang="ts">
  import { rawExtensions } from './lib/raw';
  import { STAGE_META } from './lib/engine/defaults';
  import { lab } from './lib/state.svelte';
  import Controls from './lib/ui/Controls.svelte';
  import StageRail from './lib/ui/StageRail.svelte';
  import Viewer from './lib/ui/Viewer.svelte';
  import { bundledPresets } from './lib/presets';

  const mobile = new URLSearchParams(location.search).has('alt2');
  let full = $state(false);
  let before = $state(false);
  let menu = $state('');
  let filesInput: HTMLInputElement;
  let photosInput: HTMLInputElement;
  let presetInput: HTMLInputElement;
  let presets = $state<{name:string,params:typeof lab.params}[]>([...bundledPresets(), ...JSON.parse(localStorage.getItem('alt2-presets') || '[]')]);
  function download(blob:Blob,name:string){const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}
  function savePreset(){const name=prompt('Preset name');if(!name)return;const params=$state.snapshot(lab.params);presets=[{name,params},...presets.filter(p=>p.name!==name)];localStorage.setItem('alt2-presets',JSON.stringify(presets));download(new Blob([JSON.stringify({name,params},null,2)],{type:'application/json'}),name+'.json');}
  async function applyPreset(p:typeof lab.params){await lab.setFilm(p.film.stock);await lab.setPaper(p.enlarger.paperStock);lab.params=JSON.parse(JSON.stringify(p));lab.render(0);menu='';}
  async function importPreset(file:File){try{const p=JSON.parse(await file.text());if(!p.params?.film?.stock||!p.params?.enlarger?.paperStock)throw Error('Invalid preset');presets=[p,...presets.filter(x=>x.name!==p.name)];localStorage.setItem('alt2-presets',JSON.stringify(presets));await applyPreset(p.params);}catch(e){lab.error=String(e);}}
  let exporting=$state(false);
  let exportFile=$state<File|null>(null);
  async function sharePrint(){if(!exportFile)return;try{if(navigator.canShare?.({files:[exportFile]}))await navigator.share({files:[exportFile]});else download(exportFile,exportFile.name);}catch(e){if((e as Error).name!=='AbortError')lab.error=String(e);}}
  async function exportPrint(destination:'files'|'photos'){exporting=true;try{const blob=await lab.exportFull();const file=new File([blob],'RCS-ALT2-print.jpg',{type:'image/jpeg'});exportFile=file;if(navigator.canShare?.({files:[file]})){await navigator.share({files:[file],title:'RCS FILM LAB ALT2'});menu='';}else{download(blob,file.name);menu='';}}catch(e){if((e as Error).name!=='AbortError')lab.error=String(e);}finally{exporting=false;}}
  let showControls = $state(true);
  const meta = $derived(STAGE_META.find((s) => s.id === lab.activeStage)!);
  let previewPrinted = $state(mobile);
  const current = $derived(lab.stage(before ? 'input' : previewPrinted ? 'scan' : lab.activeStage));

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
    !mobile && !previewPrinted && comparing && previousId ? lab.stage(previousId) : undefined,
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
  class="app" class:mobile class:full={mobile && full} class:collapsed={mobile && !showControls}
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
      <strong>{mobile ? "RCS FILM LAB ALT2" : "filmlab"}</strong>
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
    {#if mobile}<div class="tools"><button onclick={()=>menu=menu==='presets'?'':'presets'}>Presets</button><button onclick={()=>menu=menu==="export"?"":"export"}>{exporting?"Rendering…":"Export"}</button><button onclick={()=>menu=menu==='import'?'':'import'}>Import</button></div>{/if}
  </header>
  {#if mobile}
    <input hidden type="file" bind:this={photosInput} accept="image/*" onchange={e=>{const f=e.currentTarget.files?.[0];if(f)lab.openFile(f);menu='';}}/>
    <input hidden type="file" bind:this={filesInput} onchange={e=>{const f=e.currentTarget.files?.[0];if(f)lab.openFile(f);menu='';}}/>
    <input hidden type="file" bind:this={presetInput} accept=".json" onchange={e=>{const f=e.currentTarget.files?.[0];if(f)void importPreset(f);}}/>
    {#if menu}<div class="toolmenu">
      {#if menu==='import'}<button onclick={()=>photosInput.click()}>Camera roll</button><button onclick={()=>filesInput.click()}>Files</button>
      {:else if menu==='export'}<button disabled={exporting} onclick={()=>exportPrint('files')}>Export to Files</button><button disabled={exporting} onclick={()=>exportPrint('photos')}>Export to Camera Roll</button>{#if exportFile}<button onclick={sharePrint}>Share / Save Image</button>{/if}
      {:else}<button onclick={savePreset}>Save preset</button><button onclick={()=>presetInput.click()}>Load preset from Files</button>{#each presets as p}<button onclick={()=>applyPreset(p.params)}>{p.name}</button>{/each}{/if}
      <button onclick={()=>menu=''}>Close</button>
    </div>{/if}
  {/if}

  {#if lab.error}
    <p class="error">{lab.error}</p>
  {/if}

  <main>
    <StageRail {lab} />

    <section class="centre">
      <Viewer
        bitmap={current?.bitmap}
        touchMode={mobile}
        onbefore={(v)=>before=v}
        compare={compareStage?.bitmap}
        compareLabel={compareTitle}
        label={before ? 'Original scene' : previewPrinted ? 'Printed result' : meta.title}
        busy={lab.status === 'rendering'}
      />
      <div class="hint">
        {#if mobile}<button onclick={()=>full=!full}>{full?"X":"Full screen"}</button>{/if}
        <button class:on={previewPrinted} aria-pressed={previewPrinted} onclick={() => (previewPrinted = !previewPrinted)}>
          {previewPrinted ? 'Return to stage preview' : 'Preview printed result'}
        </button>
        {#if !mobile}<button class:on={comparing && !previewPrinted} onclick={() => (comparing = !comparing)} disabled={!previousId || previewPrinted}>
          {comparing ? 'Comparing with previous stage' : 'Compare with previous stage'}
        </button>{/if}
        <span class="keys"
          >scroll to zoom · drag to pan · drop a photo to load it · <kbd>1</kbd>–<kbd>7</kbd>
          stages · <kbd>c</kbd> compare</span
        >
      </div>
    </section>

    {#if mobile}<button class="panel-toggle" onclick={() => showControls = !showControls}>{showControls ? "Hide adjustments" : "Show adjustments"}</button>{/if}
    <Controls {lab} {mobile} />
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

  .mobile {width:100%;max-width:430px;margin:auto;height:100dvh;max-height:932px;border:1px solid var(--line);grid-template-rows:auto minmax(0,1fr);}
  .mobile .top {height:48px;padding:0 12px;}
  .mobile .sub,.mobile .stats,.mobile .keys {display:none;}
  .mobile main {display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(160px, 1fr) 84px 40px minmax(140px, 38%);}
  .mobile .centre {grid-row:1;}
  .mobile main :global(nav) {grid-row:2;border-top:1px solid var(--line);border-right:0;}
  .mobile .panel-toggle {grid-row:3;background:var(--panel);color:var(--accent);border-top:1px solid var(--line);font-size:12px;}
  .mobile main :global(aside) {grid-row:4;border-left:0;}
  .mobile.collapsed main {grid-template-rows:minmax(0,1fr) 84px 40px;}
  .mobile.collapsed main :global(aside) {display:none;}
  .mobile .hint {gap:6px;padding:6px;justify-content:center;}
  .mobile .hint button {min-height:36px;flex:1;font-size:11px;}
  .mobile main :global(nav h2) {display:none;}
  .mobile main :global(nav ol) {display:flex;overflow-x:auto;overflow-y:hidden;padding:4px;gap:4px;min-height:0;}
  .mobile main :global(nav li) {flex:0 0 94px;}
  .mobile main :global(nav button) {display:flex;flex-direction:column;gap:2px;padding:3px;text-align:center;height:74px;}
  .mobile main :global(nav canvas) {width:48px;height:32px;}
  .mobile main :global(nav .sub),.mobile main :global(nav .ms),.mobile main :global(nav .link),.mobile main :global(nav .head) {display:none;}
  .mobile main :global(nav .title) {font-size:10px;line-height:12px;}
  .mobile main :global(aside header) {padding:8px 12px;}
  .mobile main :global(aside header p) {display:none;}
  .mobile main :global(aside .scroll) {padding:0 12px 24px;}
  .mobile main :global(input[type=range]) {height:32px;touch-action:pan-y;}
  .mobile main :global(select) {font-size:16px;max-width:100%;}
  .mobile main :global(.bar button) {min-height:32px;}
  @media(max-width:480px){.mobile{border:0;max-height:none;}}

.mobile .top{height:44px;gap:4px;padding:0 7px}.mobile .brand strong{font-size:11px}.tools{display:flex;gap:4px}.tools button,.toolmenu button{padding:7px;border:1px solid var(--line);border-radius:5px;font-size:11px}.toolmenu{position:absolute;top:45px;right:8px;z-index:30;background:var(--panel);padding:8px;display:grid;gap:5px;max-height:60vh;overflow:auto}.mobile{position:relative}.mobile main{grid-template-rows:minmax(140px,1fr) 48px 32px minmax(120px,38%)}.mobile.collapsed main{grid-template-rows:minmax(0,1fr) 48px 32px}.mobile main :global(nav li){flex:1 0 48px}.mobile main :global(nav button){height:40px;justify-content:center;padding:2px}.mobile main :global(nav canvas){display:none}.mobile main :global(nav .title){font-size:9px;line-height:10px}.mobile.full main{grid-template-rows:minmax(0,1fr)}.mobile.full main :global(nav),.mobile.full main :global(aside),.mobile.full .panel-toggle{display:none}.mobile.full .top{display:none}.mobile.full{grid-template-rows:minmax(0,1fr)}.mobile.full .hint button:not(:first-child){display:none}
</style>

