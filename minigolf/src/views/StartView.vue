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

    <div class="mt-4 grid grid-cols-3 gap-2">
      <router-link to="/statistik" class="quick">
        <AppIcon name="chart" /> <span>Statistik</span>
      </router-link>
      <router-link to="/gameinfo" class="quick">
        <AppIcon name="book" /> <span>Reglement</span>
      </router-link>
      <router-link :to="auth.isLoggedIn ? '/statistik' : '/login'" class="quick">
        <AppIcon name="user" /> <span>{{ auth.isLoggedIn ? 'Konto' : 'Login' }}</span>
      </router-link>
    </div>
  </div>
</template>

<script setup>
import { useRouter } from 'vue-router'
import AppIcon from '../components/AppIcon.vue'
import PlayerAvatar from '../components/PlayerAvatar.vue'
import ProgressRing from '../components/ProgressRing.vue'
import { useGameStore } from '../stores/game'
import { useLiveStore } from '../stores/live'
import { formatCode } from '../lib/live'
import { computed } from 'vue'
import { track } from '../lib/analytics'
import { useAuthStore } from '../stores/auth'
import logo from '../assets/logo-mcbern.png'

const router = useRouter()
const game = useGameStore()
const auth = useAuthStore()
const live = useLiveStore()
const liveCode = computed(() => live.code)

function leaveLive() {
  if (window.confirm('Gemeinsames Spiel auf diesem Gerät verlassen? Es läuft für die anderen weiter.')) live.leave()
}

function newGame() {
  if (game.hasGame) {
    const ok = window.confirm('Das laufende Spiel wird gelöscht. Neues Spiel starten?')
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
.quick:active {
  transform: scale(0.95);
  background: rgba(255, 255, 255, 0.1);
}
</style>
