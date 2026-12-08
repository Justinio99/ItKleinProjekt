<template>
  <div v-if="show" class="verify" role="status">
    <div class="verify-inner">
      <span class="flex-1 text-sm">
        <b>E-Mail nicht bestätigt.</b> Bitte bestätige deine Adresse über den Link in der E-Mail.
      </span>
      <button type="button" class="vbtn" :disabled="busy" @click="resend">
        {{ sent ? 'Gesendet ✓' : busy ? '…' : 'Erneut senden' }}
      </button>
      <button type="button" class="vx" aria-label="Hinweis ausblenden" @click="dismissed = true">×</button>
    </div>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useAuthStore } from '../stores/auth'
import { useAccountStore } from '../stores/account'

const auth = useAuthStore()
const account = useAccountStore()
const dismissed = ref(false)
const busy = ref(false)
const sent = ref(false)

const show = computed(() => auth.isLoggedIn && !auth.user.emailVerified && !dismissed.value)

async function resend() {
  busy.value = true
  try {
    await account.sendVerification()
    sent.value = true
  } catch {
    /* ignore – can retry from Mein Konto */
  } finally {
    busy.value = false
  }
}
</script>

<style scoped>
.verify {
  position: sticky;
  top: 0;
  z-index: 35;
  padding: max(0.5rem, env(safe-area-inset-top, 0px)) 0.75rem 0;
}
.verify-inner {
  max-width: 34rem;
  margin: 0 auto;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.55rem 0.6rem 0.55rem 0.9rem;
  border-radius: 1rem;
  background: rgba(255, 210, 63, 0.14);
  box-shadow: inset 0 0 0 1px rgba(255, 210, 63, 0.4);
  -webkit-backdrop-filter: blur(16px);
  backdrop-filter: blur(16px);
  color: #fff;
}
.vbtn {
  flex-shrink: 0;
  border-radius: 9999px;
  padding: 0.4rem 0.8rem;
  font-size: 0.78rem;
  font-weight: 800;
  background: #ffd23f;
  color: #07110b;
}
.vx {
  width: 1.8rem;
  height: 1.8rem;
  border-radius: 9999px;
  font-size: 1.2rem;
  color: rgba(255, 255, 255, 0.7);
}
</style>
