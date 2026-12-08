<template>
  <transition name="consent">
    <div v-if="consent.bannerOpen" class="consent-wrap" role="dialog" aria-modal="false" aria-labelledby="consent-title">
      <div class="consent-card">
        <div class="flex items-start gap-3">
          <span class="ico" aria-hidden="true">🍪</span>
          <div class="min-w-0">
            <h2 id="consent-title" class="font-display text-lg font-bold">Statistik &amp; Datenschutz</h2>
            <p class="mt-1 text-sm leading-relaxed text-white/75">
              Wir möchten mit Google Analytics anonymisiert verstehen, wie die App genutzt wird
              (z.&nbsp;B. gestartete Spiele, angesehene Seiten). Dazu werden Cookies nur mit deiner
              Zustimmung gesetzt. Namen oder E-Mails werden dabei nicht übermittelt.
              <router-link to="/datenschutz" class="text-sun underline" @click="consent.bannerOpen = false">
                Mehr erfahren
              </router-link>
            </p>
          </div>
        </div>
        <div class="mt-4 grid grid-cols-2 gap-2">
          <button type="button" class="btn btn-ghost" @click="consent.decide(false)">Ablehnen</button>
          <button type="button" class="btn btn-sun" @click="consent.decide(true)">Akzeptieren</button>
        </div>
      </div>
    </div>
  </transition>
</template>

<script setup>
import { useConsentStore } from '../stores/consent'

const consent = useConsentStore()
</script>

<style scoped>
.consent-wrap {
  position: fixed;
  left: 0;
  right: 0;
  bottom: var(--tabbar);
  z-index: 60;
  padding: 0 0.75rem 0.75rem;
  display: flex;
  justify-content: center;
  pointer-events: none;
}
.consent-card {
  pointer-events: auto;
  width: 100%;
  max-width: 34rem;
  padding: 1rem;
  border-radius: 1.5rem;
  background: rgba(10, 26, 16, 0.94);
  -webkit-backdrop-filter: blur(24px) saturate(1.4);
  backdrop-filter: blur(24px) saturate(1.4);
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.6), inset 0 0 0 1px rgba(255, 255, 255, 0.14);
}
.consent-card .btn { padding-top: 0.8rem; padding-bottom: 0.8rem; }
.ico {
  display: grid;
  place-items: center;
  width: 2.5rem;
  height: 2.5rem;
  flex-shrink: 0;
  border-radius: 9999px;
  background: rgba(255, 210, 63, 0.14);
  font-size: 1.25rem;
}
.consent-enter-active,
.consent-leave-active { transition: opacity 0.3s ease, transform 0.35s cubic-bezier(0.2, 0.9, 0.25, 1); }
.consent-enter-from,
.consent-leave-to { opacity: 0; transform: translateY(24px); }
</style>
