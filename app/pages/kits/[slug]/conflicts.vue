<script setup lang="ts">
const slug = useRoute().params.slug as string;
const { data, error: loadError } = await useFetch(`/api/kits/${slug}`);
const state = computed(() => data.value?.state);

type FigmaInfo = { configured: boolean; url: string; values: { fileName: string; fetchedAt: string; sources: string[]; colors: number; text: number; numbers: number } | null };
type Page = { name: string; conflicts: Conflict[]; figma: FigmaInfo };
const { data: page, refresh } = await useFetch<Page>(`/api/kits/${slug}/conflicts`, { immediate: !!data.value?.state.generatedAt });

const conflicts = ref<Conflict[]>(page.value?.conflicts ?? []);
watch(page, (p) => p && (conflicts.value = p.conflicts));
const error = ref("");
const errText = (e: any) => e?.data?.statusMessage || e?.message || "Something went wrong";

// ---------- Who decides ----------

const decider = ref("");
onMounted(() => (decider.value = localStorage.getItem(`kit-decider-${slug}`) ?? ""));
watch(decider, (v) => localStorage.setItem(`kit-decider-${slug}`, v));

// ---------- Figma ----------

const reading = ref(false);
const figmaMsg = ref("");
async function readFigma() {
  reading.value = true;
  error.value = figmaMsg.value = "";
  try {
    const r = await $fetch<{ conflicts: Conflict[]; added: number }>(`/api/kits/${slug}/figma`, { method: "POST" });
    conflicts.value = r.conflicts;
    figmaMsg.value = r.added > 0 ? `${r.added} new ${r.added === 1 ? "item" : "items"} to decide from Figma.` : "Figma matches the guideline; nothing new to decide.";
    await refresh();
  } catch (e) {
    error.value = errText(e);
  } finally {
    reading.value = false;
  }
}

// ---------- Decisions ----------

type Draft = { choice: string | null; values: Record<string, string>; note: string };
const drafts = reactive<Record<string, Draft>>({});
const editing = ref<string | null>(null);
const saving = ref<string | null>(null);
function draft(c: Conflict): Draft {
  return (drafts[c.id] ??= { choice: c.decision?.choice ?? null, values: { ...(c.decision?.values ?? {}) }, note: c.decision?.note ?? "" });
}
const ready = (c: Conflict) => {
  const d = draft(c);
  return !!d.choice || Object.values(d.values).some((v) => v?.trim()) || !!d.note.trim();
};
async function decide(c: Conflict, clear = false) {
  if (!clear && !decider.value.trim()) {
    error.value = "Enter who is deciding first (right-hand panel).";
    return;
  }
  saving.value = c.id;
  error.value = "";
  try {
    const d = draft(c);
    const body = clear ? { decision: null } : { decision: { choice: d.choice, values: d.values, note: d.note, by: decider.value.trim() } };
    const r = await $fetch<{ conflicts: Conflict[] }>(`/api/kits/${slug}/conflicts/${encodeURIComponent(c.id)}`, { method: "PUT", body });
    conflicts.value = r.conflicts;
    if (clear) delete drafts[c.id];
    editing.value = null;
  } catch (e) {
    error.value = errText(e);
  } finally {
    saving.value = null;
  }
}

// ---------- Lists ----------

const tab = ref<"open" | "decided" | "all">("open");
const open = computed(() => conflicts.value.filter((c) => !isDecided(c)));
const decided = computed(() => conflicts.value.filter(isDecided));
const shown = computed(() => (tab.value === "open" ? open.value : tab.value === "decided" ? decided.value : conflicts.value));
const TOPIC_ORDER = ["Colors", "Type sizes", "Fonts", "Print values", "Logo", "Guideline", "Setup question"];
const groups = computed(() =>
  TOPIC_ORDER.map((t) => ({ topic: t, items: shown.value.filter((c) => c.topic === t) })).filter((g) => g.items.length),
);
const APPLIES: Record<string, string> = {
  "color-hex": "Changes the color everywhere in the kit.",
  print: "Adds the print values to the colors.",
  "add-color": "Adds the color to the palette.",
  "add-font": "Adds the font to the kit.",
  "type-scale": "Sets the type scale.",
};
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
</script>

<template>
  <div v-if="loadError" class="p-12 text-center text-mute">Kit not found. <NuxtLink to="/" class="underline">Back to all kits</NuxtLink></div>
  <div v-else-if="state" class="app-bg">
    <KitSteps :slug="slug" :name="state.name" step="conflicts" :generated="!!state.generatedAt" />

    <div v-if="!state.generatedAt" class="frame pt-16">
      <p class="eyebrow">Step 3 of 6 · Conflicts</p>
      <h1 class="display type-heading mt-4">Generate the kit first</h1>
      <p class="mt-5 max-w-xl type-body text-mute">Conflicts are found by comparing what the guideline says with Figma and your files, so the kit has to exist first.</p>
      <NuxtLink :to="`/kits/${slug}/review`" class="btn-primary mt-8">Go to review and generate <span aria-hidden="true">→</span></NuxtLink>
    </div>

    <template v-else-if="page">
      <div class="frame pt-16">
        <p class="eyebrow">Step 3 of 6 · Conflicts</p>
        <h1 class="display type-heading mt-4">Settle what <em>disagrees</em></h1>
        <p class="mt-5 max-w-2xl type-body text-mute">
          Where the guideline, Figma and your files disagree, or a value is missing, pick the answer once. Each decision is applied to the kit (tokens, visual rules, AI skills),
          recorded in <code class="font-mono text-[13px] text-fg">setup/conflicts.md</code>, and kept when you generate again.
        </p>
      </div>

      <main class="frame grid grid-cols-1 gap-12 pb-32 pt-12 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-16">
        <div class="min-w-0">
          <!-- Figma -->
          <section class="card flex flex-col gap-5 p-7 md:flex-row md:items-center">
            <span class="flex size-11 shrink-0 items-center justify-center bg-hi text-ink" aria-hidden="true">
              <svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M9 3h3v6H9a3 3 0 0 1 0-6zM12 3h3a3 3 0 0 1 0 6h-3zM9 9h3v6H9a3 3 0 0 1 0-6zM15 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM9 15h3v3a3 3 0 1 1-3-3z" /></svg>
            </span>
            <div class="min-w-0 flex-1">
              <p class="type-subtitle text-hi">Compare with Figma</p>
              <p v-if="!page.figma.url" class="mt-1 text-sm text-mute">No Figma link yet. Add it on the <NuxtLink :to="`/kits/${slug}`" class="text-fg underline underline-offset-4">Add files</NuxtLink> page.</p>
              <p v-else-if="!page.figma.configured" class="mt-1 text-sm text-mute">
                Needs a Figma token: add <code class="font-mono text-[13px] text-fg">FIGMA_TOKEN</code> to <code class="font-mono text-[13px] text-fg">kit-builder/.env</code>
                (Figma → Settings → Security → Personal access tokens, file read access) and restart the app.
              </p>
              <p v-else-if="page.figma.values" class="mt-1 text-sm text-mute">
                Read "{{ page.figma.values.fileName }}" {{ when(page.figma.values.fetchedAt) }}: {{ page.figma.values.colors }} colors, {{ page.figma.values.text }} text styles{{ page.figma.values.sources.includes("variables") ? ", from variables and styles" : ", from styles" }}.
              </p>
              <p v-else class="mt-1 text-sm text-mute">Reads the file's colors and text styles (and variables on Enterprise plans) and lists every difference from the guideline.</p>
              <p v-if="figmaMsg" class="mt-2 text-sm text-fg">{{ figmaMsg }}</p>
            </div>
            <button class="btn-primary shrink-0" :disabled="reading || !page.figma.url || !page.figma.configured" @click="readFigma">
              {{ reading ? "Reading Figma…" : page.figma.values ? "Read again" : "Read the Figma file" }}
            </button>
          </section>

          <p v-if="error" class="notice-bad mt-5">{{ error }}</p>

          <!-- Tabs -->
          <div class="mt-14 flex items-end gap-6 border-b border-hi" role="tablist">
            <button
              v-for="t in ([['open', 'Open', open.length], ['decided', 'Decided', decided.length], ['all', 'All', conflicts.length]] as const)"
              :key="t[0]"
              role="tab"
              :aria-selected="tab === t[0]"
              class="-mb-px border-b-2 pb-3 text-sm transition-colors"
              :class="tab === t[0] ? 'border-hi text-hi' : 'border-transparent text-mute hover:text-fg'"
              @click="tab = t[0]"
            >{{ t[1] }} <span class="ml-1 text-mute">{{ t[2] }}</span></button>
          </div>

          <p v-if="!shown.length" class="mt-8 text-mute">{{ tab === "open" ? "Nothing open. Every conflict is decided." : "Nothing here yet." }}</p>

          <div v-for="g in groups" :key="g.topic" class="mt-10">
            <h2 class="lbl mb-3">{{ g.topic }} · {{ g.items.length }}</h2>
            <ul class="flex flex-col gap-4">
              <li v-for="c in g.items" :key="c.id" class="card p-6 md:p-7">
                <div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <h3 class="text-lg text-hi">{{ c.item }}</h3>
                  <span v-if="isDecided(c)" class="tag-ok">Decided</span>
                  <span v-else class="tag-warn">Open</span>
                </div>
                <p class="mt-1.5 text-sm text-mute">{{ c.problem }}</p>

                <!-- Decided: the answer, and change or reopen -->
                <div v-if="isDecided(c) && editing !== c.id" class="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-l-2 border-hi pl-4">
                  <span v-if="c.options.find((o) => o.value === c.decision?.choice)?.swatch" class="size-5 ring-1 ring-line" :style="{ background: c.options.find((o) => o.value === c.decision?.choice)!.swatch }" />
                  <span class="text-fg">{{ decisionText(c) }}</span>
                  <span class="text-xs text-mute">{{ c.decision!.by }} · {{ c.decision!.on }}</span>
                  <span class="ml-auto flex gap-4 text-sm">
                    <button class="text-fg underline decoration-line-2 underline-offset-4 hover:decoration-fg" @click="editing = c.id">Change</button>
                    <button class="text-mute hover:text-fg" :disabled="saving === c.id" @click="decide(c, true)">Reopen</button>
                  </span>
                </div>

                <!-- Open, or being changed -->
                <div v-else class="mt-5">
                  <div v-if="c.options.length" class="grid gap-2 sm:grid-cols-2">
                    <button
                      v-for="o in c.options"
                      :key="o.value"
                      class="flex items-center gap-3 border px-4 py-3 text-left transition-colors"
                      :class="draft(c).choice === o.value ? 'border-hi bg-hi/[0.04]' : 'border-line hover:border-line-2'"
                      :aria-pressed="draft(c).choice === o.value"
                      @click="draft(c).choice = draft(c).choice === o.value ? null : o.value"
                    >
                      <span class="flex size-4 shrink-0 items-center justify-center rounded-full ring-1" :class="draft(c).choice === o.value ? 'bg-hi ring-hi' : 'ring-line-2'">
                        <span v-if="draft(c).choice === o.value" class="size-1.5 rounded-full bg-ink" />
                      </span>
                      <span v-if="o.swatch" class="size-8 shrink-0 ring-1 ring-line" :style="{ background: o.swatch }" />
                      <span class="min-w-0">
                        <span class="block text-sm text-fg">{{ o.label }}</span>
                        <span v-if="o.source" class="block truncate text-xs text-mute">{{ o.source }}</span>
                      </span>
                    </button>
                  </div>
                  <div v-if="c.inputs.length" class="mt-3 grid gap-3 sm:grid-cols-2">
                    <label v-for="i in c.inputs" :key="i.key" class="block">
                      <span class="lbl mb-1 block">{{ i.label }}</span>
                      <input v-model="draft(c).values[i.key]" class="field" :placeholder="i.placeholder" />
                    </label>
                  </div>
                  <label class="mt-3 block">
                    <span class="lbl mb-1 block">{{ c.options.length || c.inputs.length ? "Note (optional)" : "Decision" }}</span>
                    <input v-model="draft(c).note" class="field" :placeholder="c.options.length || c.inputs.length ? 'Why, or anything people should know' : 'What should the kit do?'" />
                  </label>
                  <div class="mt-4 flex flex-wrap items-center gap-4">
                    <button class="btn-primary py-2.5!" :disabled="!ready(c) || saving === c.id" @click="decide(c)">{{ saving === c.id ? "Applying…" : "Decide" }}</button>
                    <button v-if="editing === c.id" class="text-sm text-mute hover:text-fg" @click="editing = null">Cancel</button>
                    <span v-if="c.apply" class="text-xs text-mute">{{ APPLIES[c.apply.type] }}</span>
                  </div>
                </div>
              </li>
            </ul>
          </div>
        </div>

        <aside class="order-first lg:order-none lg:sticky lg:top-8 lg:self-start">
          <div class="card p-7">
            <div class="flex items-baseline justify-between">
              <span class="display text-[40px] leading-none">{{ decided.length }}<span class="text-mute"> / {{ conflicts.length }}</span></span>
              <span class="text-sm text-mute">decided</span>
            </div>
            <div class="mt-4 h-1.5 overflow-hidden rounded-full bg-line">
              <div class="h-full rounded-full bg-ok transition-all duration-500" :style="{ width: conflicts.length ? `${(decided.length / conflicts.length) * 100}%` : '0%' }" />
            </div>
            <label class="mt-7 block">
              <span class="lbl mb-1.5 block">Decided by</span>
              <input v-model="decider" class="field" placeholder="Lead designer's name" />
            </label>
            <p class="mt-2 text-xs leading-relaxed text-mute">Open items stay in the kit as "ask before using". AI tools won't guess them.</p>
            <NuxtLink :to="`/kits/${slug}/workshop`" class="btn-ghost mt-7 w-full">Next: facts and copy <span aria-hidden="true">→</span></NuxtLink>
          </div>
        </aside>
      </main>
    </template>
  </div>
</template>
