<template>
  <section v-if="tstore.active || done" class="glass mt-4 p-4 t-submit">
    <p class="kicker flex items-center gap-1.5"><AppIcon name="trophy" :size="13" /> Turniermodus</p>
    <p class="font-display text-lg font-bold mt-0.5 truncate">{{ modeName }}</p>

    <template v-if="done">
      <p class="font-display font-bold text-mint flex items-center gap-2 mt-2">
        <AppIcon name="check" :size="20" /> Runde eingereicht ({{ doneTotal }} Schläge)
      </p>
      <router-link :to="`/turniere/${doneId}`" class="btn btn-sun w-full mt-3">Zur Turnier-Rangliste</router-link>
    </template>

    <p v-else-if="!auth.isLoggedIn || auth.user?.uid !== tstore.mode.uid" class="text-sm text-white/60 mt-2">
      Melde dich mit dem Konto an, mit dem du dem Turnier beigetreten bist, um die Runde einzureichen.
    </p>
    <p v-else-if="!game.isGameComplete" class="text-sm text-white/60 mt-2">
      Sobald alle 18 Bahnen eingetragen sind, wird deine Runde eingereicht.
    </p>

    <template v-else>
      <p v-if="submitting" class="text-sm text-white/60 mt-2">Wird eingereicht…</p>
      <template v-else>
        <p class="text-sm text-white/70 mt-2">
          {{ autoPlayer ? 'Deine Runde:' : 'Welcher Spieler warst du?' }}
        </p>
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
        <p v-if="error" class="text-sm text-brand font-bold mt-2">{{ error }}</p>
        <button type="button" class="btn btn-sun w-full mt-3" :disabled="!selectedId" @click="submit">
          Runde einreichen
        </button>
      </template>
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
import { getTournament, submitRound } from '../lib/tournaments'
import { useAuthStore } from '../stores/auth'
import { useGameStore } from '../stores/game'
import { useTournamentStore } from '../stores/tournament'
import { track } from '../lib/analytics'

const auth = useAuthStore()
const game = useGameStore()
const tstore = useTournamentStore()

const selectedId = ref(null)
const submitting = ref(false)
const error = ref('')
const done = ref(false)
const doneId = ref('')
const doneTotal = ref(0)
let autoTried = false
const modeName = ref(tstore.mode?.name || '')

// The player whose name matches the tournament display name (case-insensitive).
const autoPlayer = computed(() => {
  if (!tstore.mode) return null
  const n = (tstore.mode.displayName || '').trim().toLowerCase()
  const m = game.players.filter((p) => p.name.trim().toLowerCase() === n)
  if (m.length === 1) return m[0]
  return game.players.length === 1 ? game.players[0] : null
})

async function submit() {
  const p = game.players.find((x) => x.id === selectedId.value)
  if (!p || !tstore.mode) return
  submitting.value = true
  error.value = ''
  try {
    const t = await getTournament(tstore.mode.id)
    if (!t) throw new Error('Turnier nicht gefunden.')
    const hits = p.played.every(Boolean) ? [...p.hits] : []
    await submitRound(t, {
      uid: auth.user.uid,
      displayName: tstore.mode.displayName,
      hits,
      source: 'turniermodus',
      sourceGameId: `${tstore.mode.startedAt}`,
    })
    track('tournament_submit', { source: 'turniermodus' })
    doneId.value = t.id
    doneTotal.value = hits.reduce((s, v) => s + v, 0)
    done.value = true
    tstore.endMode()
  } catch (e) {
    error.value = e?.message || 'Einreichen fehlgeschlagen.'
  } finally {
    submitting.value = false
  }
}

async function tryAuto() {
  if (autoTried || !tstore.active || !game.isGameComplete) return
  await auth.ready()
  if (auth.user?.uid !== tstore.mode?.uid || !autoPlayer.value) return
  autoTried = true
  selectedId.value = autoPlayer.value.id
  submit()
}

onMounted(tryAuto)
watch(() => [game.isGameComplete, auth.user?.uid], tryAuto)

function end() {
  if (window.confirm('Turniermodus beenden? Die Runde wird dann nicht eingereicht.')) tstore.endMode()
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
