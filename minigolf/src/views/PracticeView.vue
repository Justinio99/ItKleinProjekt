<template>
  <div class="page">
    <!-- ============================================================ setup / overview -->
    <template v-if="screen === 'setup'">
      <header class="flex items-end justify-between gap-3">
        <div>
          <p class="kicker">Üben ohne Wertung</p>
          <h1 class="text-4xl font-bold">Training</h1>
        </div>
        <span class="grid h-12 w-12 place-items-center rounded-2xl bg-sun/15 text-2xl" aria-hidden="true">🏋️</span>
      </header>
      <p class="mt-2 text-sm text-white/55">
        Wähle eine oder mehrere Bahnen und spiele sie so oft du willst. Trainings zählen
        <b class="text-white/80">nicht</b> für Statistik, Handicap, Ranglisten oder Saison.
      </p>

      <!-- resume running session -->
      <section v-if="practice.hasActive" class="glass mt-4 p-4 ring-1 !ring-sun/30 anim-rise" data-testid="practice-resume">
        <div class="flex items-center gap-3">
          <span class="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-sun text-ink"><AppIcon name="play" :size="22" /></span>
          <div class="min-w-0 flex-1">
            <p class="font-display text-lg font-bold leading-tight">Laufendes Training</p>
            <p class="text-sm text-white/55">
              Bahn{{ practice.active.holes.length > 1 ? 'en' : '' }} {{ holesLabel(practice.active.holes) }} ·
              {{ practice.active.attempts.length }} {{ practice.active.attempts.length === 1 ? 'Versuch' : 'Versuche' }}
            </p>
          </div>
        </div>
        <div class="mt-3 grid grid-cols-[1fr_auto] gap-2">
          <button type="button" class="btn btn-sun" @click="resume">Fortsetzen <AppIcon name="right" :size="20" /></button>
          <button type="button" class="btn btn-ghost !px-4" @click="finishActive">Beenden</button>
        </div>
      </section>

      <!-- setup -->
      <section v-else class="glass mt-4 p-4 anim-rise">
        <div class="flex items-center justify-between gap-2">
          <h2 class="font-display text-lg font-bold">Welche Bahnen?</h2>
          <div class="flex gap-1.5">
            <button type="button" class="mini" @click="pickAll">Alle</button>
            <button type="button" class="mini" :disabled="!selected.length" @click="selected = []">Keine</button>
          </div>
        </div>
        <div class="holes mt-3" role="group" aria-label="Bahnen auswählen">
          <button
            v-for="n in 18"
            :key="n"
            type="button"
            class="hole"
            :class="{ on: selected.includes(n) }"
            :aria-pressed="selected.includes(n)"
            @click="toggleHole(n)"
          >{{ n }}</button>
        </div>

        <div class="mt-4 flex items-center justify-between gap-3">
          <div class="min-w-0">
            <p class="font-display font-bold">Erfolg bei</p>
            <p class="text-xs text-white/50">Versuch gilt als Erfolg bei höchstens {{ target }} {{ target === 1 ? 'Schlag' : 'Schlägen' }}</p>
          </div>
          <div class="seg" role="radiogroup" aria-label="Ziel für Erfolg">
            <button
              v-for="n in 6"
              :key="n"
              type="button"
              role="radio"
              class="seg-btn"
              :class="{ on: target === n }"
              :aria-checked="target === n"
              @click="target = n"
            >≤{{ n }}</button>
          </div>
        </div>

        <button type="button" class="btn btn-primary w-full mt-4 !py-4 text-lg font-display" :disabled="!selected.length" @click="startNew">
          <AppIcon name="play" :size="22" />
          {{ selected.length ? `Training starten (${selected.length} ${selected.length === 1 ? 'Bahn' : 'Bahnen'})` : 'Bahn wählen' }}
        </button>
      </section>

      <nav class="tabs mt-5" role="tablist" aria-label="Training-Bereiche">
        <button v-for="t in tabs" :key="t.value" type="button" role="tab" class="tab" :class="{ on: tab === t.value }" :aria-selected="tab === t.value" @click="tab = t.value">
          {{ t.label }}
        </button>
      </nav>

      <!-- overview per hole -->
      <section v-if="tab === 'bahnen'" class="mt-3" aria-label="Auswertung pro Bahn">
        <div v-if="totals.attempts" class="glass p-3 grid grid-cols-4 gap-2 text-center">
          <div><p class="kpi">{{ totals.sessions }}</p><p class="lbl">{{ totals.sessions === 1 ? 'Training' : 'Trainings' }}</p></div>
          <div><p class="kpi">{{ totals.attempts }}</p><p class="lbl">Versuche</p></div>
          <div><p class="kpi">{{ pct(totals.aceRate) }}</p><p class="lbl">Ass-Quote</p></div>
          <div><p class="kpi">{{ pct(totals.successRate) }}</p><p class="lbl">Erfolg</p></div>
        </div>
        <p v-else class="glass mt-0 p-5 text-center text-sm text-white/55">
          Noch keine Trainings. Starte oben dein erstes Training – danach siehst du hier deine Auswertung pro Bahn.
        </p>

        <ul v-if="totals.attempts" class="mt-3 space-y-2">
          <li v-for="s in holeStats.filter((x) => x.attempts)" :key="s.hole" class="glass overflow-hidden">
            <button type="button" class="row" :aria-expanded="openHole === s.hole" @click="toggleOpen(s.hole)">
              <span class="hnum">{{ s.hole }}</span>
              <span class="grid flex-1 grid-cols-4 gap-1 text-center">
                <span><b class="kpi-s">{{ s.attempts }}</b><small class="lbl block">Versuche</small></span>
                <span><b class="kpi-s">{{ pct(s.aceRate) }}</b><small class="lbl block">Asse</small></span>
                <span><b class="kpi-s">{{ avg(s.average) }}</b><small class="lbl block">Ø</small></span>
                <span><b class="kpi-s">{{ pct(s.successRate) }}</b><small class="lbl block">Erfolg</small></span>
              </span>
              <span class="trend" :class="`t-${s.trend.direction}`" :title="trendText(s.trend)">{{ trendIcon(s.trend) }}</span>
            </button>
            <div v-if="openHole === s.hole" class="detail">
              <p class="text-xs font-bold uppercase tracking-wider text-white/45">Ø Schläge pro Training</p>
              <TrendSpark :points="s.points" class="mt-2" />
              <p class="mt-2 text-sm" :class="`t-${s.trend.direction}`">{{ trendText(s.trend) }}</p>
              <p class="mt-1 text-xs text-white/50">
                Bester Versuch: {{ s.best }} · {{ s.sessions }} {{ s.sessions === 1 ? 'Training' : 'Trainings' }} ·
                Erfolg = höchstens das Ziel des jeweiligen Trainings
              </p>
              <div class="tipbox mt-3">
            <p class="text-[11px] font-bold uppercase tracking-wider text-sun">Tipp zu Bahn {{ s.hole }}</p>
            <p class="mt-1 text-sm leading-snug" :class="holesStore.byNumber(s.hole).placeholder ? 'text-white/50 italic' : 'text-white/85'">{{ holesStore.byNumber(s.hole).tip }}</p>
          </div>
            </div>
          </li>
        </ul>
        <p v-if="totals.attempts" class="mt-3 text-center text-[11px] text-white/40">
          ↗ besser · → gleich · ↘ schlechter als die vorherigen Trainings · Tipp: Bahn antippen
        </p>
      </section>

      <!-- history -->
      <section v-else class="mt-3" aria-label="Trainingsverlauf">
        <p v-if="!historyAll.length" class="glass p-5 text-center text-sm text-white/55">Noch kein Verlauf.</p>
        <ul v-else class="space-y-2">
          <li v-for="s in historyAll" :key="s.id" class="glass p-3">
            <div class="flex items-start gap-3">
              <div class="min-w-0 flex-1">
                <p class="font-display font-bold leading-tight">
                  {{ formatDay(s.startedAt) }}
                  <span v-if="s.running" class="chip-run">läuft</span>
                </p>
                <p class="text-xs text-white/50">
                  {{ formatTime(s.startedAt) }}<template v-if="s.endedAt && !s.running"> – {{ formatTime(s.endedAt) }}</template>
                  · Bahn{{ summary(s).holes.length > 1 ? 'en' : '' }} {{ holesLabel(summary(s).holes) || '–' }}
                  · Ziel ≤{{ s.target }}
                </p>
              </div>
              <button v-if="!s.running" type="button" class="icon-btn !h-8 !w-8" :aria-label="`Training vom ${formatDay(s.startedAt)} löschen`" @click="removeSession(s)">
                <AppIcon name="trash" :size="16" />
              </button>
            </div>
            <div class="mt-2 grid grid-cols-4 gap-1 text-center">
              <span><b class="kpi-s">{{ summary(s).attempts }}</b><small class="lbl block">Versuche</small></span>
              <span><b class="kpi-s">{{ summary(s).aces }}</b><small class="lbl block">Asse</small></span>
              <span><b class="kpi-s">{{ avg(summary(s).average) }}</b><small class="lbl block">Ø</small></span>
              <span><b class="kpi-s">{{ pct(summary(s).successRate) }}</b><small class="lbl block">Erfolg</small></span>
            </div>
          </li>
        </ul>
        <button v-if="practice.history.length" type="button" class="btn btn-ghost w-full mt-3 !py-2.5 text-sm" @click="clearAll">
          <AppIcon name="trash" :size="16" /> Verlauf löschen
        </button>
      </section>

      <p class="mt-5 text-center text-[11px] text-white/40">
        Trainings werden nur auf diesem Gerät gespeichert und funktionieren auch offline.
      </p>
    </template>

    <!-- ============================================================ practice screen -->
    <template v-else-if="session">
      <header class="flex items-center justify-between gap-2">
        <button type="button" class="icon-btn" aria-label="Zurück zur Übersicht (Training läuft weiter)" @click="screen = 'setup'">
          <AppIcon name="left" :size="20" />
        </button>
        <p class="kicker">Training · Ziel ≤{{ session.target }}</p>
        <button type="button" class="pill" @click="finishActive">Beenden</button>
      </header>

      <!-- hole switcher -->
      <div class="mt-3 flex items-center gap-2">
        <button type="button" class="arrow" :disabled="session.holes.length < 2" aria-label="Vorherige Bahn" @click="practice.prevHole()">
          <AppIcon name="left" :size="22" />
        </button>
        <div class="chips" role="tablist" aria-label="Bahn">
          <button
            v-for="h in session.holes"
            :key="h"
            type="button"
            role="tab"
            class="chip-hole"
            :class="{ on: h === hole }"
            :aria-selected="h === hole"
            @click="practice.setCurrentHole(h)"
          >{{ h }}</button>
          <button type="button" class="chip-hole add" aria-label="Weitere Bahn hinzufügen" @click="showAdd = !showAdd">
            <AppIcon name="plus" :size="16" />
          </button>
        </div>
        <button type="button" class="arrow" :disabled="session.holes.length < 2" aria-label="Nächste Bahn" @click="practice.nextHole()">
          <AppIcon name="right" :size="22" />
        </button>
      </div>
      <div v-if="showAdd" class="glass mt-2 p-3">
        <p class="text-xs font-bold uppercase tracking-wider text-white/45">Bahn hinzufügen</p>
        <div class="holes mt-2">
          <button v-for="n in addable" :key="n" type="button" class="hole" @click="addHole(n)">{{ n }}</button>
        </div>
      </div>

      <!-- current hole -->
      <section class="glass mt-3 p-4 text-center">
        <p class="kicker">Bahn {{ hole }}</p>
        <h1 class="font-display text-2xl font-bold leading-tight">{{ holeInfo.title }}</h1>
        <div class="mt-3 flex items-end justify-center gap-6">
          <div>
            <p class="big" :class="{ ace: lastOnHole === 1, ok: lastOnHole != null && lastOnHole <= session.target && lastOnHole !== 1 }">
              {{ lastOnHole ?? '–' }}
            </p>
            <p class="lbl">letzter Versuch</p>
          </div>
          <div class="text-left">
            <p class="text-sm text-white/70"><b class="text-white">{{ current.attempts }}</b> {{ current.attempts === 1 ? 'Versuch' : 'Versuche' }} auf dieser Bahn</p>
            <p class="text-sm text-white/70">Ø <b class="text-white">{{ avg(current.average) }}</b> · Erfolg <b class="text-white">{{ pct(current.successRate) }}</b></p>
          </div>
        </div>

        <div class="attempts mt-3" aria-label="Versuche dieser Session auf dieser Bahn">
          <span v-for="(a, i) in currentAttempts" :key="i" class="att" :class="{ ace: a.s === 1, ok: a.s <= session.target && a.s !== 1 }">{{ a.s }}</span>
          <span v-if="!currentAttempts.length" class="text-xs text-white/40">Tippe unten die Anzahl Schläge deines Versuchs.</span>
        </div>
      </section>

      <!-- one-tap entry -->
      <section class="mt-3" aria-label="Schläge eintragen">
        <div class="pad" role="group" :aria-label="`Schläge für Bahn ${hole}`">
          <button
            v-for="n in 7"
            :key="n"
            type="button"
            class="num"
            :class="{ 'num-max': n === 7, 'num-goal': n <= session.target }"
            @click="record(n)"
          >
            {{ n }}
            <small v-if="n === 1" class="tag">Ass</small>
          </button>
        </div>
        <div class="mt-2 flex items-center justify-between gap-2">
          <p class="text-[11px] text-white/40"><b class="text-mint">Grün</b> = Erfolg (≤{{ session.target }}) · <b class="text-[#ff8b84]">7</b> = Maximum</p>
          <button type="button" class="mini" :disabled="!currentAttempts.length" @click="undo">
            <AppIcon name="replay" :size="14" /> Rückgängig
          </button>
        </div>
      </section>

      <!-- session stats for all selected holes -->
      <section class="glass mt-4 p-3">
        <p class="text-xs font-bold uppercase tracking-wider text-white/45">Diese Session</p>
        <ul class="mt-2 divide-y divide-white/5">
          <li v-for="h in session.holes" :key="h" class="sess-row grid items-center gap-1 py-1.5 text-center text-sm">
            <span class="hnum !h-8 !w-8 text-sm" :class="{ '!bg-sun !text-ink': h === hole }">{{ h }}</span>
            <span><b class="kpi-s">{{ sessStats(h).attempts }}</b><small class="lbl block">Versuche</small></span>
            <span><b class="kpi-s">{{ pct(sessStats(h).aceRate) }}</b><small class="lbl block">Asse</small></span>
            <span><b class="kpi-s">{{ avg(sessStats(h).average) }}</b><small class="lbl block">Ø</small></span>
            <span><b class="kpi-s">{{ pct(sessStats(h).successRate) }}</b><small class="lbl block">Erfolg</small></span>
          </li>
        </ul>
      </section>

      <!-- overall + trend + tip -->
      <section class="glass mt-3 p-3">
        <button type="button" class="flex w-full items-center justify-between gap-2 text-left" :aria-expanded="showDetails" @click="showDetails = !showDetails">
          <span class="text-xs font-bold uppercase tracking-wider text-white/45">Bahn {{ hole }} · alle Trainings &amp; Tipp</span>
          <AppIcon :name="showDetails ? 'up' : 'down'" :size="18" />
        </button>
        <div v-if="showDetails" class="mt-3">
          <div class="grid grid-cols-4 gap-1 text-center">
            <span><b class="kpi-s">{{ overall.attempts }}</b><small class="lbl block">Versuche</small></span>
            <span><b class="kpi-s">{{ pct(overall.aceRate) }}</b><small class="lbl block">Ass-Quote</small></span>
            <span><b class="kpi-s">{{ avg(overall.average) }}</b><small class="lbl block">Ø</small></span>
            <span><b class="kpi-s">{{ pct(overall.successRate) }}</b><small class="lbl block">Erfolg</small></span>
          </div>
          <p class="mt-3 text-xs font-bold uppercase tracking-wider text-white/45">Ø Schläge pro Training</p>
          <TrendSpark :points="overall.points" class="mt-2" />
          <p class="mt-2 text-sm" :class="`t-${overall.trend.direction}`">{{ trendText(overall.trend) }}</p>
          <div class="tipbox mt-3">
            <p class="text-[11px] font-bold uppercase tracking-wider text-sun">Tipp zu Bahn {{ hole }}</p>
            <p class="mt-1 text-sm leading-snug" :class="holeInfo.placeholder ? 'text-white/50 italic' : 'text-white/85'">{{ holeInfo.tip }}</p>
          </div>
        </div>
      </section>
    </template>
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import AppIcon from '../components/AppIcon.vue'
import TrendSpark from '../components/practice/TrendSpark.vue'
import { usePracticeStore } from '../stores/practice'
import { useHolesStore } from '../stores/holes'
import { trackFeature } from '../stores/badges'
import { confirmDialog } from '../lib/dialog'
import { track } from '../lib/analytics'
import { HOLE_COUNT } from '../lib/constants'
import { practiceMilestoneKeys } from '../lib/practiceBadges'
import {
  allHoleStats,
  avg,
  countedSessions,
  practiceTotals,
  formatDay,
  formatTime,
  holePracticeStats,
  holesLabel,
  pct,
  sessionHoleStats,
  sessionSummary,
} from '../lib/practice'

const practice = usePracticeStore()
const holesStore = useHolesStore()

const screen = ref('setup')
const tab = ref('bahnen')
const tabs = [
  { value: 'bahnen', label: 'Pro Bahn' },
  { value: 'verlauf', label: 'Verlauf' },
]
const selected = ref([...practice.lastSetup.holes])
const target = ref(practice.lastSetup.target)
const openHole = ref(null)
const showAdd = ref(false)
const showDetails = ref(false)

const session = computed(() => practice.active)
const hole = computed(() => practice.currentHole || session.value?.holes[0] || 1)
const holeInfo = computed(() => holesStore.byNumber(hole.value))
const addable = computed(() =>
  Array.from({ length: HOLE_COUNT }, (_, i) => i + 1).filter((n) => !session.value?.holes.includes(n)),
)

const holeStats = computed(() => allHoleStats(practice.data))
const totals = computed(() => practiceTotals(practice.data))

const historyAll = computed(() => {
  const list = [...practice.history]
  if (practice.active?.attempts?.length) list.unshift({ ...practice.active, running: true })
  return list
})
const summary = (s) => sessionSummary(s)

const currentAttempts = computed(() => (session.value?.attempts || []).filter((a) => a.h === hole.value))
const lastOnHole = computed(() => currentAttempts.value.at(-1)?.s ?? null)
const current = computed(() =>
  session.value ? sessionHoleStats(session.value, hole.value) : { attempts: 0, average: null, successRate: null },
)
const sessStats = (h) => sessionHoleStats(session.value, h)
const overall = computed(() => holePracticeStats(practice.data, hole.value))

function trendIcon(t) {
  return t.direction === 'better' ? '↗' : t.direction === 'worse' ? '↘' : t.direction === 'same' ? '→' : '·'
}
function trendText(t) {
  if (t.direction === 'none') return 'Trend: ab 2 Trainings auf dieser Bahn sichtbar.'
  const d = Math.abs(t.delta).toLocaleString('de-CH', { maximumFractionDigits: 2 })
  if (t.direction === 'better') return `↗ Besser: ${d} Schläge weniger als in den vorherigen Trainings.`
  if (t.direction === 'worse') return `↘ ${d} Schläge mehr als in den vorherigen Trainings – weiter üben!`
  return '→ Gleich wie in den vorherigen Trainings.'
}

function toggleHole(n) {
  selected.value = selected.value.includes(n) ? selected.value.filter((x) => x !== n) : [...selected.value, n].sort((a, b) => a - b)
}
const pickAll = () => (selected.value = Array.from({ length: HOLE_COUNT }, (_, i) => i + 1))
function toggleOpen(n) {
  openHole.value = openHole.value === n ? null : n
}

function syncMilestones() {
  for (const k of practiceMilestoneKeys(countedSessions(practice.data))) trackFeature(k)
}

function startNew() {
  if (!selected.value.length) return
  practice.start(selected.value, target.value)
  screen.value = 'play'
  track('practice_start', { holes: selected.value.length, target: target.value })
}
function resume() {
  if (!practice.active.holes.includes(practice.currentHole)) practice.setCurrentHole(practice.active.holes[0])
  screen.value = 'play'
}
function addHole(n) {
  practice.addHole(n)
  showAdd.value = false
}

function record(n) {
  const res = practice.record(n)
  if (!res) return
  if (res.wasFirstInSession) syncMilestones()
  if (navigator.vibrate) navigator.vibrate(n === 1 ? [20, 30, 20] : 12)
}
function undo() {
  practice.undoLast()
}

async function finishActive() {
  const a = practice.active
  if (!a) return
  if (!a.attempts.length) {
    practice.discardActive()
    screen.value = 'setup'
    return
  }
  const ok = await confirmDialog({
    title: 'Training beenden?',
    text: `${a.attempts.length} ${a.attempts.length === 1 ? 'Versuch wird' : 'Versuche werden'} im Verlauf gespeichert.`,
    confirmText: 'Beenden',
  })
  if (!ok) return
  practice.finish()
  syncMilestones()
  screen.value = 'setup'
  tab.value = 'verlauf'
  track('practice_finish', { attempts: a.attempts.length, holes: a.holes.length })
}

async function removeSession(s) {
  const ok = await confirmDialog({ text: `Training vom ${formatDay(s.startedAt)} löschen?`, confirmText: 'Löschen', danger: true })
  if (ok) practice.deleteSession(s.id)
}
async function clearAll() {
  const ok = await confirmDialog({ text: 'Ganzen Trainingsverlauf auf diesem Gerät löschen?', confirmText: 'Löschen', danger: true })
  if (ok) practice.clearHistory()
}

onMounted(() => {
  practice.reload()
  practice.restoreCurrentHole()
  holesStore.load()
  trackFeature('practice')
  track('practice_view')
  // A running session opens directly (quick continue on the course).
  if (practice.hasActive) resume()
})

// keep currentHole valid
watch(
  () => practice.active,
  (a) => {
    if (a && !a.holes.includes(practice.currentHole)) practice.setCurrentHole(a.holes[0])
    if (!a && screen.value === 'play') screen.value = 'setup'
  },
)
</script>

<style scoped>
.holes { display: grid; grid-template-columns: repeat(6, 1fr); gap: 6px; }
.hole {
  aspect-ratio: 1;
  border-radius: 0.85rem;
  font-family: var(--font-display);
  font-weight: 700;
  font-size: 1.05rem;
  color: rgba(255, 255, 255, 0.85);
  background: rgba(255, 255, 255, 0.07);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.09);
  transition: transform 0.12s, background 0.2s;
}
.hole:active { transform: scale(0.9); }
.hole.on { background: #ffd23f; color: #07110b; box-shadow: 0 6px 16px rgba(255, 210, 63, 0.3); }

.mini {
  display: inline-flex; align-items: center; gap: 4px;
  padding: 0.35rem 0.7rem; border-radius: 9999px;
  font-size: 0.75rem; font-weight: 700; color: rgba(255, 255, 255, 0.8);
  background: rgba(255, 255, 255, 0.08); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.1);
}
.mini:disabled { opacity: 0.35; }

.seg { display: flex; gap: 3px; padding: 3px; border-radius: 0.9rem; background: rgba(255, 255, 255, 0.07); }
.seg-btn { min-width: 2.1rem; height: 2.1rem; border-radius: 0.7rem; font-size: 0.8rem; font-weight: 700; color: rgba(255, 255, 255, 0.75); }
.seg-btn.on { background: #3ddc97; color: #07110b; }

.tabs { display: grid; grid-template-columns: repeat(2, 1fr); gap: 0.25rem; border-radius: 1rem; background: rgba(255, 255, 255, 0.07); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.1); padding: 0.25rem; }
.tab { padding: 0.55rem; border-radius: 0.85rem; font-size: 0.85rem; font-weight: 700; color: rgba(255, 255, 255, 0.6); }
.tab.on { background: rgba(255, 255, 255, 0.12); color: #fff; }

.sess-row { grid-template-columns: 2.2rem repeat(4, 1fr); }
.kpi { font-family: var(--font-display); font-weight: 700; font-size: 1.35rem; line-height: 1.1; font-variant-numeric: tabular-nums; }
.kpi-s { font-family: var(--font-display); font-weight: 700; font-size: 1rem; font-variant-numeric: tabular-nums; }
.lbl { font-size: 0.66rem; color: rgba(255, 255, 255, 0.45); font-weight: 600; }

.row { display: flex; width: 100%; align-items: center; gap: 10px; padding: 0.6rem 0.7rem; text-align: left; }
.hnum {
  display: grid; place-items: center; height: 2.4rem; width: 2.4rem; flex-shrink: 0;
  border-radius: 0.8rem; font-family: var(--font-display); font-weight: 700; font-size: 1.05rem;
  background: rgba(255, 255, 255, 0.08);
}
.trend { width: 1.4rem; text-align: center; font-size: 1.2rem; font-weight: 700; }
.t-better { color: #3ddc97; }
.t-worse { color: #ff8b84; }
.t-same, .t-none { color: rgba(255, 255, 255, 0.45); }
.detail { padding: 0.2rem 0.8rem 0.9rem; border-top: 1px solid rgba(255, 255, 255, 0.06); padding-top: 0.7rem; }

.chip-run { margin-left: 6px; padding: 1px 7px; border-radius: 9999px; font-size: 0.65rem; background: rgba(255, 210, 63, 0.2); color: #ffd23f; }

.pill {
  display: inline-flex; align-items: center; padding: 0.5rem 0.95rem; border-radius: 9999px;
  background: #ffd23f; color: #07110b; font-size: 0.85rem; font-weight: 700;
}
.arrow {
  display: grid; place-items: center; height: 40px; width: 36px; flex-shrink: 0; border-radius: 0.9rem;
  background: rgba(255, 255, 255, 0.07); color: rgba(255, 255, 255, 0.85);
}
.arrow:disabled { opacity: 0.2; }
.chips { display: flex; flex: 1; gap: 6px; overflow-x: auto; padding: 2px; scrollbar-width: none; }
.chip-hole {
  flex-shrink: 0; min-width: 40px; height: 40px; padding: 0 10px; border-radius: 0.9rem;
  font-family: var(--font-display); font-weight: 700; color: rgba(255, 255, 255, 0.8);
  background: rgba(255, 255, 255, 0.07); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.08);
}
.chip-hole.on { background: #ffd23f; color: #07110b; }
.chip-hole.add { color: rgba(255, 255, 255, 0.6); border: 1px dashed rgba(255, 255, 255, 0.25); background: transparent; }

.big { font-family: var(--font-display); font-weight: 700; font-size: 3.6rem; line-height: 0.95; color: rgba(255, 255, 255, 0.9); }
.big.ace { color: #ffd23f; }
.big.ok { color: #3ddc97; }
.attempts { display: flex; flex-wrap: wrap; justify-content: center; gap: 5px; min-height: 1.8rem; }
.att {
  display: grid; place-items: center; min-width: 1.8rem; height: 1.8rem; padding: 0 6px; border-radius: 0.6rem;
  font-weight: 700; font-size: 0.85rem; background: rgba(255, 255, 255, 0.08); color: rgba(255, 255, 255, 0.85);
}
.att.ace { background: #ffd23f; color: #07110b; }
.att.ok { background: rgba(61, 220, 151, 0.25); color: #7df0bd; box-shadow: inset 0 0 0 1px rgba(61, 220, 151, 0.4); }

.pad { display: grid; grid-template-columns: repeat(7, 1fr); gap: 5px; }
.num {
  position: relative; height: 62px; border-radius: 0.95rem;
  font-family: var(--font-display); font-weight: 700; font-size: 1.6rem;
  color: rgba(255, 255, 255, 0.92); background: rgba(255, 255, 255, 0.09);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.08);
  transition: transform 0.12s, background 0.2s;
}
.num:active { transform: scale(0.88); background: rgba(255, 255, 255, 0.18); }
.num-goal { box-shadow: inset 0 0 0 1.5px rgba(61, 220, 151, 0.55); }
.num-max { color: #ff8b84; box-shadow: inset 0 0 0 1px rgba(229, 50, 43, 0.45); }
.tag { position: absolute; left: 0; right: 0; bottom: 4px; font-size: 0.55rem; font-family: var(--font-sans); font-weight: 700; color: #ffd23f; }

.tipbox {
  padding: 0.7rem 0.85rem; border-radius: 1rem;
  background: rgba(255, 210, 63, 0.07); box-shadow: inset 0 0 0 1px rgba(255, 210, 63, 0.18);
}
</style>
