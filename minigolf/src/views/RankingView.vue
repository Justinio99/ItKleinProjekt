<template>
  <div class="space-y-5">
    <h1 class="text-center text-3xl font-black">Rangliste</h1>

    <section class="card !px-3 !pt-4 !pb-3">
      <Podium :ranking="ranking" :replay-key="replayKey" />
      <div class="mt-3 flex justify-center">
        <button type="button" class="chip-btn" @click="replayKey++">↻ Animation wiederholen</button>
      </div>
    </section>

    <!-- Full result list + scorecard -->
    <section class="card !p-3">
      <ol class="space-y-1.5">
        <li
          v-for="r in ranking"
          :key="r.id"
          class="flex items-center justify-between rounded-xl px-3 py-2.5"
          :class="r.rank === 1 ? 'bg-sun/30' : 'bg-stone-50'"
        >
          <span class="flex items-center gap-3 min-w-0">
            <span class="rank-pill" :class="`rank-${Math.min(r.rank, 4)}`">{{ r.rank }}</span>
            <span class="font-extrabold truncate">{{ r.name }}</span>
          </span>
          <span class="font-black text-lg tabular-nums">
            {{ r.result }} <span class="text-xs font-bold text-stone-500">Schläge</span>
          </span>
        </li>
      </ol>

      <details class="mt-3">
        <summary class="cursor-pointer text-sm font-bold text-brand">Scorekarte anzeigen</summary>
        <div class="mt-2 overflow-x-auto">
          <table class="w-full text-sm text-center border-separate border-spacing-y-1">
            <thead>
              <tr class="text-xs text-stone-500">
                <th class="text-left px-2">Bahn</th>
                <th v-for="p in game.players" :key="p.id" class="px-1 truncate max-w-[70px]">{{ p.name }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="h in 18" :key="h">
                <td class="text-left px-2 font-bold text-stone-600">{{ h }}</td>
                <td v-for="p in game.players" :key="p.id" class="px-1 tabular-nums">
                  {{ p.played[h - 1] ? p.hits[h - 1] : '–' }}
                </td>
              </tr>
              <tr class="font-black">
                <td class="text-left px-2">Total</td>
                <td v-for="p in game.players" :key="p.id" class="px-1 tabular-nums">{{ total(p) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </details>
    </section>

    <p v-if="!game.isGameComplete" class="text-center text-sm text-amber-700 bg-amber-50 rounded-xl px-3 py-2">
      Es sind noch nicht alle Bahnen eingetragen.
      <router-link to="/Traks" class="font-bold underline">Weiter spielen</router-link>
    </p>

    <!-- Save result (only when logged in) -->
    <section v-if="auth.isLoggedIn" class="card">
      <template v-if="saved">
        <p class="font-extrabold text-grass">✓ Dein Resultat wurde gespeichert.</p>
        <router-link to="/statistik" class="btn btn-ghost w-full mt-3">Zur Statistik</router-link>
      </template>
      <template v-else-if="!askForPlayer">
        <p class="font-extrabold">Möchtest du dein Resultat speichern?</p>
        <button type="button" class="btn btn-primary w-full mt-3" @click="askForPlayer = true">Speichern</button>
      </template>
      <template v-else>
        <p class="font-extrabold">Welcher Spieler warst du?</p>
        <select v-model="selectedId" class="input mt-2">
          <option :value="null" disabled>Bitte auswählen</option>
          <option v-for="p in game.players" :key="p.id" :value="p.id">{{ p.name }}</option>
        </select>
        <p v-if="saveError" class="text-sm text-brand mt-2">{{ saveError }}</p>
        <button
          type="button"
          class="btn btn-primary w-full mt-3"
          :disabled="!selectedId || saving"
          @click="saveToDatabase"
        >{{ saving ? 'Wird gespeichert…' : 'Speichern' }}</button>
      </template>
    </section>
    <p v-else class="text-center text-sm text-stone-600">
      <router-link to="/login" class="font-bold text-brand underline">Einloggen</router-link>,
      um dein Resultat in der Statistik zu speichern.
    </p>

    <div class="grid grid-cols-2 gap-2">
      <router-link to="/Traks" class="btn btn-ghost">Scorekarte ändern</router-link>
      <button type="button" class="btn btn-dark" @click="closeGame">Schliessen</button>
    </div>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { addDoc, collection, serverTimestamp } from 'firebase/firestore'
import Podium from '../components/Podium.vue'
import { useGameStore, playerTotal } from '../stores/game'
import { useAuthStore } from '../stores/auth'
import { db } from '../lib/firebase'

const router = useRouter()
const game = useGameStore()
const auth = useAuthStore()

const ranking = computed(() => game.ranking)
const replayKey = ref(0)
const askForPlayer = ref(false)
const selectedId = ref(null)
const saving = ref(false)
const saved = ref(false)
const saveError = ref('')

function total(p) {
  return playerTotal(p)
}

async function saveToDatabase() {
  const uid = auth.user?.uid
  if (!uid || !selectedId.value) return
  saving.value = true
  saveError.value = ''
  try {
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
  } catch (err) {
    saveError.value = 'Speichern fehlgeschlagen: ' + (err?.message || 'unbekannter Fehler')
  } finally {
    saving.value = false
  }
}

function closeGame() {
  const ok = window.confirm('Spiel schliessen? Die Scorekarte dieses Spiels wird gelöscht.')
  if (!ok) return
  game.resetGame()
  router.push('/')
}
</script>

<style scoped>
@reference "../style.css";
.chip-btn {
  @apply rounded-full bg-stone-100 px-4 py-2 text-sm font-bold text-stone-700 hover:bg-stone-200 active:scale-95 transition;
}
.rank-pill {
  @apply h-8 w-8 shrink-0 rounded-full grid place-items-center font-black text-sm bg-stone-200 text-stone-700;
}
.rank-1 { @apply bg-sun text-ink; }
.rank-2 { @apply bg-stone-300 text-ink; }
.rank-3 { @apply bg-[#e2a36b] text-white; }
</style>
