import '@fontsource-variable/inter'
import '@fontsource-variable/space-grotesk'
import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import { useAuthStore } from './stores/auth'
import './style.css'

const app = createApp(App)
app.use(createPinia())
app.use(router)
app.mount('#app')

// Load Firebase Auth after first paint (separate chunk) so the app renders immediately.
const kick = () => useAuthStore().init()
if ('requestIdleCallback' in window) window.requestIdleCallback(kick, { timeout: 1500 })
else setTimeout(kick, 300)
