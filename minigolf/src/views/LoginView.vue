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

    <p
      v-if="auth.sessionExpired"
      class="mt-5 rounded-2xl bg-sun/10 px-4 py-3 text-sm text-sun ring-1 ring-sun/25"
      role="status"
    >Deine Sitzung ist abgelaufen. Bitte melde dich erneut an.</p>

    <OfflineNote class="mt-6">Du bist offline. Anmelden ist nur mit Internetverbindung möglich.</OfflineNote>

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
      <button type="submit" class="btn btn-primary w-full !py-4" :disabled="loading || !online">
        {{ loading ? 'Anmelden…' : 'Login' }}
      </button>
    </form>

    <!-- Extra providers: wired, but only rendered when enabled via VITE_ENABLE_*_LOGIN -->
    <div v-if="auth.hasExtraProviders" class="mt-4 space-y-2">
      <p class="text-center text-xs font-bold uppercase tracking-wider text-white/40">oder</p>
      <button
        v-if="auth.providers.google"
        type="button"
        class="btn btn-ghost w-full"
        :disabled="loading || !online"
        @click="loginWith('google')"
      >Mit Google anmelden</button>
      <button
        v-if="auth.providers.apple"
        type="button"
        class="btn btn-ghost w-full"
        :disabled="loading || !online"
        @click="loginWith('apple')"
      >Mit Apple anmelden</button>
    </div>

    <p class="mt-5 text-center text-sm text-white/55">
      Noch kein Konto?
      <router-link :to="{ path: '/signup', query: route.query.redirect ? { redirect: route.query.redirect } : {} }" class="font-bold text-sun underline">Registrieren</router-link>
    </p>
  </div>
</template>

<script setup>
import OfflineNote from '../components/OfflineNote.vue'
import { online } from '../lib/pwa'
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
    setTimeout(() => router.push(redirectTarget()), 600)
  } catch (err) {
    error.value = authErrorMessage(err)
  } finally {
    loading.value = false
  }
}

function redirectTarget() {
  const r = route.query.redirect
  return typeof r === 'string' && r.startsWith('/') ? r : '/'
}

async function loginWith(name) {
  error.value = ''
  loading.value = true
  try {
    await auth.loginWithProvider(name)
    if (auth.isLoggedIn) {
      track('login', { method: name })
      router.push(redirectTarget())
    }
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
