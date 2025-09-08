<script lang="ts">
  import { createEventDispatcher } from "svelte";

  const dispatch = createEventDispatcher();

  export { className as class };
  export let value: number;
  export let activeColor = "#ff9800";
  export let inactiveColor = "#000";
  export let hoverColor = "#ffCC00";

  let hoverValue = 0;
  let className = "";
</script>

<section class={className} style=" width: fit-content;">
  {#each { length: 5 } as _, idx}
    <label
      on:mouseenter={() => (hoverValue = idx + 1)}
      on:mouseleave={() => (hoverValue = 0)}
      role="complementary"
    >
      <input
        style="display: none;"
        type="radio"
        name="rating"
        value={idx + 1}
        on:click={() => {
          value = idx + 1;
          dispatch("change");
        }}
      />
      <i
        class="material-icons"
        style="cursor: pointer; transition: color 200ms; font-size: 2rem; color: {idx < hoverValue
          ? `${hoverColor}`
          : idx < value
            ? `${activeColor}`
            : `${inactiveColor}`};">star</i
      ></label
    >
  {/each}
</section>
