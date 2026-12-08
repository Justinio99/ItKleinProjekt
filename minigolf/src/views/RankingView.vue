<template>
  <div class="page">
    <header class="text-center">
      <p class="kicker">{{ isLive && !game.isFinished ? 'Zwischenstand · Gemeinsames Spiel' : 'Spiel beendet' }}</p>
      <h1 class="text-4xl font-bold">Rangliste</h1>
    </header>

    <!-- Brutto / Netto toggle (only if at least one player has a handicap) -->
    <div v-if="hasAnyHandicap" class="seg-wrap mt-4" role="tablist" aria-label="Wertung">
      <button
        type="button"
        role="tab"
        class="seg-btn"
        :class="{ on: mode === 'gross' }"
        :aria-selected="mode === 'gross'"
        @click="setMode('gross')"
      >Brutto</button>
      <button
        type="button"
        role="tab"
        class="seg-btn"
        :class="{ on: mode === 'net' }"
        :aria-selected="mode === 'net'"
        @click="setMode('net')"
      >Netto</button>
    </div>

    <section class="glass mt-4 !px-3 !pt-3 !pb-3 overflow-visible">
      <Podium :ranking="ranking" :replay-key="replayKey" :unit="isNet ? 'Netto' : ''" />
      <div class="mt-3 flex justify-center">
        <button type="button" class="btn btn-ghost !py-2 !px-4 text-sm" @click="replay">
          <AppIcon name="replay" :size="16" /> Animation wiederholen
        </button>
      </div>
    </section>

    <!-- Full table -->
    <section class="glass mt-4 p-3">
      <ol class="space-y-2">
        <li
          v-for="r in ranking"
          :key="r.id"
          class="flex items-center gap-3 rounded-2xl px-3 py-2.5"
          :class="r.rank === 1 ? 'bg-sun/15 ring-1 ring-sun/40' : 'bg-white/5'"
        >
          <span class="rank-pill" :class="`rank-${Math.min(r.rank, 4)}`">{{ r.rank }}</span>
          <PlayerAvatar :id="r.id" :name="r.name" size="sm" />
          <span class="flex-1 min-w-0">
            <span class="block truncate font-display font-bold">{{ r.name }}</span>
            <span v-if="isNet" class="block text-xs text-white/50 tabular-nums">
              <template v-if="r.hasHandicap">Brutto {{ r.gross }} · HCP {{ formatHandicap(r.handicap) }}</template>
              <template v-else>ohne Handicap</template>
            </span>
          </span>
          <span class="font-display text-xl font-bold tabular-nums">{{ formatScore(r.result) }}</span>
          <span class="text-xs text-white/45 -ml-1.5">{{ isNet ? 'Netto' : 'Schläge' }}</span>
        </li>
      </ol>
      <p v-if="isNet && hasPlayersWithoutHandicap" class="mt-3 px-1 text-xs text-white/50">
        Spieler ohne Handicap werden mit ihrem Brutto-Resultat gewertet.
        <button type="button" class="font-bold text-sun underline underline-offset-2" @click="infoOpen = true">
          So wird das Handicap berechnet
        </button>
      </p>
      <p v-else-if="isNet" class="mt-3 px-1 text-xs text-white/50">
        Netto = Brutto − Handicap.
        <button type="button" class="font-bold text-sun underline underline-offset-2" @click="infoOpen = true">
          So wird das Handicap berechnet
        </button>
      </p>
    </section>

    <!-- Scorecard -->
    <section class="glass mt-4 p-0 overflow-hidden">
      <h2 class="px-4 pt-4 pb-2 font-display text-lg font-bold">Scorekarte</h2>
      <div class="overflow-x-auto no-scrollbar">
        <table class="card-table">
          <thead>
            <tr>
              <th class="sticky-col">Spieler</th>
              <th v-for="h in 18" :key="h">{{ h }}</th>
              <th class="tot">Σ</th>
              <th v-if="isNet" class="tot netto">Netto</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in ranking" :key="r.id">
              <th class="sticky-col">
                <span class="flex items-center gap-2">
                  <i class="dot" :style="{ background: colorFor(r.id) }"></i>
                  <span class="truncate">{{ r.name }}</span>
                </span>
              </th>
              <td v-for="h in 18" :key="h" :class="cellClass(r.player, h)">
                {{ r.player.played[h - 1] ? r.player.hits[h - 1] : '–' }}
              </td>
              <td class="tot">{{ r.gross }}</td>
              <td v-if="isNet" class="tot netto">{{ r.hasHandicap ? formatScore(r.net) : '–' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <p v-if="!game.isGameComplete" class="mt-4 text-center text-sm text-sun bg-sun/10 rounded-2xl px-3 py-2.5 ring-1 ring-sun/25">
      Es sind noch nicht alle Bahnen eingetragen.
      <router-link v-if="!game.readOnly" :to="playPath" class="font-bold underline">Weiter spielen</router-link>
    </p>

    <!-- Club tournament: submit this round when the game was played in Turniermodus -->
    <TournamentSubmitCard v-if="!isLive" />
    <!-- Assign own handicap for the Netto ranking (logged-in users) -->
    <section v-if="auth.isLoggedIn && ownValue != null" class="glass mt-4 p-4">
      <p class="font-display font-bold">
        Dein Handicap: <span class="text-sun">{{ formatHandicap(ownValue) }}</span>
        <span v-if="own.handicap.value.provisional" class="ml-1 text-xs font-bold text-white/50">(provisorisch)</span>
      </p>
      <p class="mt-1 text-sm text-white/60">Welcher Spieler bist du? Dein Handicap wird für die Netto-Wertung verwendet.</p>
      <div class="mt-3 grid grid-cols-2 gap-2">
        <button
          v-for="p in game.players"
          :key="p.id"
          type="button"
          class="pick"
          :class="{ 'pick-on': p.handicap === ownValue }"
          @click="toggleOwn(p.id)"
        >
          <PlayerAvatar :id="p.id" :name="p.name" size="sm" />
          <span class="truncate">{{ p.name }}</span>
        </button>
      </div>
    </section>

    <!-- Live game: host finishes the game for everybody -->
    <section v-if="isLive && !game.isFinished" class="glass mt-4 p-4">
      <template v-if="game.isHost">
        <p class="font-display font-bold">Spiel beenden?</p>
        <p class="text-sm text-white/55 mt-1">
          Alle sehen dann diese Rangliste und können ihr Resultat speichern. Danach sind keine Änderungen mehr möglich.
        </p>
        <button type="button" class="btn btn-primary w-full mt-3" @click="finishLive">
          <AppIcon name="trophy" :size="18" /> Spiel für alle beenden
        </button>
      </template>
      <p v-else class="text-sm text-white/65">
        Das Spiel läuft noch. Sobald der Host es beendet, kannst du dein Resultat speichern.
      </p>
    </section>

    <!-- Save result (only when logged in) -->
    <section v-if="auth.isLoggedIn && (!isLive || game.isFinished)" class="glass mt-4 p-4">
      <template v-if="saved">
        <p class="font-display font-bold text-mint flex items-center gap-2">
          <AppIcon name="check" :size="20" />
          {{ savedQueued && pendingSync > 0 ? 'Dein Resultat ist auf diesem Gerät gespeichert.' : 'Dein Resultat wurde gespeichert.' }}
        </p>
        <p v-if="savedQueued && pendingSync > 0" class="mt-1 text-sm text-white/60">
          Es wird automatisch hochgeladen, sobald du wieder Internet hast.
        </p>
        <p v-if="statsStore.lateSaveError" class="mt-1 text-sm text-brand">{{ statsStore.lateSaveError }}</p>
        <p v-if="statsStore.lastSave?.newBadges?.length" class="mt-1 text-sm text-white/60">
          {{ statsStore.lastSave.newBadges.length }} neue(s) Abzeichen freigeschaltet.
        </p>
        <router-link to="/statistik" class="btn btn-ghost w-full mt-3">Zur Statistik</router-link>
      </template>
      <template v-else-if="!askForPlayer">
        <p class="font-display font-bold">Möchtest du dein Resultat speichern?</p>
        <p class="text-sm text-white/55">Für Statistik, Rekorde und Abzeichen.</p>
        <button type="button" class="btn btn-sun w-full mt-3" @click="askForPlayer = true">Speichern</button>
      </template>
      <template v-else>
        <p class="font-display font-bold">Welcher Spieler warst du?</p>
        <div class="mt-3 grid grid-cols-2 gap-2">
          <button
            v-for="p in game.players"
            :key="p.id"
            type="button"
            class="pick"
            :class="{ 'pick-on': selectedId === p.id }"
            @click="selectedId = p.id"
          >
            <PlayerAvatar :id="p.id" :name="p.name" size="sm" />
            <span class="truncate">{{ p.name }}</span>
          </button>
        </div>
        <p v-if="saveError" class="text-sm text-brand mt-2">{{ saveError }}</p>
        <button
          type="button"
          class="btn btn-sun w-full mt-3"
          :disabled="!selectedId || saving"
          @click="saveToDatabase"
        >{{ saving ? 'Wird gespeichert…' : 'Speichern' }}</button>
      </template>
    </section>

    <!-- Guest: invite to log in and keep the round -->
    <section v-else-if="auth.initialized && !auth.isLoggedIn" class="glass guest mt-4 p-4">
      <div class="flex items-start gap-3">
        <span class="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-sun/20 text-sun">
          <AppIcon name="chart" :size="22" />
        </span>
        <div class="min-w-0">
          <p class="font-display text-lg font-bold leading-tight">Runde speichern &amp; Statistik sehen</p>
          <p class="mt-1 text-sm text-white/60">
            Mit einem Konto siehst du deinen Verlauf, deine stärksten Bahnen, Rekorde und Abzeichen.
            Die Scorekarte bleibt erhalten, bis du sie schliesst.
          </p>
        </div>
      </div>
      <div class="mt-3 grid grid-cols-2 gap-2">
        <router-link :to="{ path: '/login', query: { redirect: '/ranking' } }" class="btn btn-sun" @click="track('guest_save_prompt', { action: 'login' })">Einloggen</router-link>
        <router-link :to="{ path: '/signup', query: { redirect: '/ranking' } }" class="btn btn-ghost" @click="track('guest_save_prompt', { action: 'signup' })">Registrieren</router-link>
      </div>
    </section>

    <BadgeUnlock :result="showUnlock ? statsStore.lastSave : null" @close="showUnlock = false" />

    <button type="button" class="btn btn-sun w-full mt-4" @click="shareOpen = true">
      <AppIcon name="share" :size="20" /> Ergebnis teilen
    </button>

    <div class="mt-3 grid grid-cols-2 gap-2">
      <router-link :to="playPath" class="btn btn-ghost">{{ game.readOnly ? 'Scorekarte ansehen' : 'Scorekarte ändern' }}</router-link>
      <button type="button" class="btn btn-primary" @click="closeGame">Schliessen</button>
    </div>
    <HandicapInfoSheet :open="infoOpen" @close="infoOpen = false" />

    <ShareSheet
      v-if="shareOpen"
      :ranking="ranking"
      :complete="game.isGameComplete"
      :net="isNet"
      :date="game.startedAt"
      @close="shareOpen = false"
    />
  </div>
</template>

<script setup>
import { computed, defineAsyncComponent, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppIcon from '../components/AppIcon.vue'
import Podium from '../components/Podium.vue'
import PlayerAvatar from '../components/PlayerAvatar.vue'
import TournamentSubmitCard from '../components/TournamentSubmitCard.vue'
import HandicapInfoSheet from '../components/HandicapInfoSheet.vue'
import { playerTotal, useGameStore } from '../stores/game'
import { useLiveStore } from '../stores/live'
import { useHandicap } from '../composables/useHandicap'
import { formatHandicap, formatScore, rankPlayers } from '../lib/handicap'
import { useAuthStore } from '../stores/auth'
import { useStatsStore } from '../stores/stats'
import BadgeUnlock from '../components/stats/BadgeUnlock.vue'
import { colorFor } from '../lib/players'
import { track } from '../lib/analytics'
import { trackFeature } from '../stores/badges'
import { pendingSync } from '../lib/pwa'
import { confirmDialog } from '../lib/dialog'

// Loaded only when the user opens the share sheet, so the canvas renderer stays out of the main bundle.
const ShareSheet = defineAsyncComponent(() => import('../components/ShareSheet.vue'))

const router = useRouter()
const route = useRoute()
// Same screen for the local game and for a shared live game (both stores have the same interface).
const isLive = route.meta.live === true
const game = isLive ? useLiveStore() : useGameStore()
const playPath = computed(() => (isLive ? `/live/${game.code}` : '/Traks'))
const auth = useAuthStore()
const statsStore = useStatsStore()
const showUnlock = ref(false)

const mode = ref('gross') // 'gross' | 'net'
const infoOpen = ref(false)

const entries = computed(() =>
  game.players.map((p) => ({
    id: p.id,
    name: p.name,
    player: p,
    gross: playerTotal(p),
    handicap: typeof p.handicap === 'number' ? p.handicap : null,
  })),
)
const hasAnyHandicap = computed(() => entries.value.some((e) => e.handicap != null))
const hasPlayersWithoutHandicap = computed(() => entries.value.some((e) => e.handicap == null))
const isNet = computed(() => mode.value === 'net' && hasAnyHandicap.value)
const ranking = computed(() => rankPlayers(entries.value, isNet.value ? 'net' : 'gross'))

function toggleOwn(playerId) {
  const p = game.players.find((x) => x.id === playerId)
  if (p?.handicap === ownValue.value) {
    game.setHandicap(playerId, null)
    return
  }
  // Only one player can carry the logged-in user's handicap.
  game.players.forEach((x) => {
    if (x.handicap === ownValue.value) game.setHandicap(x.id, null)
  })
  game.setHandicap(playerId, ownValue.value)
  track('handicap_assigned')
}

function setMode(m) {
  if (mode.value === m) return
  mode.value = m
  track('ranking_mode', { mode: m })
}
const replayKey = ref(0)
const askForPlayer = ref(false)
const selectedId = ref(null)
const saving = ref(false)
const saved = ref(isLive ? game.saved : false)
const saveError = ref('')
const savedQueued = ref(false) // saved on this device, still waiting for the server (offline)
const own = useHandicap()
const ownValue = computed(() => own.handicap.value.value)
const shareOpen = ref(false)

function replay() {
  replayKey.value++
  track('podium_replay')
}

onMounted(() => {
  track('podium_view', { player_count: game.playerCount, game_complete: game.isGameComplete })
  // A finished round with at least two players = "zusammen gespielt".
  if (game.playerCount >= 2 && (game.isGameComplete || (isLive && game.isFinished))) trackFeature('group_game')
})

function cellClass(p, h) {
  if (!p.played[h - 1]) return 'empty'
  const v = p.hits[h - 1]
  if (v === 1) return 'ace'
  if (v >= 6) return 'bad'
  return ''
}

async function saveToDatabase() {
  if (!auth.user?.uid || !selectedId.value) return
  saving.value = true
  saveError.value = ''
  try {
    const playedGame = game.toLegacyPlayers(selectedId.value)
    const caclHits = playedGame[0].track.reduce((sum, t) => sum + (t.played ? t.hits : 0), 0)
    // Same path and field names as the original app: playedGames/{uid}/{uid}/{autoId}
    const res = await statsStore.saveGame(playedGame, caclHits)
    savedQueued.value = Boolean(res?.queued)
    saved.value = true
    showUnlock.value = true
    own.reload() // include the newly saved round in the handicap
    if (isLive) game.markSaved()
    track('save_result', { player_count: game.playerCount })
  } catch (err) {
    saveError.value = auth.sessionExpired
      ? 'Deine Sitzung ist abgelaufen. Bitte erneut einloggen.'
      : 'Speichern fehlgeschlagen: ' + (err?.message || 'unbekannter Fehler')
  } finally {
    saving.value = false
  }
}

function finishLive() {
  game.finish()
  track('live_game_finish', { player_count: game.playerCount, device_count: game.memberCount })
}

async function closeGame() {
  if (isLive) {
    const ok = await confirmDialog({
      text:
        game.isFinished || game.readOnly
          ? 'Gemeinsames Spiel auf diesem Gerät schliessen?'
          : 'Gemeinsames Spiel verlassen? Das Spiel läuft für die anderen weiter, du kannst jederzeit über den Link zurück.',
    })
    if (!ok) return
    game.leave()
    router.push('/')
    return
  }
  const ok = await confirmDialog({
    text: 'Spiel schliessen? Die Scorekarte dieses Spiels wird gelöscht.',
    confirmText: 'Schliessen',
    danger: true,
  })
  if (!ok) return
  game.resetGame()
  router.push('/')
}
</script>

<style scoped>
@reference "../style.css";
.seg-wrap {
  @apply flex gap-1 rounded-2xl bg-white/[0.07] ring-1 ring-white/10 p-1;
}
.seg-btn {
  @apply flex-1 rounded-xl px-2 py-2.5 text-sm font-bold text-white/55 transition;
}
.seg-btn.on {
  @apply bg-sun text-ink shadow-md shadow-sun/20;
}
.rank-pill {
  @apply h-8 w-8 shrink-0 rounded-full grid place-items-center font-display font-bold text-sm bg-white/10 text-white/80;
}
.rank-1 { @apply bg-sun text-ink; }
.rank-2 { @apply bg-[#c9d1da] text-ink; }
.rank-3 { @apply bg-[#e09a5c] text-ink; }
.pick {
  @apply flex items-center gap-2 rounded-2xl bg-white/8 ring-1 ring-white/10 px-3 py-3 font-bold text-left transition active:scale-95;
}
.pick-on { @apply bg-sun/20 ring-2 ring-sun; }
.guest { @apply bg-gradient-to-br from-sun/[0.12] to-white/[0.04] ring-sun/25; }

.card-table {
  border-collapse: separate;
  border-spacing: 0;
  width: max-content;
  min-width: 100%;
  font-variant-numeric: tabular-nums;
  font-size: 0.85rem;
}
.card-table th,
.card-table td {
  padding: 0.55rem 0.5rem;
  text-align: center;
  min-width: 2rem;
  border-top: 1px solid rgba(255, 255, 255, 0.07);
}
.card-table thead th {
  font-size: 0.7rem;
  color: rgba(255, 255, 255, 0.45);
  border-top: 0;
}
.sticky-col {
  position: sticky;
  left: 0;
  z-index: 1;
  text-align: left !important;
  min-width: 7rem !important;
  max-width: 7rem;
  background: #0c1d13;
  padding-left: 1rem !important;
  box-shadow: 6px 0 12px -6px rgba(0, 0, 0, 0.6);
}
.card-table tbody th { font-weight: 700; }
.dot { width: 9px; height: 9px; border-radius: 9999px; flex-shrink: 0; }
.netto { color: #3ddc97; }
.tot { font-family: var(--font-display); font-weight: 700; color: #ffd23f; min-width: 3rem !important; }
.empty { color: rgba(255, 255, 255, 0.2); }
.ace { color: #3ddc97; font-weight: 800; }
.bad { color: #ff8b84; font-weight: 700; }
</style>
