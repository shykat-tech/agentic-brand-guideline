<script setup lang="ts">
import { readZip, type ZipEntry } from "~/utils/zip";

const slug = useRoute().params.slug as string;
const { data, refresh, error: loadError } = await useFetch(`/api/kits/${slug}`);
const state = computed(() => data.value?.state);
const questions = computed(() => data.value?.plan.questions ?? []);
const blocking = computed(() => questions.value.filter((q) => q.level === "block"));
const warnings = computed(() => questions.value.filter((q) => q.level === "warn"));

const error = ref("");
const busy = ref("");
const zipEntries = ref<ZipEntry[] | null>(null);
const figmaUrl = ref(state.value?.figmaUrl ?? "");
const figmaSaved = ref(false);

const HELP = SLOT_HELP;
const required = computed(() => SLOTS.filter((s) => s.required));
const optional = computed(() => SLOTS.filter((s) => !s.required));

const filesFor = (slot: string) => state.value?.files.filter((f) => f.slot === slot) ?? [];
const isImage = (name: string) => ["svg", "png", "jpg", "jpeg", "webp", "gif"].includes(extOf(name));
const preview = (id: string) => `/kit-intake/${slug}/${id}`;
const size = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const errText = (e: any) => e?.data?.statusMessage || e?.message || "Something went wrong";

/** Done, needs attention, or empty, for the card badge. */
function slotStatus(id: string): "done" | "fix" | "empty" {
  const files = filesFor(id);
  if (!files.length) return "empty";
  if (id === "logo" && files.some((f) => !f.tag)) return "fix";
  if (id === "fonts" && !state.value?.fontLicenseConfirmed) return "fix";
  if (id === "guideline" && files.length > 1) return "fix";
  return "done";
}
const requiredDone = computed(() => required.value.filter((s) => slotStatus(s.id) === "done").length);
const ready = computed(() => !blocking.value.length);

// ---------- Uploads ----------

async function upload(slot: SlotId, files: File[]) {
  const def = slotDef(slot)!;
  const wrong = files.filter((f) => !def.accepts.includes(extOf(f.name)));
  const ok = files.filter((f) => def.accepts.includes(extOf(f.name)));
  error.value = wrong.length ? `${wrong.map((f) => f.name).join(", ")} can't go in ${HELP[slot]?.title ?? def.label}. It takes ${def.accepts.map((a) => "." + a).join(", ")}.` : "";
  if (!ok.length) return;
  try {
    for (const [i, f] of ok.entries()) {
      busy.value = ok.length > 1 ? `Uploading ${i + 1} of ${ok.length}…` : `Uploading ${f.name}…`;
      if (slot === "guideline" && f.size > MAX_PDF_BYTES) throw new Error("The guideline PDF is over 32 MB. Export a smaller version.");
      const form = new FormData();
      form.append("slot", slot);
      form.append("originalPath", f.name);
      form.append("file", f, f.name);
      await $fetch(`/api/kits/${slug}/upload`, { method: "POST", body: form });
    }
  } catch (e) {
    error.value = errText(e);
  } finally {
    busy.value = "";
    await refresh();
  }
}

function pick(slot: SlotId, ev: Event) {
  const input = ev.target as HTMLInputElement;
  const files = [...(input.files ?? [])];
  input.value = "";
  upload(slot, files);
}

async function openZip(file: File) {
  error.value = "";
  busy.value = "Opening the zip…";
  try {
    zipEntries.value = await readZip(file);
    if (!zipEntries.value.length) {
      error.value = "That zip is empty.";
      zipEntries.value = null;
    }
  } catch (e) {
    error.value = `Couldn't open the zip: ${errText(e)}`;
  } finally {
    busy.value = "";
  }
}
function pickZip(ev: Event) {
  const input = ev.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (file) openZip(file);
}

// ---------- Drag and drop: a zip anywhere, single files onto a card ----------

const dragSlot = ref<string | null>(null);
const dragZip = ref(false);
/** True when the pointer has really left the element, not just moved onto a child. */
const left = (e: DragEvent) => !(e.currentTarget as Node).contains(e.relatedTarget as Node | null);

function onCardDrop(slot: SlotId, e: DragEvent) {
  dragSlot.value = null;
  const files = [...(e.dataTransfer?.files ?? [])];
  const zip = files.find((f) => extOf(f.name) === "zip");
  if (zip) return openZip(zip);
  upload(slot, files);
}
function onZipDrop(e: DragEvent) {
  dragZip.value = false;
  const files = [...(e.dataTransfer?.files ?? [])];
  const zip = files.find((f) => extOf(f.name) === "zip");
  if (zip) openZip(zip);
  else if (files.length) error.value = "That isn't a zip. To add single files, drop them on the matching card below.";
}

// ---------- Edits ----------

async function removeFile(id: string) {
  await $fetch(`/api/kits/${slug}/files/${id}`, { method: "DELETE" });
  await refresh();
}

async function setTag(id: string, tag: string | null) {
  await $fetch(`/api/kits/${slug}/files/${id}`, { method: "PATCH", body: { tag } });
  await refresh();
}

async function saveMeta(body: { figmaUrl?: string; fontLicenseConfirmed?: boolean }) {
  error.value = "";
  try {
    await $fetch(`/api/kits/${slug}/meta`, { method: "PATCH", body });
    if (body.figmaUrl !== undefined) {
      figmaSaved.value = true;
      setTimeout(() => (figmaSaved.value = false), 1800);
    }
  } catch (e) {
    error.value = errText(e);
  }
  await refresh();
}

// ---------- Instructions for the AI, one box per block ----------

const notes = reactive<Record<string, string>>({ ...(state.value?.notes ?? {}) });
const noteStatus = reactive<Record<string, "" | "saving" | "saved">>({});
const lastSaved: Record<string, string> = { ...(state.value?.notes ?? {}) };
async function saveNote(key: NoteKey, text: string) {
  if ((lastSaved[key] ?? "") === text) return;
  noteStatus[key] = "saving";
  try {
    await $fetch(`/api/kits/${slug}/meta`, { method: "PATCH", body: { note: { key, text } } });
    lastSaved[key] = text;
    noteStatus[key] = "saved";
    setTimeout(() => noteStatus[key] === "saved" && (noteStatus[key] = ""), 1800);
  } catch (e) {
    noteStatus[key] = "";
    error.value = errText(e);
  }
}
const noteCount = computed(() => Object.values(notes).filter((v) => v?.trim()).length);

async function zipDone() {
  zipEntries.value = null;
  await refresh();
}

const TAG_HELP: Record<string, string> = {
  primary: "Main logo",
  secondary: "Alternate layout",
  mark: "Symbol only",
  mono: "One colour",
  reversed: "For dark backgrounds",
};
</script>

<template>
  <div v-if="loadError" class="p-12 text-center text-mute">Kit not found. <NuxtLink to="/" class="underline">Back to all kits</NuxtLink></div>
  <div v-else-if="state" class="app-bg">
    <KitSteps :slug="slug" :name="state.name" step="intake" :generated="!!state.generatedAt" />

    <main class="frame grid grid-cols-1 gap-12 pb-32 pt-16 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-16">
      <div class="min-w-0">
        <!-- Greeting -->
        <div>
          <p class="eyebrow">Step 1 of 6 · Add files</p>
          <h1 class="display type-heading mt-4">Let's gather <em>{{ state.name }}'s</em> brand files</h1>
          <p class="mt-5 max-w-xl type-body text-mute">
            Three things are needed: the guideline PDF, the logo and the fonts. Everything else is a bonus. The fastest way is to drop the whole delivery zip below.
            Each block has a box for instructions: tell the AI which parts are final, what to ignore and what matters most. Bold what matters most.
          </p>
        </div>

        <!-- Zip drop zone -->
        <label
          class="group mt-10 flex cursor-pointer flex-col items-center justify-center gap-3 rounded-none border border-dashed px-6 py-14 text-center transition-all duration-200"
          :class="dragZip ? 'scale-[1.01] border-hi bg-hi/[0.06]' : 'border-line-2 bg-panel/40 hover:border-hi hover:bg-panel/70'"
          @dragenter.prevent="dragZip = true"
          @dragleave="left($event) && (dragZip = false)"
          @dragover.prevent
          @drop.prevent="onZipDrop"
        >
          <span class="flex size-14 items-center justify-center rounded-none bg-hi/[0.06] text-hi ring-1 ring-hi transition-transform duration-200 group-hover:-translate-y-0.5">
            <svg viewBox="0 0 24 24" class="size-6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></svg>
          </span>
          <span class="type-subtitle text-hi">{{ dragZip ? "Drop it here" : "Drop the delivery zip here" }}</span>
          <span class="text-sm text-mute">or <span class="text-hi underline decoration-line-2 underline-offset-4">browse for it</span>. Claude sorts the files and you pick which to keep.</span>
          <input type="file" accept=".zip" class="hidden" @change="pickZip" />
        </label>

        <!-- Status messages -->
        <Transition name="fade">
          <div v-if="error" class="mt-4 flex items-start gap-3 rounded-none bg-bad/10 px-5 py-4 text-sm text-bad-fg">
            <span class="flex-1">{{ error }}</span>
            <button class="shrink-0 opacity-70 hover:opacity-100" aria-label="Dismiss" @click="error = ''">✕</button>
          </div>
        </Transition>

        <!-- Required -->
        <div class="mt-20 flex items-baseline justify-between">
          <h2 class="type-title text-hi">The essentials</h2>
          <span class="text-sm text-mute">{{ requiredDone }} of {{ required.length }} ready</span>
        </div>

        <div class="mt-6 flex flex-col gap-5">
          <section
            v-for="s in required"
            :key="s.id"
            class="card p-6 transition-all duration-200 md:p-8"
            :class="dragSlot === s.id ? 'ring-2 ring-hi' : ''"
            @dragenter.prevent="dragSlot = s.id"
            @dragover.prevent
            @dragleave="left($event) && (dragSlot = null)"
            @drop.prevent="onCardDrop(s.id, $event)"
          >
            <header class="flex items-start gap-4">
              <span class="flex size-11 shrink-0 items-center justify-center rounded-none bg-hi text-ink">
                <svg v-if="slotStatus(s.id) === 'done'" viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg>
                <svg v-else viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="HELP[s.id]?.icon" /></svg>
              </span>
              <div class="min-w-0 flex-1">
                <h3 class="flex flex-wrap items-center gap-2.5 text-[17px] font-medium text-hi">
                  {{ HELP[s.id]?.title ?? s.label }}
                  <span v-if="slotStatus(s.id) === 'done'" class="rounded-full bg-hi px-2.5 py-0.5 text-xs text-ink">Ready</span>
                  <span v-else-if="slotStatus(s.id) === 'fix'" class="rounded-full bg-ink ring-1 ring-hi px-2.5 py-0.5 text-xs text-hi">One more step</span>
                  <span v-else class="rounded-full bg-ink ring-1 ring-hi px-2.5 py-0.5 text-xs text-hi">Needed</span>
                </h3>
                <p class="mt-1 text-sm leading-relaxed text-mute">{{ HELP[s.id]?.text ?? s.hint }}</p>
              </div>
              <label class="btn-ghost shrink-0 cursor-pointer py-2!">
                Add
                <input type="file" multiple :accept="s.accepts.map((a) => '.' + a).join(',')" class="hidden" @change="pick(s.id, $event)" />
              </label>
            </header>

            <!-- Empty: a drop target -->
            <label
              v-if="!filesFor(s.id).length"
              class="mt-6 flex cursor-pointer items-center justify-center gap-2 rounded-none border border-dashed border-line-2 px-4 py-9 text-sm text-mute transition-colors hover:border-hi hover:text-fg"
            >
              Drop {{ s.accepts.map((a) => "." + a).join(", ") }} files here
              <input type="file" multiple :accept="s.accepts.map((a) => '.' + a).join(',')" class="hidden" @change="pick(s.id, $event)" />
            </label>

            <!-- Logos: thumbnails with a version picker -->
            <div v-else-if="s.id === 'logo'" class="mt-5 grid gap-3 sm:grid-cols-2">
              <div v-for="f in filesFor('logo')" :key="f.id" class="group relative overflow-hidden rounded-none bg-ink ring-1" :class="f.tag ? 'ring-line' : 'ring-hi'">
                <div class="flex h-36 items-center justify-center p-5" style="background: repeating-conic-gradient(#f1eeeb 0 25%, #e9e9e9 0 50%) 0 0 / 16px 16px">
                  <img :src="preview(f.id)" :alt="f.originalName" class="max-h-full max-w-full object-contain" />
                </div>
                <div class="p-4">
                  <div class="truncate text-sm text-hi" :title="f.originalPath">{{ f.originalName }}</div>
                  <p class="mt-3 text-xs" :class="f.tag ? 'text-mute' : 'text-warn'">{{ f.tag ? "Which version is this?" : "Which version is this? Pick one:" }}</p>
                  <div class="mt-2 flex flex-wrap gap-1.5">
                    <button
                      v-for="t in LOGO_TAGS"
                      :key="t"
                      class="rounded-full px-2.5 py-1 text-xs capitalize transition-colors"
                      :class="f.tag === t ? 'bg-hi text-ink' : 'bg-hi/[0.04] text-fg ring-1 ring-line hover:bg-hi/[0.08]'"
                      :title="TAG_HELP[t]"
                      @click="setTag(f.id, f.tag === t ? null : t)"
                    >
                      {{ t }}
                    </button>
                  </div>
                </div>
                <button class="absolute right-2 top-2 flex size-7 items-center justify-center rounded-full bg-ink/80 text-xs text-mute opacity-0 transition-opacity hover:text-bad-fg group-hover:opacity-100 focus:opacity-100" :aria-label="`Remove ${f.originalName}`" @click="removeFile(f.id)">✕</button>
              </div>
            </div>

            <!-- Other required files: a tidy list -->
            <!-- Rows share the header's left edge: the type label is as wide as the header icon, with the same gap. -->
            <ul v-else class="mt-5 flex flex-col">
              <li v-for="f in filesFor(s.id)" :key="f.id" class="group relative flex items-center gap-4 border-t border-line py-2.5 text-sm">
                <span class="flex h-7 w-11 shrink-0 items-center justify-center rounded-none bg-panel font-mono text-[10px] uppercase text-mute">{{ extOf(f.originalName) }}</span>
                <span class="min-w-0 flex-1 truncate text-fg" :title="f.originalPath">{{ f.originalName }}</span>
                <!-- The size sits on the card's right edge; on hover or focus the remove button takes its place. -->
                <span class="shrink-0 text-xs text-mute transition-opacity group-focus-within:opacity-0 group-hover:opacity-0">{{ size(f.size) }}</span>
                <button class="absolute right-0 top-1/2 -translate-y-1/2 rounded-full px-2 py-1 text-xs text-mute opacity-0 transition-opacity hover:text-bad-fg group-hover:opacity-100 focus:opacity-100" :aria-label="`Remove ${f.originalName}`" @click="removeFile(f.id)">✕</button>
              </li>
            </ul>
            <p v-if="s.id === 'guideline' && filesFor('guideline').length > 1" class="mt-3 text-sm text-warn">Keep only the final guideline and remove the others.</p>

            <!-- Font license: a clear yes/no -->
            <label v-if="s.id === 'fonts' && filesFor('fonts').length" class="mt-4 flex cursor-pointer items-center gap-4 rounded-none px-4 py-3.5 transition-colors" :class="state.fontLicenseConfirmed ? 'bg-panel' : 'bg-ink ring-1 ring-hi'">
              <input type="checkbox" class="peer sr-only" :checked="state.fontLicenseConfirmed" @change="saveMeta({ fontLicenseConfirmed: ($event.target as HTMLInputElement).checked })" />
              <span class="flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-hi" :class="state.fontLicenseConfirmed ? 'bg-hi' : 'bg-line-2'">
                <span class="size-5 rounded-full bg-ink transition-transform" :class="state.fontLicenseConfirmed ? 'translate-x-5' : ''" />
              </span>
              <span class="text-sm">
                <span class="text-hi">The font license allows web and app use</span><br />
                <span class="text-mute">Needed before the fonts can go on the brand site.</span>
              </span>
            </label>

            <RichText v-model="notes[s.id]" class="mt-5" :placeholder="NOTE_PLACEHOLDERS[s.id]" :status="noteStatus[s.id]" @save="saveNote(s.id, $event)" />
          </section>
        </div>

        <!-- Optional -->
        <div class="mt-20 flex items-baseline justify-between">
          <h2 class="type-title text-hi">Nice to have</h2>
          <span class="text-sm text-mute">Optional</span>
        </div>
        <div class="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <section
            v-for="s in optional"
            :key="s.id"
            class="card-soft flex min-w-0 flex-col p-6 transition-all duration-200"
            :class="dragSlot === s.id ? 'ring-2 ring-hi' : ''"
            @dragenter.prevent="dragSlot = s.id"
            @dragover.prevent
            @dragleave="left($event) && (dragSlot = null)"
            @drop.prevent="onCardDrop(s.id, $event)"
          >
            <header class="flex items-start gap-3">
              <span class="flex size-9 shrink-0 items-center justify-center rounded-none bg-hi text-ink">
                <svg viewBox="0 0 24 24" class="size-4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="filesFor(s.id).length ? 'M5 12l5 5 9-10' : HELP[s.id]?.icon" /></svg>
              </span>
              <div class="min-w-0 flex-1">
                <h3 class="font-medium text-hi">{{ HELP[s.id]?.title ?? s.label }}</h3>
                <p class="mt-0.5 text-xs leading-relaxed text-mute">{{ HELP[s.id]?.text ?? s.hint }}</p>
              </div>
              <label class="shrink-0 cursor-pointer rounded-full px-3 py-1 text-xs text-fg ring-1 ring-line-2 transition-colors hover:ring-hi hover:text-hi">
                Add
                <input type="file" multiple :accept="s.accepts.map((a) => '.' + a).join(',')" class="hidden" @change="pick(s.id, $event)" />
              </label>
            </header>
            <div v-if="filesFor(s.id).length" class="mt-4 flex flex-wrap gap-2">
              <div v-for="f in filesFor(s.id)" :key="f.id" class="group relative" :title="f.originalPath">
                <img v-if="isImage(f.originalName)" :src="preview(f.id)" :alt="f.originalName" class="size-16 rounded-none bg-ink object-cover ring-1 ring-line" />
                <div v-else class="flex h-16 w-28 flex-col justify-between rounded-none bg-ink p-2 ring-1 ring-line">
                  <span class="font-mono text-[10px] uppercase text-mute">{{ extOf(f.originalName) }}</span>
                  <span class="line-clamp-2 break-all text-[11px] leading-tight text-fg">{{ f.originalName }}</span>
                </div>
                <button class="absolute -right-1.5 -top-1.5 flex size-5 items-center justify-center rounded-full bg-ink text-[10px] text-mute opacity-0 ring-1 ring-line-2 transition-opacity hover:text-bad-fg group-hover:opacity-100 focus:opacity-100" :aria-label="`Remove ${f.originalName}`" @click="removeFile(f.id)">✕</button>
              </div>
            </div>
            <p v-else class="mt-4 text-xs text-mute">Drop {{ s.accepts.map((a) => "." + a).join(", ") }} here</p>
            <div class="mt-auto pt-4">
              <RichText v-model="notes[s.id]" compact :placeholder="NOTE_PLACEHOLDERS[s.id]" :status="noteStatus[s.id]" @save="saveNote(s.id, $event)" />
            </div>
          </section>

          <!-- Figma -->
          <section class="card-soft p-6 sm:col-span-2">
            <div class="flex items-start gap-3">
              <span class="flex size-9 shrink-0 items-center justify-center rounded-none bg-hi text-ink">
                <svg viewBox="0 0 24 24" class="size-4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="state.figmaUrl ? 'M5 12l5 5 9-10' : 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1'" /></svg>
              </span>
              <div class="min-w-0 flex-1">
                <h3 class="font-medium text-hi">Figma link</h3>
                <p class="mt-0.5 text-xs leading-relaxed text-mute">The final Figma file. Saved with the kit for now; reading values from Figma comes later.</p>
                <form class="mt-3 flex items-center gap-2" @submit.prevent="saveMeta({ figmaUrl })">
                  <input v-model="figmaUrl" placeholder="https://www.figma.com/design/…" class="input flex-1 py-2.5!" />
                  <button class="shrink-0 rounded-full px-4 py-2 text-sm ring-1 ring-line-2 transition-colors hover:ring-hi hover:text-hi" :class="figmaSaved ? 'text-ok' : 'text-fg'">{{ figmaSaved ? "Saved ✓" : "Save" }}</button>
                </form>
                <RichText v-model="notes.figma" compact class="mt-4" :placeholder="NOTE_PLACEHOLDERS.figma" :status="noteStatus.figma" @save="saveNote('figma', $event)" />
              </div>
            </div>
          </section>
        </div>

        <UsagePanel class="mt-20" :usage="data?.usage ?? []" />
      </div>

      <!-- Checklist -->
      <aside class="lg:sticky lg:top-8 lg:self-start">
        <div class="card p-7">
          <div class="flex items-center gap-4">
            <!-- Done: a solid circle with a check. Not yet: a progress ring with the count. -->
            <span v-if="ready" class="flex size-14 shrink-0 items-center justify-center rounded-full bg-hi text-ink" aria-hidden="true">
              <svg viewBox="0 0 24 24" class="size-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10" /></svg>
            </span>
            <span v-else class="relative flex size-14 shrink-0 items-center justify-center" aria-hidden="true">
              <svg viewBox="0 0 36 36" class="absolute inset-0 -rotate-90">
                <circle cx="18" cy="18" r="16" fill="none" stroke="var(--color-line)" stroke-width="2" />
                <circle cx="18" cy="18" r="16" fill="none" stroke="var(--color-hi)" stroke-width="2" pathLength="100" :stroke-dasharray="`${(requiredDone / required.length) * 100} 100`" class="transition-all duration-500" />
              </svg>
              <span class="text-sm text-hi">{{ requiredDone }}/{{ required.length }}</span>
            </span>
            <div>
              <div class="type-subtitle text-hi">{{ ready ? "Ready for review" : "Almost there" }}</div>
              <div class="text-sm text-mute">{{ requiredDone }} of {{ required.length }} essentials</div>
            </div>
          </div>

          <ul class="mt-6 flex flex-col gap-2.5 text-sm">
            <li v-for="s in required" :key="s.id" class="flex items-center gap-2.5">
              <span class="flex size-5 items-center justify-center rounded-full text-[11px]" :class="slotStatus(s.id) === 'done' ? 'bg-ok text-ink' : 'ring-1 ring-line-2 text-transparent'">✓</span>
              <span :class="slotStatus(s.id) === 'done' ? 'text-fg' : 'text-mute'">{{ HELP[s.id]?.title }}</span>
            </li>
          </ul>

          <p class="mt-6 border-t border-line pt-5 text-sm text-mute">
            <span class="text-fg">{{ noteCount }} {{ noteCount === 1 ? "block has" : "blocks have" }} instructions.</span>
            The AI follows them over the PDF when it builds the kit.
          </p>

          <div v-if="blocking.length" class="mt-6 border-t border-line pt-5">
            <div class="text-xs text-warn">To do before review</div>
            <ul class="mt-2 flex flex-col gap-2 text-sm leading-snug text-fg">
              <li v-for="q in blocking" :key="q.text" class="flex gap-2"><span class="text-warn">•</span>{{ q.text }}</li>
            </ul>
          </div>
          <div v-if="warnings.length" class="mt-5 border-t border-line pt-5">
            <div class="text-xs text-info">Good to know</div>
            <ul class="mt-2 flex flex-col gap-2 text-sm leading-snug text-mute">
              <li v-for="q in warnings" :key="q.text" class="flex gap-2"><span class="text-info">•</span>{{ q.text }}</li>
            </ul>
          </div>

          <NuxtLink
            :to="`/kits/${slug}/review`"
            class="mt-7 w-full"
            :class="ready ? 'btn-primary' : 'btn-ghost py-3!'"
          >
            {{ ready ? "Continue to review" : "Review anyway" }} <span aria-hidden="true">→</span>
          </NuxtLink>
          <p v-if="!ready" class="mt-2 text-center text-xs text-mute">You can look, but generating waits until the to-dos are done.</p>
        </div>
      </aside>
    </main>

    <!-- Upload progress -->
    <Transition name="toast">
      <div v-if="busy" class="fixed bottom-6 left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-full bg-hi px-5 py-3 text-sm text-ink">
        <span class="size-4 animate-spin rounded-full border-2 border-ink/25 border-t-ink" aria-hidden="true" />{{ busy }}
      </div>
    </Transition>

    <ZipPopup v-if="zipEntries" :slug="slug" :entries="zipEntries" @close="zipEntries = null" @done="zipDone" />
  </div>
</template>

<style scoped>
.fade-enter-active, .fade-leave-active, .toast-enter-active, .toast-leave-active { transition: opacity .25s ease, transform .25s ease; }
.fade-enter-from, .fade-leave-to { opacity: 0; transform: translateY(-4px); }
.toast-enter-from, .toast-leave-to { opacity: 0; transform: translate(-50%, 8px); }
</style>
