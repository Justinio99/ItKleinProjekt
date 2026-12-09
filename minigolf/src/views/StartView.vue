<template>
  <div class="page flex flex-col" style="min-height: calc(100dvh - var(--tabbar))">
    <section class="flex-1 flex flex-col items-center justify-center text-center py-6">
      <div class="relative anim-float">
        <div class="absolute inset-0 -m-6 rounded-full bg-brand/40 blur-3xl"></div>
        <div class="absolute inset-0 -m-3 rounded-full bg-sun/20 blur-2xl"></div>
        <img
          :src="logo"
          alt="Minigolf-Club Bern"
          class="relative h-36 w-36 rounded-full ring-4 ring-white/15 shadow-2xl shadow-black/50"
        />
      </div>
      <p class="kicker mt-8">Herzlich willkommen zur</p>
      <h1 class="mt-2 text-6xl font-bold leading-[0.92]">
        Minigolf<br /><span class="text-sun whitespace-nowrap">Bern-Waldau</span>
      </h1>
      <p class="mt-4 text-white/55 font-medium">MC Bern · 18 Bahnen · Gut Loch!</p>
    </section>

    <!-- Resume card -->
    <section v-if="game.hasGame" class="glass p-4 mb-4 anim-rise">
      <div class="flex items-center gap-4">
        <ProgressRing :value="game.playedHolesCount" :max="18" :size="58" :stroke="5" />
        <div class="min-w-0 flex-1">
          <p class="font-display text-lg font-bold leading-tight">Laufendes Spiel</p>
          <p class="text-sm text-white/55">{{ game.playedHolesCount }} von 18 Bahnen gespielt</p>
          <div class="mt-2 flex -space-x-2">
            <PlayerAvatar
              v-for="p in game.players.slice(0, 6)"
              :key="p.id"
              :id="p.id"
              :name="p.name"
              size="sm"
              class="ring-2 ring-[#0b1c12]"
            />
          </div>
        </div>
      </div>
      <button type="button" class="btn btn-sun w-full mt-4" @click="resume">
        {{ game.isGameComplete ? 'Zur Rangliste' : 'Fortsetzen' }}
        <AppIcon name="right" :size="20" />
      </button>
    </section>

    <!-- "Neu: Statistik" notice (dismissible, remembered in localStorage) -->
    <section v-if="showNotice" class="notice glass p-4 mb-4 anim-rise" aria-labelledby="notice-title">
      <button type="button" class="close" aria-label="Hinweis schliessen" @click="dismissNotice">
        <AppIcon name="x" :size="16" />
      </button>
      <div class="flex items-start gap-3 pr-6">
        <span class="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-sun text-ink">
          <AppIcon name="chart" :size="22" />
        </span>
        <div class="min-w-0">
          <p class="text-[11px] font-bold uppercase tracking-wider text-sun">Neu: Statistik</p>
          <p id="notice-title" class="font-display text-lg font-bold leading-tight">
            Verlauf, Bahnen-Heatmap, Rekorde &amp; Abzeichen
          </p>
          <p class="mt-1 text-sm text-white/60">
            {{ auth.isLoggedIn
              ? 'Sieh dir an, wie du dich entwickelst – und vergleiche dich mit dem Klub.'
              : 'Logge dich ein und speichere deine Runden, um deine Statistik zu sehen.' }}
          </p>
        </div>
      </div>
      <router-link
        :to="auth.isLoggedIn ? '/statistik' : { path: '/login', query: { redirect: '/statistik' } }"
        class="btn btn-sun w-full mt-3 !py-3"
        @click="track('stats_notice_click', { logged_in: auth.isLoggedIn })"
      >
        {{ auth.isLoggedIn ? 'Statistik ansehen' : 'Einloggen' }}
        <AppIcon name="right" :size="18" />
      </router-link>
    </section>

    <InstallCard variant="start" />

    <!-- Resume shared game -->
    <section v-if="liveCode" class="glass p-4 mb-4 anim-rise ring-1 !ring-sun/30">
      <div class="flex items-center gap-3">
        <span class="grid h-12 w-12 place-items-center rounded-2xl bg-sun/15 text-sun"><AppIcon name="qr" :size="26" /></span>
        <div class="min-w-0 flex-1">
          <p class="font-display text-lg font-bold leading-tight">Gemeinsames Spiel</p>
          <p class="text-sm text-white/55 tabular-nums">Code {{ formatCode(liveCode) }}</p>
        </div>
      </div>
      <div class="mt-3 grid grid-cols-[1fr_auto] gap-2">
        <router-link :to="`/live/${liveCode}`" class="btn btn-sun">Zurück ins Spiel <AppIcon name="right" :size="20" /></router-link>
        <button type="button" class="btn btn-ghost !px-4" aria-label="Spiel auf diesem Gerät verlassen" @click="leaveLive"><AppIcon name="x" :size="18" /></button>
      </div>
    </section>

    <button type="button" class="btn btn-primary w-full !py-5 text-xl font-display" @click="newGame">
      <AppIcon name="plus" :size="24" /> Neues Spiel
    </button>

    <router-link to="/join" class="btn btn-ghost w-full mt-3 !py-3.5">
      <AppIcon name="qr" :size="20" /> Spiel beitreten (QR-Code / Code)
    </router-link>

    <div class="mt-4 grid grid-cols-4 gap-2">
      <router-link to="/statistik" class="quick">
        <AppIcon name="chart" /> <span>Statistik</span>
      </router-link>
      <router-link to="/turniere" class="quick">
        <AppIcon name="trophy" /> <span>Turniere</span>
      </router-link>
      <router-link to="/gameinfo" class="quick">
        <AppIcon name="book" /> <span>Reglement</span>
      </router-link>
      <span v-if="auth.restoring" class="quick opacity-50" aria-busy="true">
        <AppIcon name="user" /> <span class="h-3 w-10 rounded bg-white/15 animate-pulse"></span>
      </span>
      <router-link v-else :to="auth.isLoggedIn ? '/konto' : '/login'" class="quick">
        <AppIcon name="user" /> <span>{{ auth.isLoggedIn ? 'Konto' : 'Login' }}</span>
      </router-link>
    </div>

    <router-link to="/training" class="holes-link mt-2" data-testid="start-practice">
      <span class="grid h-6 w-6 place-items-center text-xl leading-none" aria-hidden="true">🏋️</span>
      <span class="flex-1 min-w-0 text-left">
        <b class="block text-sm">Training</b>
        <small class="block text-xs text-white/50">Einzelne Bahnen üben – ohne Wertung</small>
      </span>
      <span v-if="practiceActive" class="run-chip">läuft</span>
      <AppIcon name="right" :size="18" />
    </router-link>

    <router-link to="/bahnen" class="holes-link mt-2">
      <AppIcon name="flag" :size="20" />
      <span class="flex-1 min-w-0 text-left">
        <b class="block text-sm">Bahnen</b>
        <small class="block text-xs text-white/50">Foto, Tipp &amp; Klub-Schnitt pro Bahn</small>
      </span>
      <AppIcon name="right" :size="18" />
    </router-link>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import AppIcon from '../components/AppIcon.vue'
import PlayerAvatar from '../components/PlayerAvatar.vue'
import InstallCard from '../components/InstallCard.vue'
import ProgressRing from '../components/ProgressRing.vue'
import { useGameStore } from '../stores/game'
import { useLiveStore } from '../stores/live'
import { formatCode } from '../lib/live'
import { track } from '../lib/analytics'
import { useAuthStore } from '../stores/auth'
import logo from '../assets/logo-mcbern.png'
import { confirmDialog } from '../lib/dialog'
import { usePracticeStore } from '../stores/practice'

const router = useRouter()
const game = useGameStore()
const auth = useAuthStore()
const live = useLiveStore()
const practice = usePracticeStore()
const practiceActive = computed(() => practice.hasActive)
const liveCode = computed(() => live.code)

async function leaveLive() {
  const ok = await confirmDialog({
    text: 'Gemeinsames Spiel auf diesem Gerät verlassen? Es läuft für die anderen weiter.',
    confirmText: 'Verlassen',
  })
  if (ok) live.leave()
}

const NOTICE_KEY = 'mcbern.notice.stats.v1'
const noticeDismissed = ref(readDismissed())
function readDismissed() {
  try {
    return localStorage.getItem(NOTICE_KEY) === 'dismissed'
  } catch {
    return false
  }
}
// Shown once auth state is known (no flicker between the guest and member text).
const showNotice = computed(() => !noticeDismissed.value && auth.initialized)
function dismissNotice() {
  noticeDismissed.value = true
  try {
    localStorage.setItem(NOTICE_KEY, 'dismissed')
  } catch {
    /* ignore */
  }
  track('stats_notice_dismiss')
}

async function newGame() {
  if (game.hasGame) {
    const ok = await confirmDialog({
      text: 'Das laufende Spiel wird gelöscht. Neues Spiel starten?',
      confirmText: 'Neues Spiel',
      danger: true,
    })
    if (!ok) return
    game.resetGame()
  }
  router.push('/neu')
}

function resume() {
  track('resume_game', { player_count: game.playerCount, holes_played: game.playedHolesCount })
  if (game.isGameComplete) {
    router.push('/ranking')
  } else {
    game.setHole(game.firstOpenHole)
    router.push('/Traks')
  }
}
</script>

<style scoped>
.notice {
  position: relative;
  background-image: linear-gradient(135deg, rgba(255, 210, 63, 0.16), rgba(255, 255, 255, 0.03) 60%);
  box-shadow: inset 0 0 0 1px rgba(255, 210, 63, 0.3);
}
.close {
  position: absolute;
  top: 10px;
  right: 10px;
  display: grid;
  place-items: center;
  height: 30px;
  width: 30px;
  border-radius: 9999px;
  color: rgba(255, 255, 255, 0.6);
  background: rgba(255, 255, 255, 0.08);
}
.quick {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 14px 6px;
  border-radius: 1.25rem;
  background: rgba(255, 255, 255, 0.06);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.09);
  color: rgba(255, 255, 255, 0.85);
  font-size: 0.78rem;
  font-weight: 700;
  transition: transform 0.15s, background 0.2s;
}
.holes-link {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  border-radius: 1.25rem;
  background: rgba(255, 255, 255, 0.06);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.09);
  color: rgba(255, 255, 255, 0.85);
}
.run-chip {
  padding: 2px 8px;
  border-radius: 9999px;
  font-size: 0.68rem;
  font-weight: 700;
  background: rgba(255, 210, 63, 0.2);
  color: #ffd23f;
}
.holes-link:active { background: rgba(255, 255, 255, 0.1); }
.quick:active {
  transform: scale(0.95);
  background: rgba(255, 255, 255, 0.1);
}
</style>
