<template>
  <div class="page editor-page">
    <header class="flex items-center gap-3">
      <button type="button" class="icon-btn" aria-label="Zurück" @click="router.push('/bahnen')">
        <AppIcon name="left" :size="22" />
      </button>
      <div>
        <p class="kicker">{{ isAdmin ? 'Admin' : 'Eigene Linie' }}</p>
        <h1 class="text-3xl font-bold">Bande &amp; Linie · Bahn {{ number }}</h1>
      </div>
    </header>

    <div v-if="missing" class="glass mt-5 p-5 text-center text-white/60">
      Für Bahn {{ number }} gibt es noch keine Bahn-Daten (Umriss). Siehe <code>src/data/holeScenes/</code>.
    </div>
    <template v-else-if="scene && draft">
      <p class="mt-3 text-sm text-white/65">
        Ziehe <b class="text-white">Abschlag</b>, <b class="text-[#ff9f43]">Banden-Punkte</b> und <b class="text-sun">Loch</b>.
        Banden-Punkte rasten immer am Bahnrand ein. Winkel an der Bande: Einfall (blau) und Ausfall (grün).
        <template v-if="portal">
          Bei dieser Bahn {{ portal.kind === 'ride' ? 'fährt der Ball durch die' : 'läuft der Ball durch' }} <b class="text-[#c9a7ff]">{{ portal.label || 'einen Tunnel' }}</b>:
          <b class="text-[#c9a7ff]">Einlauf</b> und <b class="text-[#c9a7ff]">Auslauf</b> lassen sich verschieben.
        </template>
      </p>

      <p class="mt-2 text-xs text-white/55" role="status">
        Aktive Linie:
        <b v-if="scene.lineSource === 'local'">Entwurf auf diesem Gerät</b>
        <b v-else-if="scene.lineSource === 'shared'">für alle gespeichert (Admin)</b>
        <b v-else>Standard aus den Bahn-Daten</b>
      </p>

      <p v-if="scene.confidence === 'plan'" class="glass mt-3 p-3 text-sm text-white/75">
        Umriss und Hindernisse stammen aus dem Bauplan (Proportionen gemessen; Massstab: Bahnlänge 9.60 m, Bahnbreite 1 m, Kreis Ø 2 m).
        <template v-if="scene.notes?.length">{{ scene.notes.join(' ') }}</template>
      </p>
      <p v-if="scene.confidence === 'grob'" class="glass mt-3 p-3 text-sm text-[#ffb869]">
        Umriss dieser Bahn ist nur grob nach dem Video skizziert ({{ scene.source?.notes }}).
        Banden, Loch<template v-if="portal">, Einlauf/Auslauf</template> kannst du hier korrigieren; Umriss, Hindernisse und Schanzen
        bitte in <code>src/data/holeScenes/{{ number }}.json</code> anpassen.
      </p>

      <section class="glass mt-3 p-3" aria-label="Spiellinien-Varianten" data-testid="variant-bar">
        <p class="text-xs text-white/60">
          Spiellinie · bis zu {{ VARIANT_MAX }} Varianten pro Bahn (z. B. «Standard», «Sicher», «Risiko»); die erste (★) ist der Standard und wird zuerst gezeigt.
        </p>
        <div class="vchips" role="group" aria-label="Variante wählen">
          <button v-for="v in vars" :key="v.id" type="button" class="vchip" :aria-pressed="v.id === activeId" @click="selectVariant(v.id)">
            {{ v.name }}<span v-if="v.id === vars[0].id" class="star"> ★</span><small> {{ v.id === activeId ? speed : v.speed }}/10</small>
          </button>
        </div>
        <div class="mt-2 flex flex-wrap gap-2">
          <button type="button" class="btn-sm" :disabled="vars.length >= VARIANT_MAX" @click="addVariant">+ Variante</button>
          <button type="button" class="btn-sm" @click="renameVariant">Umbenennen</button>
          <button type="button" class="btn-sm" :disabled="activeId === vars[0].id" @click="makeDefault">Als Standard festlegen</button>
          <button type="button" class="btn-sm" :disabled="vars.length < 2" @click="deleteVariant">Löschen</button>
        </div>
      </section>

      <div ref="fsEl" class="editor-box" :class="{ fs, 'fs-fallback': fs && fallback }">
        <div class="scene-wrap">
          <HoleScene
            v-if="!fs"
            ref="sceneRef" :scene="scene" :line="draft" editable :autoplay="false" :fill="false" :zoomable="true"
            :show-controls="false" :speed="speed" :speed-rough="speedRough" @update:line="onLine"
          />
          <div v-else class="rot" :class="{ on: portraitRotate }" :style="rotStyle">
            <HoleScene
              ref="sceneRef" :scene="scene" :line="draft" editable :autoplay="false" :fill="true" :zoomable="true"
              :show-controls="false" :speed="speed" :speed-rough="speedRough" @update:line="onLine"
            />
          </div>
        </div>

        <div class="toolbar" :class="{ floating: fs }" role="toolbar" aria-label="Werkzeuge">
          <button v-if="!fs" type="button" class="tb primary" @click="enterFs">⛶ Vollbild</button>
          <button v-else type="button" class="tb" @click="exitFs">✕ Schliessen</button>
          <template v-if="fs && vars.length > 1">
            <button v-for="v in vars" :key="v.id" type="button" class="tb" :class="{ primary: v.id === activeId }" @click="selectVariant(v.id)">{{ v.name }}</button>
          </template>
          <button type="button" class="tb save" @click="saveLocal">Lokal speichern</button>
          <button v-if="isAdmin" type="button" class="tb save" :disabled="busy" @click="saveShared">Für alle speichern (Admin)</button>
          <span class="tb-sep" />
          <div class="speed" role="group" aria-label="Stärke 1 bis 10">
            <button type="button" class="tb" aria-label="Stärke verringern" :disabled="speed <= 1" @click="setSpeed(speed - 1)">−</button>
            <input
              class="speed-range" type="range" min="1" max="10" step="1" :value="speed" aria-label="Stärke"
              :style="{ '--p': ((speed - 1) / 9) * 100 + '%' }" @input="setSpeed(Number($event.target.value))"
            >
            <button type="button" class="tb" aria-label="Stärke erhöhen" :disabled="speed >= 10" @click="setSpeed(speed + 1)">+</button>
            <span class="speed-lbl" :class="`sp-${speedWord(speed)}`">{{ speedLabel(speed) }}<small v-if="speedRough"> (grob)</small></span>
          </div>
          <span class="tb-sep" />
          <span class="tb-title">Bahn {{ number }}</span>
          <button type="button" class="tb" aria-label="Verkleinern" @click="sceneRef?.zoomOut()">−</button>
          <button type="button" class="tb zoom" :title="'Zoom zurücksetzen'" @click="sceneRef?.resetZoom()">{{ zoomPct }} %</button>
          <button type="button" class="tb" aria-label="Vergrössern" @click="sceneRef?.zoomIn()">+</button>
          <span class="tb-sep" />
          <button type="button" class="tb" @click="addBank(false)">+ Bande{{ portal ? ' (vor Einlauf)' : '' }}</button>
          <button v-if="portal" type="button" class="tb" @click="addBank(true)">+ Bande (nach Auslauf)</button>
          <button type="button" class="tb" :disabled="!allBanks.length" @click="removeBank">− Bande</button>
          <button type="button" class="tb" @click="suggest">Vorschlag</button>
          <button v-if="portal && portal.exits.length > 1" type="button" class="tb" @click="nextExit">Anderer Auslauf ({{ (draft.portal.exit || 0) + 1 }}/{{ portal.exits.length }})</button>
          <button type="button" class="tb" @click="sceneRef?.restart()">▶ Vorschau</button>
          <button v-if="isAdmin" type="button" class="tb" :disabled="busy || !hasShared" @click="resetShared">Auf Standard zurücksetzen</button>
        </div>
        <p v-if="fs && msg" class="fs-msg" :class="msgError ? 'err' : 'ok'" role="status">{{ msg }}</p>
      </div>
      <p class="mt-2 text-xs text-white/50">Zoomen: Mausrad oder zwei Finger; Verschieben: ziehen (ausserhalb der Punkte).</p>

      <section class="glass mt-4 p-3">

        <ul class="mt-3 space-y-1 text-sm">
          <li v-if="!allBanks.length" class="text-white/60">Direkter Schlag ohne Bande{{ portal ? ' (Abschlag → Einlauf, Auslauf → Loch)' : ': Abschlag → Loch' }}.</li>
          <li v-for="(a, i) in angles" :key="i" class="text-white/80">
            <b>{{ i + 1 }}. Bande</b><template v-if="portal"> ({{ a.after ? 'nach Auslauf' : 'vor Einlauf' }})</template>: Einfall {{ a.incidence.toFixed(1) }}° · Ausfall {{ a.reflection.toFixed(1) }}° (zur Bandennormalen)
            <span v-if="a.diff > 3" class="text-[#ffb869]"> · Δ {{ a.diff.toFixed(1) }}° (Reflexionsgesetz weicht ab)</span>
            <span v-else class="text-mint"> · stimmt</span>
          </li>
          <li v-if="grooveMiss.length" class="text-[#ff8a8a]">⚠ Die Linie muss durch die Führungsrille{{ grooveMiss.length > 1 ? 'n' : '' }} verlaufen (Ball wird dort durchgespielt).</li>
          <li v-if="!inside" class="text-[#ff8a8a]">⚠ Ein Teil der Linie verläuft ausserhalb der Bahn oder durch ein Hindernis.</li>
        </ul>

        <div class="mt-3 flex flex-wrap gap-2">
          <button type="button" class="btn-sm" @click="copyJson">JSON kopieren</button>
          <button type="button" class="btn-sm" @click="reset">Entwurf verwerfen</button>
        </div>
        <p v-if="msg" class="mt-2 text-sm" :class="msgError ? 'text-[#ff8a8a]' : 'text-mint'" role="status">{{ msg }}</p>
        <p class="mt-3 text-xs text-white/50">
          «Lokal speichern» gilt nur auf diesem Gerät.
          <template v-if="isAdmin">«Für alle speichern» legt die Linie als Standard für alle fest (Firestore <code>holeLines/{{ number }}</code>);
            «Auf Standard zurücksetzen» löscht sie wieder.</template>
        </p>
      </section>
    </template>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppIcon from '../components/AppIcon.vue'
import HoleScene from '../components/holes/HoleScene.vue'
import { useRole } from '../composables/useRole'
import { useAuthStore } from '../stores/auth'
import { alertDialog, confirmDialog, promptDialog } from '../lib/dialog'
import { deleteSharedLine, fetchSharedDoc, saveSharedLine, saveSharedVariants } from '../lib/holeLinesDb'
import {
  bankAngles, clearLineLocal, clearVariantsLocal, DEFAULT_VARIANT_NAME, grooveMisses, newVariantId, saveVariantsLocal, VARIANT_MAX, VARIANT_NAME_MAX, variantNameError, variantsError, variantsToDocs, hasScene, holeOf, legsOnSurface, lineToDoc, loadScene, portalOf, saveLineLocal, sharedLineError,
  clearSpeedLocal, isSpeed, saveSpeedLocal, snapToBorder, speedLabel, speedWord, suggestBanks, suggestBanksAfter, suggestLine, suggestSpeed, UNSOLVED_NOTE,
} from '../lib/holeScene'

const route = useRoute()
const router = useRouter()
const { isAdmin } = useRole()
const auth = useAuthStore()
const number = Number(route.params.n)
const missing = !hasScene(number)
const scene = shallowRef(null)
const draft = ref(null)
const sceneRef = ref(null)
const msg = ref('')
const msgError = ref(false)
const busy = ref(false)
const hasShared = ref(false)
// line variants (default first): the draft / speed below always belong to the active one
const vars = ref([])
const activeId = ref('')
let suggestIdx = 0
// ---- strength («Stärke» 1–10) ----------------------------------------------------------------------
const speed = ref(5)
const speedRough = ref(false)
function setSpeed(v) {
  const k = Math.max(1, Math.min(10, Math.round(v)))
  speed.value = k
  speedRough.value = false
  msg.value = ''
}

// ---- fullscreen ------------------------------------------------------------------------------------
// Native Fullscreen API on the editor box; where element fullscreen is missing (iPhone Safari) a fixed
// overlay covers the whole screen instead (CSS fallback).
const fsEl = ref(null)
const fs = ref(false)
const fallback = ref(false)
// Portrait phones in fullscreen: turn the (wide) diagram by 90° so it fills the tall screen.
// Pointer positions are mapped through the SVG's screen CTM, which includes this CSS rotation.
const boxW = ref(0)
const boxH = ref(0)
const portraitRotate = computed(() => fs.value && boxH.value > boxW.value * 1.15)
const rotStyle = computed(() => (portraitRotate.value ? { width: `${boxH.value}px`, height: `${boxW.value}px` } : null))
let bro = null
function measureBox() {
  const el = fsEl.value?.querySelector('.scene-wrap')
  if (el) {
    boxW.value = el.clientWidth
    boxH.value = el.clientHeight
  }
}
const zoomPct = computed(() => Math.round((sceneRef.value?.zoomLevel ?? 1) * 100))
async function enterFs() {
  const el = fsEl.value
  if (!el) return
  fs.value = true
  fallback.value = true
  if (typeof el.requestFullscreen === 'function' && document.fullscreenEnabled !== false) {
    try {
      await el.requestFullscreen({ navigationUI: 'hide' })
      fallback.value = false
    } catch {
      fallback.value = true
    }
  }
  try {
    await screen.orientation?.lock?.('landscape')
  } catch {
    /* not allowed / not supported: both orientations work */
  }
}
async function exitFs() {
  fs.value = false
  fallback.value = false
  if (document.fullscreenElement) {
    try {
      await document.exitFullscreen()
    } catch {
      /* ignore */
    }
  }
  try {
    screen.orientation?.unlock?.()
  } catch {
    /* ignore */
  }
}
function onFsChange() {
  if (!document.fullscreenElement && fs.value && !fallback.value) {
    fs.value = false // left native fullscreen (Esc, system gesture)
    try {
      screen.orientation?.unlock?.()
    } catch {
      /* ignore */
    }
  }
}
function onKey(e) {
  if (e.key === 'Escape' && fs.value) exitFs()
}

const portal = computed(() => (scene.value && draft.value ? portalOf(scene.value, draft.value) : null))
const allBanks = computed(() => (draft.value ? [...draft.value.banks, ...(draft.value.portal ? draft.value.banksAfter || [] : [])] : []))
const angles = computed(() => (scene.value && draft.value && allBanks.value.length ? bankAngles(scene.value, draft.value) : []))
const grooveMiss = computed(() => (scene.value && draft.value ? grooveMisses(scene.value, draft.value) : []))
const inside = computed(() => (scene.value && draft.value ? legsOnSurface(scene.value, draft.value) : true))

const copyLine = (l) => ({
  ...l,
  banks: l.banks.map((b) => [...b]),
  ...(l.portal ? { portal: { ...l.portal }, banksAfter: (l.banksAfter || []).map((b) => [...b]) } : {}),
})
async function load(keepId = '') {
  const sd = await fetchSharedDoc(number)
  hasShared.value = !!sd
  scene.value = await loadScene(number, undefined, { shared: sd ? sd.line : null, sharedVariants: sd ? sd.variants : null })
  if (scene.value) {
    vars.value = scene.value.variants.map((v) => ({
      id: v.id,
      name: v.name,
      line: copyLine(v.line),
      speed: isSpeed(v.speed) ? v.speed : suggestSpeed(scene.value, v.line),
      rough: !!v.speedRough,
    }))
    activate(vars.value.find((v) => v.id === keepId) || vars.value[0])
  }
}
function activate(v) {
  activeId.value = v.id
  draft.value = copyLine(v.line)
  speed.value = v.speed
  speedRough.value = !!v.rough
  suggestIdx = 0
}
/** writes the draft + strength being edited back into the active variant */
function commit() {
  const v = vars.value.find((x) => x.id === activeId.value)
  if (v) {
    v.line = copyLine(draft.value)
    v.speed = speed.value
    v.rough = speedRough.value
  }
}
function selectVariant(id) {
  if (id === activeId.value) return
  commit()
  const v = vars.value.find((x) => x.id === id)
  if (v) {
    activate(v)
    msg.value = ''
  }
}
async function askName(title, value, others) {
  return promptDialog({
    title,
    value,
    confirmText: 'OK',
    inputAttributes: { maxlength: String(VARIANT_NAME_MAX) },
    validate: (t) => variantNameError(t, others),
  })
}
async function addVariant() {
  if (vars.value.length >= VARIANT_MAX) return say(`Höchstens ${VARIANT_MAX} Varianten pro Bahn.`, true)
  commit()
  const names = vars.value.map((v) => v.name)
  const suggestion = ['Sicher', 'Risiko', 'Variante'].find((n) => !names.includes(n)) || `Variante ${vars.value.length + 1}`
  const name = await askName('Neue Variante (Kopie der aktuellen Linie)', suggestion, names)
  if (name === null) return
  const v = { id: newVariantId(), name: name.trim(), line: copyLine(draft.value), speed: speed.value, rough: speedRough.value }
  vars.value = [...vars.value, v]
  activate(v)
  say(`Variante «${v.name}» angelegt (Kopie der Linie) – jetzt anpassen und speichern.`)
}
async function renameVariant() {
  const v = vars.value.find((x) => x.id === activeId.value)
  if (!v) return
  const name = await askName('Variante umbenennen', v.name, vars.value.filter((x) => x !== v).map((x) => x.name))
  if (name === null) return
  v.name = name.trim()
  say('Umbenannt.')
}
function makeDefault() {
  commit()
  const v = vars.value.find((x) => x.id === activeId.value)
  if (!v || v === vars.value[0]) return
  vars.value = [v, ...vars.value.filter((x) => x !== v)]
  say(`«${v.name}» ist jetzt der Standard und wird zuerst gezeigt.`)
}
async function deleteVariant() {
  if (vars.value.length < 2) return
  const v = vars.value.find((x) => x.id === activeId.value)
  const ok = await confirmDialog({ title: `Variante «${v.name}» löschen?`, text: v === vars.value[0] ? 'Die nächste Variante wird zum Standard.' : undefined, confirmText: 'Löschen', danger: true })
  if (!ok) return
  const idx = vars.value.indexOf(v)
  vars.value = vars.value.filter((x) => x !== v)
  activate(vars.value[Math.min(idx, vars.value.length - 1)])
  say('Variante gelöscht (erst «Speichern» macht es gültig).')
}
/** documents of all variants (default first); error text for the first invalid one */
function variantDocs() {
  commit()
  const docs = variantsToDocs(vars.value)
  const err = variantsError(scene.value, docs)
  const off = vars.value.find((v) => !legsOnSurface(scene.value, v.line))
  return { docs, err: err || (off ? `Variante «${off.name}»: Die Linie verläuft ausserhalb der Bahn oder durch ein Hindernis.` : '') }
}
onMounted(() => {
  if (!missing) load()
  document.addEventListener('fullscreenchange', onFsChange)
  window.addEventListener('keydown', onKey)
  window.addEventListener('resize', measureBox)
  if (typeof ResizeObserver === 'function' && fsEl.value) {
    bro = new ResizeObserver(measureBox)
    bro.observe(fsEl.value)
  }
})
watch([fs, scene], () => setTimeout(measureBox, 50))
onBeforeUnmount(() => {
  document.removeEventListener('fullscreenchange', onFsChange)
  window.removeEventListener('keydown', onKey)
  if (fs.value) exitFs()
  window.removeEventListener('resize', measureBox)
  bro?.disconnect()
})

function say(text, error = false) {
  msg.value = text
  msgError.value = error
}
function onLine(l) {
  draft.value = l
  msg.value = ''
}
function addBank(after) {
  const d = draft.value
  const cands = after ? suggestBanksAfter(scene.value, d) : suggestBanks(scene.value, d)
  const taken = allBanks.value
  const cand = cands.find((c) => !taken.some((b) => Math.hypot(b[0] - c.point[0], b[1] - c.point[1]) < 40))
  let point = cand && cand.point
  const po = portal.value
  if (!point) {
    const a = after ? (d.banksAfter || []).at(-1) || po.exit : d.banks.at(-1) || d.tee
    const h = after || !po ? holeOf(scene.value, d) : po.entry
    point = snapToBorder(scene.value, [(a[0] + h[0]) / 2, (a[1] + h[1]) / 2]).point
  }
  if (after) onLine({ ...d, banksAfter: [...(d.banksAfter || []), point], example: false })
  else onLine({ ...d, banks: [...d.banks, point], example: false })
}
function removeBank() {
  const d = draft.value
  if (d.portal && (d.banksAfter || []).length) onLine({ ...d, banksAfter: d.banksAfter.slice(0, -1), example: false })
  else onLine({ ...d, banks: d.banks.slice(0, -1), example: false })
}
function suggest() {
  const d = { ...draft.value, banks: [], ...(draft.value.portal ? { banksAfter: [] } : {}) }
  delete d.unsolved
  // first press: best valid line (direct > 1 bank > 2 banks, obstacles respected); further presses cycle
  // through the other one-bank mirror candidates
  const best = suggestLine(scene.value, d)
  if (!best.ok) {
    say(`${UNSOLVED_NOTE}.`, true)
    return
  }
  const k = suggestIdx++
  const before = suggestBanks(scene.value, d)
  const after = d.portal ? suggestBanksAfter(scene.value, d) : []
  let l = best.line
  if (k > 0 && (before.length || after.length)) {
    const pick = (c, fallback) => (c.length ? [c[(k - 1) % c.length].point] : fallback)
    l = { ...l, banks: pick(before, l.banks) }
    if (d.portal) l.banksAfter = pick(after, l.banksAfter)
    if (!legsOnSurface(scene.value, l)) l = best.line
  }
  l = { ...l, example: false }
  delete l.note
  onLine(l)
  applySpeedSuggestion(l)
  const n = l.banks.length + (l.banksAfter || []).length
  say(n ? `Vorschlag mit ${n} Bande${n > 1 ? 'n' : ''}. Empfehlung: ${speedLabel(speed.value)}.` : `Direkte Linie ohne Bande ist möglich. Empfehlung: ${speedLabel(speed.value)}.`)
}
/** The mirror suggestion also recommends a strength (length + banks + ramps / tunnels). */
function applySpeedSuggestion(l) {
  speed.value = suggestSpeed(scene.value, l)
  speedRough.value = true
}
function nextExit() {
  const d = draft.value
  const n = portal.value.exits.length
  onLine({ ...d, portal: { id: d.portal.id, exit: ((d.portal.exit || 0) + 1) % n, ...(d.portal.entry ? { entry: d.portal.entry } : {}) }, banksAfter: [], example: false })
}
function saveLocal() {
  const { docs, err } = variantDocs()
  if (err) return say(err, true)
  saveVariantsLocal(number, docs)
  clearLineLocal(number)
  clearSpeedLocal(number)
  scene.value = { ...scene.value, line: vars.value[0].line, lineSource: 'local' }
  say(`Lokal gespeichert (${docs.length} Variante${docs.length > 1 ? 'n' : ''}) – die Bahn zeigt jetzt diese Linien (nur auf diesem Gerät).`)
}
const isDenied = (e) => !!e && (e.code === 'permission-denied' || /permission/i.test(e.message || ''))
async function saveShared() {
  commit()
  // one unnamed «Standard» variant = the classic single line (works with the rules that are live today)
  if (vars.value.length === 1 && vars.value[0].name === DEFAULT_VARIANT_NAME) return saveSharedSingle()
  return saveSharedMulti()
}
async function saveSharedMulti() {
  const { docs, err } = variantDocs()
  if (err) return say(err, true)
  const ok = await confirmDialog({
    title: 'Varianten für alle speichern?',
    text: `Alle sehen bei Bahn ${number} danach: ${docs.map((d, i) => `${d.name}${i === 0 ? ' (Standard)' : ''} · Stärke ${d.line.speed}`).join(', ')}.`,
    confirmText: 'Für alle speichern',
  })
  if (!ok) return
  busy.value = true
  try {
    await saveSharedVariants(number, docs, auth.user?.uid)
    clearVariantsLocal(number)
    clearLineLocal(number)
    clearSpeedLocal(number)
    await load(activeId.value)
    say(`Für alle gespeichert (${docs.length} Varianten).`)
  } catch (e) {
    // The deployed Firestore rules do not know variants until they are published: keep everything on this device + tell why.
    const text = isDenied(e)
      ? 'Mehrere Varianten für alle speichern ist noch nicht freigeschaltet (die Firestore-Regeln dafür sind noch nicht veröffentlicht). Die Varianten sind lokal auf diesem Gerät gespeichert und gelten nur hier.'
      : e?.message || 'Speichern fehlgeschlagen.'
    saveVariantsLocal(number, docs)
    scene.value = { ...scene.value, lineSource: 'local' }
    say(text, true)
    alertDialog({ text, icon: 'error' })
  } finally {
    busy.value = false
  }
}
async function saveSharedSingle() {
  const doc = lineToDoc({ ...draft.value, example: false, speed: speed.value })
  const err = sharedLineError(scene.value, doc)
  if (err) return say(err, true)
  if (!inside.value) return say('Die Linie verläuft ausserhalb der Bahn oder durch ein Hindernis – bitte zuerst korrigieren.', true)
  const ok = await confirmDialog({ title: `Linie für alle speichern?`, text: `Alle sehen bei Bahn ${number} danach diese Linie und ${speedLabel(speed.value)}.`, confirmText: 'Für alle speichern' })
  if (!ok) return
  busy.value = true
  try {
    let speedShared = true
    try {
      await saveSharedLine(number, doc, auth.user?.uid)
    } catch (e) {
      // The deployed rules may not allow `line.speed` yet: save the line without it, keep the strength on this device.
      if (!isDenied(e) || doc.speed === undefined) throw e
      const withoutSpeed = { ...doc }
      delete withoutSpeed.speed
      await saveSharedLine(number, withoutSpeed, auth.user?.uid)
      speedShared = false
    }
    clearLineLocal(number)
    if (speedShared) clearSpeedLocal(number)
    else saveSpeedLocal(number, speed.value)
    const keepSpeed = speed.value
    const keepRough = speedRough.value
    await load()
    if (!speedShared) {
      speed.value = keepSpeed
      speedRough.value = keepRough
      say('Linie für alle gespeichert. Die Stärke konnte noch nicht für alle gespeichert werden (Firestore-Regeln erlauben das Feld noch nicht) – sie bleibt auf diesem Gerät gespeichert.')
    } else say('Für alle gespeichert (Linie und Stärke).')
  } catch (e) {
    const text = isDenied(e)
      ? 'Speichern für alle ist noch nicht freigeschaltet (Firestore-Regeln). Die Linie bleibt lokal auf diesem Gerät.'
      : e?.message || 'Speichern fehlgeschlagen.'
    saveLineLocal(number, { ...draft.value, speed: speed.value })
    saveSpeedLocal(number, speed.value)
    say(text, true)
    alertDialog({ text, icon: 'error' })
  } finally {
    busy.value = false
  }
}
async function resetShared() {
  const ok = await confirmDialog({ title: 'Auf Standard zurücksetzen?', text: `Die für alle gespeicherte Linie von Bahn ${number} wird gelöscht.`, confirmText: 'Zurücksetzen', danger: true })
  if (!ok) return
  busy.value = true
  try {
    await deleteSharedLine(number)
    clearLineLocal(number)
    clearVariantsLocal(number)
    clearSpeedLocal(number)
    await load()
    say('Auf die Standard-Linie zurückgesetzt (für alle).')
  } catch (e) {
    const text = e?.code === 'permission-denied' ? 'Zurücksetzen ist noch nicht freigeschaltet (Firestore-Regeln).' : e?.message || 'Zurücksetzen fehlgeschlagen.'
    say(text, true)
    alertDialog({ text, icon: 'error' })
  } finally {
    busy.value = false
  }
}
async function copyJson() {
  const json = JSON.stringify(lineToDoc({ ...draft.value, example: false }), null, 1)
  try {
    await navigator.clipboard.writeText(json)
    say('JSON in die Zwischenablage kopiert.')
  } catch {
    say(json)
  }
}
async function reset() {
  clearLineLocal(number)
  clearVariantsLocal(number)
  clearSpeedLocal(number)
  await load()
  say('Entwurf verworfen.')
}
</script>

<style scoped>
.vchips { display: flex; flex-wrap: wrap; gap: 0.4rem; margin-top: 0.5rem; }
.vchip { padding: 0.35rem 0.85rem; border-radius: 9999px; font-size: 0.82rem; font-weight: 700; background: rgba(255, 255, 255, 0.08); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.12); }
.vchip small { font-weight: 600; color: rgba(255, 255, 255, 0.6); margin-left: 0.35em; }
.vchip .star { color: #ffd23f; margin-left: 0.2em; }
.vchip[aria-pressed='true'] { background: rgba(93, 255, 170, 0.18); box-shadow: inset 0 0 0 1px rgba(93, 255, 170, 0.55); }
.btn-sm {
  padding: 0.45rem 0.9rem; border-radius: 9999px; font-size: 0.8rem; font-weight: 700;
  background: rgba(255, 255, 255, 0.1); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.12);
}
.btn-sm:disabled { opacity: 0.4; }
.btn-sm.primary { background: #ffd23f; color: #1b1300; box-shadow: none; }

/* larger diagram in normal mode: the whole content width (the page is otherwise 36rem) */
.editor-page { max-width: 80rem; }
.editor-box { position: relative; margin-top: 1rem; display: flex; flex-direction: column; gap: 0.5rem; }
.scene-wrap { min-height: 0; position: relative; }
.rot { width: 100%; height: 100%; }
.rot.on { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%) rotate(90deg); transform-origin: center; }
.toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem; }
.tb-title { display: none; font-weight: 800; margin-right: 0.3rem; }
.tb {
  padding: 0.45rem 0.85rem; border-radius: 9999px; font-size: 0.8rem; font-weight: 700; color: #fff;
  background: rgba(255, 255, 255, 0.1); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.14);
}
.tb:disabled { opacity: 0.4; }
.tb.primary, .tb.save { background: #ffd23f; color: #1b1300; box-shadow: none; }
.tb.zoom { min-width: 3.6rem; font-variant-numeric: tabular-nums; }
.tb-sep { width: 1px; height: 1.4rem; background: rgba(255, 255, 255, 0.18); margin: 0 0.15rem; }

/* fullscreen (native or CSS fallback overlay) */
.editor-box.fs { margin: 0; background: #0f1713; padding: max(0.4rem, env(safe-area-inset-top, 0px)) max(0.4rem, env(safe-area-inset-right, 0px)) max(0.4rem, env(safe-area-inset-bottom, 0px)) max(0.4rem, env(safe-area-inset-left, 0px)); }
.editor-box.fs-fallback { position: fixed; inset: 0; z-index: 1200; }
.editor-box.fs:fullscreen { width: 100vw; height: 100vh; }
.editor-box.fs .scene-wrap { flex: 1 1 auto; min-height: 0; }
.editor-box.fs .tb-title { display: inline; }
.toolbar.floating {
  position: absolute; left: 50%; transform: translateX(-50%); bottom: max(0.6rem, env(safe-area-inset-bottom, 0px));
  width: max-content; max-width: calc(100% - 1.2rem); padding: 0.35rem 0.5rem; border-radius: 1rem; flex-wrap: wrap; justify-content: center;
  background: rgba(12, 20, 16, 0.82); backdrop-filter: blur(8px); box-shadow: 0 6px 24px rgba(0, 0, 0, 0.35);
  scrollbar-width: none; z-index: 2;
}
.toolbar.floating .tb { white-space: nowrap; }
.fs-msg {
  position: absolute; top: max(0.6rem, env(safe-area-inset-top, 0px)); left: 50%; transform: translateX(-50%);
  padding: 0.35rem 0.9rem; border-radius: 9999px; font-size: 0.8rem; font-weight: 700; z-index: 2;
  background: rgba(12, 20, 16, 0.85);
}
.fs-msg.ok { color: #5dffaa; }
.fs-msg.err { color: #ff8a8a; }
/* landscape phones: toolbar on the right side so the (wide) diagram keeps the full height */
@media (orientation: landscape) and (max-height: 520px) {
  .editor-box.fs { flex-direction: row; }
  .toolbar.floating {
    position: static; transform: none; flex-direction: column; align-items: stretch; justify-content: flex-start; flex-wrap: nowrap;
    width: 9.5rem; max-width: 9.5rem; overflow-y: auto;
  }
  .toolbar.floating .tb { padding: 0.3rem 0.5rem; font-size: 0.74rem; white-space: normal; }
  .toolbar.floating .tb-sep { display: none; }
  .toolbar.floating .tb-title { display: none; }
  .toolbar.floating { gap: 0.3rem; }
}
code { font-size: 0.85em; color: #ffd23f; }
.speed { display: inline-flex; align-items: center; gap: 0.35rem; }
.speed-range { width: 7.5rem; accent-color: #ffd23f; height: 1.6rem; }
.speed-lbl { font-size: 0.8rem; font-weight: 800; white-space: nowrap; color: #fff; }
.speed-lbl small { font-weight: 600; color: #ffb869; }
.sp-sanft { color: #9be7ff; }
.sp-mittel { color: #ffd23f; }
.sp-kräftig { color: #ff9d6e; }
@media (orientation: landscape) and (max-height: 520px) {
  .editor-box.fs .speed { flex-wrap: wrap; justify-content: center; max-width: 100%; }
  .editor-box.fs .speed-range { width: 3.4rem; min-width: 0; }
  .editor-box.fs .speed-lbl { white-space: normal; text-align: center; line-height: 1.2; }
}
</style>
