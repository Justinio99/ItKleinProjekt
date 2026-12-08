<template>
  <div>
    <div class="facts">
      <div class="fact">
        <span class="v">{{ fmt(club?.avg) }}</span>
        <span class="l">Klub Ø</span>
      </div>
      <div class="fact">
        <span class="v" :class="{ me: own && own.avg != null }">{{ fmt(own?.avg) }}</span>
        <span class="l">Dein Ø</span>
      </div>
      <div class="fact">
        <span class="v">{{ pct(club?.aceRate) }}</span>
        <span class="l">Asse Klub</span>
      </div>
    </div>
    <p v-if="showHint" class="mt-2 text-[11px] leading-snug text-white/40">{{ hint }}</p>
    <p v-else-if="own && own.plays" class="mt-2 text-[11px] text-white/40">
      Du: {{ own.plays }}× gespielt · Bestleistung {{ own.best }} · {{ own.aces }} {{ own.aces === 1 ? 'Ass' : 'Asse' }}
      <template v-if="club?.approx"> · Klub-Schnitt ungefähr</template>
    </p>
  </div>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  club: { type: Object, default: null },
  own: { type: Object, default: null },
  hint: { type: String, default: '' },
  isMember: { type: Boolean, default: false },
})

const fmt = (v) => (v == null ? '–' : String(v).replace('.', ','))
const pct = (v) => (v == null ? '–' : `${String(v).replace('.', ',')} %`)
const showHint = computed(() => !props.isMember || !props.club || props.club.avg == null)
</script>

<style scoped>
.facts { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0.4rem; }
.fact {
  display: flex; flex-direction: column; align-items: center; gap: 2px;
  padding: 0.55rem 0.25rem; border-radius: 1rem;
  background: rgba(255, 255, 255, 0.07); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.08);
}
.v { font-family: var(--font-display); font-weight: 700; font-size: 1.25rem; font-variant-numeric: tabular-nums; }
.v.me { color: #ffd23f; }
.l { font-size: 9.5px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: rgba(255, 255, 255, 0.45); }
</style>
