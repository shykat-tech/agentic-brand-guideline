<script setup lang="ts">
const slug = useRoute().params.slug as string;
const { data: site, error } = await useFetch(`/api/kits/${slug}/site`);
useHead({ title: computed(() => (site.value ? `Copy check · ${site.value.name}` : "Copy check")) });

type Kind = "any" | "headline" | "body" | "cta";
const KINDS: [Kind, string][] = [
  ["any", "Any text"],
  ["headline", "Headline"],
  ["body", "Body"],
  ["cta", "Call to action"],
];
const text = ref("");
const kind = ref<Kind>("any");

const findings = computed<CopyFinding[]>(() =>
  site.value
    ? checkCopy([{ id: "text", label: KINDS.find(([k]) => k === kind.value)![1], text: text.value, kind: kind.value }], {
        facts: site.value.facts,
        copyRules: site.value.copyRules,
      })
    : [],
);
const totals = computed(() => summarize(findings.value));

// ---------- Text with the problems marked ----------

const segments = computed(() => {
  const out: { text: string; i: number | null }[] = [];
  let pos = 0;
  findings.value.forEach((f, i) => {
    if (f.start < pos || f.end <= f.start) return; // overlapping or empty: shown in the list only
    if (f.start > pos) out.push({ text: text.value.slice(pos, f.start), i: null });
    out.push({ text: text.value.slice(f.start, f.end), i });
    pos = f.end;
  });
  if (pos < text.value.length) out.push({ text: text.value.slice(pos), i: null });
  return out;
});

const area = ref<HTMLTextAreaElement | null>(null);
const focused = ref<number | null>(null);
function select(i: number) {
  const f = findings.value[i];
  if (!f || !area.value) return;
  focused.value = i;
  area.value.focus();
  area.value.setSelectionRange(f.start, f.end);
}

// ---------- What the check uses ----------

const sources = computed(() => {
  if (!site.value) return [];
  const { facts, copyRules } = site.value;
  const count = (kind: FactKind) => (facts[kind] as FactEntry[]).filter((e) => signState(kind, e) === "signed").length;
  const limits = Object.entries(copyRules.lengthLimits).filter(([, v]) => v);
  return [
    { label: "Words to avoid", value: copyRules.bannedWords.length ? `${copyRules.bannedWords.length} from the kit` : "COdesign's starter list, until the kit has its own" },
    { label: "Names", value: `${count("names")} approved` },
    { label: "Prices and offers", value: `${count("prices")} approved` },
    { label: "Claims", value: `${count("claims") + copyRules.approvedLines.length} approved` },
    { label: "Contact details", value: `${count("addresses")} approved` },
    { label: "Calls to action", value: copyRules.ctas.length ? `${copyRules.ctas.length} approved` : "Not set" },
    { label: "Length limits", value: limits.length ? limits.map(([k, v]) => `${k === "cta" ? "CTA" : k} ${v}`).join(", ") : "Not set" },
  ];
});

function example() {
  const n = site.value?.name ?? "We";
  kind.value = "any";
  text.value = `${n} brings world-class quality to every order.\nBest prices in Bangladesh: only Tk 999 this Eid!\nCall 01711-000000 to order.`;
}

const copied = ref(false);
async function copy() {
  await navigator.clipboard.writeText(text.value);
  copied.value = true;
  setTimeout(() => (copied.value = false), 1500);
}
</script>

<template>
  <div v-if="error" class="app-bg p-12 text-center text-mute">{{ (error.data as { statusMessage?: string } | undefined)?.statusMessage || "This brand site isn't available." }}</div>
  <div v-else-if="site" class="app-bg">
    <div class="frame pt-8">
      <NuxtLink :to="`/site/${slug}`" class="inline-flex items-center gap-2 text-sm text-mute transition-colors hover:text-hi">
        <span aria-hidden="true">←</span> {{ site.name }} brand site
      </NuxtLink>
      <p class="eyebrow mt-12">Brand-safe copy</p>
      <h1 class="display type-heading mt-3">Copy <em>check</em></h1>
      <p class="mt-4 max-w-2xl type-body text-mute">
        Paste a post, email or page. It's checked against {{ site.name }}'s approved names, prices, claims, contact details and words to avoid.
        The check runs in your browser; nothing is sent anywhere.
      </p>
    </div>

    <main class="frame grid grid-cols-1 gap-10 pb-32 pt-10 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-12">
      <div class="min-w-0">
        <div class="flex flex-wrap items-center gap-2">
          <button v-for="[k, label] in KINDS" :key="k" class="chip" :aria-pressed="kind === k" @click="kind = k">{{ label }}</button>
          <button class="ml-auto text-sm text-mute underline decoration-line-2 underline-offset-4 hover:text-fg" @click="example">Try an example</button>
        </div>
        <textarea
          ref="area"
          v-model="text"
          rows="10"
          class="field mt-4 min-h-64 resize-y rounded-none! px-5! py-4! text-[16px]! leading-relaxed"
          placeholder="Paste your draft here"
          aria-label="Draft to check"
          spellcheck="true"
        />

        <section v-if="text.trim()" class="card-soft mt-5 p-6">
          <h2 class="lbl">Your text, with problems marked</h2>
          <p class="mt-3 whitespace-pre-wrap break-words text-[16px] leading-[1.8] text-fg">
            <template v-for="(s, j) in segments" :key="j">
              <button
                v-if="s.i !== null"
                class="rounded-none px-0.5 underline decoration-2 underline-offset-4 transition-colors"
                :class="[
                  findings[s.i]!.severity === 'error' ? 'bg-bad text-hi decoration-bad' : 'bg-ink ring-1 ring-hi text-hi decoration-warn',
                  focused === s.i ? 'ring-1 ring-hi/60' : '',
                ]"
                :title="findings[s.i]!.message"
                @click="select(s.i)"
              >{{ s.text }}</button>
              <template v-else>{{ s.text }}</template>
            </template>
          </p>
        </section>
      </div>

      <aside class="lg:sticky lg:top-8 lg:self-start">
        <div class="card p-6">
          <div class="flex items-center gap-4">
            <span
              class="flex size-12 shrink-0 items-center justify-center rounded-none text-lg"
              :class="!text.trim() ? 'bg-line text-mute' : totals.errors ? 'bg-bad text-white' : totals.warnings ? 'bg-ink ring-1 ring-hi text-hi' : 'bg-hi text-ink'"
              aria-hidden="true"
            >{{ !text.trim() ? "…" : totals.errors ? "×" : totals.warnings ? "!" : "✓" }}</span>
            <div>
              <div class="type-subtitle text-hi">
                <template v-if="!text.trim()">Waiting for text</template>
                <template v-else-if="totals.errors">{{ totals.errors }} to fix</template>
                <template v-else-if="totals.warnings">{{ totals.warnings }} to check</template>
                <template v-else>Looks on-brand</template>
              </div>
              <div class="text-sm text-mute">
                <template v-if="text.trim() && totals.errors && totals.warnings">and {{ totals.warnings }} to check</template>
                <template v-else-if="text.trim()">{{ text.length }} characters</template>
                <template v-else>Results appear as you type</template>
              </div>
            </div>
          </div>

          <ol v-if="findings.length" class="mt-5 flex flex-col gap-1.5">
            <li v-for="(f, i) in findings" :key="i">
              <button
                class="flex w-full gap-3 rounded-none px-3 py-2.5 text-left transition-colors"
                :class="[f.severity === 'error' ? 'bg-bad/[0.06] ring-1 ring-bad/40 hover:bg-bad/[0.1]' : 'bg-panel hover:bg-mist', focused === i ? 'ring-1 ring-line-2' : '']"
                @click="select(i)"
              >
                <span
                  class="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold"
                  :class="f.severity === 'error' ? 'bg-bad text-white' : 'bg-ink ring-1 ring-hi text-hi'"
                >{{ f.severity === "error" ? "×" : "!" }}</span>
                <span class="min-w-0">
                  <span class="block text-[11px] uppercase tracking-[0.1em] text-mute">{{ RULE_LABELS[f.rule] }} · line {{ f.line }}</span>
                  <span class="mt-0.5 block text-sm text-hi">{{ f.message }}</span>
                  <span class="mt-1 block text-xs leading-relaxed text-fg/80">{{ f.fix }}</span>
                </span>
              </button>
            </li>
          </ol>

          <button v-if="text.trim()" class="btn mt-5 w-full justify-center" :disabled="totals.errors > 0" :title="totals.errors ? 'Fix the errors first' : ''" @click="copy">
            {{ copied ? "Copied" : totals.errors ? "Fix the errors to copy" : "Copy text" }}
          </button>
        </div>

        <details class="card-soft group mt-4 p-5">
          <summary class="flex cursor-pointer list-none items-center justify-between text-sm text-fg">
            What it checks against
            <span class="text-mute transition-transform group-open:rotate-45" aria-hidden="true">+</span>
          </summary>
          <dl class="mt-4 flex flex-col gap-2 text-sm">
            <div v-for="s in sources" :key="s.label" class="flex justify-between gap-4 border-t border-line pt-2">
              <dt class="text-mute">{{ s.label }}</dt>
              <dd class="text-right text-fg">{{ s.value }}</dd>
            </div>
          </dl>
          <p class="mt-4 text-xs leading-relaxed text-mute">
            Only facts the client has signed off count as approved. Tone of voice isn't checked here; ask the review skill or a person.
          </p>
        </details>
      </aside>
    </main>
  </div>
</template>
