<script lang="ts">
  interface Option {
    value: string;
    label: string;
  }
  interface Props {
    label: string;
    value: string;
    options: Option[];
    hint?: string;
    onchange: (value: string) => void;
  }
  let { label, value, options, hint, onchange }: Props = $props();
</script>

<label class="row" title={hint}>
  <span class="name">{label}</span>
  <select {value} onchange={(e) => onchange(e.currentTarget.value)}>
    {#each options as option (option.value)}
      <option value={option.value}>{option.label}</option>
    {/each}
  </select>
</label>

<style>
  .row {
    display: grid;
    gap: 4px;
    padding: 6px 0;
  }
  .name {
    color: var(--dim);
  }
  select {
    width: 100%;
  }
</style>
