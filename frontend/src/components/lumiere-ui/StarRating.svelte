<script lang="ts">
  interface Props {
    class?: string;
    value: number;
    activeColor?: string;
    inactiveColor?: string;
    hoverColor?: string;
    onchange?: () => void;
  }

  let {
    class: className,
    value = $bindable(0),
    onchange,
    activeColor = "#ff9800",
    inactiveColor = "#000",
    hoverColor = "#ffCC00"
  }: Props = $props();
  let hoverValue = $state(0);
</script>

<section class="{className} w-fit">
  {#each { length: 5 } as _, idx}
    <label
      onmouseenter={() => (hoverValue = idx + 1)}
      onmouseleave={() => (hoverValue = 0)}
      role="complementary"
    >
      <input
        style="display: none;"
        type="radio"
        name="rating"
        value={idx + 1}
        onclick={() => {
          value = idx + 1;
          onchange && onchange();
        }}
      />
      <i
        class="material-icons cursor-pointer text-4xl"
        style="transition: color 200ms; color: {idx < hoverValue
          ? `${hoverColor}`
          : idx < value
            ? `${activeColor}`
            : `${inactiveColor}`};">star</i
      ></label
    >
  {/each}
</section>
