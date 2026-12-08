<template>
  <header class="sticky top-0 z-30 bg-brand text-white shadow-md">
    <div class="max-w-xl mx-auto px-4 h-14 flex items-center justify-between gap-2">
      <router-link to="/" class="flex items-center gap-2 min-w-0" aria-label="Startseite">
        <img :src="logo" alt="Logo Minigolf-Club Bern" class="h-10 w-10 rounded-full bg-white ring-2 ring-white/70" />
        <span class="leading-tight min-w-0">
          <span class="block font-extrabold text-base truncate">MC Bern</span>
          <span class="block text-[11px] text-white/80 -mt-0.5">Minigolf Waldau</span>
        </span>
      </router-link>

      <nav class="flex items-center gap-1 text-sm font-bold">
        <router-link v-if="game.hasGame && route.name !== 'play'" to="/Traks" class="nav-btn">
          Spiel
        </router-link>
        <router-link v-if="auth.isLoggedIn" to="/statistik" class="nav-btn">Statistik</router-link>
        <button v-if="game.hasGame" type="button" class="nav-btn" @click="confirmReset">Reset</button>
        <button v-if="auth.isLoggedIn" type="button" class="nav-btn" @click="logout">Logout</button>
        <router-link v-else to="/login" class="nav-btn bg-white/15">Login</router-link>
      </nav>
    </div>
  </header>
</template>

<script setup>
import { useRoute, useRouter } from 'vue-router'
import { useGameStore } from '../stores/game'
import { useAuthStore } from '../stores/auth'
import logo from '../assets/logo-mcbern.png'

const route = useRoute()
const router = useRouter()
const game = useGameStore()
const auth = useAuthStore()

function confirmReset() {
  const ok = window.confirm(
    'Sämtliche Daten vom aktuellen Spiel werden gelöscht. Willst du das Spiel wirklich zurücksetzen?',
  )
  if (!ok) return
  game.resetGame()
  router.push('/')
}

async function logout() {
  await auth.logout()
  router.push('/')
}
</script>

<style scoped>
@reference "../style.css";
.nav-btn {
  @apply px-2.5 py-1.5 rounded-lg hover:bg-white/15 active:bg-white/25 transition-colors whitespace-nowrap;
}
</style>
