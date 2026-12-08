<template>
  <div class="page">
    <header class="flex items-center gap-3">
      <router-link to="/" class="icon-btn" aria-label="Zurück"><AppIcon name="left" /></router-link>
      <div>
        <p class="kicker">Neues Spiel</p>
        <h1 class="text-3xl font-bold leading-none">Spieler</h1>
      </div>
    </header>

    <!-- Inline add -->
    <form class="mt-6 flex gap-2" @submit.prevent="addFromInput">
      <input
        ref="inputEl"
        v-model="draft"
        type="text"
        class="input flex-1"
        placeholder="Name eingeben…"
        maxlength="20"
        autocomplete="off"
        enterkeyhint="done"
      />
      <button
        type="submit"
        class="h-[52px] w-[52px] shrink-0 rounded-2xl bg-sun text-ink grid place-items-center active:scale-90 transition disabled:opacity-40"
        :disabled="!draft.trim() || players.length >= MAX"
        aria-label="Spieler hinzufügen"
      >
        <AppIcon name="plus" :size="26" />
      </button>
    </form>

    <!-- Recent names -->
    <div v-if="suggestions.length" class="mt-3 flex flex-wrap gap-2">
      <button
        v-for="n in suggestions"
        :key="n"
        type="button"
        class="rounded-full bg-white/8 ring-1 ring-white/10 px-3 py-1.5 text-sm font-semibold text-white/80 active:scale-95 transition"
        @click="add(n)"
      >+ {{ n }}</button>
    </div>

    <!-- Player list -->
    <TransitionGroup tag="ul" name="plist" class="mt-5 space-y-2.5">
      <li v-for="(p, i) in players" :key="p.key" class="glass !rounded-2xl p-2.5 pr-2">
        <div class="flex items-center gap-3">
          <PlayerAvatar :id="i + 1" :name="p.name" size="lg" />
        <div class="min-w-0 flex-1">
          <p class="kicker !tracking-widest">Spieler {{ i + 1 }}</p>
          <p class="font-display text-lg font-bold truncate">{{ p.name }}</p>
        </div>
        <div class="flex items-center">
          <button type="button" class="mini" :disabled="i === 0" aria-label="Nach oben" @click="move(i, -1)">
            <AppIcon name="up" :size="18" />
          </button>
          <button
            type="button"
            class="mini"
            :disabled="i === players.length - 1"
            aria-label="Nach unten"
            @click="move(i, 1)"
          >
            <AppIcon name="down" :size="18" />
          </button>
          <button type="button" class="mini !text-brand" aria-label="Entfernen" @click="remove(i)">
            <AppIcon name="x" :size="18" />
          </button>
        </div>
        </div>

        <!-- Optional handicap for the Netto ranking -->
        <div v-if="showHandicap" class="hcp-row">
          <label class="flex items-center gap-2 text-sm font-semibold text-white/70" :for="`hcp-${p.key}`">
            Handicap <span class="text-white/35 font-normal">(optional)</span>
          </label>
          <div class="flex items-center gap-2">
            <button
              v-if="canUseOwn(p)"
              type="button"
              class="own-btn"
              @click="useOwn(p)"
            >Mein Handicap {{ formatHandicap(ownHandicap.handicap.value.value) }}</button>
            <input
              :id="`hcp-${p.key}`"
              v-model="p.handicapInput"
              type="text"
              inputmode="decimal"
              class="hcp-input"
              placeholder="–"
              maxlength="5"
              autocomplete="off"
              @blur="normalizeInput(p)"
            />
          </div>
        </div>
      </li>
    </TransitionGroup>

    <!-- Handicap toggle -->
    <div v-if="players.length" class="mt-4 flex items-center justify-between gap-3 px-1">
      <button
        type="button"
        class="flex items-center gap-2 text-sm font-bold text-white/70"
        :aria-expanded="showHandicap"
        @click="showHandicap = !showHandicap"
      >
        <span class="switch" :class="{ on: showHandicap }" aria-hidden="true"><i></i></span>
        <span class="text-left leading-tight">
          Handicap eintragen<br /><span class="font-normal text-xs text-white/40">optional, für die Netto-Wertung</span>
        </span>
      </button>
      <button type="button" class="text-white/50 p-1" aria-label="So wird das Handicap berechnet" @click="infoOpen = true">
        <AppIcon name="info" :size="18" />
      </button>
    </div>
    <HandicapInfoSheet :open="infoOpen" @close="infoOpen = false" />

    <p v-if="!players.length" class="mt-10 text-center text-white/45">
      Noch niemand dabei.<br />Füge mindestens einen Spieler hinzu.
    </p>

    <button
      type="button"
      class="btn btn-primary w-full mt-8 !py-5 text-xl font-display"
      :disabled="!players.length"
      @click="startGame"
    >
      Los geht’s <AppIcon name="right" :size="22" />
    </button>
    <button
      type="button"
      class="btn btn-ghost w-full mt-3 !py-4"
      :disabled="!players.length || creating || !online"
      @click="startLive"
    >
      <AppIcon name="qr" :size="22" />
      {{ creating ? 'Spiel wird erstellt…' : 'Gemeinsames Spiel per QR-Code' }}
    </button>
    <OfflineNote class="mt-3">Offline: Gemeinsame Spiele brauchen Internet. «Los geht’s» funktioniert auch ohne Netz.</OfflineNote>
    <p v-if="liveError" class="mt-2 text-center text-sm text-brand">{{ liveError }}</p>
    <p class="mt-3 text-center text-xs text-white/40">Bis zu {{ MAX }} Spieler · Reihenfolge = Abschlag-Reihenfolge</p>
  </div>
</template>

<script setup>
import OfflineNote from '../components/OfflineNote.vue'
import { online } from '../lib/pwa'
import { computed, nextTick, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import AppIcon from '../components/AppIcon.vue'
import PlayerAvatar from '../components/PlayerAvatar.vue'
import { useGameStore } from '../stores/game'
import { useLiveStore } from '../stores/live'
import { friendlyError } from '../lib/live'
import { track } from '../lib/analytics'
import { trackFeature } from '../stores/badges'
import { loadRecentNames, rememberNames } from '../lib/players'
import HandicapInfoSheet from '../components/HandicapInfoSheet.vue'
import { useHandicap } from '../composables/useHandicap'
import { useAuthStore } from '../stores/auth'
import { formatHandicap, parseManualHandicap } from '../lib/handicap'

const MAX = 8
const router = useRouter()
const game = useGameStore()
const auth = useAuthStore()
const ownHandicap = useHandicap()

const showHandicap = ref(false)
const infoOpen = ref(false)

function canUseOwn(p) {
  return (
    auth.isLoggedIn &&
    ownHandicap.handicap.value.value != null &&
    parseManualHandicap(p.handicapInput) !== ownHandicap.handicap.value.value
  )
}
function useOwn(p) {
  p.handicapInput = formatHandicap(ownHandicap.handicap.value.value).replace('−', '-')
}
function normalizeInput(p) {
  const v = parseManualHandicap(p.handicapInput)
  p.handicapInput = v == null ? '' : String(v)
}
const live = useLiveStore()
const creating = ref(false)
const liveError = ref('')

let key = 0
const players = ref([])
const draft = ref('')
const inputEl = ref(null)
const recent = ref(loadRecentNames())

const suggestions = computed(() =>
  recent.value.filter((n) => !players.value.some((p) => p.name.toLowerCase() === n.toLowerCase())).slice(0, 6),
)

function add(name) {
  const n = name.trim()
  if (!n || players.value.length >= MAX) return
  players.value.push({ key: key++, name: n, handicapInput: '' })
}

function addFromInput() {
  add(draft.value)
  draft.value = ''
  nextTick(() => inputEl.value?.focus())
}

function remove(i) {
  players.value.splice(i, 1)
}

function move(i, dir) {
  const j = i + dir
  if (j < 0 || j >= players.value.length) return
  const [p] = players.value.splice(i, 1)
  players.value.splice(j, 0, p)
}

function startGame() {
  // Also take whatever is typed but not yet added.
  if (draft.value.trim()) addFromInput()
  if (!players.value.length) return
  const names = players.value.map((p) => ({
    name: p.name,
    handicap: showHandicap.value ? parseManualHandicap(p.handicapInput) : null,
  }))
  rememberNames(names.map((n) => n.name))
  game.startGame(names)
  track('game_start', { player_count: names.length })
  router.push('/Traks')
}

async function startLive() {
  if (draft.value.trim()) addFromInput()
  if (!players.value.length || creating.value) return
  const names = players.value.map((p) => p.name)
  creating.value = true
  liveError.value = ''
  try {
    rememberNames(names)
    const code = await live.create(names)
    track('live_game_create', { player_count: names.length })
    trackFeature('qr_host')
    router.push({ path: `/live/${code}`, query: { share: '1' } })
  } catch (err) {
    liveError.value = friendlyError(err)
  } finally {
    creating.value = false
  }
}

onMounted(() => inputEl.value?.focus({ preventScroll: true }))
</script>

<style scoped>
@reference "../style.css";
.hcp-row {
  @apply mt-2.5 ml-[64px] mr-1 flex items-center justify-between gap-2 rounded-xl bg-white/5 px-3 py-2;
}
.hcp-input {
  @apply w-20 rounded-xl bg-white/[0.08] ring-1 ring-white/10 px-3 py-2 text-center font-display font-bold tabular-nums text-white
    placeholder:text-white/30 outline-none focus:ring-2 focus:ring-sun/70;
}
.own-btn {
  @apply rounded-full bg-sun/15 ring-1 ring-sun/30 px-2.5 py-1.5 text-xs font-bold text-sun active:scale-95 transition;
}
.switch {
  @apply relative inline-block h-6 w-10 shrink-0 rounded-full bg-white/15 transition;
}
.switch i {
  @apply absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white transition;
}
.switch.on { @apply bg-sun; }
.switch.on i { @apply translate-x-4 bg-ink; }
.mini {
  @apply h-10 w-9 grid place-items-center rounded-xl text-white/60 active:scale-90 transition disabled:opacity-25;
}
.plist-enter-active,
.plist-leave-active,
.plist-move {
  transition: all 0.28s cubic-bezier(0.2, 0.8, 0.2, 1);
}
.plist-enter-from {
  opacity: 0;
  transform: translateX(-20px) scale(0.96);
}
.plist-leave-to {
  opacity: 0;
  transform: translateX(30px) scale(0.96);
}
.plist-leave-active {
  position: absolute;
  width: calc(100% - 2rem);
  max-width: 34rem;
}
</style>
