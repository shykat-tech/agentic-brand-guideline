<script setup lang="ts">
/** A specimen card: family name, every weight set in itself, a giant Aa and the character set. */
const props = defineProps<{
  family: string;
  role: string;
  fontFamily: string;
  /** Weights to list: numeric CSS weight plus italic flag. */
  weights: { weight: number; italic: boolean }[];
  missing: boolean;
  pages: number[];
}>();

const NAMES: Record<number, string> = { 100: "Thin", 200: "ExtraLight", 300: "Light", 400: "Regular", 500: "Medium", 600: "SemiBold", 700: "Bold", 800: "ExtraBold", 900: "Black" };
const label = (w: { weight: number; italic: boolean }) => `${NAMES[w.weight] ?? w.weight}${w.italic ? " Italic" : ""}`;
const active = ref(props.weights.find((w) => w.weight === 400 && !w.italic) ?? props.weights[0] ?? { weight: 400, italic: false });
</script>

<template>
  <article class="overflow-hidden rounded-[28px] p-6 md:p-10" style="background: var(--card); box-shadow: inset 0 0 0 1px var(--rule)">
    <header class="flex flex-wrap items-baseline justify-between gap-4">
      <div class="text-[clamp(1.75rem,3vw,2.5rem)] font-medium tracking-tight" :style="{ fontFamily }">{{ family }}</div>
      <div class="s-lbl">{{ role !== "other" ? role : "Typeface" }}<template v-if="pages.length"> · p. {{ pages.join(", ") }}</template></div>
    </header>

    <div class="mt-8 grid gap-8 md:grid-cols-[minmax(12rem,1fr)_2fr]">
      <ul class="flex flex-col">
        <li v-for="w in weights" :key="`${w.weight}${w.italic}`">
          <button
            class="flex w-full items-baseline justify-between gap-4 border-t py-2.5 text-left text-lg transition-opacity"
            :class="active.weight === w.weight && active.italic === w.italic ? 'opacity-100' : 'opacity-45 hover:opacity-80'"
            style="border-color: var(--rule)"
            :style="{ fontFamily, fontWeight: w.weight, fontStyle: w.italic ? 'italic' : 'normal' }"
            @mouseenter="active = w"
            @focus="active = w"
          >
            <span>{{ label(w) }}</span>
            <span class="font-mono text-xs not-italic" style="color: var(--mute); font-weight: 400">{{ w.weight }}</span>
          </button>
        </li>
        <li v-if="missing" class="mt-4 text-sm" style="color: var(--mute)">No font file in the kit, so this is shown in a system font.</li>
      </ul>

      <div class="flex min-w-0 flex-col justify-between">
        <div
          class="select-none text-right text-[clamp(7rem,19vw,17rem)] leading-[0.78] tracking-[-0.04em] transition-[font-weight] duration-300"
          :style="{ fontFamily, fontWeight: active.weight, fontStyle: active.italic ? 'italic' : 'normal' }"
        >
          Aa
        </div>
        <p
          class="mt-8 break-words text-[clamp(1.1rem,1.8vw,1.6rem)] leading-snug tracking-tight"
          style="color: color-mix(in oklab, var(--fg) 80%, var(--bg))"
          :style="{ fontFamily, fontWeight: active.weight, fontStyle: active.italic ? 'italic' : 'normal' }"
        >
          ABCDEFGHIJKLMNOPQRSTUVWXYZ<br />abcdefghijklmnopqrstuvwxyz<br />0123456789 &amp; ! ? @ — “ ”
        </p>
      </div>
    </div>
  </article>
</template>
