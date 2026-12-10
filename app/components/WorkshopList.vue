<script setup lang="ts">
/**
 * One editable list on the workshop page: rows of fields, add and remove.
 * With `kind`, each row also carries a client sign-off (facts only).
 */
export interface WorkshopColumn {
  key: string;
  label: string;
  placeholder?: string;
  /** text (default), area (multi-line), list (comma-separated into an array), date */
  type?: "text" | "area" | "list" | "date";
  /** CSS grid track, e.g. "2fr". */
  width?: string;
}

const props = defineProps<{
  title: string;
  hint?: string;
  columns: WorkshopColumn[];
  addLabel: string;
  newRow: () => Record<string, any>;
  kind?: FactKind;
  signer?: string;
  /** Example for the notes box. */
  notesPlaceholder?: string;
  /** Turns the notes into rows (the page merges them in). */
  parse?: (text: string) => Promise<{ added: number; updated: number; leftover: string }>;
  /** Hide the priority toggle (for lists stored as plain text). */
  noPriority?: boolean;
}>();
const rows = defineModel<Record<string, any>[]>({ required: true });
const notes = defineModel<string>("notes", { default: "" });

const parsing = ref(false);
const parseMsg = ref("");
const parseErr = ref("");
async function turnIntoRows() {
  if (!props.parse || !notes.value.trim()) return;
  parsing.value = true;
  parseMsg.value = parseErr.value = "";
  try {
    const r = await props.parse(notes.value);
    const bits = [
      r.added ? `${r.added} new ${r.added === 1 ? "row" : "rows"} added below. Check ${r.added === 1 ? "it" : "them"}, then sign off and save.` : "No new rows: everything in the notes is already listed.",
      r.updated ? `${r.updated} existing ${r.updated === 1 ? "row" : "rows"} marked priority.` : "",
      r.leftover ? `Not turned into rows: ${r.leftover}` : "",
    ];
    parseMsg.value = bits.filter(Boolean).join(" ");
  } catch (e: any) {
    parseErr.value = e?.data?.statusMessage || e?.message || "Couldn't read the notes";
  } finally {
    parsing.value = false;
  }
}

const grid = computed(() => ({ gridTemplateColumns: props.columns.map((c) => c.width ?? "1fr").join(" ") }));

function add() {
  rows.value.push(props.newRow());
  nextTick(() => {
    const inputs = document.querySelectorAll<HTMLElement>(`[data-list="${props.title}"] [data-first]`);
    inputs[inputs.length - 1]?.focus();
  });
}
function remove(i: number) {
  const r = rows.value[i]!;
  const filled = props.columns.some((c) => (Array.isArray(r[c.key]) ? r[c.key].length : String(r[c.key] ?? "").trim()));
  if (filled && r.signedOff && !confirm("This entry is signed off by the client. Remove it?")) return;
  rows.value.splice(i, 1);
}

const splitList = (v: string) => v.split(",").map((s) => s.trim()).filter(Boolean);
const today = () => new Date().toISOString().slice(0, 10);
const state = (r: Record<string, any>) => (props.kind ? signState(props.kind, r as FactEntry) : "open");
function signOff(r: Record<string, any>) {
  if (!props.kind || !props.signer?.trim()) return;
  r.signedOff = { by: props.signer.trim(), on: today(), key: signKey(props.kind, r as FactEntry) };
}
const when = (iso: string) => new Date(iso + "T00:00:00").toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
</script>

<template>
  <section class="card-soft p-6 md:p-7" :data-list="title">
    <div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h3 class="type-subtitle text-hi">{{ title }}</h3>
      <span class="text-sm text-mute">{{ rows.length ? `${rows.length} ${rows.length === 1 ? "entry" : "entries"}` : "None yet" }}</span>
    </div>
    <p v-if="hint" class="mt-1.5 max-w-2xl text-sm leading-relaxed text-mute">{{ hint }}</p>

    <!-- Plain-text notes, turned into rows by the AI -->
    <div v-if="parse" class="mt-5">
      <RichText v-model="notes" compact label="In your own words" :placeholder="notesPlaceholder" />
      <div class="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <button class="btn py-2!" :disabled="parsing || !notes.trim()" @click="turnIntoRows">
          {{ parsing ? "Reading…" : "Turn into rows" }}
        </button>
        <span class="text-xs text-mute">Bold marks what matters most: those rows get priority.</span>
      </div>
      <p v-if="parseMsg" class="mt-3 border-l-2 border-hi pl-3 text-sm text-fg">{{ parseMsg }}</p>
      <p v-if="parseErr" class="notice-bad mt-3">{{ parseErr }}</p>
    </div>

    <div v-if="rows.length" class="mt-5">
      <!-- Column labels (wide screens) -->
      <div class="hidden gap-3 pb-2 pr-10 md:grid" :style="grid">
        <span v-for="c in columns" :key="c.key" class="lbl">{{ c.label }}</span>
      </div>

      <div v-for="(r, i) in rows" :key="r.id" class="border-t border-line py-3 first:border-0 md:first:pt-0" :class="r._new ? 'new-row' : ''">
        <div class="flex items-start gap-2">
          <div class="grid min-w-0 flex-1 grid-cols-1 gap-2 md:gap-3 md:[grid-template-columns:var(--cols)]" :style="{ '--cols': grid.gridTemplateColumns }">
            <label v-for="(c, ci) in columns" :key="c.key" class="block min-w-0">
              <span class="lbl mb-1 block md:hidden">{{ c.label }}</span>
              <textarea
                v-if="c.type === 'area'"
                v-model="r[c.key]"
                rows="2"
                class="field resize-y leading-relaxed"
                :placeholder="c.placeholder"
                :data-first="ci === 0 ? '' : undefined"
              />
              <input
                v-else-if="c.type === 'list'"
                :value="(r[c.key] ?? []).join(', ')"
                class="field"
                :placeholder="c.placeholder"
                :data-first="ci === 0 ? '' : undefined"
                @change="r[c.key] = splitList(($event.target as HTMLInputElement).value)"
              />
              <input
                v-else
                v-model="r[c.key]"
                :type="c.type === 'date' ? 'date' : 'text'"
                class="field"
                :placeholder="c.placeholder"
                :data-first="ci === 0 ? '' : undefined"
              />
            </label>
          </div>
          <button class="mt-1.5 flex size-8 shrink-0 items-center justify-center rounded-full text-mute transition-colors hover:bg-hi/[0.05] hover:text-bad-fg" :aria-label="`Remove ${title} entry ${i + 1}`" @click="remove(i)">✕</button>
        </div>

        <!-- Priority, sign-off (facts only), new-row marker -->
        <div v-if="kind || !noPriority || r._new" class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <span v-if="r._new" class="text-hi">New from your notes ·</span>
          <button
            v-if="!noPriority"
            class="rounded-full px-2 py-0.5 text-[11px] uppercase tracking-[0.04em] transition-colors"
            :class="r.priority ? 'bg-hi text-ink' : 'text-mute ring-1 ring-line-2 hover:text-fg'"
            :aria-pressed="!!r.priority"
            title="Priority: matters most to the client. Listed first, and AI tools treat breaking it as an error."
            @click="r.priority = !r.priority"
          >{{ r.priority ? "★ Priority" : "☆ Priority" }}</button>
          <template v-if="kind">
          <template v-if="state(r) === 'signed'">
            <span class="tag-ok">Signed off</span>
            <span class="text-mute">by {{ r.signedOff.by }} · {{ when(r.signedOff.on) }}</span>
            <button class="text-mute underline decoration-line-2 underline-offset-4 hover:text-fg" @click="r.signedOff = null">Undo</button>
          </template>
          <template v-else>
            <span class="tag-warn">{{ state(r) === "changed" ? "Changed after sign-off" : "Not signed off" }}</span>
            <button
              class="text-fg underline decoration-line-2 underline-offset-4 hover:text-hi disabled:cursor-not-allowed disabled:no-underline disabled:opacity-40"
              :disabled="!signer?.trim()"
              :title="signer?.trim() ? '' : 'Enter who is signing off first (right-hand panel).'"
              @click="signOff(r)"
            >
              {{ state(r) === "changed" ? "Sign off again" : "Mark signed off" }}{{ signer?.trim() ? ` by ${signer.trim()}` : "" }}
            </button>
          </template>
          </template>
        </div>
      </div>
    </div>

    <button class="btn mt-5" @click="add"><span aria-hidden="true">+</span> {{ addLabel }}</button>
  </section>
</template>

<style scoped>
/* Rows just added from the notes stand out until the page is saved. */
.new-row { box-shadow: inset 2px 0 0 var(--color-hi); padding-left: 12px; }
</style>
