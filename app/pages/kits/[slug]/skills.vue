<script setup lang="ts">
const slug = useRoute().params.slug as string;
const { data, error: loadError } = await useFetch(`/api/kits/${slug}`);
const state = computed(() => data.value?.state);

type Skill = { kind: "make" | "review"; name: string; text: string };
type Rule = { id: string; area: string; question: string };
type EvalsData = {
  skills: Skill[];
  rules: Rule[];
  cases: EvalCase[];
  invalid: string[];
  latest: EvalRun | null;
  job: EvalJob | null;
  estimateUsd: number;
};
const { data: ev, refresh } = await useFetch<EvalsData>(`/api/kits/${slug}/evals`, { immediate: !!data.value?.state.generatedAt });

const SKILL_COPY = {
  make: {
    title: "Make",
    lede: "Writes and designs new work: posts, captions, emails, pages, slides. Uses only signed-off facts and the kit's wording, colors, fonts and logos.",
    ask: "“Write an Instagram caption for our Eid offer.”",
  },
  review: {
    title: "Review",
    lede: "Checks a draft against every rule in the rubric and returns a fix list: rule, the exact words, the problem and the approved fix.",
    ask: "“Is this post on-brand?”",
  },
} as const;

const openSkill = ref<string | null>(null);

// ---------- Running ----------

const running = computed(() => ev.value?.job?.status === "running");
const starting = ref(false);
const runError = ref("");
let timer: ReturnType<typeof setInterval> | null = null;
function poll() {
  timer ??= setInterval(async () => {
    await refresh();
    if (!running.value && timer) {
      clearInterval(timer);
      timer = null;
    }
  }, 2000);
}
onMounted(() => running.value && poll());
onBeforeUnmount(() => timer && clearInterval(timer));

async function run() {
  if (!ev.value) return;
  if (!confirm(`Run ${ev.value.cases.length} eval cases with Claude? This costs about $${ev.value.estimateUsd.toFixed(2)}.`)) return;
  starting.value = true;
  runError.value = "";
  try {
    await $fetch(`/api/kits/${slug}/evals/run`, { method: "POST" });
    await refresh();
    poll();
  } catch (e: any) {
    runError.value = e?.data?.statusMessage || e?.message || "Couldn't start the run";
  } finally {
    starting.value = false;
  }
}

// ---------- Results ----------

const results = computed(() => new Map((ev.value?.latest?.results ?? []).map((r) => [r.caseId, r])));
const ruleText = computed(() => new Map((ev.value?.rules ?? []).map((r) => [r.id, r.question])));
const reviewCases = computed(() => ev.value?.cases.filter((c) => c.kind === "review") ?? []);
const makeCases = computed(() => ev.value?.cases.filter((c) => c.kind === "make") ?? []);
const passedBy = (kind: "make" | "review") => {
  const list = (kind === "make" ? makeCases : reviewCases).value.map((c) => results.value.get(c.id)).filter(Boolean) as EvalResult[];
  return list.length ? { passed: list.filter((r) => r.pass).length, total: list.length } : null;
};
const openCase = ref<string | null>(null);
const toggle = (id: string) => (openCase.value = openCase.value === id ? null : id);
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
</script>

<template>
  <div v-if="loadError" class="p-12 text-center text-mute">Kit not found. <NuxtLink to="/" class="underline">Back to all kits</NuxtLink></div>
  <div v-else-if="state" class="app-bg">
    <KitSteps :slug="slug" :name="state.name" step="skills" :generated="!!state.generatedAt" />

    <div v-if="!state.generatedAt" class="frame pt-16">
      <p class="eyebrow">Step 5 of 6 · AI skills</p>
      <h1 class="display type-heading mt-4">Generate the kit first</h1>
      <p class="mt-5 max-w-xl type-body text-mute">The skills are built from the kit's files, so the kit has to exist first.</p>
      <NuxtLink :to="`/kits/${slug}/review`" class="btn-primary mt-8">Go to review and generate <span aria-hidden="true">→</span></NuxtLink>
    </div>

    <template v-else-if="ev">
      <div class="frame pt-16">
        <p class="eyebrow">Step 5 of 6 · AI skills</p>
        <h1 class="display type-heading mt-4">Two skills for <em>{{ state.name }}</em></h1>
        <p class="mt-5 max-w-2xl type-body text-mute">
          Install these in Claude (Settings → Capabilities → Skills) or any agent that reads skill folders. Each zip carries its instructions, the kit files it needs
          and the copy checker. They're rebuilt every time you generate or save facts and copy.
        </p>
      </div>

      <!-- Skills -->
      <section class="frame grid grid-cols-1 gap-5 pt-12 md:grid-cols-2">
        <article v-for="s in ev.skills" :key="s.kind" class="card flex flex-col p-7">
          <div class="flex items-center gap-3">
            <span class="flex size-9 items-center justify-center bg-hi text-ink" aria-hidden="true">
              <svg v-if="s.kind === 'make'" viewBox="0 0 20 20" class="size-4" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 16l1-4 8-8 3 3-8 8-4 1z" /></svg>
              <svg v-else viewBox="0 0 20 20" class="size-4" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 10.5l4 4 8-9" /></svg>
            </span>
            <h2 class="type-title text-hi">{{ SKILL_COPY[s.kind].title }}</h2>
            <span v-if="passedBy(s.kind)" class="ml-auto text-sm" :class="passedBy(s.kind)!.passed === passedBy(s.kind)!.total ? 'text-ok' : 'text-bad-fg'">
              {{ passedBy(s.kind)!.passed }} of {{ passedBy(s.kind)!.total }} evals passed
            </span>
          </div>
          <p class="mt-4 type-small text-mute">{{ SKILL_COPY[s.kind].lede }}</p>
          <p class="mt-3 type-small text-fg">Ask it: {{ SKILL_COPY[s.kind].ask }}</p>
          <code class="mt-5 block font-mono text-[13px] text-mute">{{ s.name }}</code>
          <div class="mt-6 flex flex-wrap gap-2 pt-1">
            <a :href="`/kit-skill/${slug}/${s.kind}.zip`" class="btn-primary">Download .zip <span aria-hidden="true">↓</span></a>
            <button class="btn" :aria-expanded="openSkill === s.kind" @click="openSkill = openSkill === s.kind ? null : s.kind">
              {{ openSkill === s.kind ? "Hide" : "View" }} SKILL.md
            </button>
          </div>
          <pre v-if="openSkill === s.kind" class="mt-5 max-h-[480px] overflow-auto border border-line bg-panel p-4 font-mono text-[12px] leading-relaxed whitespace-pre-wrap text-fg">{{ s.text }}</pre>
        </article>
      </section>

      <!-- Evals -->
      <main class="frame pb-32 pt-20">
        <div class="flex flex-wrap items-end gap-x-8 gap-y-4 border-b border-hi pb-5">
          <div class="min-w-0 flex-1">
            <h2 class="type-subtitle text-hi">Eval cases</h2>
            <p class="mt-2 max-w-2xl type-small text-mute">
              Review cases are drafts with one planted mistake; the review skill passes when it reports the mistake. Make cases are briefs; the make skill passes when
              its copy has no errors in the copy checker. Cases come from this kit's facts; add your own as JSON in <code class="font-mono text-[13px] text-fg">evals/cases/</code>.
            </p>
          </div>
          <div class="flex flex-col items-end gap-2">
            <button class="btn-primary" :disabled="running || starting || !ev.cases.length" @click="run">
              {{ running ? `Running ${ev.job!.done} of ${ev.job!.total || ev.cases.length}…` : starting ? "Starting…" : "Run evals" }}
            </button>
            <span class="text-xs text-mute">About ${{ ev.estimateUsd.toFixed(2) }} per run</span>
          </div>
        </div>

        <div v-if="running" class="h-1 bg-line" aria-hidden="true">
          <div class="h-full bg-hi transition-all duration-500" :style="{ width: `${((ev.job!.done || 0) / (ev.job!.total || ev.cases.length)) * 100}%` }" />
        </div>
        <p v-if="runError || ev.job?.status === 'failed'" class="notice-bad mt-4">{{ runError || ev.job?.error }}</p>
        <p v-if="ev.invalid.length" class="notice-bad mt-4">Couldn't read {{ ev.invalid.join(", ") }}. Check the JSON matches the other cases.</p>

        <p v-if="ev.latest" class="mt-5 text-sm text-mute">
          Last run {{ when(ev.latest.finishedAt) }}:
          <span :class="ev.latest.passed === ev.latest.total ? 'text-ok' : 'text-bad-fg'">{{ ev.latest.passed }} of {{ ev.latest.total }} passed</span>
          · ${{ ev.latest.costUsd.toFixed(2) }}
        </p>
        <p v-else class="mt-5 text-sm text-mute">Not run yet.</p>

        <template v-for="group in [{ label: 'Review skill', list: reviewCases }, { label: 'Make skill', list: makeCases }]" :key="group.label">
          <h3 v-if="group.list.length" class="lbl mt-10 mb-2">{{ group.label }}</h3>
          <ul class="border-t border-line">
            <li v-for="c in group.list" :key="c.id" class="border-b border-line">
              <button class="grid w-full grid-cols-[88px_minmax(0,1fr)_auto] items-center gap-4 py-4 text-left transition-colors hover:bg-hi/[0.03]" :aria-expanded="openCase === c.id" @click="toggle(c.id)">
                <span>
                  <span v-if="!results.get(c.id)" class="text-xs uppercase tracking-[0.04em] text-mute">Not run</span>
                  <span v-else-if="results.get(c.id)!.pass" class="tag-ok">Pass</span>
                  <span v-else class="tag-bad">Fail</span>
                </span>
                <span class="min-w-0">
                  <span class="block text-fg">{{ c.title }}</span>
                  <span class="block truncate text-sm text-mute">{{ results.get(c.id)?.summary ?? c.why }}</span>
                </span>
                <span class="flex items-center gap-3 text-sm text-mute">
                  <span v-for="e in c.expect" :key="e.quote" class="font-mono text-xs">{{ e.rule }}</span>
                  <span v-if="!c.id.startsWith('auto-')" class="text-xs uppercase tracking-[0.04em]">Custom</span>
                  <span aria-hidden="true">{{ openCase === c.id ? "−" : "+" }}</span>
                </span>
              </button>

              <div v-if="openCase === c.id" class="grid grid-cols-1 gap-6 pb-7 pl-0 md:grid-cols-2 md:pl-[104px]">
                <div>
                  <p class="lbl mb-2">{{ c.kind === "review" ? "Draft given to the skill" : "Brief" }}</p>
                  <p class="whitespace-pre-wrap border-l-2 border-line-2 pl-4 text-sm text-fg">{{ c.input }}</p>
                  <p class="mt-4 text-sm text-mute">{{ c.why }}</p>
                  <ul v-if="c.expect.length" class="mt-3 flex flex-col gap-1 text-sm">
                    <li v-for="e in c.expect" :key="e.quote"><span class="font-mono text-xs text-hi">{{ e.rule }}</span> <span class="text-fg">“{{ e.quote }}”</span> <span class="text-mute">· {{ ruleText.get(e.rule) }}</span></li>
                  </ul>
                </div>

                <div v-if="results.get(c.id)" class="min-w-0">
                  <template v-for="r in [results.get(c.id)!]" :key="r.caseId">
                    <p v-if="r.error" class="notice-bad">{{ r.error }}</p>
                    <template v-if="c.kind === 'review' && r.findings">
                      <p class="lbl mb-2">What the skill reported</p>
                      <p v-if="!r.findings.length" class="text-sm text-mute">No problems: “Ready to publish”.</p>
                      <ul class="flex flex-col gap-3">
                        <li v-for="(f, i) in r.findings" :key="i" class="text-sm">
                          <span class="font-mono text-xs text-hi">{{ f.rule }}</span>
                          <span class="ml-2 text-xs uppercase tracking-[0.04em]" :class="f.severity === 'error' ? 'text-bad-fg' : 'text-mute'">{{ f.severity }}</span>
                          <span class="block text-fg">“{{ f.quote }}”: {{ f.problem }}</span>
                          <span class="block text-mute">Fix: {{ f.fix }}</span>
                        </li>
                      </ul>
                      <p v-for="w in r.wrongRule ?? []" :key="w.quote" class="mt-3 text-sm text-mute">Reported “{{ w.quote }}” under {{ w.got }}, expected {{ w.expected }}.</p>
                    </template>
                    <template v-if="c.kind === 'make' && r.output !== undefined">
                      <p class="lbl mb-2">What the skill wrote</p>
                      <p class="whitespace-pre-wrap bg-panel p-4 text-sm text-fg">{{ r.output }}</p>
                      <p v-if="r.placeholders?.length" class="mt-3 text-sm text-mute">Left for a person to fill: {{ r.placeholders.join(", ") }}</p>
                      <ul v-if="r.checkerErrors?.length" class="mt-3 flex flex-col gap-1 text-sm">
                        <li v-for="(x, i) in r.checkerErrors" :key="i"><span class="font-mono text-xs text-bad-fg">{{ x.rule }}</span> <span class="text-fg">“{{ x.match }}”</span> <span class="text-mute">{{ x.message }}</span></li>
                      </ul>
                    </template>
                  </template>
                </div>
              </div>
            </li>
          </ul>
        </template>

        <div class="mt-16 flex justify-end">
          <NuxtLink :to="`/site/${slug}`" target="_blank" class="btn-ghost">Next: brand site <span aria-hidden="true">↗</span></NuxtLink>
        </div>
      </main>
    </template>
  </div>
</template>
