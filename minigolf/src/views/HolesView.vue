<template>
  <div class="page">
    <header class="flex items-end justify-between gap-3">
      <div>
        <p class="kicker">Minigolf Bern-Waldau</p>
        <h1 class="text-4xl font-bold">Bahnen</h1>
      </div>
      <router-link v-if="can('holes.edit')" to="/admin/bahnen" class="pill-edit">Bearbeiten</router-link>
    </header>
    <p class="mt-2 text-sm text-white/55">
      Foto, Tipp und Klub-Schnitt zu jeder der 18 Bahnen.
    </p>

    <OfflineNote v-if="!online" class="mt-4">Offline – Bahn-Infos, Tipps und bereits angesehene Fotos kommen aus dem Zwischenspeicher.</OfflineNote>
    <p v-if="holesStore.unavailable && online" class="glass mt-4 p-3 text-sm text-white/60">
      Die Bahn-Infos sind noch nicht freigeschaltet oder gerade nicht erreichbar – es werden Platzhalter angezeigt.
    </p>
    <p v-if="!isMember" class="glass mt-4 p-3 text-sm text-white/65">
      <router-link :to="{ path: '/login', query: { redirect: '/bahnen' } }" class="font-bold text-sun underline">Melde dich an</router-link>,
      um den Klub-Schnitt und deinen eigenen Schnitt pro Bahn zu sehen.
    </p>

    <ul class="mt-5 space-y-4">
      <li v-for="h in holesStore.holes" :id="`bahn-${h.number}`" :key="h.number" class="glass overflow-hidden p-3 scroll-mt-4">
        <HoleVisual :hole="h" />
        <div class="mt-3 flex items-start justify-between gap-3">
          <div class="min-w-0">
            <p class="kicker">Bahn {{ h.number }}</p>
            <h2 class="font-display text-xl font-bold leading-tight">{{ h.title }}</h2>
          </div>
          <HoleMeta :hole="h" class="shrink-0 justify-end" />
        </div>
        <p class="mt-2 text-[15px] leading-snug" :class="h.placeholder ? 'text-white/50 italic' : 'text-white/85'">{{ h.tip }}</p>
        <HoleFacts class="mt-3" :club="club(h.number)" :own="own(h.number)" :hint="hint" :is-member="isMember" />
      </li>
    </ul>
  </div>
</template>

<script setup>
import OfflineNote from '../components/OfflineNote.vue'
import { online } from '../lib/pwa'
import { nextTick, onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import HoleVisual from '../components/holes/HoleVisual.vue'
import HoleMeta from '../components/holes/HoleMeta.vue'
import HoleFacts from '../components/holes/HoleFacts.vue'
import { useHoleInfo } from '../composables/useHoleInfo'
import { useRole } from '../composables/useRole'
import { track } from '../lib/analytics'
import { trackFeature } from '../stores/badges'

const route = useRoute()
const { can } = useRole()
const { holes: holesStore, isMember, club, own, hint, load } = useHoleInfo()

async function scrollToHash() {
  if (!route.hash) return
  await nextTick()
  document.querySelector(route.hash)?.scrollIntoView({ block: 'start' })
}
onMounted(async () => {
  track('holes_overview_view')
  trackFeature('hole_info')
  await load()
  scrollToHash()
})
watch(() => route.hash, scrollToHash)
</script>

<style scoped>
.pill-edit {
  padding: 0.45rem 0.9rem; border-radius: 9999px; font-size: 0.8rem; font-weight: 700;
  background: rgba(255, 255, 255, 0.1); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.12);
}
</style>
