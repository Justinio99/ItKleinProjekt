<template>
  <div class="space-y-5">
    <section class="text-center pt-2">
      <img :src="logo" alt="Minigolf-Club Bern" class="mx-auto h-20 w-20 rounded-full shadow" />
      <h1 class="mt-3 text-2xl font-black">Registrieren</h1>
      <p class="text-sm text-stone-600">Erstelle dein Club-Member-Konto.</p>
    </section>

    <form class="card space-y-3" @submit.prevent="signUp">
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
        <input
          v-model="password"
          type="password"
          class="input"
          autocomplete="new-password"
          minlength="6"
          required
        />
      </label>

      <label class="flex items-center justify-between rounded-xl bg-stone-50 px-4 py-3 cursor-pointer">
        <span class="font-bold">Club-Mitglied?</span>
        <span class="switch" :class="{ 'switch-on': isClubMember }">
          <input v-model="isClubMember" type="checkbox" class="sr-only" />
          <span class="knob"></span>
        </span>
      </label>

      <p v-if="error" class="text-sm text-brand font-bold">{{ error }}</p>
      <p v-if="success" class="text-sm text-grass font-bold">Dein Account wurde erfolgreich erstellt!</p>
      <button type="submit" class="btn btn-primary w-full" :disabled="loading">
        {{ loading ? 'Wird erstellt…' : 'Registrieren' }}
      </button>
    </form>

    <p class="text-center text-sm text-stone-600">
      Schon registriert?
      <router-link to="/login" class="font-bold text-brand underline">Zum Login</router-link>
    </p>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore, authErrorMessage } from '../stores/auth'
import logo from '../assets/logo-mcbern.png'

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
    setTimeout(() => router.push('/'), 900)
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
.switch {
  @apply relative inline-block h-7 w-12 rounded-full bg-stone-300 transition-colors;
}
.switch-on { @apply bg-grass; }
.knob {
  @apply absolute top-0.5 left-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform;
}
.switch-on .knob { transform: translateX(20px); }
</style>
