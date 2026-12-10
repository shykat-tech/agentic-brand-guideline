<script setup lang="ts">
const NuxtLink = resolveComponent("NuxtLink");
const props = defineProps<{ slug: string; name: string; step: "intake" | "review" | "conflicts" | "workshop" | "skills"; generated: boolean }>();
const steps = computed(() => [
  { n: 1, label: "Add files", to: `/kits/${props.slug}`, state: props.step === "intake" ? "current" : "done" },
  { n: 2, label: "Review and generate", to: `/kits/${props.slug}/review`, state: props.step === "review" ? "current" : props.generated ? "done" : "todo" },
  { n: 3, label: "Conflicts", to: props.generated ? `/kits/${props.slug}/conflicts` : null, state: props.step === "conflicts" ? "current" : props.generated ? "done" : "todo" },
  { n: 4, label: "Facts and copy", to: props.generated ? `/kits/${props.slug}/workshop` : null, state: props.step === "workshop" ? "current" : props.generated ? "done" : "todo" },
  { n: 5, label: "AI skills", to: props.generated ? `/kits/${props.slug}/skills` : null, state: props.step === "skills" ? "current" : props.generated ? "done" : "todo" },
  { n: 6, label: "Brand site", to: props.generated ? `/site/${props.slug}` : null, state: props.generated ? "done" : "todo" },
]);
</script>

<template>
  <header class="theme-dark border-b border-line">
    <div class="frame flex flex-wrap items-center gap-x-6 gap-y-4 py-5">
      <NuxtLink to="/" class="flex items-center gap-2 text-sm text-mute transition-colors hover:text-hi">
        <span aria-hidden="true">←</span> All kits
      </NuxtLink>
      <span class="display truncate text-xl">{{ name }}</span>
      <nav class="ml-auto flex items-center gap-1.5 text-sm" aria-label="Steps">
        <template v-for="(s, i) in steps" :key="s.n">
          <span v-if="i" class="hidden h-px w-3 bg-line-2 2xl:block" aria-hidden="true" />
          <component
            :is="s.to ? NuxtLink : 'span'"
            :to="s.to ?? undefined"
            :target="s.n === 6 ? '_blank' : undefined"
            class="flex items-center gap-2 rounded-full py-1 pl-1 pr-1 transition-colors sm:pr-3"
            :class="s.state === 'current' ? 'text-hi ring-1 ring-hi' : s.to ? 'text-fg hover:bg-hi/[0.04]' : 'text-mute'"
            :aria-current="s.state === 'current' ? 'step' : undefined"
          >
            <span
              class="flex size-6 items-center justify-center rounded-full text-xs"
              :class="s.state === 'current' ? 'bg-hi text-ink' : s.state === 'done' ? 'bg-hi text-ink' : 'ring-1 ring-line-2'"
            >{{ s.state === "done" ? "✓" : s.n }}</span>
            <span class="hidden sm:inline">{{ s.label }}</span><span v-if="s.n === 6 && s.to" aria-hidden="true">↗</span>
          </component>
        </template>
      </nav>
    </div>
  </header>
</template>
