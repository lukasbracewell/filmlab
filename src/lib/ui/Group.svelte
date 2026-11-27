<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    title: string;
    note?: string;
    open?: boolean;
    children: Snippet;
  }
  let { title, note, open = true, children }: Props = $props();
  // svelte-ignore state_referenced_locally -- `open` is only the initial state
  let expanded = $state(open && !new URLSearchParams(location.search).has('alt2'));
</script>

<section>
  <button class="head" type="button" onclick={() => (expanded = !expanded)}>
    <span class="chev" class:open={expanded}>›</span>
    <span class="title">{title}</span>
  </button>
  {#if expanded}
    {#if note}<p class="note">{note}</p>{/if}
    <div class="body">{@render children()}</div>
  {/if}
</section>

<style>
  section {
    border-top: 1px solid var(--line-soft);
    padding: 4px 0 10px;
  }
  section:first-child {
    border-top: none;
  }
  .head {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    padding: 8px 0;
  }
  .chev {
    color: var(--dimmer);
    transition: transform 0.12s;
    font-size: 15px;
    line-height: 1;
  }
  .chev.open {
    transform: rotate(90deg);
  }
  .title {
    font-size: 11px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--dim);
  }
  .head:hover .title {
    color: var(--text);
  }
  .note {
    margin: 0 0 8px;
    color: var(--dimmer);
    font-size: 11.5px;
    line-height: 1.5;
  }
  .body {
    display: grid;
  }
</style>
