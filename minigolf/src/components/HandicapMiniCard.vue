<template>
  <section class="glass hcp-mini p-4">
    <div class="flex items-center gap-4">
      <div class="min-w-0 flex-1">
        <p class="kicker flex items-center gap-2">
          Handicap
          <span v-if="handicap.value != null && handicap.provisional" class="badge">provisorisch</span>
        </p>
        <p v-if="loading" class="mt-1 text-sm text-white/50">Wird berechnet…</p>
        <p v-else-if="handicap.value != null" class="mt-1 font-display text-4xl font-bold tabular-nums text-sun leading-none">
          {{ formatHandicap(handicap.value) }}
        </p>
        <p v-else class="mt-1 font-display text-3xl font-bold text-white/40">–</p>
        <p class="mt-1.5 text-xs text-white/55">
          <template v-if="handicap.value != null">
            {{ handicap.countedRounds }} gewertete {{ handicap.countedRounds === 1 ? 'Runde' : 'Runden' }}
          </template>
          <template v-else>Noch keine vollständige 18-Bahnen-Runde gespeichert.</template>
        </p>
      </div>
      <div class="flex shrink-0 flex-col items-end gap-2">
        <button
          type="button"
          class="icon-btn !text-sun"
          aria-label="So wird dein Handicap berechnet"
          @click="openInfo"
        >
          <AppIcon name="info" :size="20" />
        </button>
        <router-link to="/statistik" class="text-xs font-bold text-sun underline underline-offset-4">Zur Statistik</router-link>
      </div>
    </div>
    <p v-if="error" class="mt-2 text-xs text-brand">{{ error }}</p>

    <HandicapInfoSheet
      :open="infoOpen"
      :example="handicap.value != null ? handicap : null"
      :config="config"
      @close="infoOpen = false"
    />
  </section>
</template>

<script setup>
import { ref } from 'vue'
import AppIcon from './AppIcon.vue'
import HandicapInfoSheet from './HandicapInfoSheet.vue'
import { useHandicap } from '../composables/useHandicap'
import { formatHandicap } from '../lib/handicap'
import { track } from '../lib/analytics'

const { config, loading, error, handicap } = useHandicap()
const infoOpen = ref(false)

function openInfo() {
  infoOpen.value = true
  track('handicap_info_open', { source: 'konto' })
}
</script>

<style scoped>
@reference "../style.css";
.hcp-mini {
  background-image: linear-gradient(135deg, rgba(255, 210, 63, 0.08), transparent 55%);
}
.badge {
  @apply rounded-full bg-white/10 ring-1 ring-white/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white/70;
}
</style>
