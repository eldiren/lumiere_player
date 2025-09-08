<script lang="ts">
  import * as Select from "$lib/components/ui/select/index.js";
  import { createEventDispatcher } from "svelte";

  export let label;
  export let items;
  export let value = "";
  export { className as class };

  const dispatch = createEventDispatcher();

  let className = "";
  let triggerContent = "";

  $: triggerContent = items.find((itm) => itm.value === value)?.label ?? label;
</script>

<Select.Root
  portal={null}
  {items}
  onSelectedChange={(v) => {
    if (!v) return;
    value = v.value;
    dispatch("change", v.value);
  }}
>
  <Select.Trigger class="rounded-none border-0 border-b border-[#A6A6A6] {className}">
    <p class="overflow-hidden text-ellipsis text-zinc-800 dark:text-zinc-200">{triggerContent}</p>
  </Select.Trigger>
  <Select.Content
    class="flex h-56 flex-1 flex-col overflow-y-scroll rounded-sm border-0 bg-zinc-900 p-4 shadow-md"
  >
    {#each items as item}
      <Select.Item
        class="flex h-fit w-full items-center gap-2 p-2 text-zinc-800 hover:bg-zinc-600 dark:text-zinc-200"
        value={item.value}
        label={item.label}
      >
        {item.label}
      </Select.Item>
    {/each}
  </Select.Content>
</Select.Root>
