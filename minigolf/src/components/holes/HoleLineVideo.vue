<template>
  <figure v-if="anim && !failed" class="hlv">
    <div class="stage">
      <video
        ref="videoEl"
        :src="anim.video"
        :poster="anim.poster"
        muted
        loop
        playsinline
        preload="metadata"
        :aria-label="`Video Bahn ${number} mit Ideallinie`"
        @loadedmetadata="onMeta"
        @play="onPlayState"
        @pause="onPlayState"
        @seeked="draw"
        @error="fail"
      />
      <svg v-if="data && showLine" class="line" :viewBox="`0 0 ${VW} ${VH}`" preserveAspectRatio="none" aria-hidden="true">
        <path :d="ghostD" class="ghost" />
        <path :d="doneD" class="glow" />
        <path :d="doneD" class="core" />
        <circle :cx="tee[0]" :cy="tee[1]" r="6" class="tee" />
        <circle :cx="goal[0]" :cy="goal[1]" r="7" class="goal" />
        <circle :cx="goal[0]" :cy="goal[1]" :r="pulseR" class="pulse" :style="{ opacity: pulseO }" />
        <circle v-for="(b, i) in banks" :key="`b${i}`" :cx="b[0]" :cy="b[1]" :r="pulseR * 0.6 + 4" class="bank" :style="{ opacity: pulseO + 0.2 }" />
        <circle v-if="ball" :cx="ball[0]" :cy="ball[1]" r="9" class="ball-ring" />
        <circle v-if="ball" :cx="ball[0]" :cy="ball[1]" r="3.5" class="ball" />
      </svg>
      <span class="tag">Ideallinie{{ scene && scene.speed ? ` · ${speedLabel(scene.speed)}` : '' }} · Prototyp</span>
    </div>
    <figcaption class="bar">
      <button type="button" class="chip" @click="toggle">{{ playing ? 'Pause' : 'Abspielen' }}</button>
      <button type="button" class="chip" :aria-pressed="slow" @click="toggleSlow">{{ slow ? 'Zeitlupe an' : 'Zeitlupe' }}</button>
      <button type="button" class="chip" :aria-pressed="showLine" @click="showLine = !showLine">{{ showLine ? 'Linie aus' : 'Linie an' }}</button>
    </figcaption>
  </figure>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { ballAt, banksHit, cameraAt, holeAnimation, isValidLine, lineFromScene, project, toPath, travelled } from '../../lib/holeLine'
import { speedLabel } from '../../lib/holeScene'

// A video of the hole with an SVG overlay (ideal line, ball, tee, hole, bank contacts) that is
// redrawn on every frame from video.currentTime. Data model: see lib/holeLine.js.
const props = defineProps({
  number: { type: Number, required: true },
  // the same scene (line: device draft > Firestore > bundled suggestion, strength) the drawing shows: the overlay draws its line
  scene: { type: Object, default: null },
})
const emit = defineEmits(['failed'])

const VW = 640
const VH = 360
const anim = holeAnimation(props.number)
const videoEl = ref(null)
const data = shallowRef(null)
const failed = ref(false)
const playing = ref(false)
const slow = ref(false)
const showLine = ref(true)

const raw = shallowRef(null)
const ghostD = ref('')
const doneD = ref('')
const tee = ref([0, 0])
const goal = ref([0, 0])
const ball = ref(null)
const banks = ref([])
const pulseR = ref(10)
const pulseO = ref(0)

const reduceMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
let raf = 0

function fail() {
  failed.value = true
  emit('failed')
}

function draw() {
  const d = data.value
  const v = videoEl.value
  if (!d || !v) return
  const tSec = v.currentTime || 0
  const tMs = tSec * 1000
  const h = cameraAt(d.camera, tSec)
  const px = (p) => project(h, p[0], p[1]) // world -> current video frame (normalised)
  const scaled = (p) => {
    const q = px(p)
    return [q[0] * VW, q[1] * VH]
  }
  const pts = d.line.points
  ghostD.value = toPath(pts.map(px), VW, VH)
  doneD.value = toPath(travelled(pts, tMs).map(px), VW, VH)
  const b = ballAt(pts, tMs)
  ball.value = b && tMs >= pts[0][2] - 150 ? scaled(b) : null
  tee.value = scaled(pts[0])
  goal.value = scaled(pts[pts.length - 1])
  banks.value = banksHit(d.line.banks, tMs).map(scaled)
  const ph = (performance.now() % 900) / 900
  pulseR.value = 8 + 22 * ph
  pulseO.value = 0.9 * (1 - ph)
}

function loop() {
  draw()
  raf = requestAnimationFrame(loop)
}
function stopLoop() {
  cancelAnimationFrame(raf)
  raf = 0
}
function onPlayState() {
  const v = videoEl.value
  playing.value = !!v && !v.paused
  stopLoop()
  if (playing.value) loop()
  else draw()
}
function onMeta() {
  draw()
  if (!reduceMotion) videoEl.value?.play().catch(() => {})
}
function toggle() {
  const v = videoEl.value
  if (!v) return
  if (v.paused) v.play().catch(() => {})
  else v.pause()
}
function toggleSlow() {
  slow.value = !slow.value
  if (videoEl.value) videoEl.value.playbackRate = slow.value ? 0.4 : 1
}

onMounted(async () => {
  if (!anim) return
  try {
    const res = await fetch(anim.data)
    const json = res.ok ? await res.json() : null
    if (!isValidLine(json)) throw new Error('invalid line data')
    raw.value = json
    data.value = lineFromScene(props.scene, json)
    draw()
  } catch {
    fail() // quietly fall back to the normal photo
  }
})
// a line saved for everybody can arrive after the video opened: redraw with it
watch(() => props.scene, () => {
  if (raw.value) {
    data.value = lineFromScene(props.scene, raw.value)
    draw()
  }
})
onBeforeUnmount(stopLoop)
</script>

<style scoped>
.hlv { margin: 0; }
.stage { position: relative; aspect-ratio: 16 / 9; overflow: hidden; border-radius: 1.25rem; background: #0b1c12; }
.stage video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; }
.line { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
.ghost { fill: none; stroke: rgba(255, 255, 255, 0.4); stroke-width: 1.6; stroke-linecap: round; }
.glow { fill: none; stroke: #5dffaa; stroke-width: 7; stroke-linecap: round; stroke-linejoin: round; opacity: 0.45; filter: blur(3px); }
.core { fill: none; stroke: #fff; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
.tee { fill: none; stroke: #fff; stroke-width: 2; }
.goal { fill: none; stroke: #ffd23f; stroke-width: 2.4; }
.pulse { fill: none; stroke: #ffd23f; stroke-width: 2.4; }
.bank { fill: none; stroke: #ff8c42; stroke-width: 2.4; }
.ball-ring { fill: none; stroke: #ff4d4d; stroke-width: 2; }
.ball { fill: #fff; }
.tag {
  position: absolute; left: 8px; bottom: 8px; padding: 2px 8px; border-radius: 9999px;
  font-size: 10px; font-weight: 700; letter-spacing: 0.04em;
  color: rgba(255, 255, 255, 0.9); background: rgba(0, 0, 0, 0.5);
}
.bar { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-top: 0.5rem; }
.chip {
  padding: 0.4rem 0.85rem; border-radius: 9999px; font-size: 0.8rem; font-weight: 700;
  background: rgba(255, 255, 255, 0.1); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.12);
}
.chip[aria-pressed='true'] { background: rgba(93, 255, 170, 0.18); box-shadow: inset 0 0 0 1px rgba(93, 255, 170, 0.5); }
</style>
