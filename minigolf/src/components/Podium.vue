<template>
  <div class="podium-wrap" :class="{ 'is-static': reduced }">
    <div class="podium" :class="`podium-n${slots.length}`">
      <div
        v-for="slot in slots"
        :key="slot.place"
        class="slot"
        :class="[`slot-${slot.place}`, { risen: risen[slot.place] }]"
      >
        <!-- Player above the block -->
        <div class="who" :class="{ show: risen[slot.place] }">
          <div v-if="slot.place === 1" class="crown" :class="{ bounce: crownOn }" aria-hidden="true">
            <svg viewBox="0 0 64 48" width="44" height="34">
              <path
                d="M6 40 L2 12 L18 26 L32 4 L46 26 L62 12 L58 40 Z"
                fill="#f5c518"
                stroke="#b8860b"
                stroke-width="2.5"
                stroke-linejoin="round"
              />
              <rect x="6" y="38" width="52" height="7" rx="3" fill="#e0a800" stroke="#b8860b" stroke-width="2" />
              <circle cx="32" cy="24" r="3.2" fill="#d7261e" />
              <circle cx="16" cy="30" r="2.6" fill="#2f8f4e" />
              <circle cx="48" cy="30" r="2.6" fill="#2f8f4e" />
            </svg>
          </div>
          <p class="name" :title="slot.entry.name">{{ slot.entry.name }}</p>
          <p class="score">
            <span class="score-num">{{ displayed[slot.entry.id] ?? 0 }}</span>
            <span class="score-unit">{{ slot.entry.result === 1 ? 'Schlag' : 'Schläge' }}</span>
          </p>
        </div>

        <!-- The block -->
        <div class="block" :class="`block-${slot.place}`">
          <span class="place">{{ slot.entry.rank }}</span>
        </div>
      </div>
    </div>

    <div class="ground"></div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import confetti from 'canvas-confetti'

const props = defineProps({
  /** Sorted ranking: [{ id, name, result, rank }] ascending (best first). */
  ranking: { type: Array, required: true },
  /** Increment to replay the animation. */
  replayKey: { type: Number, default: 0 },
})
const emit = defineEmits(['finished'])

const reduced =
  typeof window !== 'undefined' &&
  window.matchMedia &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

// Podium slots in visual order: 2nd (left), 1st (middle), 3rd (right).
const top = computed(() => props.ranking.slice(0, 3))
const slots = computed(() => {
  const order = [2, 1, 3]
  return order
    .map((place) => ({ place, entry: top.value[place - 1] }))
    .filter((s) => s.entry)
})

// Which podium blocks have risen (keyed by place 1..3). Rise order: 3rd, 2nd, 1st.
const risen = reactive({ 1: false, 2: false, 3: false })
const crownOn = ref(false)
const displayed = reactive({})

let timers = []
let rafs = []

function clearAll() {
  timers.forEach(clearTimeout)
  rafs.forEach(cancelAnimationFrame)
  timers = []
  rafs = []
  confetti.reset()
}

function later(fn, ms) {
  timers.push(setTimeout(fn, reduced ? 0 : ms))
}

function countUp(entry, duration = 700) {
  if (reduced) {
    displayed[entry.id] = entry.result
    return
  }
  const start = performance.now()
  const target = entry.result
  const tick = (now) => {
    const t = Math.min(1, (now - start) / duration)
    const eased = 1 - Math.pow(1 - t, 3)
    displayed[entry.id] = Math.round(target * eased)
    if (t < 1) rafs.push(requestAnimationFrame(tick))
  }
  rafs.push(requestAnimationFrame(tick))
}

function burst() {
  if (reduced) return
  const colors = ['#d7261e', '#f5d63d', '#ffffff', '#2f8f4e', '#1c1917']
  const base = { colors, disableForReducedMotion: true, zIndex: 50, ticks: 180 }
  confetti({ ...base, particleCount: 70, spread: 70, startVelocity: 38, origin: { x: 0.5, y: 0.55 } })
  later(() => confetti({ ...base, particleCount: 40, angle: 60, spread: 55, origin: { x: 0, y: 0.7 } }), 200)
  later(() => confetti({ ...base, particleCount: 40, angle: 120, spread: 55, origin: { x: 1, y: 0.7 } }), 350)
}

function run() {
  clearAll()
  risen[1] = risen[2] = risen[3] = false
  crownOn.value = false
  top.value.forEach((e) => (displayed[e.id] = 0))

  if (reduced) {
    risen[1] = risen[2] = risen[3] = true
    crownOn.value = true
    top.value.forEach((e) => (displayed[e.id] = e.result))
    emit('finished')
    return
  }

  const n = top.value.length
  // Rise order: 3rd, 2nd, 1st. If fewer players, skip missing places.
  const sequence = [3, 2, 1].filter((place) => place <= n)
  const gap = 650
  sequence.forEach((place, i) => {
    later(() => {
      risen[place] = true
      countUp(top.value[place - 1])
      if (place === 1) {
        later(() => {
          crownOn.value = true
          burst()
        }, 550)
      }
    }, 250 + i * gap)
  })
  later(() => emit('finished'), 250 + sequence.length * gap + 900)
}

onMounted(run)
watch(() => props.replayKey, run)
onBeforeUnmount(clearAll)
</script>

<style scoped>
.podium-wrap {
  position: relative;
  padding-top: 0.5rem;
}
.podium {
  display: flex;
  align-items: flex-end;
  justify-content: center;
  gap: 6px;
  min-height: 330px;
}
.podium-n1 .slot {
  width: 46%;
}
.slot {
  width: 31%;
  max-width: 150px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
}

/* Players fade/slide in when their block has risen */
.who {
  text-align: center;
  margin-bottom: 6px;
  opacity: 0;
  transform: translateY(14px);
  transition: opacity 0.45s ease 0.35s, transform 0.45s ease 0.35s;
  width: 100%;
}
.who.show {
  opacity: 1;
  transform: translateY(0);
}
.crown {
  display: flex;
  justify-content: center;
  transform-origin: 50% 100%;
  opacity: 0;
}
.crown.bounce {
  animation: crown-bounce 0.9s cubic-bezier(0.34, 1.56, 0.64, 1) forwards;
}
@keyframes crown-bounce {
  0% { opacity: 0; transform: translateY(-40px) scale(0.4) rotate(-15deg); }
  60% { opacity: 1; transform: translateY(4px) scale(1.12) rotate(4deg); }
  100% { opacity: 1; transform: translateY(0) scale(1) rotate(0); }
}
.name {
  font-weight: 800;
  font-size: 1rem;
  line-height: 1.2;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  padding: 0 2px;
}
.score {
  font-size: 0.8rem;
  color: #57534e;
}
.score-num {
  font-weight: 900;
  font-size: 1.25rem;
  color: #1c1917;
  font-variant-numeric: tabular-nums;
}
.score-unit {
  margin-left: 3px;
}

/* Blocks start below the ground and rise */
.block {
  width: 100%;
  border-radius: 12px 12px 4px 4px;
  display: flex;
  justify-content: center;
  padding-top: 12px;
  transform: translateY(110%);
  transition: transform 0.8s cubic-bezier(0.22, 1.4, 0.36, 1);
  box-shadow: inset 0 -10px 0 rgba(0, 0, 0, 0.08), 0 6px 16px rgba(0, 0, 0, 0.08);
}
.slot.risen .block {
  transform: translateY(0);
}
.block-1 { height: 170px; background: linear-gradient(180deg, #f9dc4a, #eec21a); }
.block-2 { height: 125px; background: linear-gradient(180deg, #e4e7eb, #c3c9d1); }
.block-3 { height: 90px; background: linear-gradient(180deg, #e2a36b, #c8814a); }
.place {
  font-size: 2.6rem;
  font-weight: 900;
  color: rgba(255, 255, 255, 0.92);
  text-shadow: 0 2px 0 rgba(0, 0, 0, 0.12);
  line-height: 1;
}
.ground {
  height: 6px;
  border-radius: 3px;
  background: #d6d3d1;
  margin-top: -1px;
}

/* Clip the rising blocks at the ground line */
.podium {
  overflow: hidden;
}

@media (prefers-reduced-motion: reduce) {
  .block,
  .who {
    transition: none !important;
  }
  .crown.bounce {
    animation: none !important;
    opacity: 1;
  }
}
</style>
