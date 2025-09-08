<script lang="ts">
  export let min = 0;
  export let max = 1;
  export let step = 0.01;
  export let value = 0;
  export let height = 6;

  let sliderEl: HTMLInputElement;

  $: if (sliderEl) {
    const progress = (value / Number(sliderEl.max)) * 100;
    sliderEl.style.background = `linear-gradient(to right, #9E9E9E ${progress}%, #3f3f42 ${progress}%)`;
  }
</script>

<input
  bind:this={sliderEl}
  style="--height: {height}px;"
  class="slider"
  type="range"
  {min}
  {max}
  {step}
  bind:value
/>

<style>
  .slider {
    appearance: none;
    cursor: pointer;
    outline: none;
    width: 100%;
    height: var(--height);
    background: #3f3f42;
  }

  .slider::-webkit-slider-thumb {
    appearance: none;
    height: var(--height);
    width: var(--height);
    background: #9e9e9e;
  }
</style>
