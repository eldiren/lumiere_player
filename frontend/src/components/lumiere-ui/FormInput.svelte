<script lang="ts">
  import { nanoid } from "nanoid";
  import { createEventDispatcher } from "svelte";

  const dispatch = createEventDispatcher();

  export let name = `fi-${nanoid(10)}`;
  export let label = "";
  export let error = false;
  export let errorMsg: string | string[] = "";
  export let type = "text";
  export let rows = 6;
  export let options: { label: string; value: string }[] = [];
  export let value = "";
  export let disabled = false;
  export let autocomplete: AutoFill = "";
  export { className as class };

  let className = "";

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
      on:input={() => dispatch("input")}
      bind:value
    ></textarea>
  {:else if type === "dropdown"}
    <select
      class="h-10 border-2 border-[#A6A6A6] bg-white text-black"
      aria-invalid={error ? "true" : undefined}
      {name}
      bind:value
      on:change={() => dispatch("change")}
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
      on:keyup={() => dispatch("keyup")}
      on:input={() => dispatch("input")}
      {disabled}
      on:keypress={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          dispatch("confirm");
        }
      }}
    />
  {/if}
  {#if error}
    <p class="text-red-500">{errorMsg}</p>
  {/if}
</div>
