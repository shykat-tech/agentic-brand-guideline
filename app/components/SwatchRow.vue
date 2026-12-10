<script setup lang="ts">
/** A row of palette swatches. Only kit colors can be picked. */
const props = defineProps<{ colors: BrandColor[]; modelValue: string; against?: string[] }>();
const emit = defineEmits<{ "update:modelValue": [hex: string] }>();

/** Lowest contrast against the given backgrounds, shown in the tooltip. */
function ratio(hex: string): string {
  if (!props.against?.length) return "";
  const c = hexToRgb(hex);
  if (!c) return "";
  const min = Math.min(...props.against.map((b) => contrast(c, hexToRgb(b) ?? c)));
  return ` · ${min.toFixed(1)}:1`;
}
</script>

<template>
  <div class="mt-2.5 flex flex-wrap gap-2">
    <button
      v-for="c in colors"
      :key="c.hex"
      type="button"
      class="size-7 rounded-full ring-1 ring-inset ring-hi/15 transition-transform hover:scale-110"
      :class="modelValue.toUpperCase() === c.hex.toUpperCase() ? 'outline-2 outline-offset-2 outline-hi' : ''"
      :style="{ background: c.hex }"
      :title="`${c.name} ${c.hex}${ratio(c.hex)}`"
      @click="emit('update:modelValue', c.hex.toUpperCase())"
    />
  </div>
</template>
