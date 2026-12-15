<template>
  <figure class="hs" :class="{ 'hs-fill': fill }">
    <div
      ref="stageEl"
      class="stage"
      :class="{ 'stage-zoom': zoomable }"
      :style="fill ? null : { aspectRatio: b.aspect }"
      @wheel="onWheel"
      @pointerdown="onStageDown"
      @pointermove="onStageMove"
      @pointerup="onStageUp"
      @pointercancel="onStageUp"
    >
      <svg
        ref="svgEl"
        class="svg"
:viewBox="svgViewBox"
        :preserveAspectRatio="fill ? 'xMidYMid meet' : 'xMidYMid slice'"
        role="img"
        :aria-label="`${scene.title}: Bahn-Diagramm`"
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
          <pattern id="hs-ramp" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="10" height="10" fill="#e7b04a" />
            <rect width="4" height="10" fill="#c98f2a" />
          </pattern>
          <pattern id="hs-net" width="8" height="8" patternUnits="userSpaceOnUse">
            <path d="M0 0L8 8M8 0L0 8" stroke="rgba(255,255,255,0.75)" stroke-width="0.8" />
          </pattern>
          <linearGradient id="hs-clay" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#cf6150" />
            <stop offset="1" stop-color="#bd5041" />
          </linearGradient>
        </defs>

        <!-- context: lawn, paving, landmarks -->
        <rect :x="b.minX - 800" :y="b.minY - 800" :width="b.width + 1600" :height="b.height + 1600" :fill="isVideo ? '#3f7d49' : 'url(#hs-lawn)'" />
        <path v-if="pavingD" :d="pavingD" :fill="isVideo ? '#aaa79e' : 'url(#hs-pavers)'" />
        <path v-else-if="!isVideo" :d="outlineD" fill="url(#hs-pavers)" stroke="url(#hs-pavers)" :stroke-width="(scene.context?.pavingMargin || 150) * 2" stroke-linejoin="round" />
        <g v-for="(lm, i) in landmarks" :key="`lm${i}`">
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
        <template v-if="rimD">
          <path :d="rimD" fill="rgba(20,28,24,0.5)" :transform="`translate(${px * 1.2} ${px * 2.4})`" />
          <path :d="rimD" fill="#8d969d" />
        </template>
        <template v-else>
          <path :d="outlineD" fill="none" stroke="rgba(20,28,24,0.55)" stroke-width="34" stroke-linejoin="round" transform="translate(2 4)" />
          <path :d="outlineD" fill="#8d969d" stroke="#8d969d" stroke-width="26" stroke-linejoin="round" />
        </template>
        <path :d="outlineD" fill="url(#hs-clay)" />
        <path :d="outlineD" fill="none" stroke="rgba(0,0,0,0.28)" :stroke-width="px * 2" />
        <!-- markings on the surface (not solid): plate, steps, slopes, waves, ramps, gates, nets -->
        <g v-for="(f, i) in featureViews" :key="`ft${i}`" :class="['ft', `ft-${f.kind}`, f.tone ? `tone-${f.tone}` : '']" :opacity="f.opacity ?? 1">
          <linearGradient v-if="f.grad" :id="f.grad.id" gradientUnits="userSpaceOnUse" :x1="f.grad.x1" :y1="f.grad.y1" :x2="f.grad.x2" :y2="f.grad.y2">
            <stop v-for="(stp, si) in f.grad.stops" :key="si" :offset="stp[0]" :stop-color="stp[1]" :stop-opacity="stp[2]" />
          </linearGradient>
          <path v-for="(d, j) in f.fills" :key="`ff${j}`" :d="d" class="fill" :style="f.grad ? { fill: `url(#${f.grad.id})` } : null" :stroke-width="px * 1.4" />
          <path v-for="(d, j) in f.lines" :key="`fl${j}`" :d="d" class="line" :stroke-width="px * (f.kind === 'steps' ? 2.6 : 2)" />
          <path v-for="(d, j) in f.dashed" :key="`fd${j}`" :d="d" class="dash" :stroke-width="px * 2" :stroke-dasharray="`${px * 5} ${px * 4}`" />
          <circle v-for="(c, j) in f.dots" :key="`fc${j}`" :cx="c[0]" :cy="c[1]" :r="px * 3.6" class="dot" :stroke-width="px * 1.2" />
        </g>

        <!-- solid obstacles (the ball bounces off them): own colour per kind -->
        <g v-for="(o, i) in obstacleViews" :key="`ob${i}`" :class="`ob ob-${o.kind}`">
          <template v-if="o.cubes.length">
            <!-- obstacle drawn as separate concrete cubes (Bahn 9); collision still uses the obstacle outline -->
            <g v-for="(c, j) in o.cubes" :key="`cb${j}`" class="cube">
              <path :d="c" class="shadow" :transform="`translate(${px * 1.5} ${px * 2.5})`" />
              <path :d="c" class="body cube-body" :stroke-width="px * 1.6" stroke-linejoin="round" />
            </g>
          </template>
          <template v-else>
            <path :d="o.d" class="shadow" :transform="`translate(${px * 1.5} ${px * 2.5})`" />
            <path :d="o.d" class="body" :stroke-width="px * 1.6" stroke-linejoin="round" />
            <path v-if="o.inner" :d="o.inner" class="inner" />
          </template>
        </g>

        <!-- portals: tunnel / pipe entry and exit(s), underground connection -->
        <g v-for="(pv, i) in portalViews" :key="`pt${i}`" class="portal" :class="{ ride: pv.kind === 'ride' }">
          <path v-for="(d, j) in pv.links" :key="`pl${j}`" :d="d" class="link" :stroke-width="px * 2" :stroke-dasharray="`${px * 2} ${px * 5}`" />
          <circle :cx="pv.entry[0]" :cy="pv.entry[1]" :r="px * 7" class="entry" :stroke-width="px * 2.2" />
          <circle :cx="pv.entry[0]" :cy="pv.entry[1]" :r="px * 3" fill="#120b10" />
          <g v-for="(ex, j) in pv.exits" :key="`px${j}`" :opacity="ex.used ? 1 : 0.55">
            <circle :cx="ex.p[0]" :cy="ex.p[1]" :r="px * 7" class="exit" :stroke-width="px * 2.2" />
            <path :d="ex.arrow" class="exit-arrow" :stroke-width="px * 2" />
          </g>
        </g>
        <g v-if="!isVideo" class="txt">
          <text v-for="(lb, i) in labels" :key="`lb${i}`" :x="lb.p[0]" :y="lb.p[1]" text-anchor="middle" :font-size="px * 10.5" :class="lb.cls">{{ lb.text }}</text>
        </g>

        <!-- dimensions (technical drawing, top view only) -->
        <g v-if="dims && !isVideo" class="dim" :stroke-width="px * 1.2" fill="none">
          <path :d="dims.widthD" />
          <path :d="dims.lengthD" />
          <path :d="dims.circleD" />
        </g>
        <g v-if="dims && !isVideo" class="txt">
          <text :x="dims.width.x" :y="dims.width.y" text-anchor="middle" :font-size="px * 11" :transform="`rotate(-90 ${dims.width.x} ${dims.width.y})`">Bahnbreite {{ dims.widthTxt }}</text>
          <text :x="dims.length.x" :y="dims.length.y" text-anchor="middle" :font-size="px * 11">Bahnlänge ≈ {{ dims.lengthTxt }}</text>
          <text :x="dims.circle.x" :y="dims.circle.y" text-anchor="middle" :font-size="px * 11">Kreis Ø {{ dims.circleTxt }}</text>
        </g>

        <!-- hole -->
        <path :d="holeD" fill="#1a110e" stroke="#4a3830" :stroke-width="px * 1.2" />
        <circle v-if="showLine" :cx="holeP[0]" :cy="holeP[1]" :r="px * (9 + 9 * pulse)" fill="none" stroke="#ffd23f" :stroke-width="px * 2" :opacity="0.9 * (1 - pulse)" />
        <circle v-if="showLine" :cx="holeP[0]" :cy="holeP[1]" :r="px * 9" fill="none" stroke="#ffd23f" :stroke-width="px * 1.8" :opacity="0.55 + st.holeFlash * 0.45" />

        <!-- filmed shot: tracked path (subtle) -->
        <g v-if="showFilmed && film">
          <path :d="filmGhostD" class="f-ghost" :stroke-width="px * 2" />
          <path :d="filmSolidD" class="f-trace" :stroke-width="px * 2.6" />
          <path :d="filmDashD" class="f-trace" :stroke-width="px * 2.6" :stroke-dasharray="`${px * 3} ${px * 4}`" />
        </g>

        <!-- ideal line: ghost, travelled, bank markers (not drawn when no suggestion could be computed) -->
        <g v-if="showLine && !line_.unsolved">
          <path :d="ghostD" class="ghost" :stroke-width="px * 2" :stroke-dasharray="`${px * 7} ${px * 6}`" />
          <template v-for="(pt, i) in doneParts" :key="`dp${i}`">
            <path v-if="pt.under" :d="pt.d" class="trace-under" :stroke-width="px * 2.6" :stroke-dasharray="`${px * 2} ${px * 5}`" />
            <template v-else>
              <path :d="pt.d" class="trace-glow" :stroke-width="px * 8" />
              <path :d="pt.d" class="trace" :stroke-width="px * 3" />
            </template>
          </template>
          <g v-for="(ev, i) in portalPulses" :key="`pp${i}`">
            <circle :cx="ev.p[0]" :cy="ev.p[1]" :r="px * (8 + ev.age * 40)" fill="none" stroke="#c9a7ff" :stroke-width="px * 3" :opacity="Math.max(0, 1 - ev.age / 1.1)" />
          </g>

          <g v-for="(bk, i) in bankViews" :key="`bk${i}`">
            <line :x1="bk.p[0] - bk.n[0] * px * 26" :y1="bk.p[1] - bk.n[1] * px * 26" :x2="bk.p[0] + bk.n[0] * px * 34" :y2="bk.p[1] + bk.n[1] * px * 34" class="normal" :stroke-width="px * 1.4" :stroke-dasharray="`${px * 4} ${px * 4}`" />
            <path :d="bk.arcIn" class="arc-in" :stroke-width="px * 2" />
            <path :d="bk.arcOut" class="arc-out" :stroke-width="px * 2" />
            <circle :cx="bk.p[0]" :cy="bk.p[1]" :r="px * (8 + 12 * pulse)" fill="none" stroke="#ff9f43" :stroke-width="px * 2.2" :opacity="0.85 * (1 - pulse)" />
            <circle v-if="bk.age >= 0 && bk.age < 1.1" :cx="bk.p[0]" :cy="bk.p[1]" :r="px * (8 + bk.age * 46)" fill="none" stroke="#fff" :stroke-width="px * 3" :opacity="Math.max(0, 1 - bk.age / 1.1)" />
            <circle :cx="bk.p[0]" :cy="bk.p[1]" :r="px * (bk.age >= 0 && bk.age < 0.5 ? 9 : 6.5)" :fill="bk.age >= 0 ? '#ff9f43' : '#ffb869'" stroke="#fff" :stroke-width="px * 2" />
            <text :x="bk.label[0]" :y="bk.label[1]" text-anchor="middle" class="lbl bank-lbl" :font-size="px * 12">{{ bk.name }}</text>
          </g>
        </g>

        <!-- tee + labels -->
        <g v-if="teeShotP">
          <circle :cx="teeShotP[0]" :cy="teeShotP[1]" :r="px * 7" fill="rgba(255,255,255,0.1)" stroke="#fff" :stroke-width="px * 1.6" :stroke-dasharray="`${px * 3} ${px * 3}`" />
          <text :x="teeShotP[0]" :y="teeShotP[1] + px * 22" text-anchor="middle" class="lbl" :font-size="px * 11">Abschlag{{ (scene.portals || []).length ? ' → Röhre' : '' }}</text>
        </g>
        <g v-if="showLine || showFilmed">
          <circle :cx="teeP[0]" :cy="teeP[1]" :r="px * (7 + 3 * st.teePulse * pulse)" fill="rgba(255,255,255,0.15)" stroke="#fff" :stroke-width="px * 2" />
          <path :d="`M${teeP[0] - px * 4} ${teeP[1]}H${teeP[0] + px * 4}M${teeP[0]} ${teeP[1] - px * 4}V${teeP[1] + px * 4}`" stroke="#fff" :stroke-width="px * 1.4" />
          <text :x="teeP[0]" :y="teeP[1] + px * 24" text-anchor="middle" class="lbl" :font-size="px * 12">{{ scene.teeShot ? 'Lage im Kreis' : 'Abschlag' }}</text>
          <text :x="holeP[0]" :y="holeP[1] + px * 30" text-anchor="middle" class="lbl gold" :font-size="px * 12">Loch</text>
        </g>

        <!-- filmed ball -->
        <g v-if="showFilmed && film && film.started && film.drop < 1">
          <circle :cx="filmP[0]" :cy="filmP[1]" :r="ballR * 0.9 * (1 - 0.85 * film.drop)" fill="#ff9d6e" stroke="rgba(255,255,255,0.8)" :stroke-width="px * 1.2" :opacity="0.9 * (1 - film.drop)" />
        </g>

        <!-- ideal ball -->
        <g v-if="showLine && !line_.unsolved && st.ball.alpha > 0.02">
          <ellipse :cx="ballP[0] + px * (1.5 + 9 * st.ball.lift)" :cy="ballP[1] + px * (2.2 + 12 * st.ball.lift)" :rx="ballR * st.ball.scale" :ry="ballR * st.ball.scale * 0.7" fill="rgba(0,0,0,0.35)" :opacity="st.ball.alpha" />
          <circle :cx="ballP[0]" :cy="ballP[1]" :r="ballR * st.ball.scale" fill="#ee2f2f" stroke="#fff" :stroke-width="px * 1.4" :opacity="st.ball.alpha" />
          <circle :cx="ballP[0] - ballR * 0.3" :cy="ballP[1] - ballR * 0.3" :r="ballR * 0.28 * st.ball.scale" fill="rgba(255,255,255,0.85)" :opacity="st.ball.alpha" />
        </g>

        <!-- edit handles -->
        <g v-if="editable">
          <g class="handle" @pointerdown.prevent="startDrag($event, 'tee', 0)">
            <circle :cx="line_.tee[0]" :cy="line_.tee[1]" :r="hitR" fill="transparent" />
          </g>
          <g v-for="(bk, i) in line_.banks" :key="`hb${i}`" class="handle" @pointerdown.prevent="startDrag($event, 'bank', i)">
            <circle :cx="bk[0]" :cy="bk[1]" :r="hitR" fill="rgba(255,159,67,0.18)" stroke="#ff9f43" :stroke-width="px * 1.4" />
          </g>
          <template v-if="usedPortal">
            <g v-for="(bk, i) in line_.banksAfter || []" :key="`ha${i}`" class="handle" @pointerdown.prevent="startDrag($event, 'bankAfter', i)">
              <circle :cx="bk[0]" :cy="bk[1]" :r="hitR" fill="rgba(255,159,67,0.18)" stroke="#ff9f43" :stroke-width="px * 1.4" />
            </g>
            <g class="handle" @pointerdown.prevent="startDrag($event, 'entry', 0)">
              <circle :cx="usedPortal.entry[0]" :cy="usedPortal.entry[1]" :r="hitR" fill="rgba(201,167,255,0.15)" stroke="#c9a7ff" :stroke-width="px * 1.4" />
            </g>
            <g class="handle" @pointerdown.prevent="startDrag($event, 'exit', 0)">
              <circle :cx="usedPortal.exit[0]" :cy="usedPortal.exit[1]" :r="hitR" fill="rgba(201,167,255,0.15)" stroke="#c9a7ff" :stroke-width="px * 1.4" stroke-dasharray="4 3" />
            </g>
          </template>
          <g class="handle" @pointerdown.prevent="startDrag($event, 'hole', 0)">
            <circle :cx="hole[0]" :cy="hole[1]" :r="hitR" fill="rgba(255,210,63,0.12)" stroke="#ffd23f" :stroke-width="px * 1.4" stroke-dasharray="4 3" />
          </g>
        </g>
      </svg>
      <span v-if="line_.example && showLine" class="tag" :class="{ unsolved: line_.unsolved }">{{ line_.note || exampleNote }}</span>
      <span v-if="scene.confidence === 'grob'" class="tag warn">Grob nach Video – bitte prüfen</span>
      <span v-else-if="scene.confidence === 'plan'" class="tag plan-tag" title="Proportionen aus dem Bauplan; Massstab: Bahnlänge 9.60 m, Kreis Ø 2 m">Nach Bauplan</span>
      <span v-if="speedText" class="tag speed-tag" :class="`sp-${speedWord(shownSpeed)}`">{{ speedText }}</span>
    </div>

    <ul v-if="showControls" class="legend" aria-label="Legende">
      <li>
        <button type="button" class="key" :aria-pressed="showLine" @click="showLine = !showLine">
          <svg width="30" height="10" aria-hidden="true"><line x1="1" y1="5" x2="29" y2="5" stroke="#fff" stroke-width="3" stroke-linecap="round" /></svg>
          Ideallinie
        </button>
      </li>
      <li v-if="film">
        <button type="button" class="key" :aria-pressed="showFilmed" @click="showFilmed = !showFilmed">
          <svg width="30" height="10" aria-hidden="true"><line x1="1" y1="5" x2="29" y2="5" stroke="#7cc4ff" stroke-width="3" stroke-linecap="round" /></svg>
          Gefilmter Schlag
        </button>
      </li>
      <li v-for="k in legendKinds" :key="k.kind" class="key-note obstacle-key">
        <img :src="k.src" width="22" height="14" alt="" aria-hidden="true">
        {{ k.label }}
      </li>
      <li v-if="film && showFilmed" class="key-note">
        <svg width="30" height="10" aria-hidden="true"><line x1="1" y1="5" x2="29" y2="5" stroke="#7cc4ff" stroke-width="3" stroke-linecap="round" stroke-dasharray="3 4" /></svg>
        extrapoliert
      </li>
    </ul>
    <figure v-if="showControls && waveProfile" class="wave-profile" data-testid="wave-profile">
      <svg viewBox="0 0 300 46" role="img" aria-label="Seitenansicht der Wellen: zum Kreis hin immer flacher">
        <path :d="waveProfile.fill" class="wp-fill" />
        <path :d="waveProfile.line" class="wp-line" />
        <text x="2" y="44" class="wp-txt">Abschlag</text>
        <text x="298" y="44" class="wp-txt" text-anchor="end">Kreis</text>
      </svg>
      <figcaption>Seitenansicht: {{ waveProfile.n }} Wellen, jede etwas flacher als die vorige</figcaption>
    </figure>
    <p v-if="showControls && film && showFilmed && scene.filmed.outcome" class="outcome">{{ scene.filmed.outcome }}</p>
    <p v-if="showControls && scene.placementLines" class="outcome placement">Dünne Innenlinie auf der Bahn = Platzierungslinie: Bleibt der Ball hinter der Linie liegen, darf man ihn rechtwinklig auf die Linie setzen (gilt für alle 18 Bahnen).</p>
    <p v-if="showControls && scene.teeShot" class="outcome teeshot"><b>Abschlag:</b> {{ scene.teeShot.text }}</p>

    <figcaption v-if="showControls" class="bar">
      <template v-if="hasVideoView">
        <button type="button" class="chip" :aria-pressed="mode === 'video'" @click="mode = 'video'">Wie im Video</button>
        <button type="button" class="chip" :aria-pressed="mode === 'top'" @click="mode = 'top'">Draufsicht</button>
      </template>
      <button type="button" class="chip" @click="toggle">{{ playing ? 'Pause' : 'Abspielen' }}</button>
      <button type="button" class="chip" @click="restart">Neu starten</button>
      <button type="button" class="chip" :aria-pressed="slow" @click="slow = !slow">{{ slow ? 'Zeitlupe an' : 'Zeitlupe 0.4×' }}</button>
      <button type="button" class="chip" :aria-pressed="follow" @click="follow = !follow">{{ follow ? 'Ganze Bahn' : 'Ball folgen' }}</button>
    </figcaption>
  </figure>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import {
  EXAMPLE_NOTE, buildTimeline, cameraTarget, filmedAt, holeOf, isUnder, loopSeconds, onSurface, pathNodes, portalOf, project,
  snapToBorder, stateAt,
} from '../../lib/holeScene'
import { isSpeed, speedLabel, speedWord } from '../../lib/holeScene'
import { fitView, panBy, viewBoxOf, zoomAt, zoomFactor } from '../../lib/sceneZoom'
import { LEGEND, obstacleKinds } from './holeLegend'

// Diagram of one hole, fully driven by scene data (lib/holeScene.js): playing surface + border, tee,
// bank points and hole. Layers: «Ideallinie» (tee -> bank(s) -> hole, animated) and «Gefilmter Schlag»
// (the really filmed ball path, real speed profile). Views: «Wie im Video» (the diagram projected into
// the video camera, via the scene's homography) or top-down.
const props = defineProps({
  scene: { type: Object, required: true }, // with .view (lib withView)
  line: { type: Object, default: null }, // optional override of scene.line (editor / local edit)
  editable: { type: Boolean, default: false },
  /** stage fills its container (fullscreen editor) instead of keeping the diagram's aspect ratio */
  fill: { type: Boolean, default: false },
  /** wheel / pinch zoom and drag-to-pan of the diagram (handles keep working) */
  zoomable: { type: Boolean, default: false },
  /** strength 1–10 to show («Stärke 6/10 · mittel»); null/undefined = scene.speed */
  speed: { type: Number, default: undefined },
  speedRough: { type: Boolean, default: undefined },
  autoplay: { type: Boolean, default: true },
  showControls: { type: Boolean, default: true },
})
const emit = defineEmits(['update:line'])

const shownSpeed = computed(() => (isSpeed(props.speed) ? props.speed : props.scene.speed))
const speedText = computed(() => {
  if (!isSpeed(shownSpeed.value)) return ''
  const rough = props.speedRough ?? props.scene.speedRough
  return speedLabel(shownSpeed.value) + (rough ? ' (grob)' : '')
})
const exampleNote = EXAMPLE_NOTE
const stageEl = ref(null)
const svgEl = ref(null)
const cw = ref(400)
const reduceMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
const playing = ref(false)
const slow = ref(false)
const showLine = ref(true)
// the filmed shot (only Bahn 1) is an extra layer: off by default, so every hole opens with the same ideal-line diagram
const showFilmed = ref(false)
const follow = ref(false)
const pulse = ref(0)
const visible = ref(true)

const hasVideoView = computed(() => !props.editable && !!props.scene.viewVideo && !!props.scene.camera)
// like every other hole the diagram opens top-down; «Wie im Video» is an optional extra (Bahn 1 only has a camera)
const mode = ref('top')
const isVideo = computed(() => mode.value === 'video' && hasVideoView.value)
const b = computed(() => (isVideo.value ? props.scene.viewVideo : props.scene.view))
const H = computed(() => props.scene.camera?.H)
/** scene units -> drawing coordinates of the current view */
const P = computed(() => (isVideo.value ? (p) => project(H.value, p) : (p) => p))
const line_ = computed(() => props.line || props.scene.line)
const hole = computed(() => holeOf(props.scene, line_.value))
const timeline = computed(() => buildTimeline(props.scene, line_.value))
const loopTotal = computed(() => loopSeconds(props.scene, timeline.value))
const st = shallowRef(stateAt(props.scene, 0, line_.value, timeline.value))
const film = shallowRef(filmedAt(props.scene, -1))
const cam = ref({ cx: 0, cy: 0, zoom: 1 })

let t = 0
let raf = 0
let last = 0
let drag = null

// frozen frame for screenshots / visual tests: ?sceneT=3.2 (a 'hole-scene-seek' event {detail: seconds} moves it)
const frozen = (() => {
  if (typeof location === 'undefined') return null
  const v = new URLSearchParams(location.search).get('sceneT')
  return v != null && Number.isFinite(Number(v)) ? Number(v) : null
})()

// ---- container size (width + height) and user zoom / pan ------------------------------------------
const ch = ref(0)
const userView = ref(null) // { cx, cy, w, h } when the user zoomed / panned; null = automatic camera
const stageAspect = computed(() => (ch.value > 0 ? cw.value / ch.value : b.value.aspect))
/** «100 %»: the whole diagram, fitted into the container (fill mode) */
const fit = computed(() => fitView(b.value, props.fill ? stageAspect.value : b.value.aspect))
const zoomLevel = computed(() => zoomFactor(userView.value, fit.value))
const autoCamW = computed(() => b.value.width / cam.value.zoom)
const autoCamH = computed(() => b.value.height / cam.value.zoom)
const camW = computed(() => (userView.value ? userView.value.w : autoCamW.value))
const camH = computed(() => (userView.value ? userView.value.h : autoCamH.value))
/** drawing units per CSS pixel: markers, labels and line widths keep a constant on-screen size */
const px = computed(() => {
  const byW = camW.value / (cw.value || 400)
  // "meet": the limiting side decides the scale
  return props.fill && ch.value > 0 ? Math.max(byW, camH.value / ch.value) : byW
})
const coarsePointer = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
/** touch target radius of the edit handles (larger on touch screens: ~44 px diameter) */
const hitR = computed(() => px.value * (coarsePointer ? 22 : 16))
const ballR = computed(() => Math.max(isVideo.value ? 0 : props.scene.ball?.r || 2.8, px.value * (isVideo.value ? 4.6 : 5.2)))
const autoViewBox = computed(() => {
  const c = cam.value
  const w = autoCamW.value
  const h = autoCamH.value
  const x = Math.min(Math.max(c.cx - w / 2, b.value.minX), b.value.maxX - w)
  const y = Math.min(Math.max(c.cy - h / 2, b.value.minY), b.value.maxY - h)
  return `${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)}`
})
/** automatic camera (follow) as a view rect */
const svgViewBox = computed(() => (userView.value ? viewBoxOf(userView.value) : props.fill ? viewBoxOf(fit.value) : autoViewBox.value))
const autoView = computed(() => {
  const vb = autoViewBox.value.split(' ').map(Number)
  return { cx: vb[0] + vb[2] / 2, cy: vb[1] + vb[3] / 2, w: vb[2], h: vb[3] }
})


const f1 = (n) => n.toFixed(1)
const ringD = (pts) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${f1(x)} ${f1(y)}`).join(' ') + 'Z'
const polyD = (pts) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${f1(x)} ${f1(y)}`).join(' ')
const projRing = (pts) => ringD(pts.map(P.value))
const projPoly = (pts) => (pts.length > 1 ? polyD(pts.map(P.value)) : '')
const outlineD = computed(() => projRing(props.scene.surface.outline))
const rimD = computed(() => (props.scene.surface.rim ? projRing(props.scene.surface.rim) : ''))
const pavingD = computed(() => (props.scene.context?.paving ? projRing(props.scene.context.paving) : ''))
const centroid = (pts) => [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length]
const shrink = (pts, k) => {
  const c = centroid(pts)
  return pts.map((p) => [c[0] + (p[0] - c[0]) * k, c[1] + (p[1] - c[1]) * k])
}
const obstacleViews = computed(() =>
  (props.scene.obstacles || []).map((o) => ({
    kind: o.kind || 'block',
    d: projRing(o.points),
    inner: o.kind === 'planter' ? projRing(shrink(o.points, 0.72)) : o.kind === 'tunnel' ? projRing(shrink(o.points, 0.5)) : '',
    cubes: Array.isArray(o.cubes) ? o.cubes.map((c) => projRing(c)) : [],
  })),
)
const usedPortal = computed(() => portalOf(props.scene, line_.value))
const add = (p, v, k) => [p[0] + v[0] * k, p[1] + v[1] * k]
const nrm = (v) => {
  const l = Math.hypot(v[0], v[1]) || 1
  return [v[0] / l, v[1] / l]
}
/** chevron (scene units) at p pointing along unit d, size s */
const chevron = (p, d, sz) => {
  const n = [-d[1], d[0]]
  return [add(add(p, d, -sz * 0.6), n, sz), add(p, d, sz * 0.4), add(add(p, d, -sz * 0.6), n, -sz)]
}
const arrowPts = (from, to, sz = 7) => {
  const d = nrm([to[0] - from[0], to[1] - from[1]])
  return { shaft: [from, to], head: chevron(to, d, sz) }
}
/** Side view of the waves (bump height ∝ wave height), only for holes with waves. */
const waveProfile = computed(() => {
  const ws = (props.scene.features || []).filter((f) => f.kind === 'wave' && f.a).sort((a, b) => a.a[0] - b.a[0])
  if (!ws.length) return null
  const x0 = line_.value.tee[0]
  const x1 = props.scene.hole.at[0]
  const X = (x) => 8 + ((x - x0) / (x1 - x0 || 1)) * 284
  const base = 34
  let line = `M 4 ${base}`
  let prev = 4
  for (const w of ws) {
    const c = X(w.a[0])
    const half = 6 + 10 * (w.height ?? 1)
    const top = base - 6 - 26 * (w.height ?? 1)
    line += ` L ${Math.max(prev, c - half).toFixed(1)} ${base} Q ${(c - half / 2).toFixed(1)} ${top.toFixed(1)} ${c.toFixed(1)} ${top.toFixed(1)} Q ${(c + half / 2).toFixed(1)} ${top.toFixed(1)} ${(c + half).toFixed(1)} ${base}`
    prev = c + half
  }
  line += ` L 296 ${base}`
  return { line, fill: `${line} L 296 ${base + 1} L 4 ${base + 1} Z`, n: ws.length }
})
const gid = `hs${Math.random().toString(36).slice(2, 8)}`
const featureViews = computed(() =>
  (props.scene.features || []).map((f, i) => {
    const v = { kind: f.kind, tone: f.tone || '', fills: [], lines: [], dashed: [], dots: [] }
    if (f.kind === 'plate' && f.points) v.fills.push(projRing(f.points))
    else if ((f.kind === 'zone' || f.kind === 'water' || f.kind === 'groove' || f.kind === 'lawn' || f.kind === 'podest') && f.points) {
      v.fills.push(projRing(f.points))
      if (f.kind === 'water') {
        // ripples across the ditch
        const xs = f.points.map((q) => q[0])
        const ys = f.points.map((q) => q[1])
        const cx = (Math.min(...xs) + Math.max(...xs)) / 2
        const y0 = Math.min(...ys)
        const y1 = Math.max(...ys)
        const w = (Math.max(...xs) - Math.min(...xs)) * 0.22
        for (const k of [0.3, 0.5, 0.7]) {
          const y = y0 + (y1 - y0) * k
          v.lines.push(projPoly([[cx - w, y], [cx - w / 2, y - 3], [cx, y], [cx + w / 2, y - 3], [cx + w, y]]))
        }
      }
    } else if (f.kind === 'wave' && f.a && f.b) {
      // hill across the lane, shaded like a real bump: light rising flank, bright crest, dark lee side; the higher the
      // wave, the wider and stronger it is drawn (the waves get lower towards the circle)
      const d = nrm(f.dir)
      const h = Math.max(0.15, Math.min(1, f.height ?? 1))
      const w = 10 + 20 * h
      const g0 = P.value(add(f.a, d, -w))
      const g1 = P.value(add(f.a, d, w))
      v.fills.push(projRing([add(f.a, d, -w), add(f.b, d, -w), add(f.b, d, w), add(f.a, d, w)]))
      v.grad = {
        id: `${gid}-w${i}`, x1: g0[0], y1: g0[1], x2: g1[0], y2: g1[1],
        stops: [[0, '#140a05', 0], [0.28, '#fff0cd', 0.6 + 0.3 * h], [0.5, '#ffffff', 0.85 + 0.15 * h], [0.62, '#1c0905', 0.5 + 0.4 * h], [1, '#140a05', 0]],
      }
      v.lines.push(projPoly([f.a, f.b]))
    } else if (f.kind === 'steps' && f.a && f.b) {
      v.lines.push(projPoly([f.a, f.b]))
      const d = nrm(f.dir)
      for (const t of [0.25, 0.5, 0.75]) {
        const m = [f.a[0] + (f.b[0] - f.a[0]) * t, f.a[1] + (f.b[1] - f.a[1]) * t]
        v.lines.push(projPoly(chevron(add(m, d, 8), d, 5)))
      }
    } else if (f.kind === 'slope' && f.at && f.dir) {
      const d = nrm(f.dir)
      const len = f.len || 30
      const a = arrowPts(add(f.at, d, -len / 2), add(f.at, d, len / 2))
      v.lines.push(projPoly(a.shaft), projPoly(a.head))
    } else if (f.kind === 'hill' && f.at && f.r) {
      if (f.rInner) {
        // ring hill (Gugelhopf): tinted ring, crest line in the middle
        v.fills.push(`${projRing(circlePts(f.at, f.r, 40))} ${projRing(circlePts(f.at, f.rInner, 40))}`)
        v.lines.push(projRing(circlePts(f.at, f.rInner, 40)), projRing(circlePts(f.at, (f.r + f.rInner) / 2, 40)), projRing(circlePts(f.at, f.r, 40)))
      } else for (const k of [1, 0.62, 0.28]) v.lines.push(projRing(circlePts(f.at, f.r * k, 32)))
    } else if (f.kind === 'ramp' && f.points && f.dir) {
      v.fills.push(projRing(f.points))
      const d = nrm(f.dir)
      const c = centroid(f.points)
      const pr = f.points.map((q) => (q[0] - c[0]) * d[0] + (q[1] - c[1]) * d[1])
      const span = Math.max(...pr) - Math.min(...pr)
      for (const t of [-0.25, 0, 0.25]) v.lines.push(projPoly(chevron(add(c, d, t * span), d, 9)))
      if (f.landing) {
        const front = add(c, d, Math.max(...pr))
        const mid = [(front[0] + f.landing[0]) / 2, (front[1] + f.landing[1]) / 2]
        const nn = [-d[1], d[0]]
        const ctl = add(mid, nn, -dist2(front, f.landing) * 0.35)
        const arc = Array.from({ length: 13 }, (_, i) => {
          const u = i / 12
          return [(1 - u) * (1 - u) * front[0] + 2 * u * (1 - u) * ctl[0] + u * u * f.landing[0], (1 - u) * (1 - u) * front[1] + 2 * u * (1 - u) * ctl[1] + u * u * f.landing[1]]
        })
        v.dashed.push(projPoly(arc), projRing(circlePts(f.landing, 14, 20)))
      }
    } else if (f.kind === 'gate' && f.a && f.b) {
      v.dashed.push(projPoly([f.a, f.b]))
      v.dots.push(P.value(f.a), P.value(f.b))
    } else if (f.kind === 'net' && f.points) v.fills.push(projRing(f.points))
    return v
  }),
)
const dist2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
const portalViews = computed(() => {
  const used = usedPortal.value
  return (props.scene.portals || []).map((pt) => {
    const isUsed = used && used.id === pt.id
    const entry = isUsed ? used.entry : pt.entry
    const exits = pt.exits.map((e, j) => (isUsed && j === used.exitIndex ? used.exit : e))
    return {
      kind: pt.kind,
      entry: P.value(entry),
      links: exits.map((e) => projPoly(pt.via ? [entry, ...pt.via, e] : [entry, e])),
      exits: exits.map((e, j) => {
        const prev = pt.via ? pt.via[pt.via.length - 1] : entry
        const a = arrowPts(e, add(e, nrm([e[0] - prev[0], e[1] - prev[1]]), 22), 6)
        return { p: P.value(e), used: !used || !isUsed || j === used.exitIndex, arrow: projPoly([...a.shaft, ...a.head.slice(0, 1), a.shaft[1], a.head[2]]) }
      }),
    }
  })
})
const labels = computed(() => {
  const out = []
  // obstacle labels just below the obstacle (outside it), portal labels beyond the opening
  const seen = new Set()
  for (const o of props.scene.obstacles || []) {
    if (!o.label || seen.has(o.label)) continue
    seen.add(o.label)
    const c = centroid(o.points)
    const y = o.outside ? Math.min(...o.points.map((q) => q[1])) - 8 : Math.max(...o.points.map((q) => q[1])) + 16
    out.push({ p: [c[0], y], text: o.label, cls: 'ob-lbl' })
  }
  for (const f of props.scene.features || []) {
    if (!f.label || seen.has(f.label)) continue
    seen.add(f.label)
    const at = f.at || (f.points ? centroid(f.points) : f.a && f.b ? [(f.a[0] + f.b[0]) / 2, (f.a[1] + f.b[1]) / 2 - 10] : null)
    if (at) out.push({ p: at, text: f.label, cls: 'ft-lbl' })
  }
  for (const pt of props.scene.portals || []) {
    if (pt.kind === 'ride') continue
    const ex0 = pt.exits[0]
    const away = ex0 ? nrm([pt.entry[0] - ex0[0], pt.entry[1] - ex0[1]]) : [0, -1]
    const atTee = props.scene.teeShot?.at && dist2(props.scene.teeShot.at, pt.entry) < 25
    if (!atTee) out.push({ p: add(add(pt.entry, away, 26), [0, -1], 12), text: 'Einlauf', cls: 'pt-lbl' })
    pt.exits.forEach((e, j) => {
      const d = nrm([e[0] - pt.entry[0], e[1] - pt.entry[1]])
      out.push({ p: add(add(e, d, 30), [0, -1], 12), text: pt.exits.length > 1 ? `Auslauf ${j + 1}` : 'Auslauf', cls: 'pt-lbl' })
    })
  }
  // keep clear of the fixed texts «Abschlag» / «Loch» and the tee / hole symbols
  const t = line_.value.tee
  const h = hole.value
  const fixed = [
    { text: 'Abschlag', p: [t[0], t[1] + px.value * 24] },
    { text: 'Loch', p: [h[0], h[1] + px.value * 30] },
    { text: 'Abschlag', p: t },
    { text: 'Loch', p: h },
  ]
  return spreadLabels(out, fixed)
})
/** Nudges overlapping labels apart (greedy: first come, first placed; others move down / up in steps). */
function spreadLabels(list, fixed = []) {
  const k = px.value
  const placed = [...fixed]
  const box = (l) => {
    const w = l.text.length * k * 5.9
    return { x0: l.p[0] - w / 2, x1: l.p[0] + w / 2, y0: l.p[1] - k * 10, y1: l.p[1] + k * 3 }
  }
  const hit = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1
  return list.map((l) => {
    let out = l
    for (let t = 0; t < 8; t++) {
      const shift = (t % 2 ? -1 : 1) * Math.ceil(t / 2 + (t === 0 ? 0 : 0.5)) * k * 11
      out = t === 0 ? l : { ...l, p: [l.p[0], l.p[1] + shift] }
      if (!placed.some((q) => hit(box(out), box(q)))) break
    }
    placed.push(out)
    return out
  })
}
const swatchSrc = (svg) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="22" height="14" viewBox="0 0 22 14">${svg}</svg>`)}`
const legendKinds = computed(() => obstacleKinds(props.scene).map((k) => ({ kind: k, label: LEGEND[k].label, src: swatchSrc(LEGEND[k].swatch) })))
const teeShotP = computed(() => (props.scene.teeShot?.at ? P.value(props.scene.teeShot.at) : null))
const landmarks = computed(() => (isVideo.value ? [] : props.scene.context?.landmarks || []))
const circlePts = (c, r, n = 28) => Array.from({ length: n }, (_, i) => [c[0] + r * Math.cos((i / n) * 2 * Math.PI), c[1] + r * Math.sin((i / n) * 2 * Math.PI)])
const holeD = computed(() => {
  const pts = circlePts(hole.value, props.scene.hole.r).map(P.value)
  // keep the hole visible on small screens: grow around its centre to a minimum on-screen radius
  const c = P.value(hole.value)
  const min = px.value * 3.2
  const r = Math.max(...pts.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1])))
  const k = r < min ? min / r : 1
  return ringD(pts.map((p) => [c[0] + (p[0] - c[0]) * k, c[1] + (p[1] - c[1]) * k]))
})
const holeP = computed(() => P.value(hole.value))
const teeP = computed(() => P.value(line_.value.tee))
const ballP = computed(() => P.value(st.value.ball.pos))
const filmP = computed(() => (film.value ? P.value(film.value.pos) : [0, 0]))
const ghostD = computed(() => {
  // rolling parts only; the underground part is drawn by the portal connector
  const nodes = pathNodes(props.scene, line_.value)
  const runs = [[nodes[0].p]]
  for (let i = 1; i < nodes.length; i++) {
    if (isUnder(nodes, i)) runs.push([nodes[i].p])
    else runs[runs.length - 1].push(nodes[i].p)
  }
  return runs.filter((r) => r.length > 1).map(projPoly).join(' ')
})
const doneParts = computed(() => (st.value.parts || []).map((pt) => ({ under: pt.under, d: projPoly(pt.pts) })))
const portalPulses = computed(() => (usedPortal.value?.kind === 'ride' ? [] : st.value.portalState || []).filter((e) => e.age >= 0 && e.age < 1.1).map((e) => ({ p: P.value(e.point), age: e.age })))
const filmGhostD = computed(() => (props.scene.filmed ? projPoly(props.scene.filmed.points.map((p) => [p[0], p[1]])) : ''))
const filmSolidD = computed(() => (film.value ? projPoly(film.value.solid) : ''))
const filmDashD = computed(() => (film.value ? projPoly(film.value.dashed) : ''))

// Dimension lines (top view, technical drawing): only for straight lanes with the circle at the far end (tee and
// hole on one horizontal line, circle data in the scene); metres via scene.scale.unitM (calibrated on the real
// 9.60 m lane and the 2 m circle).
const dims = computed(() => {
  const sc = props.scene
  if (sc.confidence === 'grob' || !sc.circle || !sc.scale?.unitM) return null
  const tee = sc.line.tee
  const hole = sc.hole.at
  if (Math.abs(tee[1] - hole[1]) > 25 || hole[0] <= tee[0]) return null
  const o = sc.surface.outline
  const xs = o.map((p) => p[0])
  const ys = o.map((p) => p[1])
  const minX = Math.min(...xs)
  const left = o.filter((p) => p[0] - minX < 1e-6)
  if (left.length < 2) return null
  const y0 = Math.min(...left.map((p) => p[1]))
  const y1 = Math.max(...left.map((p) => p[1]))
  const lw = y1 - y0
  if (lw < 60) return null // no lane (Bahn 7: only boundary lines)
  const circD = sc.circle.r * 2
  const circX = sc.circle.at[0]
  const maxY = Math.max(...ys)
  const m = sc.scale.unitM
  const tick = 7
  const wx = minX - 26
  const ly = y1 + 52
  const cy = maxY + 34
  const total = circX + sc.circle.r - minX
  return {
    widthD: `M${wx} ${y0}V${y1}M${wx - tick} ${y0}H${wx + tick}M${wx - tick} ${y1}H${wx + tick}`,
    lengthD: `M${minX} ${ly}H${circX + sc.circle.r}M${minX} ${ly - tick}V${ly + tick}M${circX + sc.circle.r} ${ly - tick}V${ly + tick}`,
    circleD: `M${circX - circD / 2} ${cy}H${circX + circD / 2}M${circX - circD / 2} ${cy - tick}V${cy + tick}M${circX + circD / 2} ${cy - tick}V${cy + tick}`,
    width: { x: wx - 9, y: (y0 + y1) / 2 },
    length: { x: (minX + circX + sc.circle.r) / 2, y: ly - 11 },
    circle: { x: circX, y: cy + 18 },
    widthTxt: `${sc.scale.playWidthM ?? +(lw * m).toFixed(2)} m`,
    lengthTxt: `${(total * m).toFixed(2)} m`,
    circleTxt: `${(circD * m).toFixed(1)} m`,
  }
})

const unit = (v) => {
  const l = Math.hypot(v[0], v[1]) || 1
  return [v[0] / l, v[1] / l]
}
/** direction `v` (scene units) at p as seen in the current view (unit vector in drawing space) */
const dirAt = (p, v) => {
  const a = P.value(p)
  const c = P.value([p[0] + v[0] * 2, p[1] + v[1] * 2])
  return unit([c[0] - a[0], c[1] - a[1]])
}
function arc(p, from, to, r) {
  const a = [p[0] + from[0] * r, p[1] + from[1] * r]
  const c = [p[0] + to[0] * r, p[1] + to[1] * r]
  const cross = from[0] * to[1] - from[1] * to[0]
  return `M${f1(a[0])} ${f1(a[1])}A${f1(r)} ${f1(r)} 0 0 ${cross > 0 ? 1 : 0} ${f1(c[0])} ${f1(c[1])}`
}
const bankViews = computed(() => {
  const nodes = pathNodes(props.scene, line_.value)
  const banks = []
  nodes.forEach((nd, k) => {
    if (nd.type === 'bank') banks.push({ p: nd.p, prev: nodes[k - 1].p, next: nodes[k + 1].p })
  })
  return banks.map(({ p, prev, next }, i) => {
    const snap = snapToBorder(props.scene, p)
    const nRaw = snap ? snap.normal : [0, -1]
    const n = dirAt(p, nRaw)
    const pp = P.value(p)
    const toPrev = dirAt(p, [prev[0] - p[0], prev[1] - p[1]])
    const toNext = dirAt(p, [next[0] - p[0], next[1] - p[1]])
    const state = st.value.bankState[i]
    return {
      p: pp, n,
      arcIn: arc(pp, n, toPrev, px.value * 26),
      arcOut: arc(pp, n, toNext, px.value * 32),
      label: [pp[0] + n[0] * px.value * 40, pp[1] + n[1] * px.value * 40 + px.value * 4],
      name: `${i + 1}. Bande`,
      age: state ? state.age : -1,
    }
  })
})

// ---- animation loop -----------------------------------------------------------------------------
function refresh() {
  st.value = stateAt(props.scene, t, line_.value, timeline.value)
  film.value = filmedAt(props.scene, t - timeline.value.t0)
}
function viewCentre() {
  return { cx: (b.value.minX + b.value.maxX) / 2, cy: (b.value.minY + b.value.maxY) / 2, zoom: 1 }
}
function updateCamera(dt) {
  const target = reduceMotion ? viewCentre() : cameraTarget({ view: b.value }, { ball: { pos: showFilmed.value && film.value?.started && !showLine.value ? filmP.value : ballP.value } }, follow.value)
  const k = reduceMotion ? 1 : Math.min(1, dt * 3.5)
  const c = cam.value
  cam.value = { cx: c.cx + (target.cx - c.cx) * k, cy: c.cy + (target.cy - c.cy) * k, zoom: c.zoom + (target.zoom - c.zoom) * k }
}
function tick(ts) {
  const dt = last ? Math.min(0.05, (ts - last) / 1000) : 0
  last = ts
  if (playing.value && visible.value) {
    t += dt * (slow.value ? 0.4 : 1)
    if (t >= loopTotal.value) t -= loopTotal.value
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
  if (playing.value && t >= loopTotal.value - 0.01) t = 0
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

// ---- zoom / pan ------------------------------------------------------------------------------------
const pointers = new Map() // active pointers on the stage that did not start on a handle
let panLast = null
let pinch = null
const currentView = () => userView.value || (props.fill ? fit.value : autoView.value)
function onWheel(e) {
  if (!props.zoomable) return
  e.preventDefault()
  userView.value = zoomAt(currentView(), fit.value, Math.exp(-e.deltaY * 0.0018), svgPoint(e), b.value)
}
function onStageDown(e) {
  if (!props.zoomable || drag) return
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  stageEl.value?.setPointerCapture?.(e.pointerId)
  if (pointers.size === 1) panLast = { x: e.clientX, y: e.clientY }
  if (pointers.size === 2) pinch = pinchState()
}
function pinchState() {
  const [a, c] = [...pointers.values()]
  const mid = { clientX: (a.x + c.x) / 2, clientY: (a.y + c.y) / 2 }
  return { d: Math.hypot(a.x - c.x, a.y - c.y) || 1, anchor: svgPoint(mid), mid }
}
function onStageMove(e) {
  if (!props.zoomable || !pointers.has(e.pointerId) || drag) return
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  if (pointers.size >= 2 && pinch) {
    const now = pinchState()
    let v = zoomAt(currentView(), fit.value, now.d / pinch.d, pinch.anchor, b.value)
    v = panScreen(v, now.mid.clientX - pinch.mid.clientX, now.mid.clientY - pinch.mid.clientY) // two-finger drag = pan
    userView.value = v
    pinch = now
    return
  }
  if (pointers.size === 1 && panLast) {
    const dx = e.clientX - panLast.x
    const dy = e.clientY - panLast.y
    if (!userView.value && Math.hypot(dx, dy) < 4) return
    panLast = { x: e.clientX, y: e.clientY }
    if (userView.value) userView.value = panScreen(userView.value, dx, dy)
  }
}
/** screen px delta -> scene units delta, via the full inverse screen CTM (also covers CSS rotations) */
function screenDeltaToScene(dxPx, dyPx) {
  const m = svgEl.value?.getScreenCTM()
  if (!m) return [0, 0]
  const inv = m.inverse()
  return [inv.a * dxPx + inv.c * dyPx, inv.b * dxPx + inv.d * dyPx]
}
function panScreen(view, dxPx, dyPx) {
  const [dx, dy] = screenDeltaToScene(dxPx, dyPx)
  return panBy(view, fit.value, -dx, -dy, b.value)
}
function onStageUp(e) {
  pointers.delete(e.pointerId)
  if (pointers.size < 2) pinch = null
  if (pointers.size === 0) panLast = null
}
function zoomStep(factor) {
  if (!props.zoomable) return
  userView.value = zoomAt(currentView(), fit.value, factor, null, b.value)
}
function resetZoom() {
  userView.value = null
}
defineExpose({ restart: () => restart(), zoomIn: () => zoomStep(1.4), zoomOut: () => zoomStep(1 / 1.4), resetZoom, zoomLevel })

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
  e.stopPropagation()
  drag = { type, index, id: e.pointerId }
  playing.value = false
  t = 0
  svgEl.value?.setPointerCapture?.(e.pointerId)
}
function onMove(e) {
  if (!drag) return
  if (e.pointerId != null && drag.id != null && e.pointerId !== drag.id) return
  const p = svgPoint(e)
  if (!p) return
  const l = { ...line_.value, banks: [...(line_.value.banks || [])] }
  if (l.portal) l.banksAfter = [...(l.banksAfter || [])]
  const r1 = (q) => [Math.round(q[0] * 10) / 10, Math.round(q[1] * 10) / 10]
  if (drag.type === 'bank' || drag.type === 'bankAfter') {
    const s = snapToBorder(props.scene, p)
    if (!s) return
    ;(drag.type === 'bank' ? l.banks : l.banksAfter)[drag.index] = s.point
  } else if (drag.type === 'entry' || drag.type === 'exit') {
    // portal openings sit at the obstacle's face: keep them on (or right at the edge of) the surface
    const ok = onSurface(props.scene, p) || (snapToBorder(props.scene, p)?.distance ?? 99) < 6
    if (!ok) return
    l.portal = { ...l.portal, [drag.type === 'entry' ? 'entry' : 'exitAt']: r1(p) }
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
function endDrag(e) {
  if (drag && e?.pointerId != null && drag.id != null && e.pointerId !== drag.id) return
  drag = null
}

// ---- lifecycle ------------------------------------------------------------------------------------
let ro = null
let io = null
onMounted(() => {
  cam.value = viewCentre()
  if (typeof ResizeObserver === 'function') {
    ro = new ResizeObserver((es) => {
      cw.value = es[0].contentRect.width || 400
      ch.value = es[0].contentRect.height || 0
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
    window.addEventListener('hole-scene-seek', onSeek)
    return
  }
  playing.value = props.autoplay && !reduceMotion
  refresh()
  schedule()
})
function onSeek(e) {
  t = Number(e.detail)
  refresh()
}
onBeforeUnmount(() => {
  if (typeof window !== 'undefined') window.removeEventListener('hole-scene-seek', onSeek)
  cancelAnimationFrame(raf)
  ro?.disconnect()
  io?.disconnect()
})
watch([line_, () => props.scene], () => {
  refresh()
  schedule()
})
watch([follow, showLine, showFilmed], schedule)
watch(mode, () => {
  cam.value = viewCentre()
  schedule()
})
</script>

<style scoped>
.hs { margin: 0; }
.hs-fill { display: flex; flex-direction: column; height: 100%; min-height: 0; }
.hs { container-type: inline-size; }
.hs-fill .stage { flex: 1 1 auto; min-height: 0; aspect-ratio: auto; border-radius: 0.75rem; }
.stage { position: relative; overflow: hidden; border-radius: 1.25rem; background: #3c7a45; touch-action: pan-y; }
.stage.stage-zoom { touch-action: none; overscroll-behavior: contain; }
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
.tag.warn { left: auto; right: 8px; top: 8px; bottom: auto; background: rgba(255, 255, 255, 0.92); color: #7a2a00; }
.trace-under { fill: none; stroke: #c9a7ff; stroke-linecap: round; }
.ft .fill { fill: rgba(255, 255, 255, 0.08); stroke: rgba(255, 255, 255, 0.55); }
.ft .line { fill: none; stroke: rgba(255, 255, 255, 0.85); stroke-linecap: round; stroke-linejoin: round; }
.ft .dash { fill: none; stroke: #ffe08a; stroke-linecap: round; }
.ft .dot { fill: #33363a; stroke: #fff; }
.ft-plate .fill { fill: #e48a73; stroke: rgba(255, 255, 255, 0.8); }
.ft-ramp .fill { fill: url(#hs-ramp); stroke: #8a5a10; }
.ft-ramp .line { stroke: #4a2c00; }
.ft-steps .line { stroke: #fff2c4; }
.ft-slope .line { stroke: #9be7ff; }
.ft-hill .line { stroke: rgba(255, 238, 200, 0.75); }
.ft-zone .fill { fill: rgba(120, 18, 18, 0.26); stroke: rgba(255, 255, 255, 0.25); stroke-dasharray: 3 3; }
.ft-zone.tone-bank .fill { fill: rgba(120, 18, 18, 0.34); stroke: rgba(255, 255, 255, 0.4); stroke-dasharray: 4 3; }
.ft-groove .fill { fill: rgba(60, 6, 12, 0.92); stroke: #fff2c4; stroke-width: 1.6px; }
.ob-offlimits .body { fill: #b9bcc0; stroke: #5d666b; stroke-dasharray: 4 3; }
.ft-water .fill { fill: rgba(86, 178, 236, 0.85); stroke: #cdeeff; stroke-width: 2px; }
.ft-water .line { stroke: rgba(255, 255, 255, 0.85); }
.wave-profile { margin: 0.5rem 0 0; }
.wave-profile svg { width: 100%; height: auto; display: block; }
.wave-profile figcaption { font-size: 0.72rem; color: rgba(255, 255, 255, 0.55); margin-top: 0.15rem; }
.wp-fill { fill: rgba(255, 238, 200, 0.22); }
.wp-line { fill: none; stroke: #fff2c4; stroke-width: 2px; stroke-linejoin: round; }
.wp-txt { fill: rgba(255, 255, 255, 0.55); font-size: 9px; }
.ft-wave .fill { stroke: none; }
.ft-wave .line { stroke: rgba(255, 250, 235, 0.9); stroke-width: 1.4px; }
.ft-lawn .fill { fill: rgba(70, 178, 88, 0.72); stroke: rgba(22, 96, 44, 0.95); stroke-width: 1.4px; }
.ft-podest .fill { fill: rgba(255, 255, 255, 0.2); stroke: #fff; stroke-width: 2px; stroke-dasharray: none; filter: drop-shadow(0 0 3px rgba(0, 0, 0, 0.55)); }
.ft-hill .fill { fill: rgba(255, 238, 200, 0.18); fill-rule: evenodd; stroke: none; }
.ft-zone.tone-green .fill { fill: rgba(46, 190, 104, 0.6); stroke: rgba(20, 90, 50, 0.9); stroke-dasharray: none; }
.ft-net .fill { fill: url(#hs-net); stroke: rgba(255, 255, 255, 0.85); }
.ob .shadow { fill: rgba(15, 20, 18, 0.4); }
.ob .body { fill: #a2a9ad; stroke: #5d666b; }
.ob-stone .body, .ob-rock .body { fill: #8c8172; stroke: #4e463c; }
.ob-wall .body { fill: #cfc6b3; stroke: #7d7462; }
.ob-planter .body { fill: #8a5a3c; stroke: #4c2f1c; }
.ob-planter .inner { fill: #4f8a3a; }
.ob-tunnel .body { fill: #8e979c; stroke: #3d4448; }
.ob-tunnel .inner { fill: #5a6268; }
.ob-post .body { fill: #3a3f44; stroke: #111; }
.ob-tube .body { fill: #6b7ea0; stroke: #2c3b55; }
.ob .cube-body { fill: #9aa1a6; stroke: #4b5358; }
.portal.ride .link { stroke: rgba(255, 255, 255, 0.55); stroke-dasharray: 2 5; }
.portal.ride .entry, .portal.ride .exit, .portal.ride .exit-arrow, .portal.ride circle { display: none; }
.portal .link { fill: none; stroke: #c9a7ff; stroke-linecap: round; }
.portal .entry { fill: #2a1830; stroke: #c9a7ff; }
.portal .exit { fill: rgba(201, 167, 255, 0.25); stroke: #c9a7ff; }
.portal .exit-arrow { fill: none; stroke: #e6d6ff; stroke-linecap: round; stroke-linejoin: round; }
.txt .ob-lbl { fill: #fff; font-weight: 700; }
.txt .ft-lbl { fill: #fff2c4; font-weight: 700; }
.txt .pt-lbl { fill: #e6d6ff; font-weight: 700; }
.obstacle-key { color: rgba(255, 255, 255, 0.8); }
.teeshot b { color: #fff; }
.f-ghost { fill: none; stroke: rgba(124, 196, 255, 0.28); stroke-linecap: round; stroke-linejoin: round; }
.f-trace { fill: none; stroke: rgba(124, 196, 255, 0.85); stroke-linecap: round; stroke-linejoin: round; }
.legend { display: flex; flex-wrap: wrap; gap: 0.35rem 0.9rem; margin: 0.5rem 0 0; padding: 0; list-style: none; font-size: 0.78rem; font-weight: 600; }
.key { display: inline-flex; align-items: center; gap: 0.4rem; color: #fff; padding: 0.15rem 0; }
.key[aria-pressed='false'] { opacity: 0.4; text-decoration: line-through; }
.key-note { display: inline-flex; align-items: center; gap: 0.4rem; color: rgba(255, 255, 255, 0.6); font-weight: 500; }
.outcome { margin: 0.35rem 0 0; font-size: 0.8rem; color: rgba(255, 255, 255, 0.72); }
.tag {
  position: absolute; left: 8px; bottom: 8px; max-width: calc(100% - 16px); padding: 3px 10px; border-radius: 9999px;
  font-size: 11px; font-weight: 700; color: #1b1300; background: #ffd23f;
}
.tag.plan-tag { left: auto; right: 8px; top: 8px; bottom: auto; background: rgba(12, 20, 16, 0.82); color: #b9f3c8; box-shadow: inset 0 0 0 1px rgba(185, 243, 200, 0.35); }
.tag.unsolved { background: rgba(255, 255, 255, 0.92); color: #7a2a00; }
.tag.speed-tag { left: 8px; top: 8px; bottom: auto; background: rgba(12, 20, 16, 0.82); color: #fff; box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.25); }
.tag.speed-tag.sp-sanft { color: #9be7ff; }
.tag.speed-tag.sp-mittel { color: #ffd23f; }
.tag.speed-tag.sp-kräftig { color: #ff9d6e; }
/* narrow diagrams (phones): the two top tags would overlap -> strength tag one row lower */
@container (max-width: 560px) {
  .tag.speed-tag { top: 36px; }
}
.bar { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-top: 0.5rem; }
.chip {
  padding: 0.4rem 0.85rem; border-radius: 9999px; font-size: 0.8rem; font-weight: 700;
  background: rgba(255, 255, 255, 0.1); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.12);
}
.chip[aria-pressed='true'] { background: rgba(93, 255, 170, 0.18); box-shadow: inset 0 0 0 1px rgba(93, 255, 170, 0.5); }
</style>
