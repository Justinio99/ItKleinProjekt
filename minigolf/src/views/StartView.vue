<template>
  <div class="space-y-5">
    <section class="text-center pt-2">
      <img :src="logo" alt="Minigolf-Club Bern" class="mx-auto h-24 w-24 rounded-full shadow-lg" />
      <h1 class="mt-3 text-2xl font-extrabold leading-snug">
        Herzlich willkommen auf der<br />Minigolfanlage Waldau
      </h1>
    </section>

    <!-- Resume a saved game -->
    <section v-if="game.hasGame" class="card border-2 border-sun">
      <p class="font-extrabold text-lg">Laufendes Spiel</p>
      <p class="text-sm text-stone-600 mt-0.5">
        {{ game.playerCount }} Spieler ·
        {{ game.playedHolesCount }} von 18 Bahnen gespielt
      </p>
      <div class="mt-3 grid grid-cols-2 gap-2">
        <button type="button" class="btn btn-primary" @click="resume">
          {{ game.isGameComplete ? 'Zur Rangliste' : 'Fortsetzen' }}
        </button>
        <button type="button" class="btn btn-ghost" @click="discard">Neues Spiel</button>
      </div>
    </section>

    <section v-else class="card">
      <h2 class="text-xl font-extrabold">Spieler erfassen</h2>
      <p class="text-sm text-stone-600">Wer spielt mit? Namen eintragen und los geht’s.</p>

      <ul class="mt-4 space-y-2">
        <li v-for="(p, i) in players" :key="p.id" class="flex items-center gap-2">
          <span
            class="h-9 w-9 shrink-0 rounded-full bg-brand/10 text-brand font-extrabold grid place-items-center"
          >{{ i + 1 }}</span>
          <input
            :ref="(el) => setInputRef(el, i)"
            v-model="p.name"
            type="text"
            class="input flex-1"
            :placeholder="`Spieler ${i + 1}`"
            maxlength="20"
            autocomplete="off"
            enterkeyhint="next"
            @keydown.enter.prevent="onEnter(i)"
          />
          <button
            v-if="players.length > 1"
            type="button"
            class="h-10 w-10 shrink-0 rounded-full text-stone-500 hover:bg-stone-100 text-xl"
            :aria-label="`Spieler ${i + 1} entfernen`"
            @click="removePlayer(i)"
          >×</button>
        </li>
      </ul>

      <button
        type="button"
        class="mt-3 w-full flex items-center justify-center gap-2 rounded-xl border-2 border-dashed border-stone-300 py-3 font-bold text-stone-700 hover:border-brand hover:text-brand transition-colors"
        @click="addPlayer"
      >
        <span class="text-xl leading-none">+</span> Spieler hinzufügen
      </button>

      <button type="button" class="btn btn-primary w-full mt-4 text-lg py-4" @click="startGame">
        Spiel starten
      </button>
    </section>

    <section class="flex items-center justify-center gap-4 text-sm font-bold">
      <router-link to="/gameinfo" class="text-brand underline underline-offset-4">Reglement</router-link>
      <span class="text-stone-300">|</span>
      <router-link v-if="!auth.isLoggedIn" to="/login" class="text-brand underline underline-offset-4">
        Club-Login
      </router-link>
      <router-link v-else to="/statistik" class="text-brand underline underline-offset-4">
        Meine Statistik
      </router-link>
    </section>

    <p class="text-center text-lg font-extrabold text-stone-700">Wir wünschen „Gut Loch“ ⛳</p>
  </div>
</template>

<script setup>
import { nextTick, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useGameStore } from '../stores/game'
import { useAuthStore } from '../stores/auth'
import logo from '../assets/logo-mcbern.png'

const router = useRouter()
const game = useGameStore()
const auth = useAuthStore()

let nextId = 2
const players = ref([{ id: 1, name: '' }])
const inputRefs = []

function setInputRef(el, i) {
  if (el) inputRefs[i] = el
}

function addPlayer() {
  players.value.push({ id: nextId++, name: '' })
  nextTick(() => inputRefs[players.value.length - 1]?.focus())
}

function removePlayer(i) {
  players.value.splice(i, 1)
}

function onEnter(i) {
  if (i === players.value.length - 1) addPlayer()
  else inputRefs[i + 1]?.focus()
}

function startGame() {
  game.startGame(players.value.map((p) => p.name))
  router.push('/Traks')
}

function resume() {
  if (game.isGameComplete) {
    router.push('/ranking')
  } else {
    game.setHole(game.firstOpenHole)
    router.push('/Traks')
  }
}

function discard() {
  const ok = window.confirm('Das laufende Spiel wird gelöscht. Neues Spiel starten?')
  if (ok) game.resetGame()
}
</script>
