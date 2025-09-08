import type { ActionReturn } from "svelte/action";

interface Attributes {
  "on:enter"?: (e: CustomEvent<boolean>) => void;
  "on:exit"?: (e: CustomEvent<boolean>) => void;
}

const intersectionObserver = new IntersectionObserver((entries) => {
  entries.forEach((entry) => {
    const eventName = entry.isIntersecting ? "enter" : "exit";
    entry.target.dispatchEvent(new CustomEvent(eventName));
  });
});

export const viewport = (element: Element): ActionReturn<undefined, Attributes> => {
  intersectionObserver.observe(element);
  return {
    destroy() {
      intersectionObserver.unobserve(element);
    }
  };
};
