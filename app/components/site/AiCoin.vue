<script setup lang="ts">
/**
 * A brushed-metal coin with the brand mark struck into it, floating in a field of glowing particles.
 * The coin tilts toward the pointer. Particles are a 2D canvas; motion stops for reduced-motion users.
 */
const props = defineProps<{ mark: string | null; glow: string; name: string }>();

const wrap = ref<HTMLElement | null>(null);
const canvas = ref<HTMLCanvasElement | null>(null);
const tilt = reactive({ x: 0, y: 0 });

function onMove(e: PointerEvent) {
  const r = wrap.value!.getBoundingClientRect();
  tilt.y = ((e.clientX - r.left) / r.width - 0.5) * 28;
  tilt.x = -((e.clientY - r.top) / r.height - 0.5) * 22;
}
function onLeave() {
  tilt.x = 0;
  tilt.y = 0;
}

let raf = 0;
let ro: ResizeObserver | null = null;
onMounted(() => {
  const c = canvas.value!;
  const ctx = c.getContext("2d")!;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const [r, g, b] = hexToRgb(props.glow) ?? [138, 140, 255];
  let w = 0;
  let h = 0;
  const resize = () => {
    const dpr = Math.min(devicePixelRatio, 2);
    w = c.clientWidth;
    h = c.clientHeight;
    c.width = w * dpr;
    c.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  ro = new ResizeObserver(resize);
  ro.observe(c);

  // Particles orbit the coin on tilted ellipses, with a few drifting dust motes.
  const parts = Array.from({ length: 140 }, (_, i) => ({
    a: Math.random() * Math.PI * 2,
    rad: 0.26 + Math.random() * 0.42,
    speed: (0.0006 + Math.random() * 0.0018) * (i % 2 ? 1 : -1),
    size: Math.random() < 0.85 ? 0.6 + Math.random() * 1.2 : 1.6 + Math.random() * 1.8,
    tw: Math.random() * Math.PI * 2,
    flat: 0.32 + Math.random() * 0.5,
  }));

  const draw = (t: number) => {
    ctx.clearRect(0, 0, w, h);
    const cx = w / 2;
    const cy = h / 2;
    const s = Math.min(w, h);
    for (const p of parts) {
      const a = p.a + t * p.speed;
      const x = cx + Math.cos(a) * p.rad * s;
      const y = cy + Math.sin(a) * p.rad * s * p.flat;
      // Behind the coin when on the far side of the orbit.
      const front = Math.sin(a) > 0;
      const alpha = (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 0.002 + p.tw))) * (front ? 1 : 0.35);
      const grd = ctx.createRadialGradient(x, y, 0, x, y, p.size * 4);
      grd.addColorStop(0, `rgba(255,255,255,${alpha})`);
      grd.addColorStop(0.25, `rgba(${r},${g},${b},${alpha * 0.8})`);
      grd.addColorStop(1, `rgba(${r},${g},${b},0)`);
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.arc(x, y, p.size * 4, 0, Math.PI * 2);
      ctx.fill();
    }
    if (!still) raf = requestAnimationFrame(draw);
  };
  raf = requestAnimationFrame(draw);
});
onBeforeUnmount(() => {
  cancelAnimationFrame(raf);
  ro?.disconnect();
});
</script>

<template>
  <div ref="wrap" class="relative aspect-square w-full select-none [perspective:1200px]" @pointermove="onMove" @pointerleave="onLeave">
    <!-- Glow -->
    <div class="absolute inset-0" :style="{ background: `radial-gradient(circle at 50% 50%, ${glow}55 0%, ${glow}1f 30%, transparent 62%)` }" />
    <canvas ref="canvas" class="absolute inset-0 size-full" aria-hidden="true" />

    <!-- Coin -->
    <div class="coin-float absolute inset-[24%]">
      <div class="size-full transition-transform duration-500 ease-out [transform-style:preserve-3d]" :style="{ transform: `rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)` }">
        <!-- Edge: a few stacked rims give the coin thickness -->
        <div v-for="i in 6" :key="i" class="absolute inset-0 rounded-full" :style="{ transform: `translateZ(${-i * 2}px)`, background: 'linear-gradient(135deg,#8d8f94,#4a4c51 60%,#2b2c30)' }" />
        <!-- Face -->
        <div
          class="absolute inset-0 overflow-hidden rounded-full"
          style="
            background:
              radial-gradient(120% 90% at 30% 20%, rgba(255,255,255,.95), rgba(255,255,255,0) 45%),
              repeating-radial-gradient(circle at 50% 50%, rgba(255,255,255,.06) 0 1px, rgba(0,0,0,.05) 1px 3px),
              conic-gradient(from 210deg, #d9dade, #a7a9ae, #f4f4f6, #9a9ca1, #e7e8eb, #b5b7bb, #d9dade);
            box-shadow: inset 0 0 0 2px rgba(255,255,255,.55), inset 0 -10px 30px rgba(0,0,0,.25), inset 0 8px 20px rgba(255,255,255,.4), 0 30px 60px -20px rgba(0,0,0,.6);
          "
        >
          <!-- Inner ring -->
          <div class="absolute inset-[7%] rounded-full" style="box-shadow: inset 0 1px 1px rgba(0,0,0,.25), 0 1px 0 rgba(255,255,255,.7)" />
          <!-- Struck mark: dark fill with a light lower edge reads as pressed into the metal -->
          <div class="absolute inset-[24%] flex items-center justify-center">
            <img v-if="mark" :src="mark" :alt="`${name} mark`" class="max-h-full max-w-full opacity-80 [filter:drop-shadow(0_1px_0_rgba(255,255,255,.8))_drop-shadow(0_-1px_0_rgba(0,0,0,.35))]" />
            <span v-else class="text-4xl font-semibold text-[#3a3b3f]">{{ name.slice(0, 2) }}</span>
          </div>
          <!-- Sheen that sweeps across -->
          <div class="coin-sheen absolute inset-0" />
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.coin-float { animation: float 6s ease-in-out infinite; }
@keyframes float { 50% { transform: translateY(-10px); } }
.coin-sheen {
  background: linear-gradient(105deg, transparent 35%, rgba(255,255,255,.55) 48%, transparent 60%);
  background-size: 250% 100%;
  animation: sheen 5s ease-in-out infinite;
  mix-blend-mode: overlay;
}
@keyframes sheen { 0% { background-position: 130% 0; } 60%, 100% { background-position: -60% 0; } }
@media (prefers-reduced-motion: reduce) {
  .coin-float, .coin-sheen { animation: none; }
}
</style>
