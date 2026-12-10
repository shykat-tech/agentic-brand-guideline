<script setup lang="ts">
import type Lenis from "lenis";
import { analyzeLogo, preferLogo, tintLogo, type LogoInfo } from "~/utils/logo";

const route = useRoute();
const slug = route.params.slug as string;
const { data: site, error } = await useFetch(`/api/kits/${slug}/site`);

// One long page. Each entry is a section id; /site/<slug>/<id> scrolls to it.
const SECTIONS = [
  { id: "home", label: "Overview" },
  { id: "logo", label: "Logo" },
  { id: "colors", label: "Colors" },
  { id: "typography", label: "Typography" },
  { id: "voice", label: "Voice" },
  { id: "facts", label: "Facts" },
  { id: "for-ai", label: "For AI" },
  { id: "templates", label: "Templates" },
  { id: "downloads", label: "Downloads" },
] as const;
const CONTENTS = [
  { id: "logo", blurb: "Files, clear space, minimum size and versions." },
  { id: "colors", blurb: "The palette, with screen and print values." },
  { id: "typography", blurb: "Typefaces, weights and the type scale." },
  { id: "voice", blurb: "How the brand sounds." },
  { id: "facts", blurb: "Names, numbers and claims that are safe to use." },
  { id: "for-ai", blurb: "Teach Claude, ChatGPT and coding tools the brand." },
  { id: "templates", blurb: "Ready-made files and the social tile maker." },
  { id: "downloads", blurb: "Every file in the kit." },
];
const labelOf = (id: string) => SECTIONS.find((s) => s.id === id)?.label ?? id;
const num = (id: string) => String(SECTIONS.findIndex((s) => s.id === id)).padStart(2, "0");
const to = (id: string) => (id === "home" ? `/site/${slug}` : `/site/${slug}/${id}`);

const fileUrl = (p: string, download = false) => `/kit-files/${slug}/${p.split("/").map(encodeURIComponent).join("/")}${download ? "?download=1" : ""}`;
const fileName = (p: string) => p.split("/").pop()!;

// ---------- Brand fonts: the site is set in the client's own type ----------

const guideFamilies = computed(() => (site.value?.visual?.typography.fonts ?? []).map((f) => f.family));
const faces = computed(() => fontFacesFromFiles(site.value?.fonts ?? [], guideFamilies.value));
const families = computed(() => [...new Map(faces.value.filter((f) => f.stretch === "normal").map((f) => [f.cssFamily, f])).values()]);
const brandSans = computed(() => {
  const f = families.value.find((x) => !isSerifFamily(x.family));
  return f ? `"${f.cssFamily}", "Helvetica Neue", Arial, sans-serif` : undefined;
});
const brandSerif = computed(() => {
  const f = families.value.find((x) => isSerifFamily(x.family));
  return f ? `"${f.cssFamily}", Georgia, serif` : brandSans.value;
});
const cssFamilyFor = (family: string) => faces.value.find((f) => f.family === family)?.cssFamily;
const fontStackFor = (f: { family: string; fallback: string | null }) => `"${cssFamilyFor(f.family) ?? f.family}", ${f.fallback ?? "sans-serif"}`;

const WEIGHT_WORDS: [RegExp, number][] = [
  [/thin|hairline/i, 100],
  [/extra\s*light|ultra\s*light/i, 200],
  [/light/i, 300],
  [/semi\s*bold|demi/i, 600],
  [/extra\s*bold|ultra\s*bold/i, 800],
  [/black|heavy/i, 900],
  [/bold/i, 700],
  [/medium/i, 500],
  [/regular|normal|book|roman/i, 400],
];
const weightNum = (s: string) => parseInt(s) || WEIGHT_WORDS.find(([re]) => re.test(s))?.[1] || 400;
/** Weights for a specimen: from the font files when the kit has them, else from the guideline text. */
function weightsFor(f: { family: string; weights: string[] }) {
  const files = faces.value.filter((x) => x.family === f.family && x.stretch === "normal");
  const fromGuide = f.weights.map((w) => ({ weight: weightNum(w), italic: /italic/i.test(w) }));
  // A variable font file covers a range, so the guideline's named weights say which to show.
  const fromFiles = files.flatMap((x) =>
    x.weight.includes(" ") ? (fromGuide.length ? fromGuide : [400, 700].map((weight) => ({ weight, italic: false }))).map((w) => ({ weight: w.weight, italic: x.style === "italic" || w.italic })) : [{ weight: weightNum(x.weight), italic: x.style === "italic" }],
  );
  const list = fromFiles.length ? fromFiles : fromGuide;
  const seen = new Set<string>();
  return list
    .filter((w) => {
      const k = `${w.weight}${w.italic}`;
      return !seen.has(k) && !!seen.add(k);
    })
    .sort((a, b) => a.weight - b.weight || +a.italic - +b.italic);
}

useHead({
  title: computed(() => (site.value ? `${site.value.name} brand guidelines` : "Brand guidelines")),
  htmlAttrs: { class: "site-theme" },
  bodyAttrs: { class: "site-light" },
  style: [
    {
      innerHTML: computed(() =>
        faces.value
          .map((f) => `@font-face{font-family:"${f.cssFamily}";src:url("${fileUrl(f.path)}");font-weight:${f.weight};font-style:${f.style};font-stretch:${f.stretch};font-display:swap}`)
          .join("\n"),
      ),
    },
  ],
});

// ---------- Colors ----------

type Color = NonNullable<NonNullable<typeof site.value>["visual"]>["colors"][number];
const colors = computed(() => site.value?.visual?.colors ?? []);
const lead = computed(() => colors.value[0]);
const colorValues = (c: Color) =>
  [
    ["HEX", c.hex],
    ["RGB", c.rgb],
    ["CMYK", c.cmyk],
    ["Pantone", c.pantone],
  ] as const;
/** The most saturated palette color: the glow behind the AI coin. */
const glow = computed(() => {
  const chroma = (hex: string) => {
    const [r, g, b] = hexToRgb(hex) ?? [0, 0, 0];
    return Math.max(r, g, b) - Math.min(r, g, b);
  };
  return [...colors.value].sort((a, b) => chroma(b.hex) - chroma(a.hex))[0]?.hex ?? "#8a8cff";
});

// ---------- Logo: cut out of its file background so it sits on any section ----------

const THEMES = { light: ["#f3f2ee", "#121212"], dark: ["#0d0d0c", "#efeee9"] } as const;
const logoInfos = ref<LogoInfo[]>([]);
const primary = computed(() => preferLogo(logoInfos.value, false));
const onLead = ref<string | null>(null);
const onDark = ref<string | null>(null);
const mono = ref<string | null>(null);
const coinMark = ref<string | null>(null);
watch(primary, async (p) => {
  if (!p) return;
  [onLead.value, onDark.value, mono.value, coinMark.value] = await Promise.all([
    tintLogo(p, onColor(lead.value?.hex ?? "#121212")),
    tintLogo(p, THEMES.dark[1]),
    tintLogo(p, "#121212"),
    tintLogo(p, "#2c2d31"),
  ]);
});
const cutoutFor = (path: string) => logoInfos.value.find((l) => l.path === path)?.cutout;

// ---------- Copy ----------

const toast = ref("");
let toastTimer: ReturnType<typeof setTimeout> | undefined;
async function copy(text: string, message = `Copied ${text}`) {
  await navigator.clipboard.writeText(text);
  toast.value = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toast.value = ""), 1600);
}

const updated = computed(() => (site.value?.generatedAt ? new Date(site.value.generatedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : ""));

// ---------- Scroll: Lenis, theme per section, active nav, progress ----------

const theme = ref("light");
const active = ref("home");
const progress = ref(0);
const navLogo = computed(() => (theme.value === "dark" ? onDark.value : theme.value === "brand" ? onLead.value : null) ?? primary.value?.cutout);
let lenis: Lenis | null = null;
let themeIo: IntersectionObserver | null = null;
let offScroll = () => {};

function applyTheme(name: string) {
  theme.value = name;
  const [bg, fg] = name === "brand" && lead.value ? [lead.value.hex, onColor(lead.value.hex)] : (THEMES[name as keyof typeof THEMES] ?? THEMES.light);
  const s = document.documentElement.style;
  s.setProperty("--bg", bg);
  s.setProperty("--fg", fg);
}

function go(id: string, immediate = false) {
  const el = document.getElementById(id);
  if (!el) return;
  if (lenis) lenis.scrollTo(id === "home" ? 0 : el, { offset: -64, immediate, duration: 1.4 });
  else el.scrollIntoView({ behavior: immediate ? "instant" : "smooth" });
  history.replaceState(history.state, "", to(id));
}

onMounted(async () => {
  // The section crossing the middle of the viewport sets the page colors and the active nav item.
  themeIo = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const el = e.target as HTMLElement;
        applyTheme(el.dataset.theme ?? "light");
        if (el.dataset.nav) active.value = el.dataset.nav;
      }
    },
    { rootMargin: "-50% 0px -50% 0px" },
  );
  document.querySelectorAll<HTMLElement>("[data-theme]").forEach((el) => themeIo!.observe(el));

  const onScroll = () => {
    const max = document.documentElement.scrollHeight - innerHeight;
    progress.value = max > 0 ? scrollY / max : 0;
  };
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const { default: LenisCtor } = await import("lenis");
    lenis = new LenisCtor({ autoRaf: true, lerp: 0.09 });
    lenis.on("scroll", onScroll);
  } else {
    addEventListener("scroll", onScroll, { passive: true });
    offScroll = () => removeEventListener("scroll", onScroll);
  }

  const start = route.params.page as string | undefined;
  if (start && start !== "home") requestAnimationFrame(() => go(start, true));

  const found = await Promise.all((site.value?.logos ?? []).map((l) => analyzeLogo(fileUrl(l.path), l.path, l.tag ?? null)));
  logoInfos.value = found.filter((l): l is LogoInfo => !!l);
});

onBeforeUnmount(() => {
  lenis?.destroy();
  offScroll();
  themeIo?.disconnect();
  document.documentElement.style.removeProperty("--bg");
  document.documentElement.style.removeProperty("--fg");
});

// ---------- AI section ----------

const AI_STEPS = computed(() => {
  const n = site.value?.name ?? "the brand";
  const skill = site.value?.skills.map((k) => k.name).join("/ and ") ?? "brand";
  return [
    { k: "Claude", t: `In Claude, open Settings, find Skills, and upload both zips. Claude then loads the ${n} rules whenever a chat needs them.` },
    { k: "Claude Code", t: `Unzip into ~/.claude/skills/ so you have ~/.claude/skills/${skill}/. Every project picks it up.` },
    { k: "ChatGPT", t: "Create a project, upload the files from a zip, and paste its SKILL.md into the project instructions." },
    { k: "Cursor, Copilot, Codex", t: "Open the kit repository. These tools read AGENTS.md on their own." },
  ];
});
const SKILL_BLURB: Record<string, string> = { make: "Makes new posts, pages and slides", review: "Checks a draft and lists what to fix" };
const skillTab = ref<"make" | "review">("make");
const shownSkill = computed(() => site.value?.skills.find((k) => k.kind === skillTab.value) ?? site.value?.skills[0]);
const card = "background: var(--card); box-shadow: inset 0 0 0 1px var(--rule)";
</script>

<template>
  <div v-if="error" class="flex min-h-screen items-center justify-center p-12" style="color: var(--mute)">
    {{ (error.data as { statusMessage?: string } | undefined)?.statusMessage || "This brand site isn't available." }}
  </div>

  <div v-else-if="site" class="overflow-x-clip" :style="{ fontFamily: brandSans }">
    <!-- ================= Top bar ================= -->
    <header class="fixed inset-x-0 top-0 z-40 backdrop-blur-xl" style="background: color-mix(in oklab, var(--bg) 78%, transparent)">
      <div class="mx-auto flex h-16 max-w-[1440px] items-center gap-8 px-6 md:px-10">
        <a :href="to('home')" class="flex shrink-0 items-center gap-3" @click.prevent="go('home')">
          <img v-if="navLogo" :src="navLogo" :alt="`${site.name} logo`" class="h-8 w-auto" />
          <span v-else class="font-medium">{{ site.name }}</span>
        </a>
        <nav class="-mx-2 flex min-w-0 flex-1 items-center gap-1 overflow-x-auto text-[14px] [scrollbar-width:none]">
          <a
            v-for="p in SECTIONS"
            :key="p.id"
            :href="to(p.id)"
            class="shrink-0 rounded-full px-3 py-1.5 transition-colors duration-300"
            :style="active === p.id ? { background: 'var(--fg)', color: 'var(--bg)' } : { color: 'var(--mute)' }"
            @click.prevent="go(p.id)"
          >
            {{ p.label }}
          </a>
        </nav>
        <NuxtLink :to="`/site/${slug}/check`" class="hidden shrink-0 items-center gap-2 rounded-full px-3 py-1.5 text-[14px] transition-colors hover:bg-[var(--fg)] hover:text-[var(--bg)] lg:flex">
          Copy check <span aria-hidden="true">↗</span>
        </NuxtLink>
        <NuxtLink :to="`/site/${slug}/tiles`" class="hidden shrink-0 items-center gap-2 rounded-full border px-4 py-1.5 text-[14px] transition-colors hover:bg-[var(--fg)] hover:text-[var(--bg)] md:flex" style="border-color: var(--fg)">
          Social tiles <span aria-hidden="true">↗</span>
        </NuxtLink>
      </div>
      <div class="h-px origin-left" style="background: var(--fg)" :style="{ transform: `scaleX(${progress})` }" />
    </header>

    <main>
      <!-- ================= Hero ================= -->
      <section id="home" data-theme="light" data-nav="home" class="mx-auto flex min-h-svh max-w-[1440px] flex-col justify-between px-6 pb-10 pt-28 md:px-10 md:pt-32">
        <div v-reveal class="s-lbl flex justify-between gap-6">
          <span>Brand guidelines</span>
          <span class="hidden md:inline">{{ colors.length }} colors · {{ site.visual?.typography.fonts.length ?? 0 }} typefaces · {{ site.logos.length }} logo files</span>
          <span>Updated {{ updated }}</span>
        </div>
        <h1 class="my-12 text-[clamp(3.5rem,12vw,12.5rem)] font-medium leading-[0.86] tracking-[-0.05em]">
          <SiteRevealText :text="site.name" class="block" />
          <SiteRevealText text="brand guidelines" :delay="180" class="block" :style="{ color: 'var(--mute)', fontFamily: brandSerif, fontStyle: 'italic', fontWeight: 400, letterSpacing: '-0.02em' }" />
        </h1>
        <div v-reveal="300" class="grid gap-8 border-t pt-6 md:grid-cols-3" style="border-color: var(--fg)">
          <p class="text-lg leading-snug">One place for the {{ site.name }} brand: the rules, the files and the values, for people and for AI tools.</p>
          <p class="hidden md:block" style="color: var(--mute)">Scroll to read it end to end, or jump to a section from the bar above.</p>
          <div class="flex items-end justify-between md:justify-end md:gap-6">
            <span class="s-lbl">Scroll</span>
            <span class="flex size-12 items-center justify-center rounded-full border text-lg" style="border-color: var(--rule)" aria-hidden="true"><span class="animate-bounce motion-reduce:animate-none">↓</span></span>
          </div>
        </div>
      </section>

      <!-- Palette band -->
      <section v-if="colors.length" data-theme="light" class="flex h-44 md:h-64" aria-label="Brand palette">
        <a
          v-for="c in colors"
          :key="c.name + c.hex"
          :href="to('colors')"
          class="group relative flex-1 overflow-hidden transition-[flex-grow] duration-700 ease-[cubic-bezier(.2,.7,.2,1)] hover:flex-[3.5]"
          :style="{ background: c.hex }"
          :title="`${c.name} ${c.hex}`"
          @click.prevent="go('colors')"
        >
          <span class="absolute bottom-3 left-3 whitespace-nowrap font-mono text-[11px] opacity-0 transition-opacity duration-300 group-hover:opacity-100" :style="{ color: onColor(c.hex) }">{{ c.name }} · {{ c.hex }}</span>
        </a>
      </section>

      <!-- Marquee -->
      <section data-theme="light" class="border-b py-8 md:py-10" style="border-color: var(--rule)">
        <SiteMarquee :duration="50">
          <span v-for="(s, i) in SECTIONS.slice(1)" :key="s.id" class="flex items-center whitespace-nowrap text-[clamp(2.5rem,7vw,6.5rem)] font-medium leading-none tracking-[-0.04em]">
            <span class="px-6 md:px-10">{{ s.label }}</span>
            <span class="inline-block size-[0.3em] rounded-full" :style="{ background: colors.length ? colors[i % colors.length]!.hex : 'var(--fg)' }" />
          </span>
        </SiteMarquee>
      </section>

      <!-- Brand core + contents -->
      <section data-theme="light" data-nav="home" class="mx-auto max-w-[1440px] px-6 py-24 md:px-10 md:py-36">
        <div class="grid gap-12 md:grid-cols-[1fr_2fr]">
          <div>
            <div v-reveal class="s-lbl">Brand core</div>
            <SiteRevealText as="p" :text="`What ${site.name} stands for.`" class="mt-4 block text-[clamp(2rem,3.4vw,3rem)] leading-[1.05] tracking-tight" :style="{ fontFamily: brandSerif, fontStyle: 'italic' }" />
          </div>
          <article v-reveal="120" class="prose-site" v-html="site.html.core" />
        </div>

        <div class="mt-28 md:mt-40">
          <div v-reveal class="s-lbl mb-6">Contents</div>
          <a
            v-for="(p, i) in CONTENTS"
            :key="p.id"
            v-reveal="i * 50"
            :href="to(p.id)"
            class="group -mx-6 grid grid-cols-[3rem_1fr_auto] items-baseline gap-4 border-t px-6 py-6 transition-colors duration-300 last:border-b hover:bg-[var(--fg)] hover:text-[var(--bg)] md:-mx-10 md:grid-cols-[6rem_1fr_1fr_auto] md:px-10"
            style="border-color: var(--rule)"
            @click.prevent="go(p.id)"
          >
            <span class="font-mono text-xs opacity-50">{{ num(p.id) }}</span>
            <span class="text-[clamp(1.75rem,3.6vw,3.25rem)] font-medium leading-none tracking-[-0.03em] transition-transform duration-500 group-hover:translate-x-2">{{ labelOf(p.id) }}</span>
            <span class="hidden opacity-60 md:block">{{ p.blurb }}</span>
            <span class="text-2xl transition-transform duration-300 group-hover:-rotate-45" aria-hidden="true">→</span>
          </a>
        </div>
      </section>

      <!-- ================= Logo (dark) ================= -->
      <section id="logo" data-theme="dark" data-nav="logo" class="mx-auto max-w-[1440px] px-6 py-24 md:px-10 md:py-36">
        <div class="grid gap-6 md:grid-cols-[1fr_auto] md:items-end">
          <div>
            <div v-reveal class="s-lbl">{{ num("logo") }} — Logo</div>
            <SiteRevealText as="h2" text="The mark" class="mt-4 block text-[clamp(3.25rem,9vw,9rem)] font-medium leading-[0.9] tracking-[-0.045em]" />
          </div>
          <p v-reveal="150" class="max-w-sm text-lg leading-snug md:text-right" style="color: var(--mute)">Use only the approved files. Never redraw, stretch or add effects.</p>
        </div>

        <div class="mt-16 grid gap-4 md:grid-cols-2">
          <figure v-for="(l, i) in site.logos" :key="l.path" v-reveal="i * 80" class="group overflow-hidden rounded-[28px]" :class="i === 0 ? 'md:col-span-2' : ''">
            <div class="flex items-center justify-center p-12 md:p-20" :class="i === 0 ? 'min-h-[64vh]' : 'min-h-[40vh]'" :style="{ background: logoInfos.find((x) => x.path === l.path)?.bg ?? '#f7f6f2' }">
              <img :src="cutoutFor(l.path) ?? fileUrl(l.path)" :alt="`${site.name} logo, ${l.tag ?? 'logo'}`" class="max-h-[40vh] max-w-[64%] transition-transform duration-1000 ease-[cubic-bezier(.2,.7,.2,1)] group-hover:scale-[1.04]" />
            </div>
            <figcaption class="flex items-center gap-3 px-6 py-4" style="background: var(--card)">
              <span class="s-lbl">{{ l.tag ?? "Logo" }} · original file</span>
              <a :href="fileUrl(l.path, true)" class="s-link ml-auto text-sm">Download .{{ extOf(l.path) }}</a>
            </figcaption>
          </figure>
          <template v-if="primary && lead">
            <figure v-reveal class="overflow-hidden rounded-[28px]">
              <div class="flex min-h-[40vh] items-center justify-center p-12" :style="{ background: lead.hex }">
                <img v-if="onLead" :src="onLead" alt="" class="max-h-[22vh] max-w-[60%]" />
              </div>
              <figcaption class="px-6 py-4" style="background: var(--card)"><span class="s-lbl">One colour, on {{ lead.name }}</span></figcaption>
            </figure>
            <figure v-reveal="80" class="overflow-hidden rounded-[28px]">
              <div class="flex min-h-[40vh] items-center justify-center bg-[#f7f6f2] p-12">
                <img v-if="mono" :src="mono" alt="" class="max-h-[22vh] max-w-[60%]" />
              </div>
              <figcaption class="px-6 py-4" style="background: var(--card)"><span class="s-lbl">One colour, dark</span></figcaption>
            </figure>
          </template>
        </div>
        <p v-if="primary" class="mt-4 text-sm" style="color: var(--mute)">The one-colour versions are made from the primary file for preview. Check them against the guideline before use.</p>

        <div v-if="site.visual?.logo.variants.length" class="mt-28">
          <div v-reveal class="s-lbl mb-4">Versions</div>
          <div v-for="(v, i) in site.visual.logo.variants" :key="v.name" v-reveal="i * 40" class="grid gap-2 border-t py-6 md:grid-cols-[1fr_2fr]" style="border-color: var(--rule)">
            <div class="text-2xl font-medium tracking-tight">{{ v.name }}</div>
            <p class="leading-relaxed" style="color: var(--mute)">{{ v.usage }}</p>
          </div>
        </div>
      </section>

      <!-- Clear space (light) -->
      <section data-theme="light" data-nav="logo" class="mx-auto max-w-[1440px] px-6 py-24 md:px-10 md:py-36">
        <div class="grid gap-12 lg:grid-cols-[1fr_2fr] lg:items-center">
          <div>
            <div v-reveal class="s-lbl">{{ num("logo") }}.1 — Clear space</div>
            <SiteRevealText as="h3" text="Give it room." class="mt-4 block text-[clamp(2.5rem,5vw,4.5rem)] font-medium leading-[0.95] tracking-[-0.04em]" />
            <p v-reveal="100" class="mt-6 max-w-md text-lg leading-relaxed" style="color: var(--mute)">
              Nothing enters the zone marked x: no text, no page edge, no other logo. The bigger the logo, the bigger the zone.
            </p>
            <div v-if="site.visual?.logo.minSize" v-reveal="160" class="mt-10 border-t pt-6" style="border-color: var(--rule)">
              <div class="s-lbl">Minimum size</div>
              <p class="mt-3 leading-relaxed">{{ site.visual.logo.minSize }}</p>
            </div>
          </div>
          <div v-reveal="120">
            <SiteClearSpace v-if="primary" :src="primary.cutout" :aspect="primary.aspect" :rule="site.visual?.logo.clearSpace ?? null" :name="site.name" />
            <div v-else class="aspect-[16/10] animate-pulse rounded-[28px]" style="background: var(--card)" />
          </div>
        </div>

        <div v-if="site.visual?.logo.donts.length" class="mt-28">
          <div v-reveal class="s-lbl mb-4">Don't</div>
          <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div v-for="(d, i) in site.visual.logo.donts" :key="d" v-reveal="(i % 3) * 60" class="flex gap-4 rounded-2xl p-6" style="background: var(--card)">
              <span class="flex size-7 shrink-0 items-center justify-center rounded-full border border-[#d4472f] text-sm text-[#d4472f]">×</span>
              <p class="leading-relaxed">{{ d }}</p>
            </div>
          </div>
        </div>
      </section>

      <!-- ================= Colors: the page turns the lead color ================= -->
      <section v-if="lead" id="colors" data-theme="brand" data-nav="colors" class="flex min-h-svh flex-col justify-between px-6 pb-10 pt-28 md:px-10">
        <div class="mx-auto flex w-full max-w-[1440px] justify-between font-mono text-xs uppercase tracking-[0.1em] opacity-70">
          <span>{{ num("colors") }} — Colors</span><span>Lead color{{ lead.role !== "other" ? ` · ${lead.role}` : "" }}</span>
        </div>
        <div class="mx-auto w-full max-w-[1440px]">
          <SiteRevealText as="h2" :text="lead.name" class="block text-[clamp(3.5rem,13vw,13rem)] font-medium leading-[0.86] tracking-[-0.05em]" />
          <div v-reveal="200" class="mt-10 flex flex-wrap gap-x-10 gap-y-2 font-mono text-sm">
            <button v-for="[label, value] in colorValues(lead)" :key="label" class="text-left disabled:cursor-default" :disabled="!value" @click="value && copy(value)">
              <span class="opacity-60">{{ label }}</span> {{ value ?? "Awaiting designer" }}
            </button>
          </div>
        </div>
      </section>

      <section data-theme="light" data-nav="colors" class="mx-auto max-w-[1440px] px-6 py-24 md:px-10 md:py-36">
        <div class="grid gap-6 md:grid-cols-[1fr_auto] md:items-end">
          <SiteRevealText as="h3" text="The full palette" class="block text-[clamp(2.5rem,5vw,4.5rem)] font-medium leading-[0.95] tracking-[-0.04em]" />
          <p v-reveal class="max-w-sm md:text-right" style="color: var(--mute)">Click any value to copy it. Print values appear once the designer approves them.</p>
        </div>
        <div class="mt-14 grid gap-x-6 gap-y-14 sm:grid-cols-2 lg:grid-cols-3">
          <div v-for="(c, i) in colors.slice(1)" :key="c.name + c.hex" v-reveal="(i % 3) * 80" class="group">
            <button class="flex aspect-[4/3] w-full flex-col justify-between rounded-[28px] p-6 text-left transition-transform duration-700 ease-[cubic-bezier(.2,.7,.2,1)] group-hover:-translate-y-1.5" :style="{ background: c.hex, color: onColor(c.hex), boxShadow: 'inset 0 0 0 1px rgba(0,0,0,.06)' }" @click="copy(c.hex)">
              <span class="font-mono text-xs uppercase tracking-[0.1em] opacity-70">{{ c.role !== "other" ? c.role : "" }}</span>
              <span class="text-3xl font-medium tracking-tight">{{ c.name }}</span>
            </button>
            <dl class="mt-4 border-t font-mono text-[13px]" style="border-color: var(--rule)">
              <div v-for="[label, value] in colorValues(c)" :key="label" class="flex border-b py-2" style="border-color: var(--rule)">
                <dt class="w-20" style="color: var(--mute)">{{ label }}</dt>
                <dd v-if="value" class="cursor-pointer hover:underline" @click="copy(value)">{{ value }}</dd>
                <dd v-else class="text-[#a8741a]">Awaiting designer</dd>
              </div>
            </dl>
            <p v-if="c.usage" class="mt-3 text-sm leading-relaxed" style="color: var(--mute)">{{ c.usage }}</p>
          </div>
        </div>
      </section>

      <!-- ================= Typography (dark) ================= -->
      <section id="typography" data-theme="dark" data-nav="typography" class="mx-auto max-w-[1440px] px-6 py-24 md:px-10 md:py-36">
        <div class="grid gap-6 md:grid-cols-[1fr_auto] md:items-end">
          <div>
            <div v-reveal class="s-lbl">{{ num("typography") }} — Typography</div>
            <SiteRevealText as="h2" text="Type that carries the voice" class="mt-4 block max-w-5xl text-[clamp(3rem,7.5vw,7.5rem)] font-medium leading-[0.92] tracking-[-0.045em]" />
          </div>
          <p v-reveal="150" class="max-w-xs text-lg leading-snug md:text-right" style="color: var(--mute)">Hover a weight to see it set large.</p>
        </div>
        <div class="mt-16 flex flex-col gap-4">
          <SiteTypeSpecimen
            v-for="(f, i) in site.visual?.typography.fonts ?? []"
            :key="f.family + f.role"
            v-reveal="i * 80"
            :family="f.family"
            :role="f.role"
            :font-family="fontStackFor(f)"
            :weights="weightsFor(f)"
            :missing="!cssFamilyFor(f.family)"
            :pages="f.pages"
          />
        </div>

        <div v-if="site.visual?.typography.scale.length" class="mt-28">
          <div v-reveal class="s-lbl mb-6">Type scale</div>
          <div v-for="(s, i) in site.visual.typography.scale" :key="s.name" v-reveal="i * 40" class="grid items-baseline gap-4 border-t py-5 md:grid-cols-[10rem_1fr_14rem]" style="border-color: var(--rule)">
            <span class="font-mono text-xs" style="color: var(--mute)">{{ s.name }}</span>
            <span class="truncate" :style="{ fontSize: s.size ?? undefined, lineHeight: s.lineHeight ?? undefined, fontWeight: s.weight ?? undefined }">{{ s.usage || s.name }}</span>
            <span class="font-mono text-xs md:text-right" style="color: var(--mute)">{{ [s.size, s.lineHeight, s.weight].filter(Boolean).join(" / ") }}</span>
          </div>
        </div>
      </section>

      <!-- ================= Voice + Facts (light) ================= -->
      <section id="voice" data-theme="light" data-nav="voice" class="mx-auto max-w-[1440px] px-6 py-24 md:px-10 md:py-36">
        <div class="grid gap-12 md:grid-cols-[1fr_2fr]">
          <div class="md:sticky md:top-28 md:self-start">
            <div v-reveal class="s-lbl">{{ num("voice") }} — Voice</div>
            <SiteRevealText as="h2" text="How we sound" class="mt-4 block text-[clamp(2.75rem,6vw,5.5rem)] font-medium leading-[0.92] tracking-[-0.045em]" />
            <NuxtLink v-reveal="80" :to="`/site/${slug}/check`" class="s-link mt-8 inline-block text-lg">Check a draft ↗</NuxtLink>
          </div>
          <div class="min-w-0">
            <article v-reveal="120" class="prose-site" v-html="site.html.voice ?? ''" />
            <div v-if="site.copyRules.bannedWords.length || site.copyRules.ctas.length || site.copyRules.approvedLines.length" v-reveal="160" class="prose-site mt-16">
              <template v-if="site.copyRules.approvedLines.length">
                <h2>Lines we use</h2>
                <ul><li v-for="l in site.copyRules.approvedLines" :key="l">{{ plainHeadline(l) }}</li></ul>
              </template>
              <template v-if="site.copyRules.ctas.length">
                <h2>Calls to action</h2>
                <table>
                  <thead><tr><th>Write</th><th>Where</th></tr></thead>
                  <tbody><tr v-for="c in site.copyRules.ctas" :key="c.text"><td><strong>{{ c.text }}</strong></td><td>{{ c.use || "—" }}</td></tr></tbody>
                </table>
              </template>
              <template v-if="site.copyRules.bannedWords.length">
                <h2>Words we avoid</h2>
                <table>
                  <thead><tr><th>Avoid</th><th>Instead</th></tr></thead>
                  <tbody><tr v-for="b in site.copyRules.bannedWords" :key="b.phrase"><td><s>{{ b.phrase }}</s></td><td>{{ b.instead || "—" }}</td></tr></tbody>
                </table>
              </template>
            </div>
          </div>
        </div>
      </section>

      <section id="facts" data-theme="light" data-nav="facts" class="mx-auto max-w-[1440px] px-6 py-24 md:px-10 md:py-36">
        <div class="grid gap-12 border-t pt-24 md:grid-cols-[1fr_2fr]" style="border-color: var(--rule)">
          <div class="md:sticky md:top-28 md:self-start">
            <div v-reveal class="s-lbl">{{ num("facts") }} — Facts</div>
            <SiteRevealText as="h2" text="What we can say" class="mt-4 block text-[clamp(2.75rem,6vw,5.5rem)] font-medium leading-[0.92] tracking-[-0.045em]" />
          </div>
          <article v-reveal="120" class="prose-site" v-html="site.html.facts ?? ''" />
        </div>
      </section>

      <!-- ================= For AI (dark) ================= -->
      <section id="for-ai" data-theme="dark" data-nav="for-ai" class="relative overflow-hidden">
        <div class="mx-auto grid max-w-[1440px] items-center gap-6 px-6 pb-16 pt-24 md:px-10 md:pt-36 lg:grid-cols-[1.1fr_1fr]">
          <div>
            <div v-reveal class="s-lbl">{{ num("for-ai") }} — For AI</div>
            <h2 class="mt-4 text-[clamp(3rem,7vw,7rem)] font-medium leading-[0.9] tracking-[-0.045em]">
              <SiteRevealText text="Teach your AI" class="block" />
              <SiteRevealText :text="`the ${site.name} brand.`" :delay="150" class="block" :style="{ color: 'var(--mute)', fontFamily: brandSerif, fontStyle: 'italic', fontWeight: 400, letterSpacing: '-0.02em' }" />
            </h2>
            <p v-reveal="250" class="mt-8 max-w-lg text-lg leading-relaxed" style="color: var(--mute)">
              Two skills hold the colors, fonts, logo rules, tone of voice and facts. One makes new work, the other reviews drafts. Add them once, and every draft starts on-brand.
            </p>
            <div v-reveal="320" class="mt-10 flex flex-wrap items-center gap-6">
              <a :href="`/kit-skill/${slug}/make.zip`" class="group inline-flex items-center gap-3 rounded-full py-3.5 pl-6 pr-3.5 text-[15px] font-medium transition-transform duration-300 hover:scale-[1.03]" style="background: var(--fg); color: var(--bg)">
                Make skill
                <span class="flex size-7 items-center justify-center rounded-full transition-transform duration-300 group-hover:translate-y-0.5" style="background: var(--bg); color: var(--fg)" aria-hidden="true">↓</span>
              </a>
              <a :href="`/kit-skill/${slug}/review.zip`" class="group inline-flex items-center gap-3 rounded-full py-3.5 pl-6 pr-3.5 text-[15px] font-medium transition-transform duration-300 hover:scale-[1.03]" style="box-shadow: inset 0 0 0 1px var(--fg)">
                Review skill
                <span class="flex size-7 items-center justify-center rounded-full transition-transform duration-300 group-hover:translate-y-0.5" style="background: var(--fg); color: var(--bg)" aria-hidden="true">↓</span>
              </a>
            </div>
          </div>
          <div v-reveal="200" class="mx-auto w-full max-w-[560px]">
            <SiteAiCoin :mark="coinMark" :glow="glow" :name="site.name" />
          </div>
        </div>

        <!-- Bento -->
        <div class="mx-auto grid max-w-[1440px] gap-4 px-6 pb-24 md:grid-cols-3 md:px-10 md:pb-36">
          <div v-reveal class="flex min-h-80 flex-col rounded-[28px] p-8 md:col-span-2" :style="card">
            <div class="s-lbl">How it works</div>
            <p class="mt-4 max-w-md text-2xl leading-snug tracking-tight">Each skill switches on by itself: make when you ask for something new for {{ site.name }}, review when you ask whether a draft is on-brand.</p>
            <div class="mt-auto flex flex-col gap-2 pt-10">
              <div v-for="k in site.skills" :key="k.kind" class="flex items-center gap-4 rounded-2xl px-5 py-4" style="background: var(--card-2)">
                <span class="flex size-9 shrink-0 items-center justify-center rounded-lg font-mono text-xs" :style="{ background: lead?.hex ?? 'var(--fg)', color: onColor(lead?.hex ?? '#121212') }">{{ site.name.slice(0, 1) }}</span>
                <div class="min-w-0">
                  <div class="truncate font-mono text-sm">{{ k.name }}</div>
                  <div class="truncate text-xs" style="color: var(--mute)">{{ SKILL_BLURB[k.kind] }} for {{ site.name }}</div>
                </div>
                <span class="ml-auto flex h-6 w-11 shrink-0 items-center rounded-full p-0.5" :style="{ background: glow }" role="img" aria-label="On">
                  <span class="ml-auto size-5 rounded-full bg-white shadow" />
                </span>
              </div>
            </div>
          </div>
          <div v-for="(s, i) in AI_STEPS" :key="s.k" v-reveal="((i + 1) % 3) * 80" class="flex min-h-64 flex-col rounded-[28px] p-8" :style="card">
            <span class="font-mono text-xs" style="color: var(--mute)">{{ String(i + 1).padStart(2, "0") }}</span>
            <div class="mt-auto pt-10 text-2xl font-medium tracking-tight">{{ s.k }}</div>
            <p class="mt-3 leading-relaxed" style="color: var(--mute)">{{ s.t }}</p>
          </div>
          <div v-reveal="80" class="relative overflow-hidden rounded-[28px] md:col-span-3" :style="card">
            <div class="flex items-center gap-3 border-b px-8 py-4" style="border-color: var(--rule)">
              <div class="flex gap-1" role="tablist">
                <button v-for="k in site.skills" :key="k.kind" role="tab" :aria-selected="skillTab === k.kind" class="rounded-full px-3 py-1 font-mono text-[11px] uppercase tracking-[0.1em] transition-colors"
                  :style="skillTab === k.kind ? 'background: var(--fg); color: var(--bg)' : 'color: var(--mute)'" @click="skillTab = k.kind">{{ k.kind }}</button>
              </div>
              <span class="s-lbl hidden truncate sm:inline">{{ shownSkill?.name }}/SKILL.md</span>
              <button class="s-link ml-auto text-sm" @click="copy(shownSkill?.text ?? '', 'Skill copied as text')">Copy</button>
            </div>
            <pre data-lenis-prevent class="max-h-80 overflow-auto whitespace-pre-wrap px-8 py-6 font-mono text-[13px] leading-relaxed" style="color: color-mix(in oklab, var(--fg) 78%, var(--bg))">{{ shownSkill?.text }}</pre>
          </div>
        </div>
      </section>

      <!-- ================= Templates (light) ================= -->
      <section id="templates" data-theme="light" data-nav="templates" class="mx-auto max-w-[1440px] px-6 py-24 md:px-10 md:py-36">
        <div v-reveal class="s-lbl">{{ num("templates") }} — Templates</div>
        <SiteRevealText as="h2" text="Make something" class="mt-4 block text-[clamp(3rem,8vw,8rem)] font-medium leading-[0.9] tracking-[-0.045em]" />
        <NuxtLink v-reveal="100" :to="`/site/${slug}/tiles`" class="group relative mt-14 block overflow-hidden rounded-[32px] p-8 md:p-14" :style="{ background: lead?.hex ?? '#121212', color: onColor(lead?.hex ?? '#121212') }">
          <div class="font-mono text-xs uppercase tracking-[0.1em] opacity-70">Tool</div>
          <div class="mt-24 flex items-end justify-between gap-6">
            <div>
              <div class="text-[clamp(2.5rem,6vw,5.5rem)] font-medium leading-[0.95] tracking-[-0.04em]">Social tiles</div>
              <p class="mt-4 max-w-md text-lg opacity-80">Make on-brand posts in the browser. Colors, type and the logo stay inside the kit.</p>
            </div>
            <span class="flex size-16 shrink-0 items-center justify-center rounded-full border text-3xl transition-transform duration-500 group-hover:rotate-45" style="border-color: currentColor" aria-hidden="true">↗</span>
          </div>
        </NuxtLink>
        <NuxtLink v-reveal="100" :to="`/site/${slug}/check`" class="group mt-4 flex items-center justify-between gap-6 rounded-[32px] p-8 md:px-14" style="background: var(--card)">
          <div>
            <div class="text-[clamp(1.75rem,3.5vw,3rem)] font-medium leading-[0.95] tracking-[-0.04em]">Copy check</div>
            <p class="mt-3 max-w-md" style="color: var(--mute)">Paste a draft and get a fix list: words to avoid, names, prices, claims and contact details.</p>
          </div>
          <span class="flex size-12 shrink-0 items-center justify-center rounded-full border text-2xl transition-transform duration-500 group-hover:rotate-45" style="border-color: currentColor" aria-hidden="true">↗</span>
        </NuxtLink>
        <div class="mt-16">
          <div v-reveal class="s-lbl mb-4">Files</div>
          <p v-if="!site.templates.length" style="color: var(--mute)">No template files in this kit yet.</p>
          <a v-for="t in site.templates" :key="t" :href="fileUrl(t, true)" class="flex items-center gap-6 border-t py-5 last:border-b" style="border-color: var(--rule)">
            <span class="s-lbl w-40">{{ t.split("/")[1] }}</span>
            <span class="text-xl tracking-tight">{{ fileName(t) }}</span>
            <span class="ml-auto text-sm" style="color: var(--mute)">Download ↓</span>
          </a>
        </div>
      </section>

      <!-- ================= Downloads (light) ================= -->
      <section id="downloads" data-theme="light" data-nav="downloads" class="mx-auto max-w-[1440px] px-6 pb-24 md:px-10 md:pb-36">
        <div class="grid gap-6 border-t pt-24 md:grid-cols-[1fr_auto] md:items-end" style="border-color: var(--fg)">
          <div>
            <div v-reveal class="s-lbl">{{ num("downloads") }} — Downloads</div>
            <SiteRevealText as="h2" text="Every file" class="mt-4 block text-[clamp(3rem,8vw,8rem)] font-medium leading-[0.9] tracking-[-0.045em]" />
          </div>
          <div v-reveal class="flex flex-col items-start gap-2 md:items-end">
            <a :href="`/kit-skill/${slug}/make.zip`" class="s-link text-lg">Make skill (.zip) ↓</a>
            <a :href="`/kit-skill/${slug}/review.zip`" class="s-link text-lg">Review skill (.zip) ↓</a>
          </div>
        </div>
        <div class="mt-14">
          <a v-for="d in site.downloads" :key="d" :href="fileUrl(d, true)" class="-mx-6 flex items-center gap-6 border-t px-6 py-4 transition-colors last:border-b hover:bg-[var(--fg)] hover:text-[var(--bg)] md:-mx-10 md:px-10" style="border-color: var(--rule)">
            <span class="w-28 shrink-0 font-mono text-[11px] uppercase tracking-[0.1em] opacity-60">{{ d.split("/")[1] }}</span>
            <span class="min-w-0 truncate text-lg tracking-tight">{{ fileName(d) }}</span>
            <span class="ml-auto shrink-0 font-mono text-xs uppercase opacity-60">.{{ extOf(d) }} ↓</span>
          </a>
        </div>

        <div class="mt-24 grid gap-4 md:grid-cols-2">
          <details
            v-for="item in [
              { k: 'Open items', h: site.html.conflicts, note: 'Values still waiting for the designer.' },
              { k: 'Changelog', h: site.html.changelog, note: 'What changed, and when.' },
            ]"
            :key="item.k"
            class="group rounded-[28px] p-8"
            style="background: var(--card)"
          >
            <summary class="flex cursor-pointer list-none items-center gap-4">
              <span class="text-2xl font-medium tracking-tight">{{ item.k }}</span>
              <span class="hidden text-sm sm:inline" style="color: var(--mute)">{{ item.note }}</span>
              <span class="ml-auto text-2xl transition-transform duration-300 group-open:rotate-45" aria-hidden="true">+</span>
            </summary>
            <article class="prose-site mt-8" v-html="item.h ?? '<p>Nothing here yet.</p>'" />
          </details>
        </div>
      </section>
    </main>

    <!-- ================= Footer (dark) ================= -->
    <footer data-theme="dark" data-nav="downloads" class="overflow-hidden">
      <div class="mx-auto max-w-[1440px] px-6 pt-24 md:px-10">
        <div class="grid gap-10 md:grid-cols-4">
          <div class="md:col-span-2">
            <div class="s-lbl">Brand guidelines</div>
            <p class="mt-3 max-w-sm text-2xl leading-snug tracking-tight">Questions about the brand, or something missing? Ask your COdesign team.</p>
          </div>
          <div class="flex flex-col gap-1.5 text-sm">
            <a v-for="p in SECTIONS.slice(1, 5)" :key="p.id" :href="to(p.id)" class="s-link w-fit" style="color: var(--mute)" @click.prevent="go(p.id)">{{ p.label }}</a>
          </div>
          <div class="flex flex-col gap-1.5 text-sm">
            <a v-for="p in SECTIONS.slice(5)" :key="p.id" :href="to(p.id)" class="s-link w-fit" style="color: var(--mute)" @click.prevent="go(p.id)">{{ p.label }}</a>
          </div>
        </div>
        <SiteRevealText :text="site.name" class="mt-24 block select-none whitespace-nowrap pb-[0.12em] text-[clamp(4rem,14vw,14rem)] font-medium leading-[0.85] tracking-[-0.05em]" />
        <div class="flex justify-between gap-4 border-t py-5 font-mono text-[11px] uppercase tracking-[0.1em]" style="border-color: var(--rule); color: var(--mute)">
          <span>Updated {{ updated }}</span>
          <button class="uppercase" @click="go('home')">Back to top ↑</button>
          <span class="hidden sm:inline">Made with COdesign</span>
        </div>
      </div>
    </footer>

    <Transition name="page-fade">
      <div v-if="toast" class="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full px-5 py-2.5 font-mono text-xs shadow-xl" style="background: var(--fg); color: var(--bg)">{{ toast }}</div>
    </Transition>
  </div>
</template>
