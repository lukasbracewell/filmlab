<script lang="ts">
  /** Zoomable, pannable canvas. Nearest-neighbour past 2x so grain and the
   * couplers' edge effects can be inspected pixel by pixel. */

  interface Props {
    bitmap: ImageBitmap | undefined;
    /** Second image for the split comparison, drawn on the left half. */
    compare?: ImageBitmap | undefined;
    compareLabel?: string;
    label?: string;
    busy?: boolean;
    touchMode?: boolean;
    onbefore?: (v:boolean)=>void;
  }
  let { bitmap, compare, compareLabel = '', label = '', busy = false, touchMode = false, onbefore }: Props = $props();

  let host = $state<HTMLDivElement>();
  let canvas = $state<HTMLCanvasElement>();
  let zoom = $state(1);
  let panX = $state(0);
  let panY = $state(0);
  let split = $state(0.5);
  let fitted = false;
  let box = $state({ width: 0, height: 0 });

  const zoomPct = $derived(Math.round(zoom * 100));

  function fit() {
    if (!bitmap || !box.width) return;
    const scale = Math.min(box.width / bitmap.width, box.height / bitmap.height) * 0.94;
    zoom = scale;
    panX = 0;
    panY = 0;
  }

  function actualSize() {
    zoom = 1;
    panX = 0;
    panY = 0;
  }

  function clampPan() {
    if (!bitmap) return;
    const w = (bitmap.width * zoom) / 2 + box.width / 2;
    const h = (bitmap.height * zoom) / 2 + box.height / 2;
    panX = Math.max(-w, Math.min(w, panX));
    panY = Math.max(-h, Math.min(h, panY));
  }

  function draw() {
    const ctx = canvas?.getContext('2d');
    if (!ctx || !canvas) return;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(box.width * dpr));
    const h = Math.max(1, Math.round(box.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (!bitmap) return;

    ctx.imageSmoothingEnabled = zoom < 2;
    ctx.imageSmoothingQuality = 'high';
    const dw = bitmap.width * zoom * dpr;
    const dh = bitmap.height * zoom * dpr;
    const dx = (w - dw) / 2 + panX * dpr;
    const dy = (h - dh) / 2 + panY * dpr;

    ctx.drawImage(bitmap, dx, dy, dw, dh);

    if (compare) {
      const cut = w * split;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, cut, h);
      ctx.clip();
      ctx.drawImage(compare, dx, dy, dw, dh);
      ctx.restore();
      ctx.fillStyle = 'rgba(232,163,61,0.9)';
      ctx.fillRect(cut - dpr, 0, 2 * dpr, h);
    }
  }

  function onWheel(event: WheelEvent) {
    if (!bitmap) return;
    event.preventDefault();
    const rect = host!.getBoundingClientRect();
    const cx = event.clientX - rect.left - rect.width / 2 - panX;
    const cy = event.clientY - rect.top - rect.height / 2 - panY;
    const factor = Math.exp(-event.deltaY * 0.0022);
    const next = Math.min(24, Math.max(0.05, zoom * factor));
    const ratio = next / zoom;
    panX -= cx * (ratio - 1);
    panY -= cy * (ratio - 1);
    zoom = next;
    clampPan();
  }

  let dragging = $state<null | { x: number; y: number; px: number; py: number; splitting: boolean }>(
    null,
  );

  const fingers = new Map<number,{x:number,y:number}>();
  let hold: ReturnType<typeof setTimeout>|undefined;
  let pinch = 0;
  let held = false;
  function endPointer(event:PointerEvent){fingers.delete(event.pointerId);clearTimeout(hold);pinch=0;dragging=null;if(held){onbefore?.(false);held=false;}}
  function onPointerDown(event: PointerEvent) {
    if(touchMode){fingers.set(event.pointerId,{x:event.clientX,y:event.clientY});clearTimeout(hold);if(fingers.size===1){hold=setTimeout(()=>{held=true;onbefore?.(true)},450);}else{const [a,b]=[...fingers.values()];pinch=Math.hypot(a.x-b.x,a.y-b.y);dragging=null;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);return;}}
    const rect = host!.getBoundingClientRect();
    const nearSplit =
      !!compare && Math.abs(event.clientX - rect.left - rect.width * split) < 12;
    dragging = {
      x: event.clientX,
      y: event.clientY,
      px: panX,
      py: panY,
      splitting: nearSplit,
    };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: PointerEvent) {
    if(touchMode && fingers.has(event.pointerId)){fingers.set(event.pointerId,{x:event.clientX,y:event.clientY});if(fingers.size===2){const [a,b]=[...fingers.values()];const d=Math.hypot(a.x-b.x,a.y-b.y);if(pinch>0)zoom=Math.min(24,Math.max(.05,zoom*d/pinch));pinch=d;return;}if(dragging&&Math.hypot(event.clientX-dragging.x,event.clientY-dragging.y)>8)clearTimeout(hold);if(held)return;}
    if (!dragging) return;
    if (dragging.splitting) {
      const rect = host!.getBoundingClientRect();
      split = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
      return;
    }
    panX = dragging.px + (event.clientX - dragging.x);
    panY = dragging.py + (event.clientY - dragging.y);
    clampPan();
  }

  $effect(() => {
    if (!host) return;
    const observer = new ResizeObserver(([entry]) => {
      box = { width: entry.contentRect.width, height: entry.contentRect.height };
    });
    observer.observe(host);
    return () => observer.disconnect();
  });

  $effect(() => {
    // Fit once, when the first frame and a measured box are both available.
    if (bitmap && box.width && !fitted) {
      fitted = true;
      fit();
    }
  });

  $effect(() => {
    void [bitmap, compare, zoom, panX, panY, split, box];
    draw();
  });
</script>

<div class="viewer">
  <div
    class="stage"
    bind:this={host}
    onwheel={onWheel}
    onpointerdown={onPointerDown}
    onpointermove={onPointerMove}
    onpointerup={endPointer}
    onpointercancel={endPointer}
    ondblclick={fit}
    oncontextmenu={e=>{if(touchMode)e.preventDefault();}}
    role="presentation"
    class:grabbing={dragging && !dragging.splitting}
  >
    <canvas bind:this={canvas} style="width:{box.width}px;height:{box.height}px"></canvas>
    {#if busy}<div class="busy"></div>{/if}
  </div>

  <div class="bar">
    <span class="tag">{label}</span>
    {#if compare}<span class="tag alt">◀ {compareLabel}</span>{/if}
    <span class="spacer"></span>
    <span class="mono pct">{zoomPct}%</span>
    <button onclick={fit}>Fit</button>
    <button onclick={actualSize}>1:1</button>
    <button onclick={() => ((zoom = Math.min(24, zoom * 2)), clampPan())}>+</button>
    <button onclick={() => ((zoom = Math.max(0.05, zoom / 2)), clampPan())}>−</button>
  </div>
</div>

<style>
  .viewer {
    display: grid;
    grid-template-rows: 1fr auto;
    min-height: 0;
    height: 100%;
    background: var(--bg);
  }
  .stage {
    position: relative;
    overflow: hidden;
    cursor: grab;
    background:
      repeating-conic-gradient(#131519 0 25%, #101216 0 50%) 0 0 / 22px 22px;
  }
  .stage.grabbing {
    cursor: grabbing;
  }
  canvas {
    display: block;
    touch-action: none;
  }
  .busy {
    position: absolute;
    inset: 0 auto auto 0;
    width: 100%;
    height: 2px;
    background: linear-gradient(90deg, transparent, var(--accent), transparent);
    animation: sweep 1s linear infinite;
  }
  @keyframes sweep {
    from {
      transform: translateX(-100%);
    }
    to {
      transform: translateX(100%);
    }
  }
  .bar {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 7px 12px;
    border-top: 1px solid var(--line);
    background: var(--panel);
  }
  .tag {
    color: var(--text);
    font-size: 12px;
  }
  .tag.alt {
    color: var(--accent);
  }
  .spacer {
    flex: 1;
  }
  .pct {
    color: var(--dim);
    font-size: 12px;
    min-width: 46px;
    text-align: right;
  }
  .bar button {
    padding: 3px 9px;
    border: 1px solid var(--line);
    border-radius: 5px;
    color: var(--dim);
    font-size: 12px;
  }
  .bar button:hover {
    color: var(--text);
    border-color: var(--dimmer);
  }
</style>
