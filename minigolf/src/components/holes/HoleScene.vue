<template>
  <figure class="hs">
    <div ref="stageEl" class="stage" :style="{ aspectRatio: scene.view.aspect }">
      <svg
        ref="svgEl"
        class="svg"
        :viewBox="viewBox"
        preserveAspectRatio="xMidYMid slice"
        role="img"
        :aria-label="`${scene.title}: Bahn-Diagramm mit Banden-Schlag`"
        @pointermove="onMove"
        @pointerup="endDrag"
        @pointercancel="endDrag"
      >
        <defs>
          <pattern id="hs-pavers" width="28" height="14" patternUnits="userSpaceOnUse">
            <rect width="28" height="14" fill="#b4b1a8" />
            <path d="M0 0H28M0 7H28M7 0V7M21 7V14" stroke="#8d8a82" stroke-width="0.9" fill="none" />
            <rect x="1" y="1" width="5" height="5" fill="#bdbab1" />
            <rect x="15" y="8" width="5" height="5" fill="#aeaba2" />
          </pattern>
          <pattern id="hs-lawn" width="200" height="200" patternUnits="userSpaceOnUse">
            <rect width="200" height="100" fill="#3c7a45" />
            <rect y="100" width="200" height="100" fill="#438550" />
          </pattern>
          <linearGradient id="hs-clay" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#cf6150" />
            <stop offset="1" stop-color="#bd5041" />
          </linearGradient>
        </defs>

        <!-- context: lawn, paving, landmarks -->
        <rect :x="b.minX - 800" :y="b.minY - 800" :width="b.width + 1600" :height="b.height + 1600" fill="url(#hs-lawn)" />
        <path :d="outlineD" fill="url(#hs-pavers)" stroke="url(#hs-pavers)" :stroke-width="(scene.context?.pavingMargin || 150) * 2" stroke-linejoin="round" />
        <g v-for="(lm, i) in scene.context?.landmarks || []" :key="`lm${i}`">
          <template v-if="lm.kind === 'tree'">
            <circle :cx="lm.at[0] + 8" :cy="lm.at[1] + 10" :r="lm.r" fill="rgba(0,0,0,0.22)" />
            <circle :cx="lm.at[0]" :cy="lm.at[1]" :r="lm.r" fill="#2f6b3a" />
            <circle :cx="lm.at[0] - lm.r * 0.25" :cy="lm.at[1] - lm.r * 0.25" :r="lm.r * 0.62" fill="#3b8247" />
          </template>
          <template v-else-if="lm.kind === 'lamp'">
            <circle :cx="lm.at[0] + 5" :cy="lm.at[1] + 6" :r="lm.r" fill="rgba(0,0,0,0.22)" />
            <circle :cx="lm.at[0]" :cy="lm.at[1]" :r="lm.r" fill="#dfe4e7" stroke="#9aa3a8" :stroke-width="px * 1.2" />
            <circle :cx="lm.at[0]" :cy="lm.at[1]" :r="lm.r * 0.28" fill="#8a9398" />
          </template>
        </g>

        <!-- border (rim) -> surface -->
        <path :d="outlineD" fill="none" stroke="rgba(20,28,24,0.55)" stroke-width="34" stroke-linejoin="round" transform="translate(2 4)" />
        <path :d="outlineD" fill="#8d969d" stroke="#8d969d" stroke-width="26" stroke-linejoin="round" />
        <path :d="outlineD" fill="none" stroke="#c9d0d5" stroke-width="3" stroke-linejoin="round" transform="translate(0 -11)" opacity="0.0" />
        <path :d="outlineD" fill="url(#hs-clay)" />
        <path :d="outlineD" fill="none" stroke="rgba(0,0,0,0.28)" :stroke-width="px * 2" />
        <g v-for="(o, i) in scene.obstacles || []" :key="`ob${i}`">
          <path :d="ringD(o.points)" fill="#8d969d" stroke="#8d969d" stroke-width="12" stroke-linejoin="round" />
        </g>

        <!-- dimensions (technical drawing) -->
        <g v-if="dims" class="dim" :stroke-width="px * 1.2" fill="none">
          <path :d="dims.widthD" />
          <path :d="dims.lengthD" />
          <path :d="dims.circleD" />
        </g>
        <g v-if="dims" class="txt">
          <text :x="dims.width.x" :y="dims.width.y" text-anchor="middle" :font-size="px * 11" :transform="`rotate(-90 ${dims.width.x} ${dims.width.y})`">Bahnbreite</text>
          <text :x="dims.length.x" :y="dims.length.y" text-anchor="middle" :font-size="px * 11">Bahnlänge ≈ {{ dims.lengthTxt }} Bahnbreiten</text>
          <text :x="dims.circle.x" :y="dims.circle.y" text-anchor="middle" :font-size="px * 11">Kreis Ø {{ dims.circleTxt }} Bahnbreiten</text>
        </g>

        <!-- hole -->
        <circle :cx="hole[0]" :cy="hole[1]" :r="Math.max(scene.hole.r, px * 3.2)" fill="#1a110e" stroke="#4a3830" :stroke-width="px * 1.2" />
        <circle v-if="showLine" :cx="hole[0]" :cy="hole[1]" :r="px * (9 + 9 * pulse)" fill="none" stroke="#ffd23f" :stroke-width="px * 2" :opacity="0.9 * (1 - pulse)" />
        <circle v-if="showLine" :cx="hole[0]" :cy="hole[1]" :r="px * 9" fill="none" stroke="#ffd23f" :stroke-width="px * 1.8" :opacity="0.55 + st.holeFlash * 0.45" />

        <!-- ideal line: ghost, travelled, bank markers -->
        <g v-if="showLine">
          <path :d="ghostD" class="ghost" :stroke-width="px * 2" :stroke-dasharray="`${px * 7} ${px * 6}`" />
          <path :d="doneD" class="trace-glow" :stroke-width="px * 8" />
          <path :d="doneD" class="trace" :stroke-width="px * 3" />

          <g v-for="(bk, i) in bankViews" :key="`bk${i}`">
            <!-- normal + angle arcs -->
            <line :x1="bk.p[0] - bk.n[0] * px * 26" :y1="bk.p[1] - bk.n[1] * px * 26" :x2="bk.p[0] + bk.n[0] * px * 34" :y2="bk.p[1] + bk.n[1] * px * 34" class="normal" :stroke-width="px * 1.4" :stroke-dasharray="`${px * 4} ${px * 4}`" />
            <path :d="bk.arcIn" class="arc-in" :stroke-width="px * 2" />
            <path :d="bk.arcOut" class="arc-out" :stroke-width="px * 2" />
            <!-- continuous aiming pulse -->
            <circle :cx="bk.p[0]" :cy="bk.p[1]" :r="px * (8 + 12 * pulse)" fill="none" stroke="#ff9f43" :stroke-width="px * 2.2" :opacity="0.85 * (1 - pulse)" />
            <!-- impact burst -->
            <circle v-if="bk.age >= 0 && bk.age < 1.1" :cx="bk.p[0]" :cy="bk.p[1]" :r="px * (8 + bk.age * 46)" fill="none" stroke="#fff" :stroke-width="px * 3" :opacity="Math.max(0, 1 - bk.age / 1.1)" />
            <circle :cx="bk.p[0]" :cy="bk.p[1]" :r="px * (bk.age >= 0 && bk.age < 0.5 ? 9 : 6.5)" :fill="bk.age >= 0 ? '#ff9f43' : '#ffb869'" stroke="#fff" :stroke-width="px * 2" />
            <text :x="bk.label[0]" :y="bk.label[1]" text-anchor="middle" class="lbl bank-lbl" :font-size="px * 12">{{ bk.name }}</text>
          </g>

          <g>
            <circle :cx="line_.tee[0]" :cy="line_.tee[1]" :r="px * (7 + 3 * st.teePulse * pulse)" fill="rgba(255,255,255,0.15)" stroke="#fff" :stroke-width="px * 2" />
            <path :d="`M${line_.tee[0] - px * 4} ${line_.tee[1]}H${line_.tee[0] + px * 4}M${line_.tee[0]} ${line_.tee[1] - px * 4}V${line_.tee[1] + px * 4}`" stroke="#fff" :stroke-width="px * 1.4" />
            <text :x="line_.tee[0]" :y="line_.tee[1] + px * 24" text-anchor="middle" class="lbl" :font-size="px * 12">Abschlag</text>
            <text :x="hole[0]" :y="hole[1] + px * 30" text-anchor="middle" class="lbl gold" :font-size="px * 12">Loch</text>
          </g>
        </g>

        <!-- ball -->
        <g v-if="st.ball.alpha > 0.02">
          <ellipse :cx="st.ball.pos[0] + px * 1.5" :cy="st.ball.pos[1] + px * 2.2" :rx="ballR * st.ball.scale" :ry="ballR * st.ball.scale * 0.7" fill="rgba(0,0,0,0.35)" :opacity="st.ball.alpha" />
          <circle :cx="st.ball.pos[0]" :cy="st.ball.pos[1]" :r="ballR * st.ball.scale" fill="#ee2f2f" stroke="#fff" :stroke-width="px * 1.4" :opacity="st.ball.alpha" />
          <circle :cx="st.ball.pos[0] - ballR * 0.3" :cy="st.ball.pos[1] - ballR * 0.3" :r="ballR * 0.28 * st.ball.scale" fill="rgba(255,255,255,0.85)" :opacity="st.ball.alpha" />
        </g>

        <!-- edit handles -->
        <g v-if="editable">
          <g class="handle" @pointerdown.prevent="startDrag($event, 'tee', 0)">
            <circle :cx="line_.tee[0]" :cy="line_.tee[1]" :r="px * 15" fill="transparent" />
          </g>
          <g v-for="(bk, i) in line_.banks" :key="`hb${i}`" class="handle" @pointerdown.prevent="startDrag($event, 'bank', i)">
            <circle :cx="bk[0]" :cy="bk[1]" :r="px * 16" fill="rgba(255,159,67,0.18)" stroke="#ff9f43" :stroke-width="px * 1.4" />
          </g>
          <g class="handle" @pointerdown.prevent="startDrag($event, 'hole', 0)">
            <circle :cx="hole[0]" :cy="hole[1]" :r="px * 16" fill="rgba(255,210,63,0.12)" stroke="#ffd23f" :stroke-width="px * 1.4" stroke-dasharray="4 3" />
          </g>
        </g>
      </svg>
      <span v-if="line_.example" class="tag">{{ exampleNote }}</span>
    </div>

    <figcaption v-if="showControls" class="bar">
      <button type="button" class="chip" @click="toggle">{{ playing ? 'Pause' : 'Abspielen' }}</button>
      <button type="button" class="chip" @click="restart">Neu starten</button>
      <button type="button" class="chip" :aria-pressed="slow" @click="slow = !slow">{{ slow ? 'Zeitlupe an' : 'Zeitlupe 0.4×' }}</button>
      <button type="button" class="chip" :aria-pressed="showLine" @click="showLine = !showLine">{{ showLine ? 'Linie aus' : 'Linie an' }}</button>
      <button type="button" class="chip" :aria-pressed="follow" @click="follow = !follow">{{ follow ? 'Ganze Bahn' : 'Ball folgen' }}</button>
    </figcaption>
  </figure>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import {
  EXAMPLE_NOTE, buildTimeline, cameraTarget, holeOf, onSurface, pathPoints, snapToBorder, stateAt,
} from '../../lib/holeScene'

// Top-down technical diagram of one hole, fully driven by scene data (lib/holeScene.js): playing
// surface + border, tee, bank points and hole; the animation rolls the ball tee -> bank(s) -> hole.
const props = defineProps({
  scene: { type: Object, required: true }, // with .view (lib withView)
  line: { type: Object, default: null }, // optional override of scene.line (editor / local edit)
  editable: { type: Boolean, default: false },
  autoplay: { type: Boolean, default: true },
  showControls: { type: Boolean, default: true },
})
const emit = defineEmits(['update:line'])
defineExpose({ restart: () => restart() })

const exampleNote = EXAMPLE_NOTE
const stageEl = ref(null)
const svgEl = ref(null)
const cw = ref(400)
const reduceMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
const playing = ref(false)
const slow = ref(false)
const showLine = ref(true)
const follow = ref(false)
const pulse = ref(0)
const visible = ref(true)

const b = computed(() => props.scene.view)
const line_ = computed(() => props.line || props.scene.line)
const hole = computed(() => holeOf(props.scene, line_.value))
const timeline = computed(() => buildTimeline(props.scene, line_.value))
const st = shallowRef(stateAt(props.scene, 0, line_.value, timeline.value))
const cam = ref({ cx: 0, cy: 0, zoom: 1 })

let t = 0
let raf = 0
let last = 0
let drag = null

// frozen frame for screenshots / visual tests: ?sceneT=3.2
const frozen = (() => {
  if (typeof location === 'undefined') return null
  const v = new URLSearchParams(location.search).get('sceneT')
  return v != null && Number.isFinite(Number(v)) ? Number(v) : null
})()

const camW = computed(() => b.value.width / cam.value.zoom)
const camH = computed(() => b.value.height / cam.value.zoom)
/** user units per CSS pixel: markers, labels and line widths keep a constant on-screen size */
const px = computed(() => camW.value / (cw.value || 400))
const ballR = computed(() => Math.max(props.scene.ball?.r || 2.8, px.value * 5.2))
const viewBox = computed(() => {
  const c = cam.value
  const w = camW.value
  const h = camH.value
  const x = Math.min(Math.max(c.cx - w / 2, b.value.minX), b.value.maxX - w)
  const y = Math.min(Math.max(c.cy - h / 2, b.value.minY), b.value.maxY - h)
  return `${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)}`
})

const f1 = (n) => n.toFixed(1)
const ringD = (pts) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${f1(x)} ${f1(y)}`).join(' ') + 'Z'
const polyD = (pts) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${f1(x)} ${f1(y)}`).join(' ')
const outlineD = computed(() => ringD(props.scene.surface.outline))
const ghostD = computed(() => polyD(pathPoints(props.scene, line_.value)))
const doneD = computed(() => (st.value.travelled.length > 1 ? polyD(st.value.travelled) : ''))

const dims = computed(() => {
  const o = props.scene.surface.outline
  const xs = o.map((p) => p[0])
  const ys = o.map((p) => p[1])
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const maxY = Math.max(...ys)
  // lane = leftmost part: width = extent of the outline at its left edge
  const left = o.filter((p) => p[0] - minX < 1e-6)
  if (left.length < 2) return null
  const y0 = Math.min(...left.map((p) => p[1]))
  const y1 = Math.max(...left.map((p) => p[1]))
  const lw = y1 - y0
  // circle diameter: widest vertical extent
  const top = Math.min(...ys)
  const circD = maxY - top
  const circX = maxX - circD / 2
  const tick = 7
  const wx = minX - 26
  const ly = y1 + 52
  const cy = maxY + 34
  return {
    widthD: `M${wx} ${y0}V${y1}M${wx - tick} ${y0}H${wx + tick}M${wx - tick} ${y1}H${wx + tick}`,
    lengthD: `M${minX} ${ly}H${circX}M${minX} ${ly - tick}V${ly + tick}M${circX} ${ly - tick}V${ly + tick}`,
    circleD: `M${circX - circD / 2} ${cy}H${circX + circD / 2}M${circX - circD / 2} ${cy - tick}V${cy + tick}M${circX + circD / 2} ${cy - tick}V${cy + tick}`,
    width: { x: wx - 9, y: (y0 + y1) / 2 },
    length: { x: (minX + circX) / 2, y: ly - 11 },
    circle: { x: circX, y: cy + 18 },
    lengthTxt: ((circX - minX) / lw).toFixed(1),
    circleTxt: (circD / lw).toFixed(2),
  }
})

const unit = (v) => {
  const l = Math.hypot(v[0], v[1]) || 1
  return [v[0] / l, v[1] / l]
}
function arc(p, from, to, r) {
  const a = [p[0] + from[0] * r, p[1] + from[1] * r]
  const c = [p[0] + to[0] * r, p[1] + to[1] * r]
  const cross = from[0] * to[1] - from[1] * to[0]
  return `M${f1(a[0])} ${f1(a[1])}A${f1(r)} ${f1(r)} 0 0 ${cross > 0 ? 1 : 0} ${f1(c[0])} ${f1(c[1])}`
}
const bankViews = computed(() => {
  const pts = pathPoints(props.scene, line_.value)
  return (line_.value.banks || []).map((p, i) => {
    const snap = snapToBorder(props.scene, p)
    const n = snap ? snap.normal : [0, -1]
    const toPrev = unit([pts[i][0] - p[0], pts[i][1] - p[1]])
    const toNext = unit([pts[i + 2][0] - p[0], pts[i + 2][1] - p[1]])
    const state = st.value.bankState[i]
    return {
      p, n,
      arcIn: arc(p, n, toPrev, px.value * 26),
      arcOut: arc(p, n, toNext, px.value * 32),
      label: [p[0] + n[0] * px.value * 40, p[1] + n[1] * px.value * 40 + px.value * 4],
      name: `${i + 1}. Bande`,
      age: state ? state.age : -1,
    }
  })
})

// ---- animation loop -----------------------------------------------------------------------------
function refresh() {
  st.value = stateAt(props.scene, t, line_.value, timeline.value)
}
function updateCamera(dt) {
  const target = reduceMotion ? { cx: (b.value.minX + b.value.maxX) / 2, cy: (b.value.minY + b.value.maxY) / 2, zoom: 1 } : cameraTarget(props.scene, st.value, follow.value)
  const k = reduceMotion ? 1 : Math.min(1, dt * 3.5)
  const c = cam.value
  cam.value = { cx: c.cx + (target.cx - c.cx) * k, cy: c.cy + (target.cy - c.cy) * k, zoom: c.zoom + (target.zoom - c.zoom) * k }
}
function tick(ts) {
  const dt = last ? Math.min(0.05, (ts - last) / 1000) : 0
  last = ts
  if (playing.value && visible.value) {
    t += dt * (slow.value ? 0.4 : 1)
    if (t >= timeline.value.total) t -= timeline.value.total
  }
  pulse.value = reduceMotion ? 0 : (ts % 1100) / 1100
  refresh()
  updateCamera(dt)
  schedule()
}
function schedule() {
  cancelAnimationFrame(raf)
  raf = 0
  const needs = visible.value && (playing.value || !reduceMotion || Math.abs(cam.value.zoom - 1) > 0.001)
  if (needs && frozen == null) raf = requestAnimationFrame(tick)
}
function toggle() {
  playing.value = !playing.value
  if (playing.value && t >= timeline.value.total - 0.01) t = 0
  last = 0
  schedule()
}
function restart() {
  t = 0
  playing.value = true
  last = 0
  refresh()
  schedule()
}

// ---- editing --------------------------------------------------------------------------------------
function svgPoint(e) {
  const svg = svgEl.value
  const m = svg.getScreenCTM()
  if (!m) return null
  const pt = svg.createSVGPoint()
  pt.x = e.clientX
  pt.y = e.clientY
  const p = pt.matrixTransform(m.inverse())
  return [p.x, p.y]
}
function startDrag(e, type, index) {
  if (!props.editable) return
  drag = { type, index }
  playing.value = false
  t = 0
  e.target.setPointerCapture?.(e.pointerId)
}
function onMove(e) {
  if (!drag) return
  const p = svgPoint(e)
  if (!p) return
  const l = { ...line_.value, banks: [...(line_.value.banks || [])] }
  if (drag.type === 'bank') {
    const s = snapToBorder(props.scene, p)
    if (!s) return
    l.banks[drag.index] = s.point
  } else if (drag.type === 'tee') {
    if (!onSurface(props.scene, p)) return
    l.tee = [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10]
  } else {
    if (!onSurface(props.scene, p)) return
    l.hole = [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10]
  }
  l.example = false
  emit('update:line', l)
}
function endDrag() {
  drag = null
}

// ---- lifecycle ------------------------------------------------------------------------------------
let ro = null
let io = null
onMounted(() => {
  const c = cam.value
  cam.value = { ...c, cx: (b.value.minX + b.value.maxX) / 2, cy: (b.value.minY + b.value.maxY) / 2 }
  if (typeof ResizeObserver === 'function') {
    ro = new ResizeObserver((es) => {
      cw.value = es[0].contentRect.width || 400
    })
    ro.observe(stageEl.value)
  }
  if (typeof IntersectionObserver === 'function') {
    io = new IntersectionObserver((es) => {
      visible.value = es[0].isIntersecting
      last = 0
      schedule()
    })
    io.observe(stageEl.value)
  }
  if (frozen != null) {
    t = frozen
    refresh()
    return
  }
  playing.value = props.autoplay && !reduceMotion
  refresh()
  schedule()
})
onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  ro?.disconnect()
  io?.disconnect()
})
watch([line_, () => props.scene], () => {
  refresh()
  schedule()
})
watch([follow, showLine], schedule)
</script>

<style scoped>
.hs { margin: 0; }
.stage { position: relative; overflow: hidden; border-radius: 1.25rem; background: #3c7a45; touch-action: pan-y; }
.svg { position: absolute; inset: 0; width: 100%; height: 100%; display: block; user-select: none; }
.dim { stroke: rgba(255, 255, 255, 0.6); }
.txt text, .lbl { fill: #fff; font-weight: 700; paint-order: stroke; stroke: rgba(10, 20, 14, 0.7); stroke-width: 3px; stroke-linejoin: round; font-family: inherit; }
.txt text { font-weight: 600; fill: rgba(255, 255, 255, 0.92); }
.lbl.gold { fill: #ffd23f; }
.bank-lbl { fill: #ffb869; }
.ghost { fill: none; stroke: rgba(255, 255, 255, 0.55); stroke-linecap: round; stroke-linejoin: round; }
.trace-glow { fill: none; stroke: #5dffaa; opacity: 0.4; stroke-linecap: round; stroke-linejoin: round; }
.trace { fill: none; stroke: #fff; stroke-linecap: round; stroke-linejoin: round; }
.normal { stroke: rgba(255, 255, 255, 0.7); }
.arc-in { fill: none; stroke: #7dd3fc; }
.arc-out { fill: none; stroke: #5dffaa; }
.handle { cursor: grab; touch-action: none; }
.tag {
  position: absolute; left: 8px; top: 8px; padding: 3px 10px; border-radius: 9999px;
  font-size: 11px; font-weight: 700; color: #1b1300; background: #ffd23f;
}
.bar { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-top: 0.5rem; }
.chip {
  padding: 0.4rem 0.85rem; border-radius: 9999px; font-size: 0.8rem; font-weight: 700;
  background: rgba(255, 255, 255, 0.1); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.12);
}
.chip[aria-pressed='true'] { background: rgba(93, 255, 170, 0.18); box-shadow: inset 0 0 0 1px rgba(93, 255, 170, 0.5); }
</style>
