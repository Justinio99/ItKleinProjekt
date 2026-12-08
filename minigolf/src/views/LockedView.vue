<template>
  <div class="page">
    <header>
      <p class="kicker">Mein Konto</p>
      <h1 class="text-4xl font-bold">Konto gesperrt</h1>
    </header>

    <section class="glass mt-6 p-6 text-center" data-testid="locked-screen">
      <span class="mx-auto grid h-16 w-16 place-items-center rounded-full bg-brand/20 text-[#ff8b86] ring-1 ring-brand/50"><AppIcon name="lock" :size="30" /></span>
      <h2 class="mt-4 font-display text-xl font-bold">Konto gesperrt – bitte melde dich beim Vorstand</h2>
      <p class="mt-2 text-sm text-white/65">
        Dein Konto wurde von einem Admin gesperrt. Runden speichern, Turniere und gemeinsame Live-Spiele sind darum nicht möglich. Deine bisherigen Daten bleiben erhalten.
      </p>
      <p v-if="lock?.reason" class="mt-3 rounded-2xl bg-white/[0.07] px-4 py-3 text-sm text-white/80 ring-1 ring-white/10" data-testid="locked-reason">
        <span class="block text-[10px] font-bold uppercase tracking-wider text-white/45">Grund</span>{{ lock.reason }}
      </p>
      <p v-if="!isLocked" class="mt-3 text-sm font-bold text-mint">Dein Konto ist nicht mehr gesperrt.</p>

      <div class="mt-5 flex flex-col gap-2">
        <router-link v-if="!isLocked" to="/" class="btn btn-sun">Weiter zur App</router-link>
        <button v-else type="button" class="btn btn-sun" :disabled="checking" @click="recheck">{{ checking ? 'Prüfe…' : 'Erneut prüfen' }}</button>
        <button type="button" class="btn btn-ghost" @click="logout">Abmelden</button>
      </div>
    </section>

    <p class="mt-4 text-center text-sm text-white/55">
      <router-link to="/konto" class="underline">Mein Konto &amp; Daten</router-link> ·
      <router-link to="/datenschutz" class="underline">Datenschutz</router-link>
    </p>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import AppIcon from '../components/AppIcon.vue'
import { useAuthStore } from '../stores/auth'
import { useRoleStore } from '../stores/role'
import { useRole } from '../composables/useRole'

const router = useRouter()
const auth = useAuthStore()
const roleStore = useRoleStore()
const { reload } = useRole()
const lock = computed(() => roleStore.lock)
const isLocked = computed(() => roleStore.locked)
const checking = ref(false)

async function recheck() {
  checking.value = true
  try {
    await reload()
  } finally {
    checking.value = false
  }
}

async function logout() {
  await auth.logout()
  await roleStore.load(null) // forget the lock right away so the guard lets us leave
  router.replace('/')
}
</script>
