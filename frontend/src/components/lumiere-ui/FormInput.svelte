<script lang="ts">
  import { nanoid } from "nanoid";
  import type { FullAutoFill } from "svelte/elements";

  interface Props {
    name?: string;
    label?: string;
    error?: boolean;
    errorMsg?: string | string[];
    type?: string;
    rows?: number;
    options?: { label: string; value: string }[];
    value?: string;
    onchange?: (event: any) => void;
    onkeyup?: (event: any) => void;
    oninput?: () => void;
    onconfirm?: () => void;
    class?: string;
    autocomplete?: FullAutoFill;
    disabled?: boolean;
  }

  let {
    name = `fi-${nanoid(10)}`,
    label = "",
    error = false,
    errorMsg = "",
    type = "text",
    rows = 6,
    options = [],
    value = $bindable(""),
    disabled = false,
    autocomplete = "",
    onchange,
    onkeyup,
    oninput,
    onconfirm,
    class: className
  }: Props = $props();

  const typeAction = (node: HTMLInputElement) => {
    node.type = type;

    return {};
  };
</script>

<div class="{className} flex flex-col">
  {#if label}
    <label
      class="relative self-stretch text-base max-md:mt-4 max-md:max-w-full {disabled
        ? 'text-zinc-500'
        : 'text-black dark:text-zinc-400 '}"
      for={name}>{label}</label
    >
  {/if}
  {#if type === "textarea"}
    <textarea
      {rows}
      class="rounded border border-gray-400 px-1.5 py-3 text-zinc-800 focus:outline-none dark:text-zinc-200"
      style="box-shadow: inset 0 1px 1px rgba(0, 0, 0, .075); transition: border-color ease-in-out .15s, box-shadow ease-in-out .15s;"
      aria-invalid={error ? "true" : undefined}
      {name}
      {oninput}
      bind:value
    ></textarea>
  {:else if type === "dropdown"}
    <select
      class="h-10 border-2 border-[#A6A6A6] bg-white text-black"
      aria-invalid={error ? "true" : undefined}
      {name}
      bind:value
      {onchange}
    >
      {#each options as option}
        <option value={option.value}>{option.label}</option>
      {/each}
    </select>
  {:else}
    <input
      class="h-11 border-b border-gray-400 bg-transparent px-1.5 py-3 text-black focus:outline-none disabled:text-zinc-500 dark:text-gray-200"
      step=".001"
      aria-invalid={error ? "true" : undefined}
      bind:value
      use:typeAction
      {name}
      {autocomplete}
      {onkeyup}
      {oninput}
      {disabled}
      onkeypress={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          onconfirm && onconfirm();
        }
      }}
    />
  {/if}
  {#if error}
    <p class="text-red-500">{errorMsg}</p>
  {/if}
</div>
