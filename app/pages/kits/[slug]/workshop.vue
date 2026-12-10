<script setup lang="ts">
import type { WorkshopColumn } from "~/components/WorkshopList.vue";

const slug = useRoute().params.slug as string;
const { data, error: loadError } = await useFetch(`/api/kits/${slug}`);
const state = computed(() => data.value?.state);

type Workshop = { name: string; facts: Facts; copyRules: WorkshopCopyRules; notes: WorkshopNotes };
const { data: ws } = await useFetch<Workshop>(`/api/kits/${slug}/workshop`, { immediate: !!data.value?.state.generatedAt });

// ---------- Editable copy of the workshop ----------

type Row = Record<string, any>;
const id = () => Math.random().toString(36).slice(2, 10);
const names = ref<Row[]>([]);
const addresses = ref<Row[]>([]);
const prices = ref<Row[]>([]);
const claims = ref<Row[]>([]);
const banned = ref<Row[]>([]);
const ctas = ref<Row[]>([]);
const lines = ref<Row[]>([]);
const limits = reactive<{ headline: number | null; body: number | null; cta: number | null }>({ headline: null, body: null, cta: null });
/** Not edited here yet; kept as they are. */
let requiredTerms: WorkshopCopyRules["requiredTerms"] = [];
/** The plain-text notes for each block. */
const notes = reactive<Record<NoteBlock, string>>({ names: "", addresses: "", prices: "", claims: "", banned: "", ctas: "", lines: "", limits: "" });

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
function load(w: Workshop) {
  names.value = clone(w.facts.names);
  addresses.value = clone(w.facts.addresses);
  prices.value = clone(w.facts.prices);
  claims.value = clone(w.facts.claims);
  banned.value = w.copyRules.bannedWords.map((b) => ({ id: id(), ...b }));
  ctas.value = w.copyRules.ctas.map((c) => ({ id: id(), ...c }));
  lines.value = w.copyRules.approvedLines.map((text) => ({ id: id(), text }));
  limits.headline = w.copyRules.lengthLimits.headline ?? null;
  limits.body = w.copyRules.lengthLimits.body ?? null;
  limits.cta = w.copyRules.lengthLimits.cta ?? null;
  requiredTerms = w.copyRules.requiredTerms;
  for (const k of NOTE_BLOCKS) notes[k] = w.notes?.[k] ?? "";
  saved.value = JSON.stringify(payload());
}

const num = (v: number | null) => (typeof v === "number" && v > 0 ? Math.round(v) : undefined);
function payload() {
  const strip = ({ id: _id, _new, ...rest }: Row) => rest;
  const fact = ({ _new, ...rest }: Row) => rest;
  return {
    facts: { names: names.value.map(fact), addresses: addresses.value.map(fact), prices: prices.value.map(fact), claims: claims.value.map(fact) },
    copyRules: {
      bannedWords: banned.value.map(strip),
      // Lines are stored as plain text: priority ones go first.
      approvedLines: [...lines.value].sort((a, b) => Number(!!b.priority) - Number(!!a.priority)).map((l) => l.text as string),
      ctas: ctas.value.map(strip),
      requiredTerms,
      lengthLimits: { headline: num(limits.headline), body: num(limits.body), cta: num(limits.cta) },
    },
    notes: { ...notes },
  };
}

const saved = ref("");
const dirty = computed(() => !!saved.value && JSON.stringify(payload()) !== saved.value);
if (ws.value) load(ws.value);

// ---------- Sign-off ----------

const signer = ref("");
onMounted(() => (signer.value = localStorage.getItem(`kit-signer-${slug}`) ?? ""));
watch(signer, (v) => localStorage.setItem(`kit-signer-${slug}`, v));

const KINDS: { kind: FactKind; rows: Ref<Row[]> }[] = [
  { kind: "names", rows: names },
  { kind: "addresses", rows: addresses },
  { kind: "prices", rows: prices },
  { kind: "claims", rows: claims },
];
const counts = computed(() => {
  let total = 0;
  let signed = 0;
  for (const { kind, rows } of KINDS) {
    for (const r of rows.value) {
      total++;
      if (signState(kind, r as FactEntry) === "signed") signed++;
    }
  }
  return { total, signed, open: total - signed };
});
function signAll() {
  const by = signer.value.trim();
  if (!by || !counts.value.open) return;
  if (!confirm(`Mark all ${counts.value.open} open facts as signed off by ${by}? Only do this if the client approved every one of them.`)) return;
  const on = new Date().toISOString().slice(0, 10);
  for (const { kind, rows } of KINDS) {
    for (const r of rows.value) if (signState(kind, r as FactEntry) !== "signed") r.signedOff = { by, on, key: signKey(kind, r as FactEntry) };
  }
}

// ---------- Save ----------

const saving = ref(false);
const error = ref("");
const savedAt = ref<string | null>(null);
async function save() {
  // Let a focused "list" field commit its value (it updates on change).
  (document.activeElement as HTMLElement | null)?.blur();
  await nextTick();
  saving.value = true;
  error.value = "";
  try {
    const res = await $fetch<Workshop>(`/api/kits/${slug}/workshop`, { method: "PUT", body: payload() });
    load(res);
    savedAt.value = new Date().toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  } catch (e: any) {
    error.value = e?.data?.statusMessage || e?.message || "Couldn't save";
  } finally {
    saving.value = false;
  }
}

const onKey = (e: KeyboardEvent) => {
  if ((e.metaKey || e.ctrlKey) && e.key === "s") {
    e.preventDefault();
    if (dirty.value && !saving.value) save();
  }
};
const beforeUnload = (e: BeforeUnloadEvent) => {
  if (dirty.value) e.preventDefault();
};
onMounted(() => {
  window.addEventListener("keydown", onKey);
  window.addEventListener("beforeunload", beforeUnload);
});
onBeforeUnmount(() => {
  window.removeEventListener("keydown", onKey);
  window.removeEventListener("beforeunload", beforeUnload);
});
onBeforeRouteLeave(() => (dirty.value ? confirm("You have unsaved changes. Leave without saving?") : true));

// ---------- Notes → rows ----------

/** The field that identifies a row, to skip what's already listed. */
const KEY: Record<Exclude<NoteBlock, "limits">, (r: Row) => string> = {
  names: (r) => r.official,
  addresses: (r) => r.value,
  prices: (r) => `${r.item}|${r.price}`,
  claims: (r) => r.claim,
  banned: (r) => r.phrase,
  ctas: (r) => r.text,
  lines: (r) => r.text,
};
const LISTS: Record<Exclude<NoteBlock, "limits">, Ref<Row[]>> = { names, addresses, prices, claims, banned, ctas, lines };
const norm = (v: string) => String(v ?? "").toLowerCase().replace(/\s+/g, " ").trim();

async function parseNotes(block: NoteBlock, text: string) {
  const res = await $fetch<any>(`/api/kits/${slug}/workshop/parse`, { method: "POST", body: { block, text } });
  if (block === "limits") {
    let added = 0;
    for (const k of ["headline", "body", "cta"] as const) {
      const v = res.limits?.[k];
      if (typeof v === "number" && v > 0 && limits[k] !== v) (limits[k] = v), added++;
    }
    return { added, updated: 0, leftover: res.leftover ?? "" };
  }
  const list = LISTS[block];
  const key = KEY[block];
  let added = 0;
  let updated = 0;
  for (const raw of res.rows ?? []) {
    const existing = list.value.find((r) => norm(key(r)) === norm(key(raw)));
    if (existing) {
      if (raw.priority && !existing.priority) (existing.priority = true), updated++;
      continue;
    }
    list.value.push({ ...NEW[block](), ...raw, priority: !!raw.priority, _new: true });
    added++;
  }
  return { added, updated, leftover: res.leftover ?? "" };
}
const parser = (block: NoteBlock) => (text: string) => parseNotes(block, text);
const limitsBusy = ref(false);
const limitsMsg = ref("");
async function parseLimits() {
  limitsBusy.value = true;
  limitsMsg.value = "";
  try {
    const r = await parseNotes("limits", notes.limits);
    limitsMsg.value = (r.added ? `${r.added} ${r.added === 1 ? "limit" : "limits"} filled in. Save to keep.` : "No new limits found.") + (r.leftover ? ` Not used: ${r.leftover}` : "");
  } catch (e: any) {
    limitsMsg.value = e?.data?.statusMessage || e?.message || "Couldn't read the notes";
  } finally {
    limitsBusy.value = false;
  }
}

const NOTE_EXAMPLES: Record<NoteBlock, string> = {
  names: "e.g. Always **Palmal Group** in full, PG only in tables. Never Palmal or Palmall.",
  addresses: "e.g. Head office: Palmal Tower, Dhaka 1212. Phone +880 2 5505 1234. **Only hello@palmalgroup.com for public use.**",
  prices: "e.g. Eid gift box BDT 1,250, online only, until 31 December.",
  claims: "e.g. **One of Bangladesh's largest knitwear exporters** (EPB 2025). Making clothes since 1984.",
  banned: "e.g. Never say world-class or cheap. **Don't call workers \"labour\"**, say \"our people\".",
  ctas: "e.g. Talk to our team (contact page, LinkedIn). See the collection (social posts).",
  lines: "e.g. **Made with care, since 1984.** People. Purpose. Progress.",
  limits: "e.g. Headlines up to 60 characters, body 280, buttons 24.",
};

// ---------- Lists ----------

const COLS: Record<string, WorkshopColumn[]> = {
  names: [
    { key: "official", label: "Official name", placeholder: "Palmal Group", width: "1.3fr" },
    { key: "short", label: "Short form allowed", placeholder: "PG", width: "0.8fr" },
    { key: "wrong", label: "Never write", placeholder: "Palmal, Palmall Group", type: "list", width: "1.2fr" },
    { key: "note", label: "Note", placeholder: "Optional", width: "1fr" },
  ],
  addresses: [
    { key: "label", label: "What", placeholder: "Head office", width: "0.7fr" },
    { key: "value", label: "Value", placeholder: "Full address, number or link", type: "area", width: "2fr" },
  ],
  prices: [
    { key: "item", label: "Item", placeholder: "Product or service", width: "1.2fr" },
    { key: "price", label: "Price", placeholder: "BDT 1,250", width: "0.7fr" },
    { key: "conditions", label: "Conditions", placeholder: "Eid offer, online only", width: "1.2fr" },
    { key: "validUntil", label: "Valid until", type: "date", width: "0.9fr" },
  ],
  claims: [
    { key: "claim", label: "Approved wording", placeholder: "One of Bangladesh's largest knitwear exporters", type: "area", width: "1.5fr" },
    { key: "proof", label: "Backed by", placeholder: "EPB export data 2025", type: "area", width: "1fr" },
  ],
  banned: [
    { key: "phrase", label: "Avoid", placeholder: "world-class", width: "1fr" },
    { key: "instead", label: "Say instead", placeholder: "Show the proof: a number, an award or a client.", width: "1.6fr" },
  ],
  ctas: [
    { key: "text", label: "Call to action", placeholder: "Talk to our team", width: "1fr" },
    { key: "use", label: "Where it's used", placeholder: "Contact page, LinkedIn posts", width: "1.4fr" },
  ],
  lines: [{ key: "text", label: "Line", placeholder: "Made with *care*, since 1984" }],
};
const NEW = {
  names: () => ({ id: id(), official: "", short: "", wrong: [], note: "", signedOff: null }),
  addresses: () => ({ id: id(), label: "", value: "", signedOff: null }),
  prices: () => ({ id: id(), item: "", price: "", conditions: "", validUntil: "", signedOff: null }),
  claims: () => ({ id: id(), claim: "", proof: "", signedOff: null }),
  banned: () => ({ id: id(), phrase: "", instead: "" }),
  ctas: () => ({ id: id(), text: "", use: "" }),
  lines: () => ({ id: id(), text: "" }),
};
</script>

<template>
  <div v-if="loadError" class="p-12 text-center text-mute">Kit not found. <NuxtLink to="/" class="underline">Back to all kits</NuxtLink></div>
  <div v-else-if="state" class="app-bg">
    <KitSteps :slug="slug" :name="state.name" step="workshop" :generated="!!state.generatedAt" />

    <div v-if="!state.generatedAt" class="frame pt-16">
      <p class="eyebrow">Step 4 of 6 · Facts and copy</p>
      <h1 class="display type-heading mt-4">Generate the kit first</h1>
      <p class="mt-5 max-w-xl type-body text-mute">Facts and copy rules are saved into the kit, so it has to exist before you can fill them in.</p>
      <NuxtLink :to="`/kits/${slug}/review`" class="btn-primary mt-8">Go to review and generate <span aria-hidden="true">→</span></NuxtLink>
    </div>

    <template v-else-if="ws">
      <div class="frame pt-16">
        <p class="eyebrow">Step 4 of 6 · Facts and copy</p>
        <h1 class="display type-heading mt-4">What <em>{{ state.name }}</em> can say</h1>
        <p class="mt-5 max-w-2xl type-body text-mute">
          Fill this in during the client workshop. Write each block in your own words, bold what matters most, and press "Turn into rows": the AI adds the rows for you to check. Only facts the client has signed off are given to AI tools as usable; the rest are listed as "do not use yet".
          Saving writes <code class="font-mono text-[13px] text-fg">system/facts.json</code>, <code class="font-mono text-[13px] text-fg">system/copy-rules.json</code>
          and regenerates <code class="font-mono text-[13px] text-fg">brand/facts.md</code>.
        </p>
      </div>

      <main class="frame grid grid-cols-1 gap-12 pb-32 pt-12 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-16">
        <div class="flex min-w-0 flex-col gap-5">
          <div class="flex items-baseline justify-between">
            <h2 class="type-title text-hi">Facts</h2>
            <span class="text-sm text-mute">Each one needs the client's sign-off</span>
          </div>
          <WorkshopList v-model="names" v-model:notes="notes.names" :parse="parser('names')" :notes-placeholder="NOTE_EXAMPLES.names" title="Names" kind="names" :signer="signer" :columns="COLS.names!" :new-row="NEW.names" add-label="Add a name"
            hint="Company, brand, product and team names, written exactly as they must appear. Wrong forms are what the copy checker will flag." />
          <WorkshopList v-model="addresses" v-model:notes="notes.addresses" :parse="parser('addresses')" :notes-placeholder="NOTE_EXAMPLES.addresses" title="Addresses and contact" kind="addresses" :signer="signer" :columns="COLS.addresses!" :new-row="NEW.addresses" add-label="Add an address or contact"
            hint="Offices, phone numbers, email addresses, website and social handles that may appear in public material." />
          <WorkshopList v-model="prices" v-model:notes="notes.prices" :parse="parser('prices')" :notes-placeholder="NOTE_EXAMPLES.prices" title="Prices" kind="prices" :signer="signer" :columns="COLS.prices!" :new-row="NEW.prices" add-label="Add a price"
            hint="Only prices that may be published. Add an end date for offers so nobody uses an expired price." />
          <WorkshopList v-model="claims" v-model:notes="notes.claims" :parse="parser('claims')" :notes-placeholder="NOTE_EXAMPLES.claims" title="Claims" kind="claims" :signer="signer" :columns="COLS.claims!" :new-row="NEW.claims" add-label="Add a claim"
            hint="Claims like “largest”, “first” or “40 years”, in the exact approved wording, with what backs each one up." />

          <div class="mt-12 flex items-baseline justify-between">
            <h2 class="type-title text-hi">Copy rules</h2>
            <span class="text-sm text-mute">+ Voice tier</span>
          </div>
          <WorkshopList v-model="banned" v-model:notes="notes.banned" :parse="parser('banned')" :notes-placeholder="NOTE_EXAMPLES.banned" title="Words to avoid" :columns="COLS.banned!" :new-row="NEW.banned" add-label="Add a word or phrase"
            hint="Replaces COdesign's starter list in the tile builder and copy checker. Say what to write instead, so the fix is clear." />
          <WorkshopList v-model="ctas" v-model:notes="notes.ctas" :parse="parser('ctas')" :notes-placeholder="NOTE_EXAMPLES.ctas" title="Calls to action" :columns="COLS.ctas!" :new-row="NEW.ctas" add-label="Add a call to action"
            hint="The approved wording for buttons and sign-offs." />
          <WorkshopList v-model="lines" no-priority v-model:notes="notes.lines" :parse="parser('lines')" :notes-placeholder="NOTE_EXAMPLES.lines" title="Approved lines" :columns="COLS.lines!" :new-row="NEW.lines" add-label="Add a line"
            hint="Taglines and headlines people can reuse. In the tile builder, wrap the italic payoff word in *asterisks*." />

          <section class="card-soft p-6 md:p-7">
            <h3 class="type-subtitle text-hi">Length limits</h3>
            <p class="mt-1.5 text-sm text-mute">In characters. Leave blank for no limit.</p>
            <div class="mt-5">
              <RichText v-model="notes.limits" compact label="In your own words" :placeholder="NOTE_EXAMPLES.limits" />
              <div class="mt-3 flex items-center gap-4">
                <button class="btn py-2!" :disabled="limitsBusy || !notes.limits.trim()" @click="parseLimits">{{ limitsBusy ? "Reading…" : "Fill in the limits" }}</button>
                <span v-if="limitsMsg" class="text-sm text-fg">{{ limitsMsg }}</span>
              </div>
            </div>
            <div class="mt-5 grid grid-cols-3 gap-3">
              <label v-for="k in (['headline', 'body', 'cta'] as const)" :key="k" class="block">
                <span class="lbl mb-1 block">{{ k === "cta" ? "Call to action" : k }}</span>
                <input v-model.number="limits[k]" type="number" min="1" class="field" placeholder="—" />
              </label>
            </div>
          </section>
        </div>

        <!-- Sign-off and save -->
        <aside class="order-first lg:order-none lg:sticky lg:top-8 lg:self-start">
          <div class="card p-7">
            <div class="flex items-baseline justify-between">
              <span class="display text-[40px] leading-none">{{ counts.signed }}<span class="text-mute"> / {{ counts.total }}</span></span>
              <span class="text-sm text-mute">facts signed off</span>
            </div>
            <div class="mt-4 h-1.5 overflow-hidden rounded-full bg-line">
              <div class="h-full rounded-full bg-ok transition-all duration-500" :style="{ width: counts.total ? `${(counts.signed / counts.total) * 100}%` : '0%' }" />
            </div>

            <label class="mt-7 block">
              <span class="lbl mb-1.5 block">Signed off by</span>
              <input v-model="signer" class="field" placeholder="Client contact, e.g. Head of Marketing" />
            </label>
            <p class="mt-2 text-xs leading-relaxed text-mute">Mark a fact signed off only when this person approved it, in the workshop or in writing.</p>
            <button v-if="counts.open" class="btn mt-3 w-full justify-center" :disabled="!signer.trim()" @click="signAll">Sign off all {{ counts.open }} open</button>

            <button class="btn-primary mt-7 w-full" :disabled="!dirty || saving" @click="save">
              {{ saving ? "Saving…" : dirty ? "Save changes" : "Saved" }}
            </button>
            <p class="mt-2 text-center text-xs text-mute">
              <template v-if="dirty">Unsaved changes · Ctrl+S</template>
              <template v-else-if="savedAt">Saved at {{ savedAt }}. facts.md and the changelog are updated.</template>
              <template v-else-if="ws.facts.updatedAt">Last saved {{ new Date(ws.facts.updatedAt).toLocaleString() }}</template>
              <template v-else>Nothing saved yet</template>
            </p>
            <Transition name="fade">
              <div v-if="error" class="mt-4 flex items-start gap-3 rounded-none bg-bad/10 px-4 py-3 text-sm text-bad-fg">
                <span class="min-w-0 flex-1 break-words">{{ error }}</span>
                <button class="shrink-0 opacity-70 hover:opacity-100" aria-label="Dismiss" @click="error = ''">✕</button>
              </div>
            </Transition>

            <div class="mt-6 flex flex-col gap-1 border-t border-line pt-5 text-sm">
              <a :href="`/kit-workshop/${slug}/questionnaire.md`" class="flex items-center justify-between rounded-none px-3 py-2 text-fg transition-colors hover:bg-hi/[0.04] hover:text-hi">
                Questionnaire for the client <span class="text-mute">.md ↓</span>
              </a>
              <NuxtLink :to="`/site/${slug}/facts`" target="_blank" class="flex items-center justify-between rounded-none px-3 py-2 text-fg transition-colors hover:bg-hi/[0.04] hover:text-hi">
                Facts on the brand site <span class="text-mute" aria-hidden="true">↗</span>
              </NuxtLink>
            </div>
            <NuxtLink :to="`/kits/${slug}/skills`" class="btn-ghost mt-5 w-full">Next: AI skills <span aria-hidden="true">→</span></NuxtLink>
          </div>
        </aside>
      </main>
    </template>
  </div>
</template>
