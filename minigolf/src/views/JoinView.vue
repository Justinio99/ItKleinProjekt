<template>
  <div class="page flex flex-col" style="min-height: calc(100dvh - var(--tabbar))">
    <header class="flex items-center gap-3">
      <router-link to="/" class="icon-btn" aria-label="Zurück"><AppIcon name="left" /></router-link>
      <div>
        <p class="kicker">Gemeinsames Spiel</p>
        <h1 class="text-3xl font-bold leading-none">Beitreten</h1>
      </div>
    </header>

    <!-- Enter a code manually -->
    <section v-if="!code" class="glass mt-6 p-5">
      <p class="font-display font-bold">Code eingeben</p>
      <p class="text-sm text-white/55 mt-1">
        Oder scanne den QR-Code des Hosts mit der Kamera deines Handys.
      </p>
      <form class="mt-4 flex gap-2" @submit.prevent="submitCode">
        <input
          v-model="typed"
          type="text"
          class="input flex-1 text-center font-display text-xl tracking-[0.2em] uppercase"
          placeholder="ABCD-EFGH"
          maxlength="40"
          autocomplete="off"
          autocapitalize="characters"
          spellcheck="false"
          aria-label="Spiel-Code"
        />
        <button type="submit" class="btn btn-sun !px-5" :disabled="!normalizeCode(typed)">
          <AppIcon name="right" :size="22" />
        </button>
      </form>
      <p v-if="typed && !normalizeCode(typed)" class="mt-2 text-xs text-white/45">Der Code hat 8 Zeichen.</p>
    </section>

    <!-- Loading -->
    <section v-else-if="state === 'loading'" class="glass mt-6 p-8 text-center">
      <p class="font-display font-bold text-lg">Spiel wird gesucht…</p>
      <p class="mt-1 text-sm text-white/50 tabular-nums">{{ formatCode(code) }}</p>
    </section>

    <!-- Error / not found -->
    <section v-else-if="state === 'error'" class="glass mt-6 p-6 text-center">
      <p class="font-display font-bold text-lg text-brand">Beitreten nicht möglich</p>
      <p class="mt-2 text-sm text-white/65">{{ error }}</p>
      <div class="mt-4 grid grid-cols-2 gap-2">
        <button type="button" class="btn btn-ghost" @click="load">Nochmals</button>
        <router-link to="/join" class="btn btn-sun">Anderer Code</router-link>
      </div>
    </section>

    <!-- Game found -->
    <template v-else>
      <section class="glass mt-6 p-5 anim-rise">
        <div class="flex items-center justify-between">
          <p class="kicker">Code {{ formatCode(code) }}</p>
          <span class="pill" :class="live.readOnly ? '' : '!text-mint'">
            {{ live.isFinished ? 'Beendet' : live.isExpired ? 'Abgelaufen' : 'Läuft' }}
          </span>
        </div>
        <p class="font-display text-xl font-bold mt-2">
          {{ live.playerCount }} {{ live.playerCount === 1 ? 'Spieler' : 'Spieler' }} ·
          {{ live.playedHolesCount }}/18 Bahnen
        </p>
        <ul class="mt-3 flex flex-wrap gap-2">
          <li v-for="p in live.players" :key="p.id" class="chip">
            <PlayerAvatar :id="p.id" :name="p.name" size="sm" /> {{ p.name }}
          </li>
        </ul>
        <p class="mt-3 text-xs text-white/45">
          {{ live.memberCount }} {{ live.memberCount === 1 ? 'Gerät' : 'Geräte' }} verbunden.
          Du brauchst kein Konto.
        </p>
      </section>

      <p v-if="joinError" class="mt-3 text-sm text-brand">{{ joinError }}</p>

      <div class="mt-auto pt-6">
        <button
          v-if="live.isFinished || live.isExpired"
          type="button"
          class="btn btn-sun w-full !py-5 text-lg font-display"
          @click="openRanking"
        >
          <AppIcon name="trophy" :size="22" /> Rangliste ansehen
        </button>
        <button
          v-else
          type="button"
          class="btn btn-primary w-full !py-5 text-xl font-display"
          :disabled="joining"
          @click="join"
        >
          {{ joining ? 'Einen Moment…' : 'Mitspielen' }} <AppIcon name="right" :size="22" />
        </button>
        <p class="mt-3 text-center text-xs text-white/40">
          Alle sehen die Resultate live und können Schläge eintragen.
        </p>
      </div>
    </template>
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppIcon from '../components/AppIcon.vue'
import PlayerAvatar from '../components/PlayerAvatar.vue'
import { useLiveStore } from '../stores/live'
import { formatCode, friendlyError, normalizeCode } from '../lib/live'
import { track } from '../lib/analytics'
import { trackFeature } from '../stores/badges'
import { online } from '../lib/pwa'

const route = useRoute()
const router = useRouter()
const live = useLiveStore()

const typed = ref('')
const state = ref('loading') // loading | ready | error
const error = ref('')
const joining = ref(false)
const joinError = ref('')

const code = computed(() => normalizeCode(route.params.code || ''))

async function load() {
  if (!code.value) return
  error.value = ''
  if (!online.value) {
    error.value = 'Du bist offline. Gemeinsame Spiele brauchen eine Internetverbindung.'
    state.value = 'error'
    return
  }
  state.value = 'loading'
  try {
    await live.connect(code.value)
    state.value = 'ready'
    // already part of it (e.g. page reload) -> straight into the game
    if (live.isMember && !live.readOnly) router.replace(`/live/${code.value}`)
  } catch (err) {
    error.value = err?.message || 'Unbekannter Fehler.'
    state.value = 'error'
    // a game that is gone must not stay as "running game" on the start page
    if (live.status === 'missing') live.leave()
  }
}

function submitCode() {
  const c = normalizeCode(typed.value)
  if (c) router.push(`/join/${c}`)
}

async function join() {
  joining.value = true
  joinError.value = ''
  try {
    await live.join()
    track('live_game_join', { player_count: live.playerCount })
    trackFeature('qr_join')
    router.replace(`/live/${code.value}`)
  } catch (err) {
    joinError.value = friendlyError(err)
  } finally {
    joining.value = false
  }
}

function openRanking() {
  router.push(`/live/${code.value}/ranking`)
}

watch(code, load)
onMounted(load)
</script>

<style scoped>
.pill {
  padding: 0.2rem 0.7rem;
  border-radius: 9999px;
  font-size: 0.75rem;
  font-weight: 700;
  background: rgba(255, 255, 255, 0.1);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.12);
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.3rem 0.75rem 0.3rem 0.35rem;
  border-radius: 9999px;
  font-weight: 700;
  font-size: 0.875rem;
  background: rgba(255, 255, 255, 0.08);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.1);
}
</style>
