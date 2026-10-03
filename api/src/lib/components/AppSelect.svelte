<script lang="ts">
  import * as Select from "$lib/components/ui/select/index.js";

  interface Props {
    label: string;
    items: { label: string; value: string }[];
    value?: string;
    class?: string;
    id?: string;
  }

  let { label, items, value = $bindable(""), class: className, id }: Props = $props();

  const triggerContent = $derived(items.find((itm) => itm.value === value)?.label ?? label);
</script>

<Select.Root type="single" bind:value>
  <Select.Trigger
    {id}
    class="rounded-none border-0 border-b border-[#A6A6A6] bg-transparent hover:bg-transparent dark:bg-transparent hover:dark:bg-transparent {className}">
    <p class="overflow-hidden text-ellipsis text-zinc-800 dark:text-zinc-200">{triggerContent}</p>
  </Select.Trigger>
  <Select.Content class="flex h-56 flex-1 flex-col rounded-sm border-0 bg-zinc-900 p-4 shadow-md">
    {#each items as item}
      <Select.Item
        class="flex h-fit w-full items-center gap-2 p-2 text-zinc-800 hover:bg-zinc-600 dark:text-zinc-200"
        value={item.value}
        label={item.label}>
        {item.label}
      </Select.Item>
    {/each}
  </Select.Content>
</Select.Root>
