<template>
  <div class="page">
    <section class="text-center pt-4">
      <div class="relative inline-block">
        <div class="absolute inset-0 -m-4 rounded-full bg-sun/25 blur-2xl"></div>
        <img :src="logo" alt="Minigolf-Club Bern" class="relative h-20 w-20 rounded-full ring-4 ring-white/15" />
      </div>
      <p class="kicker mt-5">Club Member</p>
      <h1 class="text-4xl font-bold">Registrieren</h1>
      <p class="mt-2 text-sm text-white/55">Erstelle dein Club-Member-Konto.</p>
    </section>

    <OfflineNote class="mt-6">Du bist offline. Ein Konto erstellen ist nur mit Internetverbindung möglich.</OfflineNote>

    <form class="glass mt-6 p-5 space-y-4" @submit.prevent="signUp">
      <div class="grid grid-cols-2 gap-3">
        <label class="block">
          <span class="label">Vorname</span>
          <input v-model.trim="firstname" type="text" class="input" autocomplete="given-name" required />
        </label>
        <label class="block">
          <span class="label">Nachname</span>
          <input v-model.trim="lastname" type="text" class="input" autocomplete="family-name" required />
        </label>
      </div>
      <label class="block">
        <span class="label">E-Mail</span>
        <input v-model.trim="email" type="email" class="input" autocomplete="email" required />
      </label>
      <label class="block">
        <span class="label">Passwort</span>
        <input v-model="password" type="password" class="input" autocomplete="new-password" minlength="6" required />
      </label>

      <label class="flex items-center justify-between rounded-2xl bg-white/[0.07] ring-1 ring-white/10 px-4 py-3.5 cursor-pointer">
        <span><span class="block font-bold">Club-Mitglied?</span><span class="block text-xs font-medium text-white/50">Andere Klubmitglieder bestätigen das danach.</span></span>
        <span class="switch" :class="{ 'switch-on': isClubMember }">
          <input v-model="isClubMember" type="checkbox" class="sr-only" />
          <span class="knob"></span>
        </span>
      </label>

      <p v-if="error" class="text-sm text-[#ff8b84] font-semibold">{{ error }}</p>
      <p v-if="success" class="text-sm text-mint font-semibold">Dein Account wurde erfolgreich erstellt!</p>
      <button type="submit" class="btn btn-primary w-full !py-4" :disabled="loading || !online">
        {{ loading ? 'Wird erstellt…' : 'Registrieren' }}
      </button>
    </form>

    <p class="mt-5 text-center text-sm text-white/55">
      Schon registriert?
      <router-link to="/login" class="font-bold text-sun underline">Zum Login</router-link>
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

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const email = ref('')
const password = ref('')
const firstname = ref('')
const lastname = ref('')
const isClubMember = ref(false)
const error = ref('')
const success = ref(false)
const loading = ref(false)

async function signUp() {
  error.value = ''
  loading.value = true
  try {
    await auth.signup({
      email: email.value,
      password: password.value,
      firstname: firstname.value,
      lastname: lastname.value,
      isClubMember: isClubMember.value,
    })
    success.value = true
    const redirect =
      typeof route.query.redirect === 'string' && route.query.redirect.startsWith('/') ? route.query.redirect : '/'
    setTimeout(() => router.push(redirect), 900)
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
.switch { @apply relative inline-block h-7 w-12 rounded-full bg-white/20 transition-colors; }
.switch-on { @apply bg-mint; }
.knob { @apply absolute top-0.5 left-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform; }
.switch-on .knob { transform: translateX(20px); }
</style>
