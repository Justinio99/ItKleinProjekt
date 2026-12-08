<template>
  <div class="pwa-status" aria-live="polite">
    <transition name="pwa">
      <div v-if="!online" key="offline" class="strip offline" role="status">
        <AppIcon name="info" :size="16" class="shrink-0" />
        <span class="flex-1 min-w-0 text-xs leading-snug">
          <b>Offline</b> – Runden werden später synchronisiert
        </span>
      </div>
    </transition>
    <transition name="pwa">
      <div v-if="online && pendingSync > 0" key="sync" class="strip ready" role="status">
        <AppIcon name="replay" :size="16" class="shrink-0 text-mint" />
        <span class="flex-1 min-w-0 text-xs leading-snug">
          <b>{{ pendingSync === 1 ? '1 Runde wird' : pendingSync + ' Runden werden' }} synchronisiert …</b>
        </span>
      </div>
    </transition>
    <transition name="pwa">
      <div v-if="needRefresh" key="update" class="strip update" role="alert">
        <AppIcon name="sparkle" :size="16" class="shrink-0 text-sun" />
        <span class="flex-1 min-w-0 text-xs leading-snug">
          <b>Neue Version verfügbar</b>
          <span class="text-white/60"> – dein Spiel bleibt erhalten.</span>
        </span>
        <button type="button" class="act" @click="applyUpdate">Aktualisieren</button>
        <button type="button" class="x" aria-label="Später" @click="dismissUpdate">×</button>
      </div>
      <div v-else-if="offlineReady" key="ready" class="strip ready" role="status">
        <AppIcon name="check" :size="16" class="shrink-0 text-mint" />
        <span class="flex-1 min-w-0 text-xs leading-snug"><b>Bereit für offline</b> – die App funktioniert jetzt auch ohne Netz.</span>
      </div>
    </transition>
  </div>
</template>

<script setup>
import AppIcon from './AppIcon.vue'
import { online, pendingSync, needRefresh, offlineReady, applyUpdate, dismissUpdate } from '../lib/pwa'
</script>

<style scoped>
/* Slim strips at the top (in the page flow, like the e-mail banner): they never cover the
   tab bar, the consent banner or the tournament banner at the bottom. */
.pwa-status {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  padding: 0 0.75rem;
}
.pwa-status:not(:empty) { padding-top: max(0.5rem, env(safe-area-inset-top, 0px)); }
.strip {
  max-width: 34rem;
  width: 100%;
  margin: 0 auto;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.45rem 0.6rem 0.45rem 0.8rem;
  border-radius: 1rem;
  color: #fff;
  -webkit-backdrop-filter: blur(16px);
  backdrop-filter: blur(16px);
}
.offline { background: rgba(255, 139, 132, 0.15); box-shadow: inset 0 0 0 1px rgba(255, 139, 132, 0.45); color: #ffd9d6; }
.update { background: rgba(255, 210, 63, 0.14); box-shadow: inset 0 0 0 1px rgba(255, 210, 63, 0.4); }
.ready { background: rgba(61, 220, 151, 0.12); box-shadow: inset 0 0 0 1px rgba(61, 220, 151, 0.4); }
.act {
  flex-shrink: 0;
  border-radius: 9999px;
  padding: 0.4rem 0.8rem;
  font-size: 0.78rem;
  font-weight: 800;
  background: #ffd23f;
  color: #07110b;
}
.x {
  width: 1.7rem;
  height: 1.7rem;
  border-radius: 9999px;
  font-size: 1.2rem;
  line-height: 1;
  color: rgba(255, 255, 255, 0.7);
}
.pwa-enter-active, .pwa-leave-active { transition: opacity 0.2s, transform 0.2s; }
.pwa-enter-from, .pwa-leave-to { opacity: 0; transform: translateY(-6px); }
</style>
