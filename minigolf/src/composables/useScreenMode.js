import { onBeforeUnmount, ref, watch } from 'vue'

/**
 * "Bildschirm-Modus" helpers for the clubhouse TV: fullscreen, Wake Lock (screen stays awake),
 * and an idle flag (cursor + controls fade out after a few seconds without mouse/touch/key input).
 * Everything degrades gracefully where the APIs are missing (older Safari, http).
 */
export function useScreenMode({ idleMs = 3000 } = {}) {
  const tv = ref(false)
  const fullscreen = ref(false)
  const idle = ref(false)
  const wakeLockActive = ref(false)
  const canFullscreen = typeof document !== 'undefined' && Boolean(document.documentElement.requestFullscreen)
  const canWakeLock = typeof navigator !== 'undefined' && 'wakeLock' in navigator

  let lock = null
  let idleTimer = null

  async function acquireLock() {
    if (!canWakeLock || lock || document.visibilityState !== 'visible') return
    try {
      lock = await navigator.wakeLock.request('screen')
      wakeLockActive.value = true
      lock.addEventListener('release', () => {
        lock = null
        wakeLockActive.value = false
      })
    } catch {
      lock = null
      wakeLockActive.value = false // e.g. battery saver / permissions policy
    }
  }
  async function releaseLock() {
    const l = lock
    lock = null
    wakeLockActive.value = false
    try {
      await l?.release()
    } catch {
      /* already released */
    }
  }
  function onVisibility() {
    // The browser drops the lock when the tab is hidden: take it again when we are back.
    if (tv.value && document.visibilityState === 'visible') acquireLock()
  }
  function onFullscreenChange() {
    fullscreen.value = Boolean(document.fullscreenElement)
  }
  function wake() {
    idle.value = false
    clearTimeout(idleTimer)
    if (tv.value) idleTimer = setTimeout(() => (idle.value = true), idleMs)
  }

  async function enterFullscreen() {
    if (!canFullscreen) return
    try {
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' })
    } catch {
      /* user gesture missing or denied: TV layout still works without real fullscreen */
    }
  }
  async function exitFullscreen() {
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen()
      } catch {
        /* ignore */
      }
    }
  }
  async function toggleFullscreen() {
    if (document.fullscreenElement) await exitFullscreen()
    else await enterFullscreen()
  }

  /** Enter the big-screen mode (call from a click so that fullscreen is allowed). */
  async function enterTv() {
    tv.value = true
    await enterFullscreen()
  }
  async function exitTv() {
    tv.value = false
    await exitFullscreen()
  }

  watch(
    tv,
    (on) => {
      document.documentElement.classList.toggle('tv-mode', on)
      document.documentElement.classList.remove('tv-idle')
      if (on) {
        acquireLock()
        wake()
      } else {
        releaseLock()
        clearTimeout(idleTimer)
        idle.value = false
      }
    },
    { flush: 'post' },
  )
  watch(idle, (v) => document.documentElement.classList.toggle('tv-idle', v && tv.value))

  document.addEventListener('visibilitychange', onVisibility)
  document.addEventListener('fullscreenchange', onFullscreenChange)
  for (const ev of ['mousemove', 'mousedown', 'touchstart', 'keydown']) window.addEventListener(ev, wake, { passive: true })

  onBeforeUnmount(() => {
    document.removeEventListener('visibilitychange', onVisibility)
    document.removeEventListener('fullscreenchange', onFullscreenChange)
    for (const ev of ['mousemove', 'mousedown', 'touchstart', 'keydown']) window.removeEventListener(ev, wake)
    clearTimeout(idleTimer)
    releaseLock()
    document.documentElement.classList.remove('tv-mode', 'tv-idle')
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {})
  })

  return {
    tv,
    fullscreen,
    idle,
    wakeLockActive,
    canFullscreen,
    canWakeLock,
    enterTv,
    exitTv,
    toggleFullscreen,
  }
}
