import '@fontsource-variable/inter'
import '@fontsource-variable/space-grotesk'
import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import { useAuthStore } from './stores/auth'
import './style.css'
import { initPwa } from './lib/pwa'
import { initUsage } from './lib/usage'

const app = createApp(App)
app.use(createPinia())
app.use(router)
app.mount('#app')

// Firebase Auth lives in a separate chunk. If this device had a session we restore it right
// away (the UI shows a neutral loading state meanwhile); guests load it after first paint.
const authStore = useAuthStore()
const kick = () => authStore.init()
if (authStore.restoring) kick()
else if ('requestIdleCallback' in window) window.requestIdleCallback(kick, { timeout: 1500 })
else setTimeout(kick, 300)

// Detect revoked/expired sessions when the app comes back to the foreground.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') authStore.verifySession()
})

// Service worker (update prompt), online/offline state and install prompt.
initPwa()

// Anonymous usage counters (no consent needed, no identifiers; see lib/usage.js).
initUsage()
