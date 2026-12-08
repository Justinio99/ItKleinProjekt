<template>
  <div class="page">
    <header>
      <p class="kicker">Nur für Mitglieder</p>
      <h1 class="text-4xl font-bold">Anmelden</h1>
    </header>
    <GuestPrompt class="mt-6" :feature="String(route.query.feature || 'account')" :redirect="String(route.query.redirect || '/')" />
    <router-link to="/" class="mt-4 block text-center text-sm text-white/55 underline">Zurück zum Start</router-link>
  </div>
</template>

<script setup>
import { useRoute } from 'vue-router'
import GuestPrompt from '../components/GuestPrompt.vue'

const route = useRoute()
</script>
