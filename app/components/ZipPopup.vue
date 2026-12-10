<script setup lang="ts">
import type { ZipEntry } from "~/utils/zip";

const props = defineProps<{ slug: string; entries: ZipEntry[] }>();
const emit = defineEmits<{ close: []; done: [] }>();

interface Row {
  entry: ZipEntry;
  keep: boolean;
  slot: SlotId | "none";
  tag: LogoTag | null;
  confidence: string;
  flags: string[];
  note: string;
}

const rows = ref<Row[]>(
  props.entries.map((entry) => ({ entry, keep: false, slot: "none", tag: null, confidence: "", flags: [], note: "" })),
);
const sorting = ref(true);
const sortError = ref("");
const saving = ref(false);
const saveError = ref("");
const progress = ref(0);

const FLAG_TEXT: Record<string, string> = {
  old_version: "Old version?",
  duplicate: "Duplicate?",
  working_file: "Working file?",
  not_final: "Not final?",
  unclear: "Unclear",
  unreadable_format: "Can't be read: export SVG/PDF",
};

const unreadable = (r: Row) => r.flags.includes("unreadable_format");
const acceptsFor = (r: Row) => SLOTS.filter((s) => s.accepts.includes(extOf(r.entry.name)));

onMounted(async () => {
  try {
    const files = props.entries.map((e) => ({ index: e.index, path: e.path, size: e.size }));
    const thumbs = props.entries
      .filter((e) => e.thumb)
      .slice(0, 40)
      .map((e) => ({ index: e.index, data: e.thumb!.split(",")[1]! }));
    const result = await $fetch<ClassifiedEntry[]>(`/api/kits/${props.slug}/classify`, {
      method: "POST",
      body: { files, thumbs },
    });
    for (const c of result) {
      const row = rows.value[c.index];
      if (!row) continue;
      Object.assign(row, { slot: c.slot, tag: c.tag, confidence: c.confidence, flags: c.flags, note: c.note });
    }
  } catch (e: any) {
    sortError.value = e?.data?.statusMessage || e?.message || "Sorting failed";
    // Still mark unreadable formats so they can't be kept.
    for (const r of rows.value) if (UNREADABLE_EXTS.includes(extOf(r.entry.name))) r.flags = ["unreadable_format"];
  } finally {
    sorting.value = false;
  }
});

function tickHighConfidence() {
  for (const r of rows.value) {
    if (r.slot !== "none" && r.confidence === "high" && !unreadable(r) && r.flags.length === 0) r.keep = true;
  }
}

const kept = computed(() => rows.value.filter((r) => r.keep));
const keptWithoutSlot = computed(() => kept.value.filter((r) => r.slot === "none"));

async function save() {
  saving.value = true;
  saveError.value = "";
  progress.value = 0;
  try {
    for (const r of kept.value) {
      const form = new FormData();
      form.append("slot", r.slot);
      if (r.slot === "logo" && r.tag) form.append("tag", r.tag);
      form.append("originalPath", r.entry.path);
      form.append("file", r.entry.blob, r.entry.name);
      await $fetch(`/api/kits/${props.slug}/upload`, { method: "POST", body: form });
      progress.value++;
    }
    emit("done");
  } catch (e: any) {
    saveError.value = e?.data?.statusMessage || e?.message || "Upload failed";
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-6">
    <div class="flex max-h-full w-full max-w-5xl flex-col border border-line-2 bg-ink">
      <header class="border-b border-line p-6">
        <h2 class="text-xl text-hi">Choose which files to keep</h2>
        <p class="mt-1 text-sm text-mute">
          {{ entries.length }} files in the zip. Claude suggests a slot for each, but nothing is kept until you tick it.
        </p>
        <p v-if="sorting" class="mt-2 text-sm text-warn">Claude is sorting the files…</p>
        <p v-if="sortError" class="mt-2 text-sm text-bad-fg">
          Claude couldn't sort the files ({{ sortError }}). You can still choose slots by hand.
        </p>
      </header>

      <div class="flex-1 overflow-auto">
        <table class="w-full text-sm">
          <thead class="sticky top-0 bg-panel">
            <tr class="lbl text-left">
              <th class="p-2 pl-6 font-normal">Keep</th>
              <th class="p-2 font-normal"></th>
              <th class="p-2 font-normal">File</th>
              <th class="p-2 font-normal">Slot</th>
              <th class="p-2 font-normal">Logo tag</th>
              <th class="p-2 pr-6 font-normal">Claude's note</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in rows" :key="r.entry.index" class="border-b border-line" :class="{ 'bg-panel': r.keep }">
              <td class="p-2 pl-6">
                <input v-model="r.keep" type="checkbox" class="size-4 accent-fg" :disabled="unreadable(r) || sorting" />
              </td>
              <td class="p-2">
                <img v-if="r.entry.thumb" :src="r.entry.thumb" class="size-10 border border-line bg-white/5 object-contain" alt="" />
                <div v-else class="flex size-10 items-center justify-center border border-line font-mono text-[10px] uppercase text-mute">
                  {{ extOf(r.entry.name) || "?" }}
                </div>
              </td>
              <td class="max-w-xs p-2">
                <div class="truncate text-hi" :title="r.entry.path">{{ r.entry.name }}</div>
                <div class="truncate text-xs text-mute" :title="r.entry.path">{{ r.entry.path }}</div>
                <div class="mt-1 flex flex-wrap gap-1">
                  <span v-for="f in r.flags" :key="f" class="tag-warn">{{ FLAG_TEXT[f] ?? f }}</span>
                </div>
              </td>
              <td class="p-2">
                <select v-model="r.slot" class="border border-line-2 bg-transparent px-1 py-0.5" :disabled="unreadable(r)">
                  <option value="none">— none —</option>
                  <option v-for="s in acceptsFor(r)" :key="s.id" :value="s.id">{{ s.label }}</option>
                </select>
                <div v-if="r.confidence && r.slot !== 'none'" class="mt-0.5 font-mono text-[10px] uppercase text-mute">{{ r.confidence }} confidence</div>
              </td>
              <td class="p-2">
                <select v-if="r.slot === 'logo'" v-model="r.tag" class="border border-line-2 bg-transparent px-1 py-0.5">
                  <option :value="null">— pick —</option>
                  <option v-for="t in LOGO_TAGS" :key="t" :value="t">{{ t }}</option>
                </select>
              </td>
              <td class="p-2 pr-6 text-xs text-mute">{{ r.note }}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <footer class="flex flex-wrap items-center gap-3 border-t border-line p-5">
        <button class="btn" :disabled="sorting" @click="tickHighConfidence">Tick Claude's high-confidence picks</button>
        <span v-if="keptWithoutSlot.length" class="text-sm text-bad-fg">{{ keptWithoutSlot.length }} ticked file(s) need a slot.</span>
        <span v-if="saveError" class="text-sm text-bad-fg">{{ saveError }}</span>
        <span v-if="saving" class="text-sm text-mute">Uploading {{ progress }} / {{ kept.length }}…</span>
        <div class="ml-auto flex gap-3">
          <button class="btn border-transparent!" :disabled="saving" @click="emit('close')">Cancel</button>
          <button class="btn-solid" :disabled="saving || sorting || !kept.length || keptWithoutSlot.length > 0" @click="save">
            Keep {{ kept.length }} file(s)
          </button>
        </div>
      </footer>
    </div>
  </div>
</template>
