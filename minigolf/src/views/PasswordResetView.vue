<template>
  <div class="page">
    <section class="text-center pt-6">
      <div class="relative inline-block">
        <div class="absolute inset-0 -m-4 rounded-full bg-sun/25 blur-2xl"></div>
        <img :src="logo" alt="Minigolf-Club Bern" class="relative h-20 w-20 rounded-full ring-4 ring-white/15" />
      </div>
      <p class="kicker mt-5">Club Member</p>
      <h1 class="text-4xl font-bold">Passwort vergessen?</h1>
      <p class="mt-2 text-sm text-white/55 px-4">
        Gib deine E-Mail-Adresse ein. Wir schicken dir einen Link, mit dem du ein neues Passwort setzen kannst.
      </p>
    </section>

    <OfflineNote v-if="!sent" class="mt-6">Du bist offline. Zum Zurücksetzen des Passworts brauchst du eine Internetverbindung.</OfflineNote>

    <!-- Success (neutral) -->
    <section v-if="sent" class="glass mt-6 p-5 text-center anim-pop" role="status" aria-live="polite">
      <span class="mx-auto grid h-14 w-14 place-items-center rounded-full bg-mint/15 text-mint">
        <AppIcon name="check" :size="28" />
      </span>
      <p class="mt-4 font-display text-lg font-bold">E-Mail unterwegs</p>
      <p class="mt-1 text-sm text-white/70">
        Falls ein Konto mit dieser E-Mail existiert, haben wir dir einen Link geschickt.
      </p>
      <p class="mt-2 text-xs text-white/45">Prüfe auch deinen Spam-Ordner.</p>
      <router-link to="/login" class="btn btn-sun w-full mt-5">Zurück zum Login</router-link>
    </section>

    <form v-else class="glass mt-6 p-5 space-y-4" novalidate @submit.prevent="submit">
      <label class="block">
        <span class="label">E-Mail</span>
        <input
          ref="emailEl"
          v-model.trim="email"
          type="email"
          class="input"
          autocomplete="email"
          inputmode="email"
          enterkeyhint="send"
          placeholder="name@beispiel.ch"
          :aria-invalid="Boolean(error)"
        />
      </label>
      <p v-if="error" class="text-sm text-[#ff8b84] font-semibold" role="alert">{{ error }}</p>
      <button type="submit" class="btn btn-primary w-full !py-4" :disabled="loading || !online">
        <span v-if="loading" class="spinner" aria-hidden="true"></span>
        {{ loading ? 'Wird gesendet…' : 'Link senden' }}
      </button>
    </form>

    <p class="mt-5 text-center text-sm text-white/55">
      <router-link :to="{ path: '/login', query: email ? { email } : {} }" class="font-bold text-sun underline">
        Zurück zum Login
      </router-link>
    </p>
  </div>
</template>

<script setup>
import OfflineNote from '../components/OfflineNote.vue'
import { online } from '../lib/pwa'
import { onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import AppIcon from '../components/AppIcon.vue'
import { useAuthStore } from '../stores/auth'
import { track } from '../lib/analytics'
import logo from '../assets/logo-mcbern.png'

const route = useRoute()
const auth = useAuthStore()

const email = ref(typeof route.query.email === 'string' ? route.query.email : '')
const emailEl = ref(null)
const loading = ref(false)
const sent = ref(false)
const error = ref('')

const RESET_ERRORS = {
  'auth/invalid-email': 'Bitte gib eine gültige E-Mail-Adresse ein.',
  'auth/missing-email': 'Bitte gib deine E-Mail-Adresse ein.',
  'auth/too-many-requests': 'Zu viele Versuche. Bitte versuche es später erneut.',
  'auth/network-request-failed': 'Keine Verbindung. Bitte Internetverbindung prüfen.',
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

async function submit() {
  error.value = ''
  if (!email.value) {
    error.value = RESET_ERRORS['auth/missing-email']
    return
  }
  if (!EMAIL_RE.test(email.value)) {
    error.value = RESET_ERRORS['auth/invalid-email']
    return
  }
  loading.value = true
  try {
    await auth.sendPasswordReset(email.value)
    sent.value = true
    // No e-mail address or other PII is sent to analytics.
    track('password_reset_request')
  } catch (err) {
    error.value = RESET_ERRORS[err?.code] || 'Der Link konnte nicht gesendet werden. Bitte versuche es später erneut.'
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  if (!email.value) emailEl.value?.focus({ preventScroll: true })
})
</script>

<style scoped>
@reference "../style.css";
.label { @apply block text-xs font-bold uppercase tracking-wider text-white/50 mb-1.5; }
.spinner {
  width: 1.1rem;
  height: 1.1rem;
  border-radius: 9999px;
  border: 2.5px solid rgba(255, 255, 255, 0.35);
  border-top-color: #fff;
  animation: spin 0.8s linear infinite;
}
@keyframes spin { to { transform: rotate(360deg); } }
</style>
