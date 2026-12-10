<script setup lang="ts">
export type TileLayout = "statement" | "display" | "quote" | "case" | "hero" | "signoff";
export type TileFormat = "square" | "portrait" | "link" | "story";
export type ImageFocus = "center" | "top" | "bottom" | "left" | "right";

export interface TileColors {
  /** The main background color; also used for scrims over images. */
  bg: string;
  text: string;
  accent: string;
}

export interface TileSpec {
  layout: TileLayout;
  format: TileFormat;
  colors: TileColors;
  /** Any CSS background: a color, a gradient, or a shader image. */
  background: string;
  headline: string;
  supporting: string;
  name: string;
  role: string;
  kicker: string;
  page: string;
  of: string;
  image: string | null;
  focus: ImageFocus;
}

const props = defineProps<{
  spec: TileSpec;
  width: number;
  height: number;
  sans: string;
  serif: string | null;
  /** The logo image to place (original colors or a one-color version) and its width / height. */
  logo: { src: string; aspect: number } | null;
}>();

const W = computed(() => props.width);
const H = computed(() => props.height);
/** 1% of the tile width. All sizes are in these units so every format scales the same way. */
const u = computed(() => W.value / 100);
const pad = computed(() => 5.5 * u.value);
const wide = computed(() => W.value / H.value > 1.5);
/** Stacked logos (symbol over wordmark) get more height so the wordmark stays readable. */
const logoH = computed(() => ((props.logo && props.logo.aspect < 1.8 ? 10 : 6.5) * (wide.value ? 1.1 : 1)) * u.value);
const c = computed(() => props.spec.colors);

const sansStack = computed(() => `"${props.sans}", "Helvetica Neue", Arial, sans-serif`);
const serifStack = computed(() => (props.serif ? `"${props.serif}", Georgia, serif` : sansStack.value));

const headline = computed(() => parseHeadline(props.spec.headline));
const empty = computed(() => !plainHeadline(props.spec.headline).trim());
const pageLabel = computed(() => {
  const p = props.spec.page.trim();
  const o = props.spec.of.trim();
  return p ? `${p.padStart(2, "0")}${o ? ` / ${o.padStart(2, "0")}` : ""}` : "";
});
const objectPosition = computed(() => props.spec.focus);

/** Logo size: fit the height, capped by a max width. Never stretched. */
function logoBox(height: number, maxWidth: number) {
  const a = props.logo!.aspect;
  let h = height;
  let w = h * a;
  if (w > maxWidth) {
    w = maxWidth;
    h = w / a;
  }
  return { width: `${w}px`, height: `${h}px` };
}

const kickerStyle = computed(() => ({
  fontFamily: sansStack.value,
  fontSize: `${(wide.value ? 1.5 : 1.8) * u.value}px`,
  letterSpacing: "0.14em",
  textTransform: "uppercase" as const,
  color: c.value.accent,
  fontWeight: 500,
}));

// ---- Fit the headline to its box: shrink the font until nothing overflows. ----
const root = ref<HTMLElement | null>(null);
const LIMITS: Record<TileLayout, [number, number]> = {
  statement: [9.5, 3.5],
  display: [24, 5],
  quote: [7.5, 3],
  case: [7, 3],
  hero: [7, 3],
  signoff: [11, 4],
};

function fit() {
  const box = root.value?.querySelector<HTMLElement>("[data-fit]");
  const text = box?.querySelector<HTMLElement>("[data-fit-text]");
  if (!box || !text) return;
  const [max, min] = LIMITS[props.spec.layout].map((x) => x * u.value) as [number, number];
  let size = max;
  text.style.fontSize = `${size}px`;
  // Compare the text block's own box, not scrollHeight: italic glyphs can poke a few pixels out of it.
  while (size > min && (text.offsetHeight > box.clientHeight || text.scrollWidth > box.clientWidth + 1)) {
    size *= 0.95;
    text.style.fontSize = `${size}px`;
  }
}

watch(() => [props.spec, props.width, props.height, props.sans, props.serif, props.logo], () => nextTick(fit), { deep: true, flush: "post" });
onMounted(async () => {
  fit();
  await document.fonts.ready;
  fit();
});
defineExpose({ el: root, fit });
</script>

<template>
  <div
    ref="root"
    class="relative overflow-hidden"
    :style="{ width: `${W}px`, height: `${H}px`, background: spec.background, color: c.text, fontFamily: sansStack }"
  >
    <!-- Hero: a full-bleed image (or the background), kicker on top, the logo large along the bottom. -->
    <template v-if="spec.layout === 'hero'">
      <template v-if="spec.image">
        <img :src="spec.image" alt="" class="absolute inset-0 size-full object-cover" :style="{ objectPosition }" />
        <div class="absolute inset-0" :style="{ background: `linear-gradient(to bottom, ${c.bg}cc 0%, transparent 20%, transparent 50%, ${c.bg} 96%)` }" />
      </template>
      <div class="absolute" :style="{ left: `${pad}px`, top: `${pad}px`, right: `${pad + 10 * u}px`, ...kickerStyle, color: c.text }">{{ spec.kicker }}</div>
      <div v-if="spec.supporting" class="absolute" :style="{ left: `${pad}px`, top: `${pad + 4 * u}px`, fontSize: `${2.3 * u}px`, lineHeight: 1.35, maxWidth: '70%' }">{{ spec.supporting }}</div>
      <img v-if="logo" :src="logo.src" alt="" class="absolute" :style="{ left: `${pad}px`, bottom: `${pad}px`, ...logoBox(H * (wide ? 0.42 : 0.34), W - 2 * pad) }" />
    </template>

    <!-- Sign-off: a closing line on top, a label, the logo large along the bottom. -->
    <template v-else-if="spec.layout === 'signoff'">
      <div data-fit class="absolute overflow-hidden" :style="{ left: `${pad}px`, right: `${pad + (pageLabel ? 10 * u : 0)}px`, top: `${pad}px`, bottom: `${H * (wide ? 0.5 : 0.42)}px` }">
        <div data-fit-text :style="{ fontFamily: serifStack, fontStyle: 'italic', fontWeight: 400, lineHeight: 1.08, letterSpacing: '-0.01em', opacity: empty ? 0.35 : 1 }">
          <template v-if="empty">Write a closing line</template>
          <template v-else>{{ plainHeadline(spec.headline) }}</template>
        </div>
      </div>
      <div class="absolute" :style="{ left: `${pad}px`, right: `${pad}px`, bottom: `${pad}px` }">
        <div v-if="spec.kicker" :style="{ ...kickerStyle, marginBottom: `${2 * u}px` }">{{ spec.kicker }}</div>
        <img v-if="logo" :src="logo.src" alt="" :style="logoBox(H * (wide ? 0.34 : 0.3), W - 2 * pad)" />
      </div>
    </template>

    <template v-else>
      <!-- Header: logo top left, kicker beside it. Fixed for every layout. -->
      <div class="absolute flex items-center" :style="{ left: `${pad}px`, top: `${pad}px`, right: `${pad}px`, height: `${logoH}px`, gap: `${2.5 * u}px` }">
        <img v-if="logo" :src="logo.src" alt="" :style="logoBox(logoH, W * 0.32)" />
        <div :style="kickerStyle">{{ spec.kicker }}</div>
      </div>

      <!-- Statement -->
      <template v-if="spec.layout === 'statement'">
        <div class="absolute" :style="{ left: `${pad}px`, top: `${pad + logoH + 3 * u}px`, bottom: `${pad}px`, width: `${0.25 * u}px`, background: c.accent, opacity: 0.7 }" />
        <div class="absolute flex flex-col justify-end" :style="{ left: `${pad + 3.5 * u}px`, right: `${pad + (pageLabel ? 10 * u : 0)}px`, top: `${pad + logoH + 4 * u}px`, bottom: `${pad}px` }">
          <div data-fit class="flex min-h-0 flex-1 flex-col justify-end overflow-hidden">
            <div data-fit-text :style="{ fontWeight: 400, lineHeight: 1.04, letterSpacing: '-0.025em', opacity: empty ? 0.35 : 1 }">
              <template v-if="empty">Write a headline</template>
              <span v-for="(p, i) in headline.parts" v-else :key="i" :style="p.italic ? { fontFamily: serifStack, fontStyle: 'italic', letterSpacing: '-0.01em' } : {}">{{ p.text }}</span>
            </div>
          </div>
          <p v-if="spec.supporting" :style="{ fontSize: `${2.3 * u}px`, marginTop: `${2.5 * u}px`, opacity: 0.8, maxWidth: '85%', lineHeight: 1.35 }">{{ spec.supporting }}</p>
        </div>
      </template>

      <!-- Display: one big bold headline between two rules. -->
      <template v-else-if="spec.layout === 'display'">
        <div class="absolute" :style="{ left: `${pad}px`, right: `${pad}px`, top: `${pad + logoH + 2.5 * u}px`, height: '1px', background: c.accent, opacity: 0.6 }" />
        <div data-fit class="absolute flex flex-col justify-center overflow-hidden" :style="{ left: `${pad}px`, right: `${pad}px`, top: `${pad + logoH + 4.5 * u}px`, bottom: `${pad + (spec.supporting ? 7 : 4.5) * u}px` }">
          <div data-fit-text :style="{ fontWeight: 700, lineHeight: 0.95, letterSpacing: '-0.035em', opacity: empty ? 0.35 : 1 }">
            <template v-if="empty">Write a headline</template>
            <span v-for="(p, i) in headline.parts" v-else :key="i" :style="p.italic ? { fontFamily: serifStack, fontStyle: 'italic', fontWeight: 400, letterSpacing: '-0.02em' } : {}">{{ p.text }}</span>
          </div>
        </div>
        <div class="absolute" :style="{ left: `${pad}px`, right: `${pad}px`, bottom: `${pad + (spec.supporting ? 5 : 2.5) * u}px`, height: '1px', background: c.accent, opacity: 0.6 }" />
        <p v-if="spec.supporting" class="absolute truncate" :style="{ left: `${pad}px`, right: `${pad}px`, bottom: `${pad}px`, fontSize: `${2 * u}px`, opacity: 0.8 }">{{ spec.supporting }}</p>
      </template>

      <!-- Quote -->
      <template v-else-if="spec.layout === 'quote'">
        <div class="absolute" :style="{ left: `${pad - 0.6 * u}px`, top: `${pad + logoH + 3 * u}px`, fontFamily: serifStack, fontSize: `${16 * u}px`, lineHeight: 0.8, color: c.accent }">“</div>
        <div data-fit class="absolute overflow-hidden" :style="{ left: `${pad}px`, right: `${pad}px`, top: `${pad + logoH + 15 * u}px`, bottom: `${pad + 10 * u}px` }">
          <div data-fit-text :style="{ fontFamily: serifStack, fontWeight: 400, lineHeight: 1.18, opacity: empty ? 0.35 : 1 }">
            <template v-if="empty">Write the quote</template>
            <span v-for="(p, i) in headline.parts" v-else :key="i" :style="p.italic ? { fontStyle: 'italic' } : {}">{{ p.text }}</span>
          </div>
        </div>
        <div class="absolute" :style="{ left: `${pad}px`, right: `${pad + (pageLabel ? 10 * u : 0)}px`, bottom: `${pad}px` }">
          <div :style="{ fontSize: `${2.6 * u}px`, fontWeight: 700, opacity: spec.name ? 1 : 0.35 }">{{ spec.name || "Name" }}</div>
          <div :style="{ fontSize: `${2.1 * u}px`, opacity: 0.75, marginTop: `${0.4 * u}px` }">{{ spec.role || "Title, Company" }}</div>
        </div>
      </template>

      <!-- Case study: an image with the headline under it (beside it on the wide link format). -->
      <template v-else-if="spec.layout === 'case'">
        <div
          class="absolute overflow-hidden"
          :style="wide
            ? { right: `${pad}px`, top: `${pad + logoH + 3 * u}px`, bottom: `${pad}px`, width: `${W * 0.42}px` }
            : { left: `${pad}px`, right: `${pad}px`, top: `${pad + logoH + 3 * u}px`, height: `${(H - pad * 2 - logoH - 3 * u) * 0.56}px` }"
        >
          <img v-if="spec.image" :src="spec.image" alt="" class="size-full object-cover" :style="{ objectPosition }" />
          <template v-else>
            <div class="absolute inset-0" :style="{ background: c.text, opacity: 0.08 }" />
            <div class="absolute inset-0 flex items-center justify-center" :style="{ ...kickerStyle, color: c.text, opacity: 0.6 }">Add an image</div>
          </template>
        </div>
        <div
          class="absolute flex flex-col justify-end"
          :style="wide
            ? { left: `${pad}px`, right: `${W * 0.42 + pad * 2}px`, top: `${pad + logoH + 3 * u}px`, bottom: `${pad}px` }
            : { left: `${pad}px`, right: `${pad + (pageLabel ? 10 * u : 0)}px`, top: `${pad + logoH + 3 * u + (H - pad * 2 - logoH - 3 * u) * 0.56 + 4 * u}px`, bottom: `${pad}px` }"
        >
          <div data-fit class="flex min-h-0 flex-1 flex-col overflow-hidden" :class="wide ? 'justify-start' : 'justify-end'">
            <div data-fit-text :style="{ fontWeight: 400, lineHeight: 1.06, letterSpacing: '-0.02em', opacity: empty ? 0.35 : 1 }">
              <template v-if="empty">Write a headline</template>
              <span v-for="(p, i) in headline.parts" v-else :key="i" :style="p.italic ? { fontFamily: serifStack, fontStyle: 'italic' } : {}">{{ p.text }}</span>
            </div>
          </div>
          <p v-if="spec.supporting" :style="{ fontSize: `${2.1 * u}px`, marginTop: `${1.8 * u}px`, opacity: 0.8, lineHeight: 1.35 }">{{ spec.supporting }}</p>
        </div>
      </template>
    </template>

    <div
      v-if="pageLabel"
      class="absolute"
      :style="{ right: `${pad}px`, ...(spec.layout === 'hero' || spec.layout === 'signoff' ? { top: `${pad}px` } : { bottom: `${pad}px` }), ...kickerStyle, color: c.text, opacity: 0.7 }"
    >
      {{ pageLabel }}
    </div>
  </div>
</template>
