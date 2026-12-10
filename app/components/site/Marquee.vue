<script setup lang="ts">
/** An endless horizontal strip. The slot is rendered twice so the loop is seamless. */
withDefaults(defineProps<{ duration?: number }>(), { duration: 40 });
</script>

<template>
  <div class="marquee overflow-hidden" aria-hidden="true">
    <div class="marquee-track flex w-max" :style="{ '--dur': `${duration}s` }">
      <div class="flex shrink-0 items-center"><slot /></div>
      <div class="flex shrink-0 items-center"><slot /></div>
    </div>
  </div>
</template>
