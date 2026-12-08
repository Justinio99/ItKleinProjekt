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
            <svg viewBox="0 0 64 48" width="48" height="37">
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
          <PlayerAvatar :id="slot.entry.id" :name="slot.entry.name" :size="slot.place === 1 ? 'lg' : 'md'" class="av" />
          <p class="name" :title="slot.entry.name">{{ slot.entry.name }}</p>
          <p class="score">
            <span class="score-num">{{ formatDisplayed(displayed[slot.entry.id]) }}</span>
            <span class="score-unit">{{ unit || (slot.entry.result === 1 ? 'Schlag' : 'Schläge') }}</span>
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
import PlayerAvatar from './PlayerAvatar.vue'

const props = defineProps({
  /** Sorted ranking: [{ id, name, result, rank }] ascending (best first). */
  ranking: { type: Array, required: true },
  /** Increment to replay the animation. */
  replayKey: { type: Number, default: 0 },
  /** Label under the score (e.g. "Netto"), defaults to "Schläge". */
  unit: { type: String, default: '' },
})

function formatDisplayed(v) {
  if (v == null) return 0
  return Number.isInteger(v) ? v : v.toFixed(1)
}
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
    displayed[entry.id] = t < 1 ? Math.round(target * eased) : target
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
// Keep the shown scores in sync if the ranking changes without a replay (Brutto / Netto toggle).
watch(
  () => props.ranking.map((e) => `${e.id}:${e.result}`).join('|'),
  () => props.ranking.forEach((e) => (displayed[e.id] = e.result)),
)
onBeforeUnmount(clearAll)
</script>

<style scoped>
.podium-wrap {
  position: relative;
  padding-top: 0.25rem;
}
.podium {
  display: flex;
  align-items: flex-end;
  justify-content: center;
  gap: 8px;
  /* content height: crown + avatar + name + score + tallest block, no dead space */
  height: 318px;
  /* clip the blocks at the ground line but let the crown/confetti overflow upwards */
  clip-path: inset(-80px -24px 0 -24px);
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

.who {
  text-align: center;
  margin-bottom: 8px;
  opacity: 0;
  transform: translateY(14px);
  transition: opacity 0.45s ease 0.35s, transform 0.45s ease 0.35s;
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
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
  margin-bottom: -4px;
  filter: drop-shadow(0 4px 12px rgba(255, 210, 63, 0.55));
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
  font-family: var(--font-display);
  font-weight: 700;
  font-size: 1rem;
  line-height: 1.2;
  margin-top: 6px;
  max-width: 100%;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  color: #fff;
}
.score {
  font-size: 0.78rem;
  color: rgba(255, 255, 255, 0.55);
}
.score-num {
  font-family: var(--font-display);
  font-weight: 700;
  font-size: 1.4rem;
  color: #fff;
  font-variant-numeric: tabular-nums;
}
.score-unit {
  margin-left: 3px;
}

.block {
  width: 100%;
  border-radius: 16px 16px 4px 4px;
  display: flex;
  justify-content: center;
  padding-top: 10px;
  transform: translateY(110%);
  transition: transform 0.8s cubic-bezier(0.22, 1.4, 0.36, 1);
  position: relative;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.45), inset 0 -14px 24px rgba(0, 0, 0, 0.18),
    0 10px 30px rgba(0, 0, 0, 0.4);
}
.block::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: linear-gradient(115deg, rgba(255, 255, 255, 0.35), transparent 40%);
  pointer-events: none;
}
.slot.risen .block {
  transform: translateY(0);
}
.block-1 { height: 168px; background: linear-gradient(180deg, #ffe066, #e6a800); box-shadow: 0 0 40px rgba(255, 210, 63, 0.35), inset 0 1px 0 rgba(255,255,255,.5), inset 0 -14px 24px rgba(0,0,0,.18); }
.block-2 { height: 122px; background: linear-gradient(180deg, #e9edf2, #9ea8b5); }
.block-3 { height: 88px; background: linear-gradient(180deg, #f0b27a, #b46a2c); }
.place {
  font-family: var(--font-display);
  font-size: 2.8rem;
  font-weight: 700;
  color: rgba(7, 17, 11, 0.78);
  line-height: 1;
}
.ground {
  height: 4px;
  border-radius: 3px;
  background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.35), transparent);
  margin-top: -1px;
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
