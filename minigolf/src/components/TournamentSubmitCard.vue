<template>
  <section v-if="tstore.active || done" class="glass mt-4 p-4 t-submit">
    <p class="kicker flex items-center gap-1.5"><AppIcon name="trophy" :size="13" /> Turniermodus</p>
    <p class="font-display text-lg font-bold mt-0.5 truncate">{{ modeName }}</p>

    <template v-if="done">
      <p class="font-display font-bold text-mint flex items-center gap-2 mt-2">
        <AppIcon name="check" :size="20" /> Runde eingereicht ({{ doneTotal }} Schläge)
      </p>
      <p class="text-sm text-white/65 mt-1">
        Sie zählt, sobald <b>{{ doneMarker }}</b> sie als Zähler bestätigt hat.
      </p>
      <router-link :to="`/turniere/${doneId}`" class="btn btn-sun w-full mt-3">Zur Turnier-Rangliste</router-link>
    </template>

    <p v-else-if="!auth.isLoggedIn || auth.user?.uid !== tstore.mode.uid" class="text-sm text-white/60 mt-2">
      Melde dich mit dem Konto an, mit dem du dem Turnier beigetreten bist, um die Runde einzureichen.
    </p>
    <p v-else-if="!game.isGameComplete" class="text-sm text-white/60 mt-2">
      Sobald alle 18 Bahnen eingetragen sind, kannst du die Runde einreichen.
    </p>

    <template v-else>
      <p class="text-sm text-white/70 mt-2">Welcher Spieler warst du?</p>
      <div class="mt-2 grid grid-cols-2 gap-2">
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

      <p class="text-sm text-white/70 mt-4">Wer hat mitgezählt? (Zähler)</p>
      <p class="text-xs text-white/45">Ein anderer Turnierteilnehmer bestätigt dein Resultat.</p>
      <select v-model="markerUid" class="input mt-2" :disabled="loadingMarkers">
        <option value="" disabled>{{ loadingMarkers ? 'Lade…' : markers.length ? 'Zähler wählen…' : 'Noch keine anderen Teilnehmer' }}</option>
        <option v-for="m in markers" :key="m.uid" :value="m.uid">{{ m.displayName }}</option>
      </select>

      <p v-if="tstore.mode.edited" class="text-xs text-sun mt-2">
        Hinweis: Das Resultat wurde nach Spielende geändert. Das wird bei der Prüfung berücksichtigt.
      </p>
      <p v-if="error" class="text-sm text-brand font-bold mt-2">{{ error }}</p>
      <button type="button" class="btn btn-sun w-full mt-3" :disabled="!selectedId || !markerUid || submitting" @click="submit">
        {{ submitting ? 'Wird eingereicht…' : 'Runde einreichen' }}
      </button>
    </template>

    <button v-if="!done" type="button" class="mt-3 text-xs text-white/45 underline" @click="end">
      Turniermodus beenden
    </button>
  </section>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import PlayerAvatar from './PlayerAvatar.vue'
import {
  computeFlags,
  getTournament,
  historyTotals,
  listParticipants,
  loadSavedRounds,
  roundStats,
  submitRound,
} from '../lib/tournaments'
import { useAuthStore } from '../stores/auth'
import { useGameStore } from '../stores/game'
import { useTournamentStore } from '../stores/tournament'
import { useHandicap } from '../composables/useHandicap'
import { track } from '../lib/analytics'
import { confirmDialog } from '../lib/dialog'

const auth = useAuthStore()
const game = useGameStore()
const tstore = useTournamentStore()
const own = useHandicap()

const selectedId = ref(null)
const markerUid = ref('')
const participants = ref([])
const loadingMarkers = ref(false)
const submitting = ref(false)
const error = ref('')
const done = ref(false)
const doneId = ref('')
const doneTotal = ref(0)
const doneMarker = ref('')
const modeName = ref(tstore.mode?.name || '')

const markers = computed(() => participants.value.filter((p) => p.uid !== auth.user?.uid))

// Preselect the player whose name matches the tournament display name.
const autoPlayer = computed(() => {
  if (!tstore.mode) return null
  const n = (tstore.mode.displayName || '').trim().toLowerCase()
  const m = game.players.filter((p) => p.name.trim().toLowerCase() === n)
  if (m.length === 1) return m[0]
  return game.players.length === 1 ? game.players[0] : null
})

async function prepare() {
  if (!tstore.active || !game.isGameComplete || participants.value.length) return
  if (selectedId.value == null && autoPlayer.value) selectedId.value = autoPlayer.value.id
  loadingMarkers.value = true
  try {
    participants.value = await listParticipants(tstore.mode.id)
  } catch (e) {
    error.value = 'Teilnehmer konnten nicht geladen werden: ' + (e?.message || '')
  } finally {
    loadingMarkers.value = false
  }
}

async function submit() {
  const p = game.players.find((x) => x.id === selectedId.value)
  const marker = markers.value.find((m) => m.uid === markerUid.value)
  if (!p || !marker || !tstore.mode) return
  submitting.value = true
  error.value = ''
  try {
    const t = await getTournament(tstore.mode.id)
    if (!t) throw new Error('Turnier nicht gefunden.')
    const hits = p.played.every(Boolean) ? [...p.hits] : []
    const { total, aces } = roundStats(hits.length ? hits : [0])
    // Plausibility check against the player's own saved rounds (soft, client-side).
    let history = []
    try {
      history = historyTotals(await loadSavedRounds(auth.user.uid))
    } catch {
      /* no history available -> "erste_runde" flag */
    }
    const handicap = own.handicap.value?.value ?? null
    const m = tstore.mode
    const flags = computeFlags({
      total,
      aces,
      startedAt: m.playStart,
      finishedAt: m.finishedAt,
      edited: m.edited,
      history,
      handicap,
    })
    await submitRound(t, {
      uid: auth.user.uid,
      displayName: m.displayName,
      hits,
      source: 'turniermodus',
      sourceGameId: `${m.startedAt}`,
      marker,
      flags,
      handicap,
      holeTimes: m.holeTimes,
      startedAt: m.playStart,
      finishedAt: m.finishedAt,
    })
    track('tournament_submit', { source: 'turniermodus', flagged: flags.length > 0 })
    doneId.value = t.id
    doneTotal.value = total
    doneMarker.value = marker.displayName
    done.value = true
    tstore.endMode()
  } catch (e) {
    error.value = e?.message || 'Einreichen fehlgeschlagen.'
  } finally {
    submitting.value = false
  }
}

onMounted(prepare)
watch(() => [game.isGameComplete, auth.user?.uid], prepare)

async function end() {
  const ok = await confirmDialog({
    text: 'Turniermodus beenden? Die Runde wird dann nicht eingereicht.',
    confirmText: 'Beenden',
  })
  if (ok) tstore.endMode()
}
</script>

<style scoped>
@reference "../style.css";
.t-submit {
  @apply ring-sun/35;
  background-image: linear-gradient(135deg, rgba(255, 210, 63, 0.12), transparent 65%);
}
.pick {
  @apply flex items-center gap-2 rounded-2xl bg-white/5 ring-1 ring-white/10 px-3 py-2.5 text-sm font-semibold transition active:scale-95;
}
.pick-on {
  @apply bg-sun/15 ring-2 ring-sun text-white;
}
</style>
