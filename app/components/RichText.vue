<script setup lang="ts">
import { marked } from "marked";

/**
 * A small rich-text box: bold, italic and lists. The value is markdown, so the AI reads exactly what
 * the user formatted (bold = what they stressed). Emits `save` after typing stops and on blur.
 */
const props = withDefaults(defineProps<{ placeholder?: string; label?: string; compact?: boolean; status?: "" | "saving" | "saved" }>(), {
  placeholder: "",
  label: "Instructions for the AI",
  compact: false,
  status: "",
});
const model = defineModel<string>({ default: "" });
const emit = defineEmits<{ save: [value: string] }>();

const el = ref<HTMLDivElement | null>(null);
const focused = ref(false);
const empty = ref(!model.value.trim());

/** The example text, with its **bold** shown as bold. */
const placeholderHtml = computed(() => escapeHtml(props.placeholder).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>"));
const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const toHtml = (md: string) => (md.trim() ? (marked.parse(escapeHtml(md), { async: false, breaks: true }) as string) : "");

/** DOM → markdown, for the few tags the toolbar makes. Anything else keeps only its text. */
function toMd(root: Node): string {
  const inline = (n: Node): string => {
    if (n.nodeType === Node.TEXT_NODE) return (n.textContent ?? "").replace(/ /g, " ");
    if (!(n instanceof HTMLElement)) return "";
    const inner = [...n.childNodes].map(inline).join("");
    const tag = n.tagName;
    if (tag === "BR") return "\n";
    if (!inner.trim()) return inner;
    const wrap = (m: string) => {
      const lead = inner.match(/^\s*/)![0];
      const trail = inner.match(/\s*$/)![0];
      return `${lead}${m}${inner.trim()}${m}${trail}`;
    };
    if (tag === "B" || tag === "STRONG" || (tag === "SPAN" && /bold|[6-9]00/.test(n.style.fontWeight))) return wrap("**");
    if (tag === "I" || tag === "EM") return wrap("*");
    return inner;
  };
  const blocks: string[] = [];
  const walk = (n: Node) => {
    if (n instanceof HTMLElement && (n.tagName === "UL" || n.tagName === "OL")) {
      const ordered = n.tagName === "OL";
      blocks.push([...n.children].filter((c) => c.tagName === "LI").map((li, i) => `${ordered ? `${i + 1}.` : "-"} ${inline(li).trim().replace(/\n+/g, " ")}`).join("\n"));
    } else if (n instanceof HTMLElement && ["P", "DIV", "H1", "H2", "H3", "BLOCKQUOTE"].includes(n.tagName)) {
      if ([...n.children].some((c) => ["UL", "OL", "P", "DIV"].includes(c.tagName))) [...n.childNodes].forEach(walk);
      else blocks.push(inline(n).trim());
    } else {
      const text = inline(n);
      if (text.trim()) blocks.push(text.trim());
    }
  };
  [...root.childNodes].forEach(walk);
  return blocks.filter(Boolean).join("\n\n").replace(/\n{3,}/g, "\n\n").trim();
}

let timer: ReturnType<typeof setTimeout> | null = null;
function onInput() {
  if (!el.value) return;
  const md = toMd(el.value);
  empty.value = !md;
  model.value = md;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => emit("save", md), 900);
}
function onBlur() {
  focused.value = false;
  if (timer) {
    clearTimeout(timer);
    timer = null;
    emit("save", model.value);
  }
}

function cmd(name: "bold" | "italic" | "insertUnorderedList" | "insertOrderedList") {
  el.value?.focus();
  document.execCommand(name);
  onInput();
}
function onKey(e: KeyboardEvent) {
  if (!(e.metaKey || e.ctrlKey)) return;
  if (e.key === "b") (e.preventDefault(), cmd("bold"));
  else if (e.key === "i") (e.preventDefault(), cmd("italic"));
}
/** Pasted text comes in plain, so stray styles from Word or a website don't leak in. */
function onPaste(e: ClipboardEvent) {
  e.preventDefault();
  document.execCommand("insertText", false, e.clipboardData?.getData("text/plain") ?? "");
}

onMounted(() => {
  document.execCommand("defaultParagraphSeparator", false, "p");
  if (el.value) el.value.innerHTML = toHtml(model.value);
});
// Outside changes (e.g. after a reload) replace the content, but never while the user is typing.
watch(model, (v) => {
  if (!el.value || focused.value || v === toMd(el.value)) return;
  el.value.innerHTML = toHtml(v);
  empty.value = !v.trim();
});
onBeforeUnmount(() => timer && (clearTimeout(timer), emit("save", model.value)));

const TOOLS = [
  { c: "bold", label: "Bold (Ctrl+B)", icon: "B", cls: "font-bold" },
  { c: "italic", label: "Italic (Ctrl+I)", icon: "I", cls: "italic font-serif" },
  { c: "insertUnorderedList", label: "Bulleted list", icon: "•", cls: "" },
  { c: "insertOrderedList", label: "Numbered list", icon: "1.", cls: "text-[11px]" },
] as const;
</script>

<template>
  <div class="rich border transition-colors" :class="focused ? 'border-hi' : 'border-line'">
    <div class="flex items-center gap-1 border-b border-line px-2 py-1.5">
      <span class="lbl mr-auto truncate pl-1.5">{{ compact && label === "Instructions for the AI" ? "For the AI" : label }}</span>
      <span v-if="status" class="mr-2 text-xs text-mute">{{ status === "saving" ? "Saving…" : "Saved" }}</span>
      <button
        v-for="t in TOOLS"
        :key="t.c"
        type="button"
        class="flex size-7 items-center justify-center text-sm text-mute transition-colors hover:bg-hi/[0.06] hover:text-hi"
        :class="t.cls"
        :title="t.label"
        :aria-label="t.label"
        @mousedown.prevent
        @click="cmd(t.c)"
      >{{ t.icon }}</button>
    </div>
    <!-- Editor and example share one grid cell, so the box is always tall enough for the example. -->
    <div class="grid">
      <div
        ref="el"
        contenteditable="true"
        role="textbox"
        aria-multiline="true"
        :aria-label="label"
        class="rich-body col-start-1 row-start-1 px-4 py-3 text-sm leading-relaxed text-fg outline-none"
        :class="compact ? 'min-h-16' : 'min-h-24'"
        @input="onInput"
        @focus="focused = true"
        @blur="onBlur"
        @keydown="onKey"
        @paste="onPaste"
      />
      <p v-if="empty && placeholder" class="pointer-events-none col-start-1 row-start-1 px-4 py-3 text-sm leading-relaxed text-faint" aria-hidden="true" v-html="placeholderHtml" />
    </div>
  </div>
</template>

<style scoped>
/* The app's text font has one weight, so bold and italic are synthesized here; they must show. */
.rich-body { font-synthesis: weight style; }
.rich-body :deep(p) { margin: 0 0 0.5em; }
.rich-body :deep(p:last-child) { margin-bottom: 0; }
.rich-body :deep(ul) { list-style: disc; padding-left: 1.25em; margin: 0.25em 0 0.5em; }
.rich-body :deep(ol) { list-style: decimal; padding-left: 1.4em; margin: 0.25em 0 0.5em; }
.rich-body :deep(b), .rich-body :deep(strong) { font-weight: 700; color: var(--color-hi); }
</style>
