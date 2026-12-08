<template>
  <svg class="ph" viewBox="0 0 320 200" role="img" :aria-label="`Symbolbild Bahn ${number}`" preserveAspectRatio="xMidYMid slice">
    <defs>
      <linearGradient :id="`bg-${uid}`" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" :stop-color="tint.a" />
        <stop offset="1" :stop-color="tint.b" />
      </linearGradient>
    </defs>
    <rect width="320" height="200" :fill="`url(#bg-${uid})`" />
    <!-- soft turf stripes -->
    <g opacity="0.07" fill="#fff">
      <rect v-for="i in 8" :key="i" :x="(i - 1) * 44 - 10" y="-10" width="22" height="220" transform="rotate(14 160 100)" />
    </g>
    <!-- the lane (symbolic, NOT the real layout) -->
    <path :d="lane" fill="none" stroke="rgba(0,0,0,0.35)" stroke-width="40" stroke-linecap="round" stroke-linejoin="round" transform="translate(0 4)" />
    <path :d="lane" fill="none" stroke="#2c8a50" stroke-width="36" stroke-linecap="round" stroke-linejoin="round" />
    <path :d="lane" fill="none" stroke="#3aa862" stroke-width="30" stroke-linecap="round" stroke-linejoin="round" />
    <path :d="lane" fill="none" stroke="rgba(255,255,255,0.18)" stroke-width="2" stroke-dasharray="2 9" stroke-linecap="round" />
    <!-- start ball -->
    <circle :cx="start[0]" :cy="start[1]" r="7" fill="#fff" />
    <circle :cx="start[0] - 2" :cy="start[1] - 2" r="2" fill="#d9e2dc" />
    <!-- hole + flag -->
    <ellipse :cx="end[0]" :cy="end[1] + 2" rx="9" ry="5" fill="#04100a" />
    <line :x1="end[0]" :y1="end[1]" :x2="end[0]" :y2="end[1] - 30" stroke="#f2f7f3" stroke-width="2" stroke-linecap="round" />
    <path :d="`M${end[0]} ${end[1] - 30} l17 6 l-17 6 z`" fill="#e5322b" />
    <!-- number -->
    <text x="20" y="46" class="num" fill="rgba(255,255,255,0.9)">{{ number }}</text>
  </svg>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({ number: { type: Number, required: true } })
const uid = computed(() => `h${props.number}`)

// Eight abstract lane shapes ([start, path, end]); the hole number only picks one.
const LANES = [
  [[56, 156], 'M56 156 L264 156', [264, 156]],
  [[56, 160], 'M56 160 C130 160 120 70 190 70 S 250 70 268 64', [268, 64]],
  [[60, 150], 'M60 150 L60 70 L260 70', [260, 70]],
  [[52, 156], 'M52 156 C100 156 100 110 160 110 S 220 156 268 156', [268, 156]],
  [[60, 160], 'M60 160 L130 160 L130 90 L200 90 L200 150 L268 150', [268, 150]],
  [[62, 66], 'M62 66 L250 66 L250 140 L110 140', [110, 140]],
  [[58, 158], 'M58 158 C58 90 120 90 160 110 S 262 130 266 70', [266, 70]],
  [[56, 150], 'M56 150 Q 160 40 264 150', [264, 150]],
]
const shape = computed(() => LANES[(props.number - 1) % LANES.length])
const start = computed(() => shape.value[0])
const lane = computed(() => shape.value[1])
const end = computed(() => shape.value[2])
const tint = computed(() => {
  const k = (props.number * 37) % 40
  return { a: `hsl(${140 + k * 0.6} 55% 16%)`, b: `hsl(${150 + k * 0.4} 60% 9%)` }
})
</script>

<style scoped>
.ph { display: block; width: 100%; height: 100%; }
.num { font-family: var(--font-display); font-weight: 700; font-size: 40px; }
</style>
