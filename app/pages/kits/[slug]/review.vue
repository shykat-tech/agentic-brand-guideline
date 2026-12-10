<script setup lang="ts">
const slug = useRoute().params.slug as string;
const { data, refresh, error: loadError } = await useFetch(`/api/kits/${slug}`);
const state = computed(() => data.value?.state);
const plan = computed(() => data.value?.plan);
const blocking = computed(() => plan.value?.questions.filter((q) => q.level === "block") ?? []);
const warnings = computed(() => plan.value?.questions.filter((q) => q.level === "warn") ?? []);
const openAsk = computed(() => data.value?.questions?.items.filter(isOpen).length ?? 0);

type Job = { status: "running" | "done" | "failed" | "cancelled"; step: string; error: string | null; startedAt: string; cancellable: boolean };
const job = ref<Job | null>(null);
const generating = computed(() => job.value?.status === "running");
const error = ref("");
const elapsed = ref(0);
let timer: ReturnType<typeof setInterval> | undefined;
let tick: ReturnType<typeof setInterval> | undefined;

/** Keeps the clock moving every second; the job itself is polled every 2 s. */
function startClock() {
  clearInterval(tick);
  tick = setInterval(() => {
    if (job.value && generating.value) elapsed.value = Math.round((Date.now() - Date.parse(job.value.startedAt)) / 1000);
  }, 1000);
}

function watchJob() {
  clearInterval(timer);
  startClock();
  timer = setInterval(async () => {
    job.value = await $fetch<Job | null>(`/api/kits/${slug}/job`);
    if (job.value?.status !== "running") {
      clearInterval(timer);
      clearInterval(tick);
      if (job.value?.status === "failed") error.value = job.value.error ?? "Generating failed";
      cancelling.value = false;
      await refresh();
    }
  }, 2000);
}

async function approve() {
  error.value = "";
  try {
    job.value = await $fetch<Job>(`/api/kits/${slug}/generate`, { method: "POST" });
    elapsed.value = 0;
    watchJob();
  } catch (e: any) {
    error.value = e?.data?.statusMessage || e?.message || "Generating failed";
  }
}

const cancelling = ref(false);
async function cancel() {
  if (!confirm("Cancel generating? The current kit stays as it is. Tokens Claude has already used are still billed.")) return;
  cancelling.value = true;
  try {
    job.value = await $fetch<Job>(`/api/kits/${slug}/cancel`, { method: "POST" });
  } catch (e: any) {
    cancelling.value = false;
    error.value = e?.data?.statusMessage || e?.message || "Could not cancel";
  }
}

// Pick up a job that is still running after a page reload.
onMounted(async () => {
  job.value = await $fetch<Job | null>(`/api/kits/${slug}/job`);
  if (job.value?.status === "running") {
    elapsed.value = Math.round((Date.now() - Date.parse(job.value.startedAt)) / 1000);
    watchJob();
  }
});
onBeforeUnmount(() => {
  clearInterval(timer);
  clearInterval(tick);
});

// ---------- The plan, grouped by slot ----------

const groups = computed(() =>
  SLOTS.map((s) => ({ slot: s, items: plan.value?.items.filter((i) => i.slot === s.id) ?? [] })).filter((g) => g.items.length),
);
const fileName = (p: string) => p.split("/").pop() ?? p;
const dirOf = (p: string) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/") + 1) : "");
/** Long groups (fonts, mostly) show the first few until opened. */
const FOLD = 5;
const open = ref(new Set<string>());
const shown = (g: { slot: { id: string }; items: PlanItem[] }) => (g.items.length > FOLD && !open.value.has(g.slot.id) ? g.items.slice(0, FOLD - 1) : g.items);
function toggle(id: string) {
  const next = new Set(open.value);
  next.has(id) ? next.delete(id) : next.add(id);
  open.value = next;
}
const isImage = (name: string) => ["svg", "png", "jpg", "jpeg", "webp", "gif"].includes(extOf(name));
const preview = (id: string) => `/kit-intake/${slug}/${id}`;

// ---------- What generating does, and where it is now ----------

const STAGES = [
  { title: "Read the guideline", text: "Claude reads the PDF once and writes the brand rules: colors, type, logo use and tone." },
  { title: "Write the kit", text: "Your files are copied to their places and the source files and conflict list are written." },
  { title: "Build the tokens", text: "CSS and design tokens are built, and the brand site and AI skill update." },
];
/** 0, 1 or 2 while running; 3 when finished. */
const stage = computed(() => {
  const j = job.value;
  if (!j) return -1;
  if (j.status === "done") return 3;
  if (j.status !== "running") return -1;
  if (/writing the kit|building/i.test(j.step)) return 1;
  if (/reading/i.test(j.step)) return 0;
  return 0;
});
const clock = computed(() => `${Math.floor(elapsed.value / 60)}:${String(elapsed.value % 60).padStart(2, "0")}`);
const justFinished = computed(() => job.value?.status === "done");
</script>

<template>
  <div v-if="loadError" class="p-12 text-center text-mute">Kit not found. <NuxtLink to="/" class="underline">Back to all kits</NuxtLink></div>
  <div v-else-if="state && plan" class="app-bg">
    <KitSteps :slug="slug" :name="state.name" step="review" :generated="!!state.generatedAt" />

    <div class="frame pt-16">
      <!-- Greeting -->
      <div>
        <p class="eyebrow">Step 2 of 6 · Review and generate</p>
        <h1 class="display type-heading mt-4">
          <template v-if="state.generatedAt">Update <em>{{ state.name }}'s</em> kit</template>
          <template v-else>Check the plan, then build <em>{{ state.name }}'s</em> kit</template>
        </h1>
        <p class="mt-5 max-w-xl type-body text-mute">
          Claude can check your files and instructions and ask what it needs to know. Answer below, attach a missing file if asked, then press generate. Nothing changes until you do.
        </p>
      </div>

    </div>

    <main class="frame grid grid-cols-1 gap-12 pb-32 pt-12 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-16">
      <div class="min-w-0">
        <!-- Questions -->
        <div v-if="blocking.length" class="mb-5 border border-hi bg-ink p-7">
          <div class="flex items-start gap-4">
            <span class="flex size-11 shrink-0 items-center justify-center rounded-none bg-hi text-ink">
              <svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 8v5M12 16.5v.01M10.3 3.9L2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /></svg>
            </span>
            <div class="min-w-0 flex-1">
              <h2 class="type-subtitle text-hi">{{ blocking.length === 1 ? "One thing to fix first" : `${blocking.length} things to fix first` }}</h2>
              <ul class="mt-2 flex flex-col gap-1.5 text-sm leading-relaxed text-fg">
                <li v-for="q in blocking" :key="q.text" class="flex gap-2"><span class="text-warn">•</span>{{ q.text }}</li>
              </ul>
              <NuxtLink :to="`/kits/${slug}`" class="btn-primary mt-5 py-2.5!">
                <span aria-hidden="true">←</span> Fix on the files page
              </NuxtLink>
            </div>
          </div>
        </div>
        <div v-if="warnings.length" class="mb-20 bg-panel p-6">
          <div class="flex items-start gap-3">
            <span class="flex size-9 shrink-0 items-center justify-center rounded-none bg-hi text-ink">
              <svg viewBox="0 0 24 24" class="size-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 11v5M12 7.5v.01M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z" /></svg>
            </span>
            <div class="min-w-0 flex-1">
              <h2 class="font-medium text-info">Good to know</h2>
              <ul class="mt-1.5 flex flex-col gap-1.5 text-sm leading-relaxed text-fg">
                <li v-for="q in warnings" :key="q.text" class="flex gap-2"><span class="text-info">•</span>{{ q.text }}</li>
              </ul>
            </div>
          </div>
        </div>

        <SetupQuestions
          :slug="slug"
          :questions="data?.questions ?? null"
          :stale="!!data?.questionsStale"
          :files="state.files"
          :has-guideline="state.files.some((f) => f.slot === 'guideline')"
          @changed="refresh()"
        />

        <!-- The plan -->
        <div class="flex items-baseline justify-between">
          <h2 class="type-title text-hi">Where each file goes</h2>
          <span class="text-sm text-mute">{{ plan.items.length }} {{ plan.items.length === 1 ? "file" : "files" }}</span>
        </div>

        <div v-if="!plan.items.length" class="mt-6 flex flex-col items-center gap-3 rounded-none border border-dashed border-line-2 px-6 py-12 text-center">
          <span class="type-subtitle text-hi">No files yet</span>
          <NuxtLink :to="`/kits/${slug}`" class="text-sm text-mute underline underline-offset-4 hover:text-fg">Add the brand files first</NuxtLink>
        </div>

        <div v-else class="mt-6 flex flex-col gap-5">
          <section v-for="g in groups" :key="g.slot.id" class="card p-6 md:p-7">
            <header class="flex items-center gap-3">
              <span class="flex size-10 shrink-0 items-center justify-center rounded-none bg-hi text-ink">
                <svg viewBox="0 0 24 24" class="size-4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="SLOT_HELP[g.slot.id]?.icon" /></svg>
              </span>
              <h3 class="flex-1 font-medium text-hi">{{ SLOT_HELP[g.slot.id]?.title ?? g.slot.label }}</h3>
              <span class="text-xs text-mute">{{ g.items.length }}</span>
            </header>
            <!-- Rows share the header's left edge (thumbnail = header icon) and the card's right edge. -->
            <ul class="mt-4 flex flex-col">
              <li v-for="item in shown(g)" :key="item.fileId" class="grid grid-cols-1 gap-2 border-t border-line py-3 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1.1fr)] sm:items-center sm:gap-4">
                <div class="flex min-w-0 items-center gap-3">
                  <img
                    v-if="isImage(item.originalPath)"
                    :src="preview(item.fileId)"
                    :alt="fileName(item.originalPath)"
                    class="size-10 shrink-0 rounded-none object-contain p-1 ring-1 ring-line"
                    style="background: repeating-conic-gradient(#f1eeeb 0 25%, #e9e9e9 0 50%) 0 0 / 10px 10px"
                  />
                  <span v-else class="flex size-10 shrink-0 items-center justify-center rounded-none bg-panel font-mono text-[10px] uppercase text-mute">{{ extOf(item.originalPath) }}</span>
                  <div class="min-w-0">
                    <div class="truncate text-sm text-fg" :title="item.originalPath">{{ fileName(item.originalPath) }}</div>
                    <div v-if="item.tag" class="mt-0.5 text-xs capitalize text-mute">{{ item.tag }}</div>
                  </div>
                </div>
                <span class="hidden text-mute sm:block" aria-hidden="true">→</span>
                <code class="block min-w-0 truncate rounded-none bg-hi/[0.03] px-2.5 py-1.5 font-mono text-xs ring-1 ring-line" :title="item.target"><span class="text-mute">{{ dirOf(item.target) }}</span><span class="text-hi">{{ fileName(item.target) }}</span></code>
              </li>
            </ul>
            <button v-if="g.items.length > FOLD" class="mt-3 text-sm text-mute underline-offset-4 transition-colors hover:text-fg hover:underline" @click="toggle(g.slot.id)">
              {{ open.has(g.slot.id) ? "Show fewer" : `Show all ${g.items.length}` }}
            </button>
          </section>
        </div>

        <UsagePanel class="mt-20" :usage="data?.usage ?? []" />
      </div>

      <!-- Generate -->
      <aside class="order-first lg:order-none lg:sticky lg:top-8 lg:self-start">
        <div class="card p-7">
          <!-- Header changes with the state -->
          <div class="flex items-center gap-4">
            <span
              class="relative flex size-14 shrink-0 items-center justify-center rounded-none"
              :class="generating ? 'bg-ink ring-1 ring-line-2' : blocking.length ? 'bg-ink ring-1 ring-hi text-hi' : state.generatedAt ? 'bg-hi text-ink' : 'bg-hi/[0.06] text-hi'"
            >
              <span v-if="generating" class="size-7 animate-spin rounded-full border-2 border-line-2 border-t-hi" aria-hidden="true" />
              <svg v-else-if="blocking.length" viewBox="0 0 24 24" class="size-6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 8v5M12 16.5v.01M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z" /></svg>
              <svg v-else-if="state.generatedAt" viewBox="0 0 24 24" class="size-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg>
              <svg v-else viewBox="0 0 24 24" class="size-6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8zM18 15l.9 2.1L21 18l-2.1.9L18 21l-.9-2.1L15 18l2.1-.9z" /></svg>
            </span>
            <div class="min-w-0">
              <div class="type-subtitle text-hi">
                {{ generating ? "Building the kit…" : blocking.length ? "Not ready yet" : justFinished ? "The kit is ready" : state.generatedAt ? "Kit is built" : "Ready to generate" }}
              </div>
              <div class="text-sm text-mute">
                <template v-if="generating">{{ clock }} · usually 1 to 4 minutes</template>
                <template v-else-if="blocking.length">Fix {{ blocking.length === 1 ? "one item" : `${blocking.length} items` }} first</template>
                <template v-else-if="state.generatedAt">Last built {{ new Date(state.generatedAt).toLocaleString() }}</template>
                <template v-else>Takes 1 to 4 minutes</template>
              </div>
            </div>
          </div>

          <p v-if="openAsk && !generating" class="mt-5 border-t border-line pt-4 text-sm text-mute">
            <span class="text-fg">{{ openAsk }} {{ openAsk === 1 ? "question is" : "questions are" }} still open.</span>
            Answer them above for a better kit, or generate now and decide later.
          </p>

          <!-- What happens -->
          <ol class="mt-6 flex flex-col">
            <li v-for="(st, i) in STAGES" :key="st.title" class="relative flex gap-3 pb-5 last:pb-0">
              <span v-if="i < STAGES.length - 1" class="absolute left-[11px] top-7 h-[calc(100%-1.5rem)] w-px" :class="stage > i ? 'bg-hi' : 'bg-line'" aria-hidden="true" />
              <span
                class="relative flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] transition-colors"
                :class="stage > i ? 'bg-ok text-ink' : stage === i ? 'bg-hi text-ink' : 'text-mute ring-1 ring-line-2'"
              >
                <template v-if="stage > i">✓</template>
                <span v-else-if="stage === i" class="size-2 animate-pulse rounded-full bg-ink" aria-hidden="true" />
                <template v-else>{{ i + 1 }}</template>
              </span>
              <div class="min-w-0">
                <div class="text-sm" :class="stage === i ? 'text-hi' : stage > i ? 'text-fg' : 'text-fg'">{{ st.title }}</div>
                <p class="mt-0.5 text-xs leading-relaxed text-mute">{{ st.text }}</p>
              </div>
            </li>
          </ol>

          <!-- Actions -->
          <div class="mt-6 flex flex-col gap-2">
            <template v-if="generating">
              <button
                class="btn-ghost w-full py-3!"
                :disabled="cancelling || !job?.cancellable"
                :title="job?.cancellable ? '' : 'The kit files are being written; this takes a few seconds.'"
                @click="cancel"
              >
                {{ cancelling ? "Cancelling…" : job?.cancellable ? "Cancel" : "Almost done…" }}
              </button>
            </template>
            <template v-else>
              <button
                class="w-full"
                :class="blocking.length || state.generatedAt ? 'btn-ghost py-3!' : 'btn-primary'"
                :disabled="blocking.length > 0"
                @click="approve"
              >
                {{ state.generatedAt ? "Generate again" : "Generate the kit" }}
              </button>
              <template v-if="state.generatedAt">
                <NuxtLink :to="`/site/${slug}`" target="_blank" class="btn-primary order-first w-full">
                  Open the brand site <span aria-hidden="true">↗</span>
                </NuxtLink>
                <NuxtLink :to="`/kits/${slug}/conflicts`" class="btn-ghost w-full py-3!">Next: settle conflicts <span aria-hidden="true">→</span></NuxtLink>
                <NuxtLink :to="`/kits/${slug}/skills`" class="flex w-full items-center justify-center gap-2 rounded-full px-5 py-2.5 text-sm text-mute transition-colors hover:text-fg">
                  AI skills and evals
                </NuxtLink>
              </template>
            </template>
          </div>
          <p v-if="state.generatedAt && !generating" class="mt-3 text-center text-xs text-mute">Generating again replaces the current kit. Facts and copy rules from the workshop are kept.</p>
          <p v-if="job?.status === 'cancelled' && !generating" class="mt-3 text-center text-xs text-mute">Cancelled. The kit was not changed.</p>

          <Transition name="fade">
            <div v-if="error" class="mt-4 flex items-start gap-3 rounded-none bg-bad/10 px-4 py-3 text-sm text-bad-fg">
              <span class="min-w-0 flex-1 break-words">{{ error }}</span>
              <button class="shrink-0 opacity-70 hover:opacity-100" aria-label="Dismiss" @click="error = ''">✕</button>
            </div>
          </Transition>
        </div>
      </aside>
    </main>
  </div>
</template>

<style scoped>
.fade-enter-active, .fade-leave-active { transition: opacity .25s ease, transform .25s ease; }
.fade-enter-from, .fade-leave-to { opacity: 0; transform: translateY(-4px); }
</style>
