<template>
  <div class="page">
    <header class="text-center">
      <p class="kicker">{{ isLive && !game.isFinished ? 'Zwischenstand · Gemeinsames Spiel' : 'Spiel beendet' }}</p>
      <h1 class="text-4xl font-bold">Rangliste</h1>
    </header>

    <section class="glass mt-4 !px-3 !pt-3 !pb-3 overflow-visible">
      <Podium :ranking="ranking" :replay-key="replayKey" />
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
          <span class="flex-1 min-w-0 truncate font-display font-bold">{{ r.name }}</span>
          <span class="font-display text-xl font-bold tabular-nums">{{ r.result }}</span>
          <span class="text-xs text-white/45 -ml-1.5">Schläge</span>
        </li>
      </ol>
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
              <td class="tot">{{ r.result }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <p v-if="!game.isGameComplete" class="mt-4 text-center text-sm text-sun bg-sun/10 rounded-2xl px-3 py-2.5 ring-1 ring-sun/25">
      Es sind noch nicht alle Bahnen eingetragen.
      <router-link v-if="!game.readOnly" :to="playPath" class="font-bold underline">Weiter spielen</router-link>
    </p>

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
          <AppIcon name="check" :size="20" /> Dein Resultat wurde gespeichert.
        </p>
        <router-link to="/statistik" class="btn btn-ghost w-full mt-3">Zur Statistik</router-link>
      </template>
      <template v-else-if="!askForPlayer">
        <p class="font-display font-bold">Möchtest du dein Resultat speichern?</p>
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
    <p v-else-if="!auth.isLoggedIn" class="mt-4 text-center text-sm text-white/55">
      <router-link to="/login" class="font-bold text-sun underline">Einloggen</router-link>,
      um dein Resultat in der Statistik zu speichern.
    </p>

    <div class="mt-4 grid grid-cols-2 gap-2">
      <router-link :to="playPath" class="btn btn-ghost">{{ game.readOnly ? 'Scorekarte ansehen' : 'Scorekarte ändern' }}</router-link>
      <button type="button" class="btn btn-primary" @click="closeGame">Schliessen</button>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppIcon from '../components/AppIcon.vue'
import Podium from '../components/Podium.vue'
import PlayerAvatar from '../components/PlayerAvatar.vue'
import { useGameStore } from '../stores/game'
import { useLiveStore } from '../stores/live'
import { useAuthStore } from '../stores/auth'
import { colorFor } from '../lib/players'
import { track } from '../lib/analytics'

const router = useRouter()
const route = useRoute()
// Same screen for the local game and for a shared live game (both stores have the same interface).
const isLive = route.meta.live === true
const game = isLive ? useLiveStore() : useGameStore()
const playPath = computed(() => (isLive ? `/live/${game.code}` : '/Traks'))
const auth = useAuthStore()

const ranking = computed(() => game.ranking)
const replayKey = ref(0)
const askForPlayer = ref(false)
const selectedId = ref(null)
const saving = ref(false)
const saved = ref(isLive ? game.saved : false)
const saveError = ref('')

function replay() {
  replayKey.value++
  track('podium_replay')
}

onMounted(() => {
  track('podium_view', { player_count: game.playerCount, game_complete: game.isGameComplete })
})

function cellClass(p, h) {
  if (!p.played[h - 1]) return 'empty'
  const v = p.hits[h - 1]
  if (v === 1) return 'ace'
  if (v >= 6) return 'bad'
  return ''
}

async function saveToDatabase() {
  const uid = auth.user?.uid
  if (!uid || !selectedId.value) return
  saving.value = true
  saveError.value = ''
  try {
    const [{ db }, { addDoc, collection, serverTimestamp }] = await Promise.all([
      import('../lib/firebaseDb'),
      import('firebase/firestore'),
    ])
    const playedGame = game.toLegacyPlayers(selectedId.value)
    const caclHits = playedGame[0].track.reduce((sum, t) => sum + (t.played ? t.hits : 0), 0)
    // Same path and field names as the original app: playedGames/{uid}/{uid}/{autoId}
    await addDoc(collection(db, 'playedGames', uid, uid), {
      playedGame,
      caclHits,
      userId: uid,
      createdAt: serverTimestamp(),
    })
    saved.value = true
    if (isLive) game.markSaved()
    track('save_result', { player_count: game.playerCount })
  } catch (err) {
    saveError.value = 'Speichern fehlgeschlagen: ' + (err?.message || 'unbekannter Fehler')
  } finally {
    saving.value = false
  }
}

function finishLive() {
  game.finish()
  track('live_game_finish', { player_count: game.playerCount, device_count: game.memberCount })
}

function closeGame() {
  if (isLive) {
    const ok = window.confirm(
      game.isFinished || game.readOnly
        ? 'Gemeinsames Spiel auf diesem Gerät schliessen?'
        : 'Gemeinsames Spiel verlassen? Das Spiel läuft für die anderen weiter, du kannst jederzeit über den Link zurück.',
    )
    if (!ok) return
    game.leave()
    router.push('/')
    return
  }
  const ok = window.confirm('Spiel schliessen? Die Scorekarte dieses Spiels wird gelöscht.')
  if (!ok) return
  game.resetGame()
  router.push('/')
}
</script>

<style scoped>
@reference "../style.css";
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
.tot { font-family: var(--font-display); font-weight: 700; color: #ffd23f; min-width: 3rem !important; }
.empty { color: rgba(255, 255, 255, 0.2); }
.ace { color: #3ddc97; font-weight: 800; }
.bad { color: #ff8b84; font-weight: 700; }
</style>
