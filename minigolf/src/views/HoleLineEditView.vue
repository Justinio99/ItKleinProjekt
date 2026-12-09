<template>
  <div class="page">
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
          Bei dieser Bahn läuft der Ball durch <b class="text-[#c9a7ff]">{{ portal.label || 'einen Tunnel' }}</b>:
          <b class="text-[#c9a7ff]">Einlauf</b> und <b class="text-[#c9a7ff]">Auslauf</b> lassen sich verschieben.
        </template>
      </p>

      <p class="mt-2 text-xs text-white/55" role="status">
        Aktive Linie:
        <b v-if="scene.lineSource === 'local'">Entwurf auf diesem Gerät</b>
        <b v-else-if="scene.lineSource === 'shared'">für alle gespeichert (Admin)</b>
        <b v-else>Standard aus den Bahn-Daten</b>
      </p>

      <p v-if="scene.confidence === 'grob'" class="glass mt-3 p-3 text-sm text-[#ffb869]">
        Umriss dieser Bahn ist nur grob nach dem Video skizziert ({{ scene.source?.notes }}).
        Banden, Loch<template v-if="portal">, Einlauf/Auslauf</template> kannst du hier korrigieren; Umriss, Hindernisse und Schanzen
        bitte in <code>src/data/holeScenes/{{ number }}.json</code> anpassen.
      </p>

      <div class="mt-4">
        <HoleScene ref="sceneRef" :scene="scene" :line="draft" editable :autoplay="false" @update:line="onLine" />
      </div>

      <section class="glass mt-4 p-3">
        <div class="flex flex-wrap gap-2">
          <button type="button" class="btn-sm" @click="addBank(false)">+ Bande{{ portal ? ' (vor Einlauf)' : '' }}</button>
          <button v-if="portal" type="button" class="btn-sm" @click="addBank(true)">+ Bande (nach Auslauf)</button>
          <button type="button" class="btn-sm" :disabled="!allBanks.length" @click="removeBank">Letzte Bande entfernen</button>
          <button type="button" class="btn-sm" @click="suggest">Vorschlag (Spiegelmethode)</button>
          <button v-if="portal && portal.exits.length > 1" type="button" class="btn-sm" @click="nextExit">Anderer Auslauf ({{ (draft.portal.exit || 0) + 1 }}/{{ portal.exits.length }})</button>
          <button type="button" class="btn-sm" @click="sceneRef?.restart()">Vorschau abspielen</button>
        </div>

        <ul class="mt-3 space-y-1 text-sm">
          <li v-if="!allBanks.length" class="text-white/60">Direkter Schlag ohne Bande{{ portal ? ' (Abschlag → Einlauf, Auslauf → Loch)' : ': Abschlag → Loch' }}.</li>
          <li v-for="(a, i) in angles" :key="i" class="text-white/80">
            <b>{{ i + 1 }}. Bande</b><template v-if="portal"> ({{ a.after ? 'nach Auslauf' : 'vor Einlauf' }})</template>: Einfall {{ a.incidence.toFixed(1) }}° · Ausfall {{ a.reflection.toFixed(1) }}° (zur Bandennormalen)
            <span v-if="a.diff > 3" class="text-[#ffb869]"> · Δ {{ a.diff.toFixed(1) }}° (Reflexionsgesetz weicht ab)</span>
            <span v-else class="text-mint"> · stimmt</span>
          </li>
          <li v-if="!inside" class="text-[#ff8a8a]">⚠ Ein Teil der Linie verläuft ausserhalb der Bahn oder durch ein Hindernis.</li>
        </ul>

        <div class="mt-3 flex flex-wrap gap-2">
          <button type="button" class="btn-sm primary" @click="saveLocal">Lokal speichern</button>
          <button v-if="isAdmin" type="button" class="btn-sm primary" :disabled="busy" @click="saveShared">Für alle speichern (Admin)</button>
          <button v-if="isAdmin" type="button" class="btn-sm" :disabled="busy || !hasShared" @click="resetShared">Auf Standard zurücksetzen</button>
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
import { computed, onMounted, ref, shallowRef } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppIcon from '../components/AppIcon.vue'
import HoleScene from '../components/holes/HoleScene.vue'
import { useRole } from '../composables/useRole'
import { useAuthStore } from '../stores/auth'
import { alertDialog, confirmDialog } from '../lib/dialog'
import { deleteSharedLine, fetchSharedLine, saveSharedLine } from '../lib/holeLinesDb'
import {
  bankAngles, clearLineLocal, hasScene, holeOf, legsOnSurface, lineToDoc, loadScene, portalOf, saveLineLocal, sharedLineError,
  snapToBorder, suggestBanks, suggestBanksAfter,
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
let suggestIdx = 0

const portal = computed(() => (scene.value && draft.value ? portalOf(scene.value, draft.value) : null))
const allBanks = computed(() => (draft.value ? [...draft.value.banks, ...(draft.value.portal ? draft.value.banksAfter || [] : [])] : []))
const angles = computed(() => (scene.value && draft.value && allBanks.value.length ? bankAngles(scene.value, draft.value) : []))
const inside = computed(() => (scene.value && draft.value ? legsOnSurface(scene.value, draft.value) : true))

const copyLine = (l) => ({
  ...l,
  banks: l.banks.map((b) => [...b]),
  ...(l.portal ? { portal: { ...l.portal }, banksAfter: (l.banksAfter || []).map((b) => [...b]) } : {}),
})
async function load() {
  const shared = await fetchSharedLine(number)
  hasShared.value = !!shared
  scene.value = await loadScene(number, undefined, { shared })
  if (scene.value) draft.value = copyLine(scene.value.line)
}
onMounted(() => {
  if (!missing) load()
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
  const before = suggestBanks(scene.value, d)
  const after = d.portal ? suggestBanksAfter(scene.value, d) : []
  if (!before.length && !after.length) {
    // a straight part needs no bank: check whether the whole line is fine without
    if (legsOnSurface(scene.value, d)) {
      onLine({ ...d, example: false })
      say('Direkte Linie ohne Bande ist möglich.')
    } else say('Kein gültiger Banden-Punkt für diese Lage gefunden.', true)
    return
  }
  const k = suggestIdx++
  const pick = (c, direct) => (direct ? [] : c.length ? [c[k % c.length].point] : [])
  // per part: use no bank when the straight part is already free
  const po = portalOf(scene.value, d)
  const directBefore = legsOnSurface(scene.value, { ...d, portal: undefined, hole: po ? po.entry : d.hole })
  const l = { ...d, banks: pick(before, directBefore && k % 2 === 0), example: false }
  if (d.portal) l.banksAfter = pick(after, false)
  onLine(l)
}
function nextExit() {
  const d = draft.value
  const n = portal.value.exits.length
  onLine({ ...d, portal: { id: d.portal.id, exit: ((d.portal.exit || 0) + 1) % n, ...(d.portal.entry ? { entry: d.portal.entry } : {}) }, banksAfter: [], example: false })
}
function saveLocal() {
  saveLineLocal(number, draft.value)
  scene.value = { ...scene.value, line: draft.value, lineSource: 'local' }
  say('Lokal gespeichert – die Bahn zeigt jetzt diese Linie (nur auf diesem Gerät).')
}
async function saveShared() {
  const doc = lineToDoc({ ...draft.value, example: false })
  const err = sharedLineError(scene.value, doc)
  if (err) return say(err, true)
  if (!inside.value) return say('Die Linie verläuft ausserhalb der Bahn oder durch ein Hindernis – bitte zuerst korrigieren.', true)
  const ok = await confirmDialog({ title: `Linie für alle speichern?`, text: `Alle sehen bei Bahn ${number} danach diese Linie.`, confirmText: 'Für alle speichern' })
  if (!ok) return
  busy.value = true
  try {
    await saveSharedLine(number, doc, auth.user?.uid)
    clearLineLocal(number)
    await load()
    say('Für alle gespeichert.')
  } catch (e) {
    const denied = e && (e.code === 'permission-denied' || /permission/i.test(e.message || ''))
    const text = denied
      ? 'Speichern für alle ist noch nicht freigeschaltet (Firestore-Regeln). Die Linie bleibt lokal auf diesem Gerät.'
      : e?.message || 'Speichern fehlgeschlagen.'
    saveLineLocal(number, draft.value)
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
  await load()
  say('Entwurf verworfen.')
}
</script>

<style scoped>
.btn-sm {
  padding: 0.45rem 0.9rem; border-radius: 9999px; font-size: 0.8rem; font-weight: 700;
  background: rgba(255, 255, 255, 0.1); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.12);
}
.btn-sm:disabled { opacity: 0.4; }
.btn-sm.primary { background: #ffd23f; color: #1b1300; box-shadow: none; }
code { font-size: 0.85em; color: #ffd23f; }
</style>
