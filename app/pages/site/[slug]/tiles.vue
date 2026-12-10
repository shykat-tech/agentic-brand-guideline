<script setup lang="ts">
import { toPng } from "html-to-image";
import { analyzeLogo, tintLogo, type LogoInfo } from "~/utils/logo";
import { renderShader, SHADERS, type ShaderStyle } from "~/utils/shader";
import type { ImageFocus, TileFormat, TileLayout, TileSpec } from "~/components/TileCanvas.vue";

const slug = useRoute().params.slug as string;
const { data: site, error } = await useFetch(`/api/kits/${slug}/site`);

const fileUrl = (p: string) => `/kit-files/${slug}/${p.split("/").map(encodeURIComponent).join("/")}`;

const LAYOUTS: [TileLayout, string][] = [
  ["statement", "Statement"],
  ["display", "Display"],
  ["quote", "Quote"],
  ["case", "Case study"],
  ["hero", "Hero image"],
  ["signoff", "Sign-off"],
];
const FORMATS: Record<TileFormat, { label: string; w: number; h: number; maxChars: number }> = {
  square: { label: "Square", w: 1080, h: 1080, maxChars: 90 },
  portrait: { label: "Portrait", w: 1080, h: 1350, maxChars: 100 },
  link: { label: "Link 1200×627", w: 1200, h: 627, maxChars: 60 },
  story: { label: "Story", w: 1080, h: 1920, maxChars: 110 },
};
const GRADIENTS = [
  ["down", "↓"],
  ["diag", "↘"],
  ["right", "→"],
  ["radial", "◎"],
] as const;
type GradientDir = (typeof GRADIENTS)[number][0];
const FOCUS: ImageFocus[] = ["center", "top", "bottom", "left", "right"];

// ---------- Kit data: fonts, palette, logos, copy rules ----------

const faces = computed(() =>
  fontFacesFromFiles(site.value?.fonts ?? [], (site.value?.visual?.typography.fonts ?? []).map((f) => f.family)),
);
useHead({
  title: computed(() => (site.value ? `Social tiles · ${site.value.name}` : "Social tiles")),
  style: [
    {
      innerHTML: computed(() =>
        faces.value
          .map((f) => `@font-face{font-family:"${f.cssFamily}";src:url("${fileUrl(f.path)}");font-weight:${f.weight};font-style:${f.style};font-stretch:${f.stretch};font-display:block}`)
          .join("\n"),
      ),
    },
  ],
});
const families = computed(() => [...new Map(faces.value.filter((f) => f.stretch === "normal").map((f) => [f.cssFamily, f])).values()]);
const sans = computed(() => families.value.find((f) => !isSerifFamily(f.family))?.cssFamily ?? families.value[0]?.cssFamily ?? "sans-serif");
const serif = computed(() => families.value.find((f) => isSerifFamily(f.family))?.cssFamily ?? null);
const sansName = computed(() => families.value.find((f) => f.cssFamily === sans.value)?.family ?? "system font");
const serifName = computed(() => families.value.find((f) => f.cssFamily === serif.value)?.family ?? null);

/** The kit palette, one entry per hex. Every color on a tile comes from here. */
const palette = computed<BrandColor[]>(() => {
  const seen = new Set<string>();
  return (site.value?.visual?.colors ?? [])
    .filter((c) => hexToRgb(c.hex))
    .map((c) => ({ name: c.name, hex: c.hex.toUpperCase() }))
    .filter((c) => !seen.has(c.hex) && seen.add(c.hex));
});
const nameOf = (hex: string) => palette.value.find((c) => c.hex === hex.toUpperCase())?.name ?? hex;
const presets = computed(() => deriveThemes(palette.value));

const logos = ref<LogoInfo[]>([]);
const logosReady = ref(false);
onMounted(async () => {
  const found = await Promise.all((site.value?.logos ?? []).map((l) => analyzeLogo(fileUrl(l.path), l.path, l.tag ?? null)));
  logos.value = found.filter((l): l is LogoInfo => !!l);
  logosReady.value = true;
});

const approvedLines = computed(() => site.value?.copyRules?.approvedLines ?? []);
const kitImages = computed(() => site.value?.images ?? []);

// ---------- Tile state ----------

const layout = ref<TileLayout>("statement");
const format = ref<TileFormat>("square");
const headline = ref("");
const supporting = ref("");
const name = ref("");
const role = ref("");
const kicker = ref(""); // the logo already names the brand
const page = ref("");
const of = ref("");
const imageChoice = ref(""); // a kit image path, or "upload"
const uploadedUrl = ref<string | null>(null);
const focus = ref<ImageFocus>("center");

// Colors and background
const presetId = ref("");
const bg = ref("#000000");
const text = ref("#FFFFFF");
const accent = ref("#FFFFFF");
const bgType = ref<"solid" | "gradient" | "shader">("solid");
const bg2 = ref("#FFFFFF");
const gradDir = ref<GradientDir>("diag");
const shaderStyle = ref<ShaderStyle>("mesh");
const sh2 = ref("#FFFFFF");
const sh3 = ref("#FFFFFF");
const seed = ref(7);
const amount = ref(0.5);

// Logo
const logoMode = ref<"original" | "mono">("original");
const logoColor = ref("#FFFFFF");
const logoTouched = ref(false);

/**
 * Palette colors the text still reads on, most different from the background first.
 * Used as default second and third background colors, so a gradient or shader stays readable.
 */
function readableWith(textHex: string, bgHex: string, not: string[]): string[] {
  const t = hexToRgb(textHex)!;
  const b = hexToRgb(bgHex)!;
  const pool = palette.value.filter((c) => !not.includes(c.hex));
  const pick = (min: number) =>
    pool
      .filter((c) => contrast(hexToRgb(c.hex)!, t) >= min)
      .sort((x, y) => colorDistance(hexToRgb(y.hex)!, b) - colorDistance(hexToRgb(x.hex)!, b))
      .map((c) => c.hex);
  const strong = pick(4.5);
  return strong.length >= 2 ? strong : [...strong, ...pick(3).filter((h) => !strong.includes(h)), bgHex, bgHex];
}

function applyPreset(t: TileTheme) {
  presetId.value = t.id;
  bg.value = t.bg;
  text.value = t.text;
  accent.value = t.accent;
  bgType.value = "solid";
  const [second, third] = readableWith(t.text, t.bg, [t.bg, t.text]);
  bg2.value = second!;
  sh2.value = second!;
  sh3.value = third!;
  logoTouched.value = false;
}
watch(presets, (p) => p[0] && !presetId.value && applyPreset(p[0]), { immediate: true });
// Changing any color by hand leaves the preset.
watch([bg, text, accent, bgType, bg2, sh2, sh3], () => {
  const p = presets.value.find((x) => x.id === presetId.value);
  if (p && (bg.value !== p.bg || text.value !== p.text || accent.value !== p.accent || bgType.value !== "solid")) presetId.value = "";
});

const usesHeadline = computed(() => layout.value !== "hero");
const usesImage = computed(() => layout.value === "case" || layout.value === "hero");
const image = computed(() => (imageChoice.value === "upload" ? uploadedUrl.value : imageChoice.value ? fileUrl(imageChoice.value) : null));
watch(layout, () => {
  if (usesImage.value && !imageChoice.value) imageChoice.value = kitImages.value[0] ?? "";
});

const size = computed(() => FORMATS[format.value]);

// ---------- Background ----------

const shaderUrl = ref<string | null>(null);
const shaderError = ref("");
let shaderTimer: ReturnType<typeof setTimeout> | undefined;
watch(
  [bgType, shaderStyle, bg, sh2, sh3, seed, amount, size],
  () => {
    if (bgType.value !== "shader" || !import.meta.client) return;
    clearTimeout(shaderTimer);
    shaderTimer = setTimeout(() => {
      try {
        shaderUrl.value = renderShader({
          style: shaderStyle.value,
          colors: [bg.value, sh2.value, sh3.value],
          seed: seed.value,
          amount: amount.value,
          width: size.value.w,
          height: size.value.h,
        });
        shaderError.value = "";
      } catch (e: any) {
        shaderError.value = e?.message ?? String(e);
      }
    }, 120);
  },
  { immediate: true },
);

const background = computed(() => {
  if (bgType.value === "gradient") {
    if (gradDir.value === "radial") return `radial-gradient(circle at 30% 30%, ${bg2.value} 0%, ${bg.value} 75%)`;
    const deg = { down: 180, diag: 135, right: 90 }[gradDir.value];
    return `linear-gradient(${deg}deg, ${bg.value} 0%, ${bg2.value} 100%)`;
  }
  if (bgType.value === "shader" && shaderUrl.value) return `${bg.value} url("${shaderUrl.value}") center / cover no-repeat`;
  return bg.value;
});
/** Every color the text may sit on. */
const bgColors = computed(() =>
  bgType.value === "gradient" ? [bg.value, bg2.value] : bgType.value === "shader" ? [bg.value, sh2.value, sh3.value] : [bg.value],
);
const minContrast = (hex: string, against: string[]) =>
  Math.round(Math.min(...against.map((b) => contrast(hexToRgb(hex)!, hexToRgb(b)!))) * 10) / 10;
const isDark = computed(() => luminance(hexToRgb(bg.value)!) < 0.18);

// ---------- Logo ----------

/** The logo file that reads best on this background, in its own colors. */
const bestLogo = computed(() => {
  const order = isDark.value ? ["reversed", "primary", "mono", "secondary", "mark"] : ["primary", "mono", "secondary", "mark", "reversed"];
  const rank = (l: LogoInfo) => (order.indexOf(l.tag ?? "") + order.length + 1) % (order.length + 1);
  return (
    logos.value
      .map((l) => ({ l, ratio: minContrast(l.ink, bgColors.value) }))
      .sort((a, b) => Number(b.ratio >= 3) - Number(a.ratio >= 3) || rank(a.l) - rank(b.l) || b.ratio - a.ratio)[0] ?? null
  );
});
// Pick original colors when they read; otherwise a one-color version in the text color. The user can override.
watch(
  [bestLogo, text],
  () => {
    if (logoTouched.value || !bestLogo.value) return;
    logoMode.value = bestLogo.value.ratio >= 3 ? "original" : "mono";
    logoColor.value = text.value;
  },
  { immediate: true },
);
function setLogoMode(m: "original" | "mono") {
  logoTouched.value = true;
  logoMode.value = m;
}

const logoSrc = ref<string | null>(null);
watchEffect(async () => {
  const b = bestLogo.value;
  if (!b) return (logoSrc.value = null);
  logoSrc.value = logoMode.value === "mono" ? await tintLogo(b.l, logoColor.value) : b.l.cutout;
});
const tileLogo = computed(() => (bestLogo.value && logoSrc.value ? { src: logoSrc.value, aspect: bestLogo.value.l.aspect } : null));

// ---------- Spec ----------

const spec = computed<TileSpec>(() => ({
  layout: layout.value,
  format: format.value,
  colors: { bg: bg.value, text: text.value, accent: accent.value },
  background: background.value,
  headline: headline.value,
  supporting: supporting.value,
  name: name.value,
  role: role.value,
  kicker: kicker.value,
  page: page.value,
  of: of.value,
  image: image.value,
  focus: focus.value,
}));

// ---------- Copy helpers ----------

const headlineEl = ref<HTMLTextAreaElement | null>(null);

/** Wraps the selected words in *asterisks*. One payoff per tile, so any earlier one is removed. */
function italicPayoff() {
  const el = headlineEl.value;
  if (!el) return;
  const raw = headline.value;
  const toPlain = (i: number) => i - (raw.slice(0, i).match(/\*/g)?.length ?? 0);
  let s = toPlain(el.selectionStart);
  let e = toPlain(el.selectionEnd);
  const plain = plainHeadline(raw);
  while (s < e && plain[s] === " ") s++;
  while (e > s && plain[e - 1] === " ") e--;
  if (s === e) return;
  headline.value = `${plain.slice(0, s)}*${plain.slice(s, e)}*${plain.slice(e)}`;
  nextTick(() => {
    el.focus();
    el.setSelectionRange(s + 1, e + 1);
  });
}
function onHeadlineKey(ev: KeyboardEvent) {
  if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === "i") {
    ev.preventDefault();
    italicPayoff();
  }
}
function useApproved(ev: Event) {
  const v = (ev.target as HTMLSelectElement).value;
  if (v) headline.value = v;
  (ev.target as HTMLSelectElement).value = "";
}
/** Reads the image as a data URL: it stays in the browser and the PNG export can embed it. */
function onUpload(ev: Event) {
  const f = (ev.target as HTMLInputElement).files?.[0];
  if (!f) return;
  const reader = new FileReader();
  reader.onload = () => {
    uploadedUrl.value = reader.result as string;
    imageChoice.value = "upload";
  };
  reader.readAsDataURL(f);
}

// ---------- Kit checks: all local, no Claude calls ----------

interface Check {
  level: "ok" | "warn" | "bad";
  title: string;
  detail?: string;
}
const checks = computed<Check[]>(() => {
  const out: Check[] = [];
  const parsed = parseHeadline(headline.value);
  const plain = plainHeadline(headline.value).trim();

  if (usesHeadline.value) {
    if (!plain) out.push({ level: "bad", title: "Headline is empty" });
    else if (plain.length > size.value.maxChars) {
      out.push({ level: "bad", title: `Headline is long: ${plain.length} / ${size.value.maxChars} characters`, detail: `Keep ${size.value.label} tiles short so they read at a glance.` });
    }
    if (layout.value !== "signoff") {
      if (parsed.extra) out.push({ level: "bad", title: "More than one italic payoff", detail: "Only the first is used. Remove the other asterisks." });
      else if (parsed.payoff) out.push({ level: "ok", title: `Italic payoff: “${parsed.payoff}”` });
      else out.push({ level: "ok", title: "No italic payoff", detail: "Fine if something else on the tile carries the idea. Wrap one phrase in *asterisks* to add one." });
    }
  }

  // The same copy check as the brand site's Copy check page: words, names, prices, claims, contacts.
  const fields: CopyField[] = [
    ...(usesHeadline.value ? [{ id: "headline", label: "Headline", text: headline.value, kind: "headline" as const }] : []),
    { id: "supporting", label: "Supporting line", text: supporting.value, kind: "body" },
    { id: "kicker", label: "Kicker", text: kicker.value },
    { id: "name", label: "Name", text: name.value },
    { id: "role", label: "Role", text: role.value },
  ];
  const copyFindings = site.value ? checkCopy(fields, { facts: site.value.facts, copyRules: site.value.copyRules }) : [];
  const fieldLabel = (id: string) => fields.find((f) => f.id === id)?.label ?? id;
  for (const f of copyFindings) {
    out.push({ level: f.severity === "error" ? "bad" : "warn", title: `${fieldLabel(f.field)}: ${f.message}`, detail: f.fix });
  }
  if (!copyFindings.length) {
    out.push({
      level: "ok",
      title: "Copy passes the kit's copy check",
      detail: site.value?.copyRules.bannedWords.length ? undefined : "Words to avoid come from COdesign's starter list until the client's own list is added.",
    });
  }

  if (layout.value === "quote" && !name.value.trim()) out.push({ level: "bad", title: "Add the speaker's name" });
  if (layout.value === "case" && !image.value) out.push({ level: "bad", title: "Add an image" });

  // Text on background
  const shader = bgType.value === "shader";
  const textRatio = minContrast(text.value, bgColors.value);
  const over = bgColors.value.map(nameOf).join(", ");
  if (textRatio >= 4.5) out.push({ level: "ok", title: `Text contrast ${textRatio}:1`, detail: `${nameOf(text.value)} on ${over}.` });
  else if (textRatio >= 3) out.push({ level: "warn", title: `Text contrast ${textRatio}:1`, detail: "Fine for big headlines, too low for small text. Pick a stronger text color for long copy." });
  else {
    out.push({
      level: shader ? "warn" : "bad",
      title: `Text contrast only ${textRatio}:1`,
      detail: shader
        ? `Part of the shader uses a color close to the text. Check the words read clearly, or change Color 2 / Color 3.`
        : `${nameOf(text.value)} on ${over} is hard to read. Pick another text color.`,
    });
  }
  const accentRatio = minContrast(accent.value, bgColors.value);
  if (accentRatio < 3) out.push({ level: "warn", title: `Accent contrast ${accentRatio}:1`, detail: "The kicker and rules may be hard to see." });

  // Logo
  if (!logosReady.value) return out;
  const b = bestLogo.value;
  if (!b) {
    out.push({ level: "bad", title: "The kit has no logo files" });
  } else if (logoMode.value === "original") {
    const file = b.l.path.split("/").pop();
    const cut = b.l.transparent ? "" : " Background cut out of the file.";
    if (b.ratio >= 3) out.push({ level: "ok", title: `Logo: ${file}`, detail: `Original colors, contrast ${b.ratio}:1, not stretched.${cut}` });
    else out.push({ level: "bad", title: `Logo hard to see (${b.ratio}:1)`, detail: "Its colors are too close to this background. Switch Logo to One color, or add a reversed logo to the kit." });
  } else {
    const r = minContrast(logoColor.value, bgColors.value);
    if (r < 3) out.push({ level: "bad", title: `Logo hard to see (${r}:1)`, detail: "Pick a logo color that stands out from the background." });
    else {
      out.push({
        level: "warn",
        title: `One-color logo in ${nameOf(logoColor.value)} (${r}:1)`,
        detail: "The guideline shows one-color logo versions. Check this pairing is one of the approved combinations.",
      });
    }
  }
  return out;
});
const badCount = computed(() => checks.value.filter((c) => c.level === "bad").length);
const warnCount = computed(() => checks.value.filter((c) => c.level === "warn").length);
/** Small glyph per layout for the layout picker. */
const LAYOUT_ICON: Record<TileLayout, string> = {
  statement: "M5 8h14M5 12h10M5 16h7",
  display: "M4 9h16M4 15h11",
  quote: "M7 7v4H4M7 11c0 3-1 5-3 6M17 7v4h-3M17 11c0 3-1 5-3 6",
  case: "M4 4h16v9H4zM4 17h10M4 20h6",
  hero: "M3 4h18v16H3zM3 15l5-5 4 4 3-3 6 6",
  signoff: "M5 12c2-4 4-4 5 0s3 4 5 0 3-3 4-1M5 18h14",
};
const canExport = computed(() => logosReady.value && !checks.value.some((c) => c.level === "bad"));

// ---------- Preview scale and export ----------

const stage = ref<HTMLElement | null>(null);
const stageSize = ref({ w: 800, h: 800 });
let ro: ResizeObserver | undefined;
onMounted(() => {
  ro = new ResizeObserver(([e]) => (stageSize.value = { w: e!.contentRect.width, h: e!.contentRect.height }));
  if (stage.value) ro.observe(stage.value);
});
onBeforeUnmount(() => ro?.disconnect());
const scale = computed(() => Math.min((stageSize.value.w - 96) / size.value.w, (stageSize.value.h - 140) / size.value.h, 1));

const canvas = ref<{ el: HTMLElement | null; fit: () => void } | null>(null);
const exporting = ref(false);
const exportError = ref("");
async function exportPng() {
  const el = canvas.value?.el;
  if (!el) return;
  exporting.value = true;
  exportError.value = "";
  try {
    await document.fonts.ready;
    const url = await toPng(el, { width: size.value.w, height: size.value.h, pixelRatio: 1 });
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slug}-${layout.value}-${format.value}${page.value ? `-${page.value}` : ""}.png`;
    a.click();
  } catch (e: any) {
    exportError.value = `Export failed: ${e?.message ?? e}`;
  } finally {
    exporting.value = false;
  }
}
</script>

<template>
  <div v-if="error" class="app-bg p-12 text-center text-mute">{{ (error.data as { statusMessage?: string } | undefined)?.statusMessage || "This brand site isn't available." }}</div>
  <div v-else-if="site" class="app-bg flex flex-col lg:h-screen lg:flex-row lg:overflow-hidden">
    <!-- Controls -->
    <!-- Controls on the dark theme, the board on light, so the tile is the brightest thing on screen. -->
    <aside class="theme-dark flex w-full shrink-0 flex-col lg:h-screen lg:w-[420px]">
      <div class="flex-1 overflow-y-auto px-7 pb-10 pt-6">
        <NuxtLink :to="`/site/${slug}`" class="inline-flex items-center gap-2 text-sm text-mute transition-colors hover:text-hi">
          <span aria-hidden="true">←</span> {{ site.name }} brand site
        </NuxtLink>
        <p class="eyebrow mt-10">Brand-safe content</p>
        <h1 class="display type-heading mt-3">Social <em>tiles</em></h1>
        <p class="mt-4 text-sm leading-relaxed text-mute">
          Every option stays inside the kit. Colors come from the palette, type and the logo are locked, and the copy is checked as you type.
        </p>

        <!-- Layout and format -->
        <section class="card-soft mt-8 p-5">
          <h2 class="lbl">Layout</h2>
          <div class="mt-3 grid grid-cols-3 gap-2">
            <button
              v-for="[id, label] in LAYOUTS"
              :key="id"
              class="flex flex-col items-center gap-2 rounded-none px-2 py-3 text-xs ring-1 transition-all"
              :class="layout === id ? 'bg-hi/[0.06] text-hi ring-hi' : 'bg-hi/[0.02] text-fg ring-line-2 hover:bg-hi/[0.05]'"
              :aria-pressed="layout === id"
              @click="layout = id"
            >
              <svg viewBox="0 0 24 24" class="size-5" :class="layout === id ? 'text-hi' : 'text-mute'" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="LAYOUT_ICON[id]" /></svg>
              {{ label }}
            </button>
          </div>

          <h2 class="lbl mt-6">Format</h2>
          <div class="mt-3 grid grid-cols-4 gap-2">
            <button
              v-for="(f, id) in FORMATS"
              :key="id"
              class="flex flex-col items-center gap-2 rounded-none px-1 py-3 text-[11px] ring-1 transition-all"
              :class="format === id ? 'bg-hi/[0.06] text-hi ring-hi' : 'bg-hi/[0.02] text-fg ring-line-2 hover:bg-hi/[0.05]'"
              :aria-pressed="format === id"
              :title="`${f.w} × ${f.h}`"
              @click="format = id"
            >
              <span class="flex h-8 items-center">
                <span class="block rounded-none ring-1" :class="format === id ? 'bg-hi/[0.06] ring-hi' : 'ring-mute'" :style="{ width: `${(f.w / Math.max(f.w, f.h)) * 26}px`, height: `${(f.h / Math.max(f.w, f.h)) * 30}px` }" />
              </span>
              {{ id === "link" ? "Link" : f.label }}
            </button>
          </div>
        </section>

        <!-- Colors -->
        <section class="card-soft mt-4 space-y-6 p-5">
          <div>
            <h2 class="lbl">Theme</h2>
            <div class="mt-3 flex flex-wrap gap-2">
              <button v-for="t in presets" :key="t.id" class="chip flex items-center gap-2" :aria-pressed="presetId === t.id" :title="`${t.text} on ${t.bg}`" @click="applyPreset(t)">
                <span class="relative inline-block size-3.5 overflow-hidden rounded-full ring-1 ring-hi/20" :style="{ background: t.bg }">
                  <span class="absolute inset-y-0 right-0 w-1/2" :style="{ background: t.text }" />
                </span>{{ t.name }}
              </button>
            </div>
            <p v-if="!palette.length" class="mt-2 text-sm text-bad-fg">The kit has no colors yet.</p>
          </div>

          <div>
            <h2 class="lbl">Background</h2>
            <div class="mt-3 grid grid-cols-3 gap-1 rounded-full bg-ink/70 p-1 ring-1 ring-line">
              <button
                v-for="m in ['solid', 'gradient', 'shader'] as const"
                :key="m"
                class="rounded-full py-1.5 text-sm capitalize transition-colors"
                :class="bgType === m ? 'bg-hi/[0.08] text-hi ring-1 ring-line-2' : 'text-mute hover:text-fg'"
                :aria-pressed="bgType === m"
                @click="bgType = m"
              >
                {{ m }}
              </button>
            </div>
            <div class="mt-5 text-xs text-mute">Color 1 · <span class="text-fg">{{ nameOf(bg) }}</span></div>
            <SwatchRow v-model="bg" :colors="palette" :against="[text]" />

            <template v-if="bgType === 'gradient'">
              <div class="mt-5 text-xs text-mute">Color 2 · <span class="text-fg">{{ nameOf(bg2) }}</span></div>
              <SwatchRow v-model="bg2" :colors="palette" :against="[text]" />
              <div class="mt-4 flex gap-2">
                <button v-for="[id, icon] in GRADIENTS" :key="id" class="chip w-11 justify-center px-0!" :aria-pressed="gradDir === id" :title="id" @click="gradDir = id">{{ icon }}</button>
              </div>
            </template>

            <template v-if="bgType === 'shader'">
              <div class="mt-5 flex flex-wrap gap-2">
                <button v-for="[id, label] in SHADERS" :key="id" class="chip" :aria-pressed="shaderStyle === id" @click="shaderStyle = id">{{ label }}</button>
              </div>
              <div class="mt-5 text-xs text-mute">Color 2 · <span class="text-fg">{{ nameOf(sh2) }}</span></div>
              <SwatchRow v-model="sh2" :colors="palette" :against="[text]" />
              <div class="mt-5 text-xs text-mute">Color 3 · <span class="text-fg">{{ nameOf(sh3) }}</span></div>
              <SwatchRow v-model="sh3" :colors="palette" :against="[text]" />
              <div class="mt-5 flex items-center gap-4">
                <span class="text-xs text-mute">Scale</span>
                <input v-model.number="amount" type="range" min="0" max="1" step="0.05" class="flex-1 accent-hi" />
                <button class="btn px-3! py-1! text-xs!" @click="seed = Math.round(Math.random() * 1000)">Shuffle</button>
              </div>
              <p v-if="shaderError" class="mt-2 text-xs text-bad-fg">{{ shaderError }}</p>
            </template>
          </div>

          <div>
            <div class="text-xs text-mute">Text · <span class="text-fg">{{ nameOf(text) }}</span></div>
            <SwatchRow v-model="text" :colors="palette" :against="bgColors" />
            <div class="mt-5 text-xs text-mute">Accent (kicker, rules) · <span class="text-fg">{{ nameOf(accent) }}</span></div>
            <SwatchRow v-model="accent" :colors="palette" :against="bgColors" />
          </div>

          <div>
            <h2 class="lbl">Logo</h2>
            <div class="mt-3 grid grid-cols-2 gap-1 rounded-full bg-ink/70 p-1 ring-1 ring-line">
              <button
                v-for="[m, label] in [['original', 'Original colors'], ['mono', 'One color']] as const"
                :key="m"
                class="rounded-full py-1.5 text-sm transition-colors"
                :class="logoMode === m ? 'bg-hi/[0.08] text-hi ring-1 ring-line-2' : 'text-mute hover:text-fg'"
                :aria-pressed="logoMode === m"
                @click="setLogoMode(m)"
              >
                {{ label }}
              </button>
            </div>
            <template v-if="logoMode === 'mono'">
              <div class="mt-5 text-xs text-mute">Logo color · <span class="text-fg">{{ nameOf(logoColor) }}</span></div>
              <SwatchRow :model-value="logoColor" :colors="palette" :against="bgColors" @update:model-value="(v) => { logoTouched = true; logoColor = v; }" />
            </template>
          </div>
        </section>

        <!-- Image -->
        <section v-if="usesImage" class="card-soft mt-4 p-5">
          <h2 class="lbl">Image</h2>
          <select v-model="imageChoice" class="field mt-3">
            <option value="">{{ layout === "hero" ? "None (use the background)" : "Choose…" }}</option>
            <option v-for="p in kitImages" :key="p" :value="p">{{ p.split("/").pop() }}</option>
            <option v-if="uploadedUrl" value="upload">Your upload</option>
          </select>
          <label class="btn mt-3 cursor-pointer text-xs!">
            Upload an image
            <input type="file" accept="image/jpeg,image/png,image/webp" class="hidden" @change="onUpload" />
          </label>
          <span class="ml-2 text-xs text-mute">Stays in your browser.</span>
          <template v-if="image">
            <h3 class="lbl mt-5">Focus</h3>
            <div class="mt-2 flex flex-wrap gap-2">
              <button v-for="f in FOCUS" :key="f" class="chip capitalize" :aria-pressed="focus === f" @click="focus = f">{{ f }}</button>
            </div>
          </template>
          <p class="mt-4 text-xs leading-relaxed text-mute">Use real work or approved photography only.</p>
        </section>

        <!-- Copy -->
        <section class="card-soft mt-4 space-y-5 p-5">
          <h2 class="lbl">Copy</h2>
          <div v-if="usesHeadline">
            <label class="text-xs text-mute">Start from an approved line</label>
            <select class="field mt-1.5" :disabled="!approvedLines.length" @change="useApproved">
              <option value="">{{ approvedLines.length ? "Choose…" : "None yet (added after the voice workshop)" }}</option>
              <option v-for="l in approvedLines" :key="l" :value="l">{{ plainHeadline(l) }}</option>
            </select>
          </div>
          <div v-if="usesHeadline">
            <label class="text-xs text-mute">{{ layout === "quote" ? "Quote" : layout === "signoff" ? "Closing line" : "Headline" }}</label>
            <textarea ref="headlineEl" v-model="headline" rows="3" class="field mt-1.5 resize-y leading-relaxed" placeholder="Write the headline" @keydown="onHeadlineKey" />
            <div v-if="layout !== 'signoff'" class="mt-3 flex items-start gap-3">
              <button class="btn shrink-0 py-1.5! text-xs!" @mousedown.prevent @click="italicPayoff">
                <span class="font-[Georgia,serif] text-base italic text-hi">I</span> Italic payoff
              </button>
              <p class="text-xs leading-relaxed text-mute">
                Select the words that carry the idea, then click (or ⌘I / Ctrl+I). One payoff per tile.
                <template v-if="serifName"> Set in {{ serifName }} italic.</template>
              </p>
            </div>
            <p v-else class="mt-2 text-xs text-mute">The closing line is set in {{ serifName ?? sansName }} italic.</p>
          </div>
          <div>
            <label class="text-xs text-mute">Supporting line <span class="text-mute">(optional)</span></label>
            <input v-model="supporting" maxlength="140" class="field mt-1.5" placeholder="One sentence, max 140 characters" />
          </div>
          <div v-if="layout === 'quote'" class="grid grid-cols-2 gap-3">
            <div>
              <label class="text-xs text-mute">Name</label>
              <input v-model="name" class="field mt-1.5" placeholder="Speaker's name" />
            </div>
            <div>
              <label class="text-xs text-mute">Title, company</label>
              <input v-model="role" class="field mt-1.5" placeholder="Founder, Company" />
            </div>
          </div>
          <div class="grid grid-cols-[minmax(0,1fr)_64px_64px] gap-3">
            <div>
              <label class="text-xs text-mute">Kicker</label>
              <input v-model="kicker" maxlength="48" class="field mt-1.5" placeholder="Brand · Topic" />
            </div>
            <div>
              <label class="text-xs text-mute" title="Carousel page (optional)">Page</label>
              <input v-model="page" inputmode="numeric" maxlength="2" class="field mt-1.5 text-center" placeholder="3" />
            </div>
            <div>
              <label class="text-xs text-mute">Of</label>
              <input v-model="of" inputmode="numeric" maxlength="2" class="field mt-1.5 text-center" placeholder="6" />
            </div>
          </div>
        </section>

        <!-- Checks -->
        <section class="card-soft mt-4 p-5">
          <div class="flex items-center justify-between">
            <h2 class="lbl">Kit checks</h2>
            <span v-if="logosReady" class="rounded-full px-2.5 py-0.5 text-xs" :class="badCount ? 'bg-bad text-white' : warnCount ? 'bg-ink ring-1 ring-hi text-hi' : 'bg-hi text-ink'">
              {{ badCount ? `${badCount} to fix` : warnCount ? `${warnCount} to check` : "All clear" }}
            </span>
          </div>
          <p v-if="!logosReady" class="mt-3 text-sm text-mute">Reading the logo files…</p>
          <ul class="mt-3 flex flex-col gap-1.5">
            <li v-for="(c, i) in checks" :key="i" class="flex gap-3 rounded-none px-3 py-2.5" :class="c.level === 'bad' ? 'bg-bad/[0.08] ring-1 ring-bad' : c.level === 'warn' ? 'bg-panel' : ''">
              <span
                class="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold"
                :class="{ 'bg-hi text-ink': c.level === 'ok', 'bg-ink ring-1 ring-hi text-hi': c.level === 'warn', 'bg-bad text-white': c.level === 'bad' }"
              >
                {{ c.level === "ok" ? "✓" : c.level === "warn" ? "!" : "×" }}
              </span>
              <div class="min-w-0">
                <div class="text-sm" :class="c.level === 'bad' ? 'text-hi' : 'text-fg'">{{ c.title }}</div>
                <div v-if="c.detail" class="mt-0.5 text-xs leading-relaxed text-mute">{{ c.detail }}</div>
              </div>
            </li>
          </ul>
          <p class="mt-4 text-xs leading-relaxed text-mute">
            Fonts: {{ sansName }}<template v-if="serifName"> and {{ serifName }}</template>, from the kit.
          </p>
        </section>
      </div>

      <!-- Export: always in reach -->
      <div class="sticky bottom-0 z-10 border-t border-line bg-ink px-7 py-4">
        <button class="btn-primary w-full" :disabled="!canExport || exporting" @click="exportPng">
          {{ exporting ? "Exporting…" : `Export PNG · ${size.w}×${size.h}` }}
        </button>
        <p v-if="!canExport && logosReady" class="mt-2 text-center text-xs text-mute">Fix the checks marked × to export.</p>
        <p v-if="exportError" class="mt-2 text-center text-xs text-bad-fg">{{ exportError }}</p>
      </div>
    </aside>

    <!-- Preview -->
    <main
      ref="stage"
      class="relative order-first flex h-[62vh] min-w-0 flex-none flex-col items-center justify-center lg:order-none lg:h-auto lg:flex-1"
      style="background: radial-gradient(circle, rgb(6 8 15 / 0.14) 1px, transparent 1.2px) 0 0 / 24px 24px, var(--color-beige)"
    >
      <div class="rounded-none ring-1 ring-line" :style="{ width: `${size.w * scale}px`, height: `${size.h * scale}px` }">
        <div :style="{ transform: `scale(${scale})`, transformOrigin: 'top left', width: `${size.w}px`, height: `${size.h}px` }">
          <TileCanvas ref="canvas" :spec="spec" :width="size.w" :height="size.h" :sans="sans" :serif="serif" :logo="tileLogo" />
        </div>
      </div>
      <div class="mt-6 flex items-center gap-2 rounded-full bg-ink px-4 py-1.5 text-xs text-mute ring-1 ring-line">
        <span class="text-fg">{{ size.w }} × {{ size.h }}</span>
        <span aria-hidden="true">·</span>{{ LAYOUTS.find(([id]) => id === layout)?.[1] }}
        <span aria-hidden="true">·</span><span class="capitalize">{{ bgType === "shader" ? SHADERS.find(([id]) => id === shaderStyle)?.[1] : bgType }}</span>
        <span aria-hidden="true">·</span>
        <span class="inline-block size-2.5 rounded-full ring-1 ring-hi/20" :style="{ background: bg }" />{{ nameOf(bg) }}
      </div>
    </main>
  </div>
</template>
