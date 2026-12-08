<template>
  <div class="lv page" :class="{ tv, 'tv-idle': tv && idle }" :style="tv ? { fontSize: '2.55vh' } : null">
    <!-- ========================= header ========================= -->
    <header v-if="!tv" class="flex items-center gap-3">
      <router-link :to="`/turniere/${id}`" class="icon-btn" aria-label="Zurück zum Turnier">
        <AppIcon name="left" :size="22" />
      </router-link>
      <span class="flex-1"></span>
      <button type="button" class="icon-btn" aria-label="Link und QR-Code teilen" @click="shareOpen = true">
        <AppIcon name="qr" :size="20" />
      </button>
      <button type="button" class="pill" @click="startTv">
        <AppIcon name="grid" :size="14" /> Bildschirm-Modus
      </button>
    </header>

    <header v-else class="tv-head">
      <div class="min-w-0">
        <p class="tv-kicker"><span class="live"><i></i> Live-Rangliste</span></p>
        <h1 class="tv-title truncate">{{ t?.name || 'Turnier' }}</h1>
      </div>
      <div class="text-right shrink-0">
        <p class="tv-clock">{{ clock }}</p>
        <p class="tv-date">{{ dateLabel }}</p>
      </div>
    </header>

    <OfflineNote v-if="!online && !t" class="mt-8">Offline – die Live-Rangliste braucht eine Internetverbindung und aktualisiert sich wieder, sobald du online bist.</OfflineNote>
    <p v-else-if="loading" class="mt-10 text-center text-white/50">Lade Rangliste…</p>
    <p v-else-if="error" class="mt-10 text-center text-brand font-bold">{{ error }}</p>
    <p v-else-if="!t" class="mt-10 text-center text-white/55">Dieses Turnier gibt es nicht (mehr).</p>

    <template v-else>
      <section v-if="!tv" class="mt-3">
        <p class="kicker">Live-Rangliste</p>
        <h1 class="mt-1 text-3xl font-bold leading-tight">{{ t.name }}</h1>
        <div class="mt-2 flex flex-wrap items-center gap-2">
          <TournamentStatusChip :status="t.status" />
          <span class="live"><i></i> Live</span>
          <span class="text-xs font-semibold text-white/45">aktualisiert {{ updatedLabel }}</span>
        </div>
      </section>

      <div v-if="anyHandicap && !tv" class="seg mt-4" role="tablist" aria-label="Wertung">
        <button type="button" class="seg-btn" :class="{ on: !netto }" @click="netto = false">Brutto</button>
        <button type="button" class="seg-btn" :class="{ on: netto }" @click="netto = true">Netto (Handicap)</button>
      </div>

      <div class="body" :class="{ 'mt-4': !tv }">
        <!-- ===================== ranking ===================== -->
        <section class="board" :class="tv ? 'board-tv' : 'glass p-3'">
          <p v-if="!board.rows.length" class="py-10 text-center text-white/50" :class="tv ? 'text-[1.1em]' : 'text-sm'">
            Noch kein bestätigtes Resultat.
            <template v-if="board.unconfirmed.length"><br />Die ersten Runden warten auf Bestätigung.</template>
          </p>

          <div ref="listEl" class="list" :class="{ 'list-tv': tv }">
            <transition-group name="flip" tag="ol" class="rows" aria-live="polite">
              <li
                v-for="r in board.rows"
                :key="r.uid"
                class="row"
                :class="[
                  r.rank === 1 ? 'row-lead' : '',
                  r.uid === meUid ? 'me' : '',
                  moves[r.uid] ? `mv-${moves[r.uid]}` : '',
                ]"
              >
                <span class="rank-pill" :class="`rank-${Math.min(r.rank, 4)}`">{{ r.rank }}</span>
                <span class="min-w-0 flex-1">
                  <span class="name">
                    {{ r.displayName }}<span v-if="r.uid === meUid && !tv" class="text-sun"> · Du</span>
                    <span v-if="moves[r.uid] === 'up'" class="arrow up" aria-label="aufgestiegen">▲</span>
                    <span v-else-if="moves[r.uid] === 'down'" class="arrow down" aria-label="abgestiegen">▼</span>
                    <span v-else-if="moves[r.uid] === 'new'" class="arrow new">neu</span>
                  </span>
                  <span class="sub">
                    {{ r.countedCount }}{{ countedRounds ? `/${countedRounds}` : '' }} Runde{{ r.countedCount === 1 ? '' : 'n' }}
                    <template v-if="r.best != null"> · Beste {{ r.best }}</template>
                    <template v-if="r.aces"> · {{ r.aces }}× 1er</template>
                    <template v-if="r.partial"> · {{ r.holes }}/18 Bahnen</template>
                    <template v-if="countedRounds && !r.complete"> · unvollständig</template>
                  </span>
                </span>
                <span class="gap" :class="gapOf(r) === '' ? 'gap-lead' : ''">
                  <template v-if="r.rank === 1 && gapOf(r) === ''">{{ board.rows.length > 1 ? 'Führung' : '' }}</template>
                  <template v-else-if="gapOf(r)">{{ gapOf(r) }}</template>
                </span>
                <span class="score">
                  <b>{{ r.score }}</b>
                  <small>{{ (r.scoreIsAvg ? 'Ø' : 'Total') + (r.scoreIsNet ? ' netto' : '') }}</small>
                </span>
              </li>
            </transition-group>
          </div>
        </section>

        <!-- ===================== side (TV) / below (phone) ===================== -->
        <aside class="side">
          <section v-if="tv" class="side-card qr-card">
            <img v-if="qr" :src="qr" alt="QR-Code: Live-Rangliste auf dem Handy" class="qr" />
            <p class="font-display font-bold">Live aufs Handy</p>
            <p class="text-[0.6em] text-white/55">QR-Code scannen (Klub-Login nötig)</p>
          </section>

          <section v-if="board.unconfirmed.length" class="side-card" :class="tv ? '' : 'glass p-4'">
            <p class="kicker">Noch nicht bestätigt ({{ board.unconfirmed.length }})</p>
            <p class="note">Zählt erst nach Bestätigung durch den Zähler (und ggf. den Turnierleiter).</p>
            <ul class="mt-2 space-y-1.5">
              <li v-for="u in unconfirmedShown" :key="u.id" class="unconf">
                <span class="min-w-0 flex-1">
                  <span class="block truncate">{{ u.displayName }}</span>
                  <span class="block text-[0.62em] text-white/40">
                    {{ u.status === 'review' ? 'In Prüfung' : 'Wartet auf Zähler' + (u.markerName ? ` (${u.markerName})` : '') }}
                  </span>
                </span>
                <span class="tabular-nums font-display font-bold">{{ u.total ?? '…' }}</span>
              </li>
            </ul>
            <p v-if="board.unconfirmed.length > unconfirmedShown.length" class="mt-1 text-[0.62em] text-white/40">
              + {{ board.unconfirmed.length - unconfirmedShown.length }} weitere
            </p>
          </section>

          <section v-if="board.waiting.length" class="side-card" :class="tv ? '' : 'glass p-4'">
            <p class="kicker">Noch ohne Resultat ({{ board.waiting.length }})</p>
            <p class="mt-1.5 text-[0.7em] leading-snug text-white/50">
              {{ waitingNames }}
            </p>
          </section>

          <p v-if="!tv" class="text-xs text-white/40">
            Es zählen nur bestätigte Resultate. Unbestätigte Runden stehen separat und verändern die Rangliste nicht.
          </p>
        </aside>
      </div>
    </template>

    <!-- ===================== TV controls ===================== -->
    <div v-if="tv" class="tv-controls" :class="{ hidden: idle }">
      <span v-if="canWakeLock" class="ctl-note" :class="wakeLockActive ? 'text-mint' : 'text-white/45'">
        {{ wakeLockActive ? 'Bildschirm bleibt an' : 'Bildschirm-Sperre nicht aktiv' }}
      </span>
      <button v-if="canFullscreen" type="button" class="ctl" @click="toggleFullscreen">
        {{ fullscreen ? 'Vollbild beenden' : 'Vollbild' }}
      </button>
      <button type="button" class="ctl" @click="stopTv">
        <AppIcon name="x" :size="18" /> Beenden
      </button>
    </div>

    <LiveBoardShare v-if="shareOpen && t" :tournament-id="id" :name="t.name" @close="shareOpen = false" />
  </div>
</template>

<script setup>
import OfflineNote from '../components/OfflineNote.vue'
import { online } from '../lib/pwa'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppIcon from '../components/AppIcon.vue'
import TournamentStatusChip from '../components/TournamentStatusChip.vue'
import LiveBoardShare from '../components/LiveBoardShare.vue'
import { watchEntries, watchParticipants, watchTournament } from '../lib/tournaments'
import { buildLiveBoard, formatGap, nextScroll, rankMoves } from '../lib/liveBoard'
import { liveBoardUrl, qrDataUrl } from '../lib/liveLink'
import { useScreenMode } from '../composables/useScreenMode'
import { useAuthStore } from '../stores/auth'
import { track } from '../lib/analytics'
import { trackFeature } from '../stores/badges'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const id = String(route.params.id)
const meUid = computed(() => auth.user?.uid || '')

const t = ref(null)
const entries = ref([])
const participants = ref([])
const loading = ref(true)
const error = ref('')
const netto = ref(false)
const shareOpen = ref(false)
const updatedAt = ref(Date.now())
const now = ref(Date.now())
const listEl = ref(null)
const qr = ref('')

const { tv, fullscreen, idle, wakeLockActive, canFullscreen, canWakeLock, enterTv, exitTv, toggleFullscreen } =
  useScreenMode()

const countedRounds = computed(() => Number(t.value?.countedRounds) || 0)
const board = computed(() =>
  t.value
    ? buildLiveBoard(entries.value, t.value, { participants: participants.value, rankBy: netto.value ? 'net' : 'gross' })
    : { rows: [], unconfirmed: [], waiting: [], leader: null },
)
const anyHandicap = computed(() =>
  t.value ? buildLiveBoard(entries.value, t.value, {}).rows.some((r) => r.hasHandicap) : false,
)
const gapOf = (r) => formatGap(r)
const unconfirmedShown = computed(() => board.value.unconfirmed.slice(0, tv.value ? 6 : 20))
const waitingNames = computed(() => {
  const names = board.value.waiting.map((w) => w.displayName)
  const max = tv.value ? 12 : 30
  return names.slice(0, max).join(' · ') + (names.length > max ? ` · +${names.length - max}` : '')
})

const timeFmt = new Intl.DateTimeFormat('de-CH', { hour: '2-digit', minute: '2-digit' })
const timeSecFmt = new Intl.DateTimeFormat('de-CH', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
const dateFmt = new Intl.DateTimeFormat('de-CH', { weekday: 'long', day: 'numeric', month: 'long' })
const clock = computed(() => timeFmt.format(now.value))
const dateLabel = computed(() => dateFmt.format(now.value))
const updatedLabel = computed(() => timeSecFmt.format(updatedAt.value))

// ---- rows move: flag up / down / new for a few seconds -------------------------------
const moves = ref({})
let moveTimer = null
let prevRows = null
watch(
  () => board.value.rows,
  (rows) => {
    const m = rankMoves(prevRows, rows)
    prevRows = rows.map((r) => ({ uid: r.uid, rank: r.rank }))
    if (Object.keys(m).length) {
      moves.value = m
      clearTimeout(moveTimer)
      moveTimer = setTimeout(() => (moves.value = {}), 8000)
    }
  },
)

// ---- big-screen mode ---------------------------------------------------------------------
async function startTv() {
  track('live_board_tv')
  await enterTv()
  router.replace({ query: { ...route.query, tv: '1' } })
}
async function stopTv() {
  await exitTv()
  const q = { ...route.query }
  delete q.tv
  router.replace({ query: q })
}

let scrollState = { top: 0, max: 0, dir: 1, wait: 150 }
let scrollTimer = null
function tickScroll() {
  const el = listEl.value
  if (!el || !tv.value) return
  const max = Math.max(0, el.scrollHeight - el.clientHeight)
  const next = nextScroll({ ...scrollState, max }, 1, 150)
  scrollState = { ...next, max }
  if (Math.round(el.scrollTop) !== Math.round(next.top)) el.scrollTop = next.top
}
watch(tv, async (on) => {
  clearInterval(scrollTimer)
  if (on) {
    scrollState = { top: 0, max: 0, dir: 1, wait: 150 }
    scrollTimer = setInterval(tickScroll, 30)
    await nextTick()
    renderQr()
  } else if (listEl.value) {
    listEl.value.scrollTop = 0
  }
})

async function renderQr() {
  if (qr.value) return
  try {
    qr.value = await qrDataUrl(liveBoardUrl(id), 360)
  } catch {
    qr.value = ''
  }
}

// ---- data ---------------------------------------------------------------------------------
const unsubs = []
let clockTimer = null
onMounted(async () => {
  clockTimer = setInterval(() => (now.value = Date.now()), 10000)
  track('live_board_view')
  trackFeature('live_view')
  await auth.ready()
  const fail = (e) => {
    error.value = 'Rangliste konnte nicht geladen werden: ' + (e?.message || 'unbekannter Fehler')
    loading.value = false
  }
  try {
    unsubs.push(
      await watchTournament(id, (v) => {
        t.value = v
        loading.value = false
      }, fail),
      await watchEntries(id, (v) => {
        entries.value = v
        updatedAt.value = Date.now()
      }, fail),
      await watchParticipants(id, (v) => (participants.value = v), fail),
    )
  } catch (e) {
    fail(e)
  }
  if (route.query.tv === '1' || route.query.tv === 'true') {
    // Direct link to the big screen. Browsers only allow fullscreen from a click, so the layout
    // starts at once and the "Vollbild" button (or F11) does the rest.
    tv.value = true
  }
})
onBeforeUnmount(() => {
  unsubs.forEach((u) => u && u())
  clearInterval(clockTimer)
  clearInterval(scrollTimer)
  clearTimeout(moveTimer)
})
</script>

<style scoped>
@reference "../style.css";


.lv.tv {
  position: fixed;
  inset: 0;
  z-index: 60;
  max-width: none;
  padding: 3vh 3vw 2.5vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background:
    radial-gradient(120% 70% at 50% -10%, rgba(31, 122, 68, 0.6) 0%, transparent 65%),
    radial-gradient(70% 40% at 100% 100%, rgba(229, 50, 43, 0.18) 0%, transparent 70%),
    #050b07;
}
.lv.tv.tv-idle, .lv.tv.tv-idle * { cursor: none; }

.pill { @apply whitespace-nowrap inline-flex items-center gap-1.5 rounded-full bg-white/10 ring-1 ring-white/10 px-3.5 py-2 text-xs font-bold text-white/85 active:scale-95 transition; }
.seg { @apply inline-flex rounded-full bg-white/8 ring-1 ring-white/10 p-1; }
.seg-btn { @apply rounded-full px-4 py-1.5 text-sm font-bold text-white/60 transition; }
.seg-btn.on { @apply bg-white/15 text-white; }

.live { @apply inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-mint; }
.live i { @apply h-2 w-2 rounded-full bg-mint; animation: blink 1.6s ease-in-out infinite; }
@keyframes blink { 0%, 100% { opacity: 1; } 50% { opacity: 0.25; } }

/* ---------- layout ---------- */
.body { display: grid; gap: 1rem; }
.lv.tv .body { flex: 1; min-height: 0; grid-template-columns: minmax(0, 1fr) 21em; gap: 2.2vw; margin-top: 2.2vh; }
.lv.tv .board-tv { min-height: 0; display: flex; flex-direction: column; }
.side { display: grid; gap: 1rem; align-content: start; }
.lv.tv .side { gap: 1.6vh; overflow: hidden; }
.side-card { }
.lv.tv .side-card { @apply rounded-3xl bg-white/[0.06] ring-1 ring-white/10; padding: 1.2em 1.3em; }
.qr-card { text-align: center; }
.qr { width: 11em; height: 11em; margin: 0 auto 0.6em; border-radius: 0.8em; background: #fff; padding: 0.4em; }
.note { @apply text-[11px] text-white/40 mt-1 leading-snug; }
.lv.tv .note { font-size: 0.6em; }
.lv.tv .kicker { font-size: 0.6em; }

/* ---------- TV header ---------- */
.tv-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 2rem; }
.tv-kicker { font-size: 0.7em; }
.tv-kicker .live { font-size: 1em; }
.tv-title { font-size: 2.3em; font-weight: 700; line-height: 1.1; }
.tv-clock { font-family: var(--font-display); font-size: 2.6em; font-weight: 700; line-height: 1; font-variant-numeric: tabular-nums; }
.tv-date { font-size: 0.7em; color: rgba(255, 255, 255, 0.55); margin-top: 0.2em; }

/* ---------- list ---------- */
.list { }
.list-tv { flex: 1; min-height: 0; overflow: hidden; }
.rows { display: flex; flex-direction: column; gap: 0.5rem; padding: 0; margin: 0; list-style: none; }
.lv.tv .rows { gap: 0.45em; }

.row {
  @apply flex items-center gap-3 rounded-2xl bg-white/5 px-3 py-2.5;
  position: relative;
}
.lv.tv .row { gap: 0.9em; padding: 0.42em 0.9em; border-radius: 0.9em; font-size: 1.1em; }
.row.me { box-shadow: inset 3px 0 0 #ffd23f; }
.row-lead { @apply bg-sun/15 ring-1 ring-sun/40; }

.rank-pill {
  @apply shrink-0 rounded-full grid place-items-center font-display font-bold bg-white/10 text-white/80;
  height: 2rem; width: 2rem; font-size: 0.875rem;
}
.lv.tv .rank-pill { height: 2em; width: 2em; font-size: 0.9em; }
.rank-1 { @apply bg-sun text-ink; }
.rank-2 { @apply bg-[#c9d1da] text-ink; }
.rank-3 { @apply bg-[#e09a5c] text-ink; }

.name { @apply block truncate font-display font-bold; }
.sub { @apply block text-[11px] text-white/50; }
.lv.tv .sub { font-size: 0.5em; }
.gap { @apply text-sm font-bold tabular-nums text-white/50 text-right min-w-[2.5rem]; }
.lv.tv .gap { font-size: 0.7em; min-width: 3.5em; }
.gap-lead { @apply text-sun; font-size: 0.7em; }
.score { @apply text-right; min-width: 3rem; }
.score b { @apply block font-display text-xl font-bold tabular-nums leading-none; }
.score small { @apply block text-[10px] text-white/45 mt-0.5; }
.lv.tv .score { min-width: 3.2em; }
.lv.tv .score b { font-size: 1.5em; }
.lv.tv .score small { font-size: 0.45em; }

.arrow { @apply ml-1.5 text-[0.7em] font-bold align-middle; }
.arrow.up { @apply text-mint; }
.arrow.down { @apply text-brand; }
.arrow.new { @apply text-sun uppercase text-[0.55em] tracking-wider; }

/* position change: FLIP move + short flash */
.flip-move { transition: transform 0.7s cubic-bezier(0.2, 0.8, 0.2, 1); }
.flip-enter-active { animation: pop-in 0.45s cubic-bezier(0.3, 1.5, 0.5, 1) both; }
.mv-up { animation: flash-up 2.4s ease-out; }
.mv-new { animation: flash-up 2.4s ease-out; }
@keyframes flash-up { 0% { background-color: rgba(61, 220, 151, 0.5); } 100% { background-color: rgba(255, 255, 255, 0.05); } }

/* unconfirmed: clearly muted */
.unconf { @apply flex items-center gap-2 rounded-xl bg-white/[0.03] px-3 py-2 text-sm text-white/45 ring-1 ring-white/5; }
.lv.tv .unconf { font-size: 0.7em; padding: 0.45em 0.8em; }

/* ---------- TV controls ---------- */
.tv-controls {
  position: fixed;
  right: 1.5vw;
  bottom: 1.5vh;
  display: flex;
  align-items: center;
  gap: 0.6rem;
  transition: opacity 0.4s ease;
  z-index: 5;
}
.tv-controls.hidden { opacity: 0; pointer-events: none; }
.ctl { @apply inline-flex items-center gap-1.5 rounded-full bg-black/55 ring-1 ring-white/20 px-4 py-2 text-sm font-bold text-white backdrop-blur; }
.ctl-note { @apply rounded-full bg-black/45 px-3 py-1.5 text-xs font-semibold; }
</style>

<style>
/* Bildschirm-Modus: nothing but the leaderboard (tab bar, banners) */
html.tv-mode .tabbar,
html.tv-mode .consent-wrap,
html.tv-mode .verify,
html.tv-mode .tm-banner { display: none !important; }
html.tv-mode, html.tv-mode body { overflow: hidden; }
html.tv-idle, html.tv-idle * { cursor: none !important; }
</style>
