import type { Directive } from "vue";

/**
 * v-reveal: fades an element up once it scrolls into view. v-reveal="120" adds a delay in ms.
 * RevealText uses the same observer through $revealObserve.
 */
export default defineNuxtPlugin((nuxtApp) => {
  let io: IntersectionObserver | null = null;
  const observer = () =>
    (io ??= new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          e.target.classList.add("in");
          io!.unobserve(e.target);
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.01 },
    ));

  if (import.meta.client) document.documentElement.classList.add("js-reveal");

  const reveal: Directive<HTMLElement, number | undefined> = {
    // Rendered hidden on the server so nothing flashes before hydration; the client adds the same
    // class in mounted(), which Vue would otherwise report as a mismatch.
    getSSRProps: (b) => ({ class: "rv", style: b.value ? { "--d": `${b.value}ms` } : undefined, "data-allow-mismatch": "class,style" }),
    mounted(el, b) {
      el.classList.add("rv");
      if (b.value) el.style.setProperty("--d", `${b.value}ms`);
      observer().observe(el);
    },
    unmounted(el) {
      io?.unobserve(el);
    },
  };
  nuxtApp.vueApp.directive("reveal", reveal);
  return {
    provide: {
      revealObserve: (el: Element) => (import.meta.client ? observer().observe(el) : undefined),
      revealUnobserve: (el: Element) => io?.unobserve(el),
    },
  };
});
