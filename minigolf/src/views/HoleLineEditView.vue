<template>
  <div class="page">
    <header class="flex items-center gap-3">
      <button type="button" class="icon-btn" aria-label="Zurück" @click="router.push('/bahnen')">
        <AppIcon name="left" :size="22" />
      </button>
      <div>
        <p class="kicker">Admin</p>
        <h1 class="text-3xl font-bold">Bande &amp; Linie · Bahn {{ number }}</h1>
      </div>
    </header>

    <div v-if="!can('holes.edit')" class="glass mt-5 p-5 text-center text-white/60">
      Nur Admins können die Linie bearbeiten.
    </div>
    <div v-else-if="missing" class="glass mt-5 p-5 text-center text-white/60">
      Für Bahn {{ number }} gibt es noch keine Bahn-Daten (Umriss). Siehe <code>src/data/holeScenes/</code>.
    </div>
    <template v-else-if="scene && draft">
      <p class="mt-3 text-sm text-white/65">
        Ziehe <b class="text-white">Abschlag</b>, <b class="text-[#ff9f43]">Banden-Punkte</b> und <b class="text-sun">Loch</b>.
        Banden-Punkte rasten immer am Bahnrand ein. Winkel an der Bande: Einfall (blau) und Ausfall (grün).
      </p>

      <p v-if="scene.confidence === 'grob'" class="glass mt-3 p-3 text-sm text-[#ffb869]">
        Umriss dieser Bahn ist nur grob nach dem Video skizziert ({{ scene.source?.notes }}).
        Banden und Loch kannst du hier korrigieren; den Umriss selbst bitte in <code>src/data/holeScenes/{{ number }}.json</code> anpassen.
      </p>

      <div class="mt-4">
        <HoleScene ref="sceneRef" :scene="scene" :line="draft" editable :autoplay="false" @update:line="onLine" />
      </div>

      <section class="glass mt-4 p-3">
        <div class="flex flex-wrap gap-2">
          <button type="button" class="btn-sm" @click="addBank">+ Bande</button>
          <button type="button" class="btn-sm" :disabled="!draft.banks.length" @click="removeBank">Letzte Bande entfernen</button>
          <button type="button" class="btn-sm" @click="suggest">Vorschlag (Spiegelmethode)</button>
          <button type="button" class="btn-sm" @click="sceneRef?.restart()">Vorschau abspielen</button>
        </div>

        <ul class="mt-3 space-y-1 text-sm">
          <li v-if="!draft.banks.length" class="text-white/60">Direkter Schlag ohne Bande: Abschlag → Loch.</li>
          <li v-for="(a, i) in angles" :key="i" class="text-white/80">
            <b>{{ i + 1 }}. Bande</b>: Einfall {{ a.incidence.toFixed(1) }}° · Ausfall {{ a.reflection.toFixed(1) }}° (zur Bandennormalen)
            <span v-if="a.diff > 3" class="text-[#ffb869]"> · Δ {{ a.diff.toFixed(1) }}° (Reflexionsgesetz weicht ab)</span>
            <span v-else class="text-mint"> · stimmt</span>
          </li>
          <li v-if="!inside" class="text-[#ff8a8a]">⚠ Ein Teil der Linie verläuft ausserhalb der Bahn.</li>
        </ul>

        <div class="mt-3 flex flex-wrap gap-2">
          <button type="button" class="btn-sm primary" @click="saveLocal">Lokal speichern</button>
          <button type="button" class="btn-sm" @click="copyJson">JSON kopieren</button>
          <button type="button" class="btn-sm" @click="reset">Zurücksetzen</button>
        </div>
        <p v-if="msg" class="mt-2 text-sm text-mint" role="status">{{ msg }}</p>
        <p class="mt-3 text-xs text-white/50">
          Prototyp: «Lokal speichern» gilt nur auf diesem Gerät. Später wird dieselbe Linie als
          <code>holes/{{ number }}.line</code> in Firestore gespeichert (Format: siehe «JSON kopieren»).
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
import {
  bankAngles, clearLineLocal, hasScene, legsOnSurface, lineToDoc, loadScene, saveLineLocal, snapToBorder, suggestBanks,
} from '../lib/holeScene'

const route = useRoute()
const router = useRouter()
const { can } = useRole()
const number = Number(route.params.n)
const missing = !hasScene(number)
const scene = shallowRef(null)
const draft = ref(null)
const sceneRef = ref(null)
const msg = ref('')
let suggestIdx = 0

const angles = computed(() => (scene.value && draft.value && draft.value.banks.length ? bankAngles(scene.value, draft.value) : []))
const inside = computed(() => (scene.value && draft.value ? legsOnSurface(scene.value, draft.value) : true))

async function load() {
  scene.value = await loadScene(number)
  if (scene.value) draft.value = { ...scene.value.line, banks: scene.value.line.banks.map((b) => [...b]) }
}
onMounted(() => {
  if (!missing) load()
})

function onLine(l) {
  draft.value = l
  msg.value = ''
}
function addBank() {
  const cands = suggestBanks(scene.value, draft.value)
  const taken = draft.value.banks
  const cand = cands.find((c) => !taken.some((b) => Math.hypot(b[0] - c.point[0], b[1] - c.point[1]) < 40))
  let point = cand && cand.point
  if (!point) {
    const a = draft.value.banks.at(-1) || draft.value.tee
    const h = draft.value.hole || scene.value.hole.at
    point = snapToBorder(scene.value, [(a[0] + h[0]) / 2, (a[1] + h[1]) / 2]).point
  }
  onLine({ ...draft.value, banks: [...taken, point], example: false })
}
function removeBank() {
  onLine({ ...draft.value, banks: draft.value.banks.slice(0, -1), example: false })
}
function suggest() {
  const cands = suggestBanks(scene.value, { ...draft.value, banks: [] })
  if (!cands.length) {
    msg.value = 'Kein gültiger Banden-Punkt für diese Lage gefunden.'
    return
  }
  const c = cands[suggestIdx++ % cands.length]
  onLine({ ...draft.value, banks: [c.point], example: false })
}
function saveLocal() {
  saveLineLocal(number, draft.value)
  msg.value = 'Lokal gespeichert – die Bahn zeigt jetzt diese Linie (nur auf diesem Gerät).'
}
async function copyJson() {
  const json = JSON.stringify(lineToDoc({ ...draft.value, example: false }), null, 1)
  try {
    await navigator.clipboard.writeText(json)
    msg.value = 'JSON in die Zwischenablage kopiert.'
  } catch {
    msg.value = json
  }
}
async function reset() {
  clearLineLocal(number)
  await load()
  msg.value = 'Auf die Standard-Linie zurückgesetzt.'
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
