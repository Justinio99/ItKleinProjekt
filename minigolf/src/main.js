import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import { useAuthStore } from './stores/auth'
import './style.css'

const app = createApp(App)
app.use(createPinia())

// Start listening to the Firebase auth state before the first navigation,
// so route guards know whether someone is logged in.
useAuthStore().init()

app.use(router)
app.mount('#app')
