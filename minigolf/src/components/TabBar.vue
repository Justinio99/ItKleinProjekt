<template>
  <nav class="tabbar" aria-label="Hauptnavigation">
    <router-link v-for="t in tabs" :key="t.key" :to="t.to" class="tab" :class="{ active: t.active }">
      <span class="ico">
        <AppIcon :name="t.icon" :size="22" />
        <i v-if="t.dot" class="dot"></i>
      </span>
      <span class="lbl">{{ t.label }}</span>
    </router-link>
    <span v-if="auth.restoring" class="tab" aria-busy="true" aria-label="Anmeldung wird geladen">
      <span class="ico"><span class="h-5 w-5 rounded-full bg-white/15 animate-pulse"></span></span>
      <span class="lbl opacity-40">…</span>
    </span>
    <router-link v-else-if="auth.isLoggedIn" to="/konto" class="tab" :class="{ active: route.name === 'account' }">
      <span class="ico">
        <AppIcon name="user" :size="22" />
        <i v-if="membership.openCount > 0" class="dot" data-testid="claims-dot" :title="`${membership.openCount} offene Mitgliedschaftsanfrage(n)`"></i>
      </span>
      <span class="lbl">Konto</span>
    </router-link>
    <router-link v-else to="/login" class="tab" :class="{ active: ['login', 'signup', 'password-reset'].includes(route.name) }">
      <span class="ico"><AppIcon name="user" :size="22" /></span>
      <span class="lbl">Login</span>
    </router-link>
  </nav>
</template>

<script setup>
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import AppIcon from './AppIcon.vue'
import { useGameStore } from '../stores/game'
import { useAuthStore } from '../stores/auth'
import { useLiveStore } from '../stores/live'
import { useMembershipStore } from '../stores/membership'

const route = useRoute()
const game = useGameStore()
const auth = useAuthStore()
const live = useLiveStore()
const membership = useMembershipStore()

const tabs = computed(() => {
  const list = [
    { key: 'start', to: '/', icon: 'home', label: 'Start', active: ['start', 'setup'].includes(route.name) },
  ]
  // One slot for the running game: a shared (live) game wins over the local scorecard
  // (the local game stays reachable from the Start page). Max. 5 tabs on mobile:
  // Start, Spiel/Live, Statistik, Turniere, Konto/Login. "Reglement" lives on the Start page.
  if (live.code) {
    list.push({
      key: 'live',
      to: `/live/${live.code}`,
      icon: 'qr',
      label: 'Live',
      active: ['live-play', 'live-ranking', 'join'].includes(route.name),
      dot: !live.isFinished,
    })
  } else if (game.hasGame) {
    list.push({
      key: 'play',
      to: game.isGameComplete ? '/ranking' : '/Traks',
      icon: 'flag',
      label: 'Spiel',
      active: ['play', 'ranking'].includes(route.name),
      dot: !game.isGameComplete,
    })
  }
  list.push(
    { key: 'stats', to: '/statistik', icon: 'chart', label: 'Statistik', active: route.name === 'statistik' },
    {
      key: 'tournaments',
      to: '/turniere',
      icon: 'trophy',
      label: 'Turniere',
      active: String(route.name || '').startsWith('turnier'),
    },
  )
  return list
})


</script>

<style scoped>
.tabbar {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 40;
  height: var(--tabbar);
  padding-bottom: env(safe-area-inset-bottom, 0px);
  display: flex;
  justify-content: center;
  gap: 2px;
  background: rgba(7, 18, 11, 0.78);
  -webkit-backdrop-filter: blur(22px) saturate(1.4);
  backdrop-filter: blur(22px) saturate(1.4);
  border-top: 1px solid rgba(255, 255, 255, 0.1);
}
.tab {
  flex: 1;
  max-width: 120px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  color: rgba(255, 255, 255, 0.5);
  background: none;
  border: 0;
  font: inherit;
  cursor: pointer;
  transition: color 0.2s;
}
.ico {
  position: relative;
  display: grid;
  place-items: center;
  height: 30px;
  width: 52px;
  border-radius: 9999px;
  transition: background 0.25s, transform 0.25s;
}
.lbl { font-size: 10.5px; font-weight: 700; letter-spacing: 0.02em; }
.tab.active { color: #ffd23f; }
.tab.active .ico { background: rgba(255, 210, 63, 0.14); transform: translateY(-1px); }
.tab:active .ico { transform: scale(0.9); }
.dot {
  position: absolute;
  top: 3px;
  right: 11px;
  width: 8px;
  height: 8px;
  border-radius: 9999px;
  background: #e5322b;
  box-shadow: 0 0 0 2px #0a1a10;
}
</style>
