// PWA glue: service-worker registration (update flow), online/offline state and the
// "App installieren" prompt. Everything here is optional progressive enhancement – the app
// works the same without a service worker.
import { ref, computed } from 'vue'

/** A new service worker is installed and waiting; it is applied only when the user taps. */
export const needRefresh = ref(false)
/** Everything needed for offline use is cached (shown once, only after a first install). */
export const offlineReady = ref(false)
export const online = ref(typeof navigator === 'undefined' ? true : navigator.onLine !== false)
/** Rounds saved while offline (or on a very slow connection) that the server has not confirmed yet. */
export const pendingSync = ref(0)
const installEvent = ref(null)
const installed = ref(false)

let updateSW = null

export function isStandalone() {
  if (typeof window === 'undefined') return false
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.matchMedia?.('(display-mode: fullscreen)').matches ||
    window.navigator.standalone === true
  )
}

export function isIos() {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent || ''
  // iPadOS 13+ reports itself as a Mac but has a touch screen.
  return /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1)
}

/** 'prompt' (native install dialog available), 'ios' (manual hint) or '' (nothing to offer). */
export const installMode = computed(() => {
  if (installed.value || isStandalone()) return ''
  if (installEvent.value) return 'prompt'
  if (isIos()) return 'ios'
  return ''
})

export async function promptInstall() {
  const ev = installEvent.value
  if (!ev) return 'unavailable'
  installEvent.value = null // the event can be used only once
  ev.prompt()
  try {
    const { outcome } = await ev.userChoice
    return outcome
  } catch {
    return 'dismissed'
  }
}

/** Applies a waiting service worker and reloads. Only ever called from a user tap. */
export function applyUpdate() {
  if (updateSW) return updateSW(true)
  window.location.reload()
}

export function dismissUpdate() {
  needRefresh.value = false
}

let started = false
export function initPwa() {
  if (started || typeof window === 'undefined') return
  started = true

  window.addEventListener('online', () => (online.value = true))
  window.addEventListener('offline', () => (online.value = false))
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    installEvent.value = e
  })
  window.addEventListener('appinstalled', () => {
    installed.value = true
    installEvent.value = null
    markInstalled()
  })
  // Opened from the home screen (installed app) -> counts as installed for the badge.
  if (isStandalone()) markInstalled()

  // No service worker in dev: it would cache modules and make HMR confusing.
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  const start = async () => {
    try {
      const { registerSW } = await import('virtual:pwa-register')
      updateSW = registerSW({
        immediate: true,
        onNeedRefresh: () => (needRefresh.value = true),
        onOfflineReady: () => {
          offlineReady.value = true
          setTimeout(() => (offlineReady.value = false), 6000)
        },
        onRegisteredSW(_url, reg) {
          if (!reg) return
          // Look for a new version hourly and whenever the app comes back to the foreground.
          const check = () => navigator.onLine && reg.update().catch(() => {})
          setInterval(check, 60 * 60 * 1000)
          document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && check())
        },
      })
    } catch {
      /* registration is best effort */
    }
  }
  if (document.readyState === 'complete') start()
  else window.addEventListener('load', start, { once: true })
}

// Badge 'pwa_installed'. The badges store is imported lazily so this module stays free of
// Firebase/Pinia dependencies at startup. Safe to call repeatedly (trackFeature records first use).
function markInstalled() {
  import('../stores/badges').then(({ trackFeature }) => trackFeature('pwa_installed')).catch(() => {})
}
