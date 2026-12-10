<script setup lang="ts">
/** Heading text that rises in word by word when it scrolls into view. */
const props = withDefaults(defineProps<{ text: string; as?: string; delay?: number }>(), { as: "span", delay: 0 });
const words = computed(() => props.text.split(/\s+/).filter(Boolean));
const el = ref<HTMLElement | null>(null);
const { $revealObserve, $revealUnobserve } = useNuxtApp();
onMounted(() => el.value && $revealObserve(el.value));
onBeforeUnmount(() => el.value && $revealUnobserve(el.value));
</script>

<template>
  <component :is="as" ref="el" class="rt" :style="{ '--d': `${delay}ms` }" :aria-label="text">
    <template v-for="(w, i) in words" :key="i">
      <span class="rt-w" aria-hidden="true"><span class="rt-i" :style="{ '--i': i }">{{ w }}</span></span>{{ i < words.length - 1 ? " " : "" }}
    </template>
  </component>
</template>
