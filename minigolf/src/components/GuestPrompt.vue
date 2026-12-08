<template>
  <div class="glass p-6 text-center">
    <AppIcon name="user" :size="38" class="mx-auto mb-2 text-sun opacity-90" />
    <p class="font-display text-xl font-bold">Melde dich an, um {{ what }}</p>
    <p class="mt-1.5 text-sm text-white/60">
      Als Gast kannst du spielen, bei Live-Spielen mitmachen und Resultate teilen. Mit einem Konto speicherst du
      deine Runden und nimmst an Turnieren teil.
    </p>
    <div class="mt-4 grid gap-2">
      <router-link :to="{ path: '/login', query: { redirect } }" class="btn btn-sun">Anmelden</router-link>
      <router-link to="/signup" class="btn btn-ghost">Konto erstellen</router-link>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import AppIcon from './AppIcon.vue'
import { ACTION_PROMPTS } from '../lib/roles'

const props = defineProps({
  /** Action key from lib/roles.js (e.g. 'stats', 'save'). */
  feature: { type: String, default: 'account' },
  redirect: { type: String, default: '/' },
})
const what = computed(() => (ACTION_PROMPTS[props.feature] || 'diese Funktion zu nutzen') + '.')
</script>
