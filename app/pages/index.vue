<script setup lang="ts">
const { data: kits, refresh } = await useFetch("/api/kits");
const name = ref("");
const error = ref("");
const creating = ref(false);

async function create() {
  if (!name.value.trim()) return;
  error.value = "";
  creating.value = true;
  try {
    const { slug } = await $fetch<{ slug: string }>("/api/kits", { method: "POST", body: { name: name.value } });
    await navigateTo(`/kits/${slug}`);
  } catch (e: any) {
    error.value = e?.data?.statusMessage || "Couldn't create the kit";
    creating.value = false;
    await refresh();
  }
}

type Kit = NonNullable<typeof kits.value>[number];
const doneCount = (k: Kit) => k.essentials.filter((e) => e.done).length;
function status(k: Kit): { label: string; cls: string } {
  if (k.generatedAt) return { label: "Built", cls: "bg-hi text-ink" };
  if (k.essentials.every((e) => e.done)) return { label: "Ready to generate", cls: "bg-ink text-hi ring-1 ring-hi" };
  if (k.files) return { label: "In progress", cls: "bg-ink text-hi ring-1 ring-line-2" };
  return { label: "New", cls: "bg-panel text-mute" };
}
/** Where a click on the card should go: the step that needs attention. */
const nextStep = (k: Kit) => (k.essentials.every((e) => e.done) && !k.generatedAt ? `/kits/${k.slug}/review` : `/kits/${k.slug}`);
const when = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
// Logos are cut out in the browser so they fill the tile on their own background colour.
const logos = ref<Record<string, { src: string; bg: string | null }>>({});
onMounted(async () => {
  for (const k of kits.value ?? []) {
    if (!k.logoId) continue;
    const info = await analyzeLogo(`/kit-intake/${k.slug}/${k.logoId}`, k.logoId, null);
    if (info) logos.value = { ...logos.value, [k.slug]: { src: info.cutout, bg: info.bg } };
  }
});
const tileStyle = (slug: string) => {
  const bg = logos.value[slug]?.bg;
  return bg ? { background: bg } : { background: "repeating-conic-gradient(#f1eeeb 0 25%, #e9e9e9 0 50%) 0 0 / 16px 16px" };
};
const initials = (n: string) =>
  n
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
</script>

<template>
  <div class="app-bg">
    <!-- Hero: dark theme, per the system (Dark = hero) -->
    <section class="theme-dark">
    <header class="border-b border-line">
      <div class="frame flex items-center gap-3 py-5">
        <span class="display text-2xl text-hi">CO</span>
        <span class="text-hi">Kit Builder</span>
        <span class="text-sm text-mute">by COdesign</span>
      </div>
    </header>

    <div class="frame pb-24 pt-20 md:pb-32 md:pt-28">
      <!-- Greeting + new kit -->
      <div class="grid grid-cols-1 items-end gap-10 lg:grid-cols-[minmax(0,1fr)_440px] lg:gap-16">
        <div>
          <p class="eyebrow">Agentic brand kits</p>
          <h1 class="display type-display-m mt-4">Brand kits, <em>ready for AI</em></h1>
          <p class="mt-6 max-w-lg type-body text-mute">
            Turn a client's final brand files into an agentic brand kit: rules Claude can follow, design tokens and a brand site.
          </p>
        </div>

        <form class="card p-7" @submit.prevent="create">
          <label for="kit-name" class="type-subtitle block text-hi">Start a new kit</label>
          <div class="mt-5 flex items-center gap-2">
            <input
              id="kit-name"
              v-model="name"
              required
              placeholder="Client name, e.g. Palmal Group"
              class="input flex-1"
            />
            <button class="btn-primary shrink-0" :disabled="creating || !name.trim()">
              {{ creating ? "Creating…" : "Create" }}
            </button>
          </div>
          <p class="mt-3 pl-5 text-xs text-mute">Next you'll add the guideline, logo and fonts.</p>
          <Transition name="fade">
            <p v-if="error" class="mt-3 rounded-none bg-bad/10 px-3 py-2 text-sm text-bad-fg">{{ error }}</p>
          </Transition>
        </form>
      </div>
    </div>
    </section>

    <main class="frame pb-32 pt-24">
      <!-- Kits -->
      <div class="flex items-baseline justify-between border-b border-line pb-5">
        <h2 class="type-title text-hi">Your kits</h2>
        <span class="text-sm text-mute">{{ kits?.length ?? 0 }} {{ kits?.length === 1 ? "kit" : "kits" }}</span>
      </div>

      <div v-if="!kits?.length" class="mt-8 flex flex-col items-center gap-2 rounded-none border border-dashed border-line-2 px-6 py-16 text-center">
        <span class="type-title text-hi">No kits yet</span>
        <span class="text-sm text-mute">Type a client name above to start the first one.</span>
      </div>

      <div v-else class="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        <article v-for="k in kits" :key="k.slug" class="card group relative flex flex-col overflow-hidden transition-all duration-300 hover:-translate-y-1 hover:border-hi">
          <!-- Preview: logo on a checker, palette along the bottom -->
          <div class="relative flex h-48 items-center justify-center p-8 transition-colors duration-500" :style="tileStyle(k.slug)">
            <img v-if="k.logoId" :src="logos[k.slug]?.src ?? `/kit-intake/${k.slug}/${k.logoId}`" :alt="`${k.name} logo`" class="max-h-[70%] max-w-[55%] object-contain transition-transform duration-300 group-hover:scale-[1.03]" />
            <span v-else class="display flex size-20 items-center justify-center rounded-none bg-ink text-4xl text-mute ring-1 ring-line-2">{{ initials(k.name) }}</span>
            <div v-if="k.colors.length" class="absolute inset-x-0 bottom-0 flex h-2">
              <span v-for="c in k.colors" :key="c.hex" class="flex-1" :style="{ background: c.hex }" :title="`${c.name} ${c.hex}`" />
            </div>
          </div>

          <div class="flex flex-1 flex-col p-6">
            <div class="flex items-start justify-between gap-3">
              <h3 class="display min-w-0 truncate text-[28px]">
                <NuxtLink :to="nextStep(k)" class="after:absolute after:inset-0 focus:outline-none">{{ k.name }}</NuxtLink>
              </h3>
              <span class="shrink-0 rounded-full px-2.5 py-0.5 text-xs" :class="status(k).cls">{{ status(k).label }}</span>
            </div>

            <!-- Essentials progress -->
            <div class="mt-5 flex items-center gap-2">
              <div class="flex gap-1">
                <span v-for="e in k.essentials" :key="e.id" class="h-1.5 w-6 rounded-full" :class="e.done ? 'bg-ok' : 'bg-line-2'" :title="`${SLOT_HELP[e.id]?.title ?? e.id}: ${e.done ? 'done' : 'needed'}`" />
              </div>
              <span class="text-xs text-mute">{{ doneCount(k) }} of {{ k.essentials.length }} essentials</span>
            </div>

            <p class="mt-3 text-sm text-mute">
              {{ k.files }} {{ k.files === 1 ? "file" : "files" }} ·
              {{ k.generatedAt ? `built ${when(k.generatedAt)}` : `started ${when(k.createdAt)}` }}
            </p>

            <div class="mt-auto flex items-center gap-2 pt-5">
              <span class="text-sm text-fg transition-colors group-hover:text-hi">{{ k.generatedAt ? "Open kit" : "Continue" }} <span aria-hidden="true">→</span></span>
              <NuxtLink
                v-if="k.generatedAt"
                :to="`/site/${k.slug}`"
                target="_blank"
                class="btn-ghost relative z-10 ml-auto px-3.5! py-1.5!"
              >
                Brand site ↗
              </NuxtLink>
            </div>
          </div>
        </article>
      </div>
    </main>
  </div>
</template>

<style scoped>
.fade-enter-active, .fade-leave-active { transition: opacity .25s ease; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
</style>
