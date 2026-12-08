<template>
  <section v-if="visible" class="install glass p-4" :class="{ 'mb-4 anim-rise': variant === 'start', 'mt-4': variant === 'account' }">
    <button
      v-if="variant === 'start'"
      type="button"
      class="close"
      aria-label="Hinweis schliessen"
      @click="dismiss"
    >
      <AppIcon name="x" :size="16" />
    </button>
    <div class="flex items-start gap-3" :class="{ 'pr-6': variant === 'start' }">
      <img src="/icon-192.png" alt="" class="h-11 w-11 shrink-0 rounded-2xl ring-1 ring-white/15" />
      <div class="min-w-0 flex-1">
        <p class="font-display text-lg font-bold leading-tight">App installieren</p>
        <p v-if="installMode === 'prompt'" class="mt-0.5 text-sm text-white/60">
          Auf dem Home-Bildschirm, im Vollbild und auch ohne Netz auf der Anlage nutzbar.
        </p>
        <p v-else class="mt-0.5 text-sm text-white/60">
          Tippe unten im Browser auf
          <AppIcon name="share" :size="15" class="inline -mt-0.5 text-sun" />
          <b class="text-white">Teilen</b>, dann auf <b class="text-white">«Zum Home-Bildschirm»</b>.
          <span class="block mt-1 text-xs text-white/45">Funktioniert in Safari. In anderen iPhone-Browsern zuerst die Seite in Safari öffnen.</span>
        </p>
      </div>
    </div>
    <button v-if="installMode === 'prompt'" type="button" class="btn btn-sun w-full mt-3 !py-3" @click="install">
      <AppIcon name="download" :size="18" /> Installieren
    </button>
  </section>
</template>

<script setup>
import { computed, ref } from 'vue'
import AppIcon from './AppIcon.vue'
import { installMode, promptInstall } from '../lib/pwa'
import { track } from '../lib/analytics'

const props = defineProps({
  /** 'start' = dismissible hint on the start page, 'account' = permanent entry in "Mein Konto" */
  variant: { type: String, default: 'start' },
})

const KEY = 'mcbern.pwa.install.dismissed'
const dismissed = ref(read())
function read() {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}
const visible = computed(() => Boolean(installMode.value) && (props.variant === 'account' || !dismissed.value))

function dismiss() {
  dismissed.value = true
  try {
    localStorage.setItem(KEY, '1')
  } catch {
    /* ignore */
  }
}

async function install() {
  const outcome = await promptInstall()
  track('pwa_install_prompt', { outcome })
}
</script>

<style scoped>
.install { position: relative; box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.12); }
.close {
  position: absolute;
  top: 10px;
  right: 10px;
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 9999px;
  color: rgba(255, 255, 255, 0.6);
}
</style>
