<script lang="ts">
  interface Props {
    indeterminate?: boolean;
    class?: string;
    style?: string;
    progress?: number;
    size?: number;
    color?: string;
    bgColor?: string;
    strokeWidth?: number;
  }

  let {
    indeterminate = false,
    style,
    class: className,
    size = 100,
    progress = 0,
    color = "#4caf50",
    bgColor = "#e0e0e0",
    strokeWidth = 10
  }: Props = $props();

  let radius = $derived((size - strokeWidth) / 2);
  let circumference = $derived(2 * Math.PI * radius);
  let offset = $derived(indeterminate ? 0 : ((100 - progress) / 100) * circumference);
</script>

<svg
  width={size}
  height={size}
  class={className}
  {style}
  viewBox={`0 0 ${size} ${size}`}
  xmlns="http://www.w3.org/2000/svg"
  aria-label="Progress Bar"
>
  <!-- Background circle -->
  <circle
    class="circle"
    cx={size / 2}
    cy={size / 2}
    r={radius}
    fill="none"
    stroke={bgColor}
    stroke-width={strokeWidth}
  />

  <!-- Foreground circle -->
  <circle
    class="circle {indeterminate ? 'indeterminate' : ''}"
    cx={size / 2}
    cy={size / 2}
    r={radius}
    fill="none"
    stroke={color}
    stroke-width={strokeWidth}
    stroke-dasharray={`${circumference} ${circumference}`}
    stroke-dashoffset={offset}
    stroke-linecap="round"
  />
</svg>

<style>
  .circle {
    transform: rotate(-90deg);
    transform-origin: center;
  }
  @keyframes spin {
    0% {
      stroke-dasharray: 1, 200;
      stroke-dashoffset: 0;
    }
    50% {
      stroke-dasharray: 89, 200;
      stroke-dashoffset: -35;
    }
    100% {
      stroke-dasharray: 89, 200;
      stroke-dashoffset: -124;
    }
  }
  .indeterminate {
    animation: spin 1.5s linear infinite;
  }
</style>
