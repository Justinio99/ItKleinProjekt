<template>
  <div class="page">
    <section class="text-center pt-6">
      <div class="relative inline-block">
        <div class="absolute inset-0 -m-4 rounded-full bg-brand/35 blur-2xl"></div>
        <img :src="logo" alt="Minigolf-Club Bern" class="relative h-24 w-24 rounded-full ring-4 ring-white/15" />
      </div>
      <p class="kicker mt-6">Club Member</p>
      <h1 class="text-4xl font-bold">Login</h1>
      <p class="mt-2 text-sm text-white/55">Melde dich an, um deine Resultate zu speichern.</p>
    </section>

    <form class="glass mt-6 p-5 space-y-4" @submit.prevent="login">
      <label class="block">
        <span class="label">E-Mail</span>
        <input v-model.trim="email" type="email" class="input" autocomplete="email" required />
      </label>
      <label class="block">
        <span class="label">Passwort</span>
        <input v-model="password" type="password" class="input" autocomplete="current-password" required />
      </label>
      <p v-if="error" class="text-sm text-[#ff8b84] font-semibold">{{ error }}</p>
      <p v-if="success" class="text-sm text-mint font-semibold">Du bist jetzt eingeloggt.</p>
      <div class="flex justify-end -mt-1">
        <router-link
          :to="{ path: '/passwort-vergessen', query: email ? { email } : {} }"
          class="text-sm font-bold text-sun underline underline-offset-4 py-1"
        >Passwort vergessen?</router-link>
      </div>
      <button type="submit" class="btn btn-primary w-full !py-4" :disabled="loading">
        {{ loading ? 'Anmelden…' : 'Login' }}
      </button>
    </form>

    <p class="mt-5 text-center text-sm text-white/55">
      Noch kein Konto?
      <router-link to="/signup" class="font-bold text-sun underline">Registrieren</router-link>
    </p>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore, authErrorMessage } from '../stores/auth'
import logo from '../assets/logo-mcbern.png'
import { track } from '../lib/analytics'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const email = ref(typeof route.query.email === 'string' ? route.query.email : '')
const password = ref('')
const error = ref('')
const success = ref(false)
const loading = ref(false)

async function login() {
  error.value = ''
  loading.value = true
  try {
    await auth.login(email.value, password.value)
    success.value = true
    track('login', { method: 'password' })
    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : '/'
    setTimeout(() => router.push(redirect), 600)
  } catch (err) {
    error.value = authErrorMessage(err)
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
@reference "../style.css";
.label { @apply block text-xs font-bold uppercase tracking-wider text-white/50 mb-1.5; }
</style>
