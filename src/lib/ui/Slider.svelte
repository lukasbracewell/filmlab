<script lang="ts">
  interface Props {
    label: string;
    value: number;
    min: number;
    max: number;
    step?: number;
    unit?: string;
    digits?: number;
    /** Double-click the label to snap back here. */
    reset?: number;
    hint?: string;
    disabled?: boolean;
    onchange: (value: number) => void;
  }

  let {
    label,
    value,
    min,
    max,
    step = 0.01,
    unit = '',
    digits,
    reset,
    hint,
    disabled = false,
    onchange,
  }: Props = $props();

  const places = $derived(digits ?? (step >= 1 ? 0 : step >= 0.1 ? 1 : step >= 0.01 ? 2 : 3));
  const shown = $derived(value.toFixed(places));
  const pct = $derived(((value - min) / (max - min)) * 100);
</script>

<label class="row" class:disabled title={reset !== undefined ? `${hint ? hint + " · " : ""}Double-click to reset` : hint}>
  <span
    class="name"
    ondblclick={() => reset !== undefined && onchange(reset)}
    role="presentation">{label}</span
  >
  <span class="val mono" role="presentation" ondblclick={() => !disabled && reset !== undefined && onchange(reset)} title={reset !== undefined ? "Double-click to reset" : undefined}>{shown}{unit}</span>
  <input
    type="range"
    {min}
    {max}
    {step}
    {value}
    {disabled}
    style="--pct:{pct}%"
    oninput={(e) => onchange(Number(e.currentTarget.value))}
    ondblclick={() => !disabled && reset !== undefined && onchange(reset)}
  />
</label>

<style>
  .row {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 2px 8px;
    padding: 6px 0;
  }
  .disabled {
    opacity: 0.4;
    pointer-events: none;
  }
  .name {
    color: var(--dim);
    cursor: ew-resize;
    user-select: none;
  }
  .val {
    color: var(--text);
    font-size: 12px;
  }
  input {
    grid-column: 1 / -1;
    -webkit-appearance: none;
    appearance: none;
    width: 100%;
    height: 16px;
    background: transparent;
    cursor: pointer;
    margin: 0;
  }
  input::-webkit-slider-runnable-track {
    height: 3px;
    border-radius: 2px;
    background: linear-gradient(
      to right,
      var(--accent) 0 var(--pct),
      var(--line) var(--pct) 100%
    );
  }
  input::-webkit-slider-thumb {
    -webkit-appearance: none;
    width: 12px;
    height: 12px;
    margin-top: -4.5px;
    border-radius: 50%;
    background: var(--text);
    border: 2px solid var(--bg);
  }
  input::-moz-range-track {
    height: 3px;
    border-radius: 2px;
    background: var(--line);
  }
  input::-moz-range-progress {
    height: 3px;
    border-radius: 2px;
    background: var(--accent);
  }
  input::-moz-range-thumb {
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: var(--text);
    border: 2px solid var(--bg);
  }
</style>
