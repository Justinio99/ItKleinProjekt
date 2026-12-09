<template>
  <div class="overlay" @click.self="$emit('close')">
    <section class="panel" role="dialog" aria-modal="true" :aria-label="`Bahn ${number}: Info`">
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <p class="kicker">Bahn {{ number }} · Info</p>
          <h2 class="font-display text-2xl font-bold leading-tight">{{ hole.title }}</h2>
        </div>
        <button type="button" class="icon-btn shrink-0" aria-label="Schliessen" @click="$emit('close')">
          <AppIcon name="x" :size="20" />
        </button>
      </div>

      <HoleVisual :hole="hole" class="mt-3" />

      <HoleMeta :hole="hole" class="mt-3" />

      <div class="tipbox mt-3">
        <p class="kicker !text-sun/80">Tipp</p>
        <p class="mt-1 text-[15px] leading-snug" :class="hole.placeholder ? 'text-white/55 italic' : 'text-white/90'">{{ hole.tip }}</p>
      </div>

      <HoleFacts class="mt-3" :club="club" :own="own" :hint="hint" :is-member="isMember" />

      <router-link :to="{ path: '/bahnen', hash: `#bahn-${number}` }" class="btn btn-ghost w-full mt-4 !py-3" @click="$emit('close')">
        Alle Bahnen ansehen <AppIcon name="right" :size="18" />
      </router-link>
    </section>
  </div>
</template>

<script setup>
import { onBeforeUnmount, onMounted } from 'vue'
import AppIcon from '../AppIcon.vue'
import { trackFeature } from '../../stores/badges'
import HoleVisual from './HoleVisual.vue'
import HoleMeta from './HoleMeta.vue'
import HoleFacts from './HoleFacts.vue'

defineProps({
  number: { type: Number, required: true },
  hole: { type: Object, required: true },
  club: { type: Object, default: null },
  own: { type: Object, default: null },
  hint: { type: String, default: '' },
  isMember: { type: Boolean, default: false },
})
const emit = defineEmits(['close'])

function onKey(e) {
  if (e.key === 'Escape') emit('close')
}
onMounted(() => {
  window.addEventListener('keydown', onKey)
  trackFeature('hole_info')
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<style scoped>
.overlay {
  position: fixed; inset: 0; z-index: 50;
  display: flex; align-items: flex-end; justify-content: center;
  background: rgba(0, 0, 0, 0.62);
  -webkit-backdrop-filter: blur(5px); backdrop-filter: blur(5px);
}
.panel {
  width: 100%; max-width: 36rem; max-height: 92dvh; overflow-y: auto;
  padding: 1rem 1rem calc(1rem + env(safe-area-inset-bottom, 0px));
  border-radius: 1.75rem 1.75rem 0 0;
  background: #0d1f14;
  box-shadow: 0 -12px 40px rgba(0, 0, 0, 0.5), inset 0 1px 0 rgba(255, 255, 255, 0.14);
  animation: up 0.3s cubic-bezier(0.2, 0.9, 0.25, 1) both;
}
@keyframes up { from { transform: translateY(40px); opacity: 0; } to { transform: none; opacity: 1; } }
.tipbox {
  padding: 0.75rem 0.9rem; border-radius: 1.1rem;
  background: rgba(255, 210, 63, 0.09); box-shadow: inset 0 0 0 1px rgba(255, 210, 63, 0.22);
}
</style>
