<script lang="ts">
  interface Props {
    label: string;
    checked: boolean;
    hint?: string;
    onchange: (value: boolean) => void;
  }
  let { label, checked, hint, onchange }: Props = $props();
</script>

<button
  class="row"
  type="button"
  role="switch"
  aria-checked={checked}
  title={hint}
  onclick={() => onchange(!checked)}
>
  <span class="name">{label}</span>
  <span class="track" class:on={checked}><span class="knob"></span></span>
</button>

<style>
  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    padding: 7px 0;
    text-align: left;
  }
  .name {
    color: var(--dim);
  }
  .row:hover .name {
    color: var(--text);
  }
  .track {
    position: relative;
    width: 30px;
    height: 16px;
    border-radius: 8px;
    background: var(--line);
    transition: background 0.12s;
    flex: none;
  }
  .track.on {
    background: var(--accent);
  }
  .knob {
    position: absolute;
    top: 2px;
    left: 2px;
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: var(--bg);
    transition: transform 0.12s;
  }
  .track.on .knob {
    transform: translateX(14px);
  }
</style>
