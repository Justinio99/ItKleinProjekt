<template>
  <div class="space-y-5">
    <section class="text-center pt-2">
      <img :src="logo" alt="Minigolf-Club Bern" class="mx-auto h-20 w-20 rounded-full shadow" />
      <h1 class="mt-3 text-2xl font-black">Club Member Login</h1>
      <p class="text-sm text-stone-600">Melde dich an, um deine Resultate zu speichern.</p>
    </section>

    <form class="card space-y-3" @submit.prevent="login">
      <label class="block">
        <span class="label">E-Mail</span>
        <input v-model.trim="email" type="email" class="input" autocomplete="email" required />
      </label>
      <label class="block">
        <span class="label">Passwort</span>
        <input v-model="password" type="password" class="input" autocomplete="current-password" required />
      </label>
      <p v-if="error" class="text-sm text-brand font-bold">{{ error }}</p>
      <p v-if="success" class="text-sm text-grass font-bold">Du bist jetzt eingeloggt.</p>
      <button type="submit" class="btn btn-primary w-full" :disabled="loading">
        {{ loading ? 'Anmelden…' : 'Login' }}
      </button>
    </form>

    <p class="text-center text-sm text-stone-600">
      Noch kein Konto?
      <router-link to="/signup" class="font-bold text-brand underline">Registrieren</router-link>
    </p>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore, authErrorMessage } from '../stores/auth'
import logo from '../assets/logo-mcbern.png'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const email = ref('')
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
.label { @apply block text-sm font-bold text-stone-700 mb-1; }
</style>
