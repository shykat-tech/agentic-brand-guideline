<script setup lang="ts">
const props = defineProps<{ usage: UsageEntry[] }>();
const total = computed(() => props.usage.reduce((s, u) => s + u.costUsd, 0));
const fmt = (n: number) => n.toLocaleString("en-US");
</script>

<template>
  <section class="card-soft p-6 md:p-7">
    <div class="flex items-start gap-3">
      <span class="flex size-9 shrink-0 items-center justify-center rounded-none bg-hi text-ink">
        <svg viewBox="0 0 24 24" class="size-4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></svg>
      </span>
      <div class="min-w-0 flex-1">
        <h3 class="font-medium text-hi">Claude usage</h3>
        <p class="mt-0.5 text-xs text-mute">
          {{ usage.length ? `${usage.length} ${usage.length === 1 ? "call" : "calls"} for this kit so far` : "No Claude calls yet." }}
        </p>
      </div>
      <div v-if="usage.length" class="text-right">
        <div class="display text-4xl tabular-nums">${{ total.toFixed(2) }}</div>
        <div class="text-xs text-mute">total</div>
      </div>
    </div>

    <details v-if="usage.length" class="group mt-4">
      <summary class="flex cursor-pointer list-none items-center gap-1.5 text-sm text-mute transition-colors hover:text-fg">
        <span class="transition-transform group-open:rotate-90" aria-hidden="true">›</span> Show each call
      </summary>
      <div class="mt-3 overflow-x-auto">
        <table class="w-full min-w-[560px] text-sm">
          <thead>
            <tr class="border-b border-line-2 text-left text-xs text-mute">
              <th class="py-2 font-normal">Task</th>
              <th class="py-2 text-right font-normal">Input</th>
              <th class="py-2 text-right font-normal">Cache write</th>
              <th class="py-2 text-right font-normal">Cache read</th>
              <th class="py-2 text-right font-normal">Output</th>
              <th class="py-2 text-right font-normal">Cost</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(u, i) in usage" :key="i" class="border-b border-line">
              <td class="py-2.5 pr-3">
                <div class="text-fg">{{ u.label }}</div>
                <div class="text-xs text-mute">{{ new Date(u.at).toLocaleString() }} · <span class="font-mono">{{ u.model }}</span></div>
              </td>
              <td class="py-2.5 text-right tabular-nums">{{ fmt(u.inputTokens) }}</td>
              <td class="py-2.5 text-right tabular-nums">{{ fmt(u.cacheWriteTokens) }}</td>
              <td class="py-2.5 text-right tabular-nums">{{ fmt(u.cacheReadTokens) }}</td>
              <td class="py-2.5 text-right tabular-nums">{{ fmt(u.outputTokens) }}</td>
              <td class="py-2.5 text-right tabular-nums text-hi">${{ u.costUsd.toFixed(3) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="mt-3 text-xs text-mute">Output tokens include Claude's thinking. Prices: input $4, output $20, cache write $5, cache read $0.20 per million tokens.</p>
    </details>
  </section>
</template>
