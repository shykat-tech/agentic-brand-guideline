<script setup lang="ts">
/**
 * Clear-space diagram on grid paper: the logo, its bounding box, and the protected zone x around it.
 * x comes from the guideline's clear-space text. When the text gives no number, x falls back to half
 * the logo height and the caption says so.
 */
const props = defineProps<{ src: string; aspect: number; rule: string | null; name: string }>();

const lockup = computed(() => (props.aspect < 1.15 ? "symbol" : props.aspect < 2.6 ? "vertical" : "horizontal"));

/** The fraction stated for this lockup, or the first one in the text. */
const parsed = computed(() => {
  const text = props.rule ?? "";
  const parts = text.split(/(?<=\))\s*\.?\s+|[.;]\s+/);
  const frac = (s: string) => {
    const m = s.match(/(\d+)\s*\/\s*(\d+)/);
    if (m) return { value: +m[1]! / +m[2]!, label: `${m[1]}/${m[2]}`, source: s.trim() };
    const p = s.match(/(\d+(?:\.\d+)?)\s*%/);
    return p ? { value: +p[1]! / 100, label: `${p[1]}%`, source: s.trim() } : null;
  };
  const match = parts.find((p) => new RegExp(lockup.value, "i").test(p) && frac(p));
  return (match ? frac(match) : null) ?? parts.map(frac).find((f) => f !== null) ?? null;
});

const x = computed(() => Math.min(parsed.value?.value ?? 0.5 / props.aspect, 0.5));
/** Logo width as a share of the diagram width, so the whole thing scales with the card. */
const logoW = computed(() => Math.min(70 / (1 + 2 * x.value), 44 / (1 / props.aspect + 2 * x.value)));
const pad = computed(() => logoW.value * x.value);
</script>

<template>
  <figure>
    <div
      class="relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-[28px] md:aspect-[16/10]"
      style="
        background-color: #f7f6f2;
        background-image: linear-gradient(#e3e1da 1px, transparent 1px), linear-gradient(90deg, #e3e1da 1px, transparent 1px);
        background-size: 24px 24px;
        background-position: -1px -1px;
        color: #1a1a1a;
        container-type: inline-size;
      "
    >
      <!-- Protected zone -->
      <div class="relative border border-dashed border-[#e0533d]" :style="{ padding: `${pad}cqw` }">
        <!-- x markers, one per side -->
        <span
          v-for="side in ['top', 'bottom', 'left', 'right']"
          :key="side"
          class="absolute flex items-center justify-center bg-[#e0533d]/10 font-serif text-[clamp(11px,1.4cqw,18px)] italic text-[#e0533d]"
          :style="{
            width: `${pad}cqw`,
            height: `${pad}cqw`,
            ...(side === 'top' && { top: 0, left: '50%', transform: 'translateX(-50%)' }),
            ...(side === 'bottom' && { bottom: 0, left: '50%', transform: 'translateX(-50%)' }),
            ...(side === 'left' && { left: 0, top: '50%', transform: 'translateY(-50%)' }),
            ...(side === 'right' && { right: 0, top: '50%', transform: 'translateY(-50%)' }),
          }"
          >x</span
        >
        <!-- Logo and its own box -->
        <div class="relative outline outline-1 outline-[#1a1a1a]/25" :style="{ width: `${logoW}cqw` }">
          <img :src="src" :alt="`${name} logo with clear space`" class="block w-full" />
        </div>
      </div>
      <span class="absolute left-5 top-4 font-mono text-[11px] uppercase tracking-[0.1em] text-[#1a1a1a]/50">Clear space</span>
      <span class="absolute bottom-4 right-5 font-mono text-[11px] uppercase tracking-[0.1em] text-[#1a1a1a]/50">x = {{ parsed?.label ?? "½ logo height" }}</span>
    </div>
    <figcaption class="mt-4 max-w-2xl text-sm leading-relaxed" style="color: var(--mute)">
      <template v-if="parsed">Keep everything outside the dashed line. From the guideline: “{{ parsed.source }}”</template>
      <template v-else>The guideline gives no clear-space value, so this shows half the logo height as a safe default.</template>
    </figcaption>
  </figure>
</template>
