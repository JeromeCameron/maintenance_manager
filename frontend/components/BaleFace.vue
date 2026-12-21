<script setup lang="ts">
/**
 * The face of a bale of crushed PET bottles, for the sign-in page. Drawn from a fixed seed so it is
 * the same on the server and in the browser, and on every visit. On load the loose bottles settle
 * into the bale once; nothing moves after that, and nothing moves at all with reduced motion.
 */
const props = withDefaults(defineProps<{ scale?: number; width?: number; height?: number }>(), { scale: 1.9, width: 900, height: 900 })

// A crushed bottle lying on its side: dented body, shoulder, neck and cap (cap drawn separately)
const BODY = "M2,4 L12,1 L19,5 L28,0 L38,4 L44,3 Q50,5 52,9 L56,9 L56,7 L62,7 L62,17 L56,17 L56,15 L52,15 Q50,19 44,21 L36,24 L27,19 L18,23 L9,20 L2,21 Q-1,12 2,4Z"
// Mostly clear PET, some green PET, the odd white bottle. Caps in greys and blue-grey, never a status colour.
const FILLS = ["#D5E5E3", "#D5E5E3", "#D5E5E3", "#CFE0DE", "#B9D3C6", "#E9EDEA"]
const CAPS = ["#7C93A8", "#7C93A8", "#E9EDEA", "#8FA3A0", "#8FA3A0", "#56646A"]

function rng(seed: number) {
  return () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646 }
}
const bottles = computed(() => {
  const r = rng(7)
  const step = 26 * props.scale
  const out: { t: string; fill: string; cap: string; w: number }[] = []
  for (let y = -10; y < props.height + 20; y += step * 0.62) {
    for (let x = -30 + (Math.round(y / step) % 2) * step * 0.8; x < props.width + 30; x += step * 1.55) {
      const rot = (r() - 0.5) * 70 + (r() < 0.5 ? 0 : 180)
      const s = props.scale * (0.85 + r() * 0.35)
      const sy = s * (0.7 + r() * 0.35)
      out.push({
        t: `translate(${(x + r() * 10).toFixed(1)},${(y + r() * 8).toFixed(1)}) rotate(${rot.toFixed(1)}) scale(${s.toFixed(3)},${sy.toFixed(3)})`,
        fill: FILLS[Math.floor(r() * FILLS.length)],
        cap: CAPS[Math.floor(r() * CAPS.length)],
        w: 1.2 / s,
      })
    }
  }
  return out
})
</script>

<template>
  <svg class="bale-face" :viewBox="`0 0 ${width} ${height}`" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
    <g class="bale-pack">
      <g v-for="(b, i) in bottles" :key="i" :transform="b.t">
        <path :d="BODY" :fill="b.fill" stroke="#8FA3A0" :stroke-width="b.w" />
        <path d="M14,6 L16,18 M30,4 L28,20" fill="none" stroke="#8FA3A0" :stroke-width="b.w * 0.7" opacity="0.6" />
        <rect x="56" y="7" width="6" height="10" rx="1" :fill="b.cap" />
      </g>
    </g>
  </svg>
</template>

<style scoped>
.bale-pack {
  transform-origin: 50% 100%;
  transform-box: fill-box;
  animation: bale-settle 1.1s cubic-bezier(0.2, 0.8, 0.2, 1) both;
}
@keyframes bale-settle {
  from { transform: scaleY(1.45) translateY(-30px); opacity: 0.4; }
  to { transform: none; opacity: 1; }
}
@media (prefers-reduced-motion: reduce) {
  .bale-pack { animation: none; }
}
</style>
