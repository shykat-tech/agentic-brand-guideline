<script setup lang="ts">
/**
 * "Questions from the AI" on the review page: ask, answer (rich text or a chip), attach a file, skip.
 * Answers go to Claude when the kit is generated; open questions go to setup/conflicts.md.
 */
const props = defineProps<{ slug: string; questions: SetupQuestions | null; stale: boolean; files: IntakeFile[]; hasGuideline: boolean }>();
const emit = defineEmits<{ changed: [] }>();

const asking = ref(false);
const error = ref("");
const elapsed = ref(0);
const errText = (e: any) => e?.data?.statusMessage || e?.message || "Something went wrong";

async function ask() {
  asking.value = true;
  error.value = "";
  elapsed.value = 0;
  const t = setInterval(() => elapsed.value++, 1000);
  try {
    await $fetch(`/api/kits/${props.slug}/questions/ask`, { method: "POST" });
    emit("changed");
  } catch (e) {
    error.value = errText(e);
  } finally {
    clearInterval(t);
    asking.value = false;
  }
}

// ---------- Answers ----------

const items = computed(() => props.questions?.items ?? []);
const answers = reactive<Record<string, string>>({});
watch(items, (list) => list.forEach((q) => (answers[q.id] ??= q.answer)), { immediate: true });
const status = reactive<Record<string, "" | "saving" | "saved">>({});

async function patch(q: SetupQuestion, body: Record<string, unknown>) {
  status[q.id] = "saving";
  try {
    const next = await $fetch<SetupQuestion>(`/api/kits/${props.slug}/questions/${q.id}`, { method: "PATCH", body });
    Object.assign(q, next);
    status[q.id] = "saved";
    setTimeout(() => status[q.id] === "saved" && (status[q.id] = ""), 1800);
  } catch (e) {
    status[q.id] = "";
    error.value = errText(e);
  }
}
const saveAnswer = (q: SetupQuestion, text: string) => text !== q.answer && patch(q, { answer: text });
function useOption(q: SetupQuestion, option: string) {
  answers[q.id] = option;
  patch(q, { answer: option });
}

// ---------- Files ----------

const fileOf = (id: string) => props.files.find((f) => f.id === id);
const attachSlot = reactive<Record<string, SlotId>>({});
const uploading = ref<string | null>(null);
async function attach(q: SetupQuestion, ev: Event) {
  const input = ev.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  const slot = attachSlot[q.id] ?? q.needsFile ?? SLOTS.find((s) => s.accepts.includes(extOf(file.name)))?.id;
  if (!slot || !slotAccepts(slot, file.name)) {
    error.value = `${file.name} can't go in ${slot ? slotLabel(slot) : "any block"}. Pick the block it belongs to.`;
    return;
  }
  uploading.value = q.id;
  error.value = "";
  try {
    const form = new FormData();
    form.append("slot", slot);
    form.append("originalPath", file.name);
    form.append("file", file, file.name);
    const entry = await $fetch<IntakeFile>(`/api/kits/${props.slug}/upload`, { method: "POST", body: form });
    await patch(q, { addFile: entry.id });
    emit("changed");
  } catch (e) {
    error.value = errText(e);
  } finally {
    uploading.value = null;
  }
}
async function detach(q: SetupQuestion, id: string) {
  if (!confirm(`Remove ${fileOf(id)?.originalName ?? "this file"} from the kit?`)) return;
  await $fetch(`/api/kits/${props.slug}/files/${id}`, { method: "DELETE" });
  await patch(q, { removeFile: id });
  emit("changed");
}

const counts = computed(() => ({
  open: items.value.filter(isOpen).length,
  answered: items.value.filter(isAnswered).length,
  total: items.value.length,
}));
const shown = computed(() => [...items.value].sort((a, b) => Number(a.skipped) - Number(b.skipped)));
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
</script>

<template>
  <section class="mb-16">
    <div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
      <h2 class="type-title text-hi">Questions from the AI</h2>
      <span v-if="questions && counts.total" class="text-sm text-mute">{{ counts.answered }} of {{ counts.total - items.filter((q) => q.skipped).length }} answered</span>
    </div>

    <!-- Not asked yet -->
    <div v-if="!questions" class="card mt-6 flex flex-col gap-5 p-7 md:flex-row md:items-center">
      <span class="flex size-11 shrink-0 items-center justify-center bg-hi text-ink" aria-hidden="true">
        <svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 2.5-3 4.5M12 17.5v.01M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z" /></svg>
      </span>
      <div class="min-w-0 flex-1">
        <p class="text-fg">Let Claude check the files and your instructions before building.</p>
        <p class="mt-1 text-sm text-mute">It reads the guideline and asks only what changes the kit: which value is final, what's missing, what disagrees. Takes under a minute.</p>
      </div>
      <button class="btn-primary shrink-0" :disabled="asking || !hasGuideline" :title="hasGuideline ? '' : 'Add the guideline PDF first'" @click="ask">
        {{ asking ? `Reading… ${elapsed}s` : "Ask the AI" }}
      </button>
    </div>

    <template v-else>
      <div class="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-mute">
        <span>Asked {{ when(questions.askedAt) }}.</span>
        <span v-if="stale" class="text-fg">Files or instructions changed since then.</span>
        <button class="s-link text-fg underline decoration-line-2 underline-offset-4 hover:decoration-fg disabled:opacity-50" :disabled="asking" @click="ask">
          {{ asking ? `Reading… ${elapsed}s` : "Ask again" }}
        </button>
        <span class="text-xs">Answered questions are kept.</span>
      </div>

      <div v-if="!counts.total" class="mt-6 border border-line p-6 text-sm text-mute">No questions: the files and instructions answer everything Claude needed.</div>

      <ol class="mt-6 flex flex-col gap-4">
        <li v-for="(q, i) in shown" :key="q.id" class="card p-6 md:p-7" :class="q.skipped ? 'opacity-60' : ''">
          <div class="flex items-start gap-4">
            <span
              class="flex size-8 shrink-0 items-center justify-center text-sm"
              :class="isAnswered(q) ? 'bg-hi text-ink' : 'ring-1 ring-line-2 text-fg'"
            >{{ isAnswered(q) ? "✓" : i + 1 }}</span>
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-2">
                <span class="lbl">{{ q.topic }}</span>
                <span v-if="q.skipped" class="text-xs uppercase tracking-[0.04em] text-mute">· Skipped</span>
                <span v-else-if="isOpen(q)" class="text-xs uppercase tracking-[0.04em] text-fg">· Open</span>
              </div>
              <p class="mt-1.5 text-lg leading-snug text-hi">{{ q.question }}</p>
              <p class="mt-1.5 text-sm text-mute">{{ q.why }}</p>

              <template v-if="!q.skipped">
                <div v-if="q.options.length" class="mt-4 flex flex-wrap gap-2">
                  <button
                    v-for="o in q.options"
                    :key="o"
                    class="rounded-full px-3 py-1.5 text-sm transition-colors"
                    :class="answers[q.id] === o ? 'bg-hi text-ink' : 'text-fg ring-1 ring-line-2 hover:ring-hi'"
                    @click="useOption(q, o)"
                  >{{ o }}</button>
                </div>

                <RichText v-model="answers[q.id]" class="mt-4" compact label="Your answer" placeholder="Type your answer. Bold what matters most." :status="status[q.id]" @save="saveAnswer(q, $event)" />

                <!-- Files with the answer -->
                <ul v-if="q.fileIds.length" class="mt-3 flex flex-col">
                  <li v-for="id in q.fileIds" :key="id" class="flex items-center gap-3 border-t border-line py-2 text-sm">
                    <span class="flex h-7 w-11 shrink-0 items-center justify-center bg-panel font-mono text-[10px] uppercase text-mute">{{ extOf(fileOf(id)?.originalName ?? "") }}</span>
                    <span class="min-w-0 flex-1 truncate text-fg">{{ fileOf(id)?.originalName ?? "Removed file" }}</span>
                    <span class="text-xs text-mute">{{ slotLabel(fileOf(id)?.slot ?? null) }}</span>
                    <button class="px-2 text-xs text-mute hover:text-bad-fg" :aria-label="`Remove ${fileOf(id)?.originalName}`" @click="detach(q, id)">✕</button>
                  </li>
                </ul>

                <div class="mt-4 flex flex-wrap items-center gap-3 text-sm">
                  <label class="btn-ghost cursor-pointer py-2!" :class="uploading === q.id ? 'pointer-events-none opacity-60' : ''">
                    {{ uploading === q.id ? "Uploading…" : "Attach a file" }}
                    <input type="file" class="hidden" @change="attach(q, $event)" />
                  </label>
                  <label class="flex items-center gap-2 text-mute">
                    to
                    <select v-model="attachSlot[q.id]" class="field w-auto! py-1.5! text-sm">
                      <option :value="undefined">{{ q.needsFile ? slotLabel(q.needsFile) : "Pick by file type" }}</option>
                      <option v-for="s in SLOTS" :key="s.id" :value="s.id">{{ s.label }}</option>
                    </select>
                  </label>
                  <button class="ml-auto text-mute underline-offset-4 hover:text-fg hover:underline" @click="patch(q, { skipped: true })">Skip</button>
                </div>
              </template>
              <button v-else class="mt-3 text-sm text-fg underline decoration-line-2 underline-offset-4 hover:decoration-fg" @click="patch(q, { skipped: false })">Answer it after all</button>
            </div>
          </div>
        </li>
      </ol>

      <p v-if="counts.open" class="mt-4 text-sm text-mute">
        You can generate with open questions. They're listed in <code class="font-mono text-[13px] text-fg">setup/conflicts.md</code>, and AI tools ask before using what they cover.
      </p>
    </template>

    <p v-if="error" class="notice-bad mt-4">{{ error }}</p>
  </section>
</template>
