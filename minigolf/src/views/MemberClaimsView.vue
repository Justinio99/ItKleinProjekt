<template>
  <div class="page">
    <header class="flex items-center gap-3">
      <router-link to="/konto" class="icon-btn" aria-label="Zurück zu Mein Konto"><AppIcon name="left" :size="22" /></router-link>
      <div>
        <p class="kicker">Klub</p>
        <h1 class="text-3xl font-bold">Mitgliedschaften</h1>
      </div>
    </header>

    <div v-if="!membership.canDecide" class="glass mt-5 p-5 text-center text-white/60" data-testid="claims-denied">
      Nur bestätigte Klubmitglieder und Admins können Mitgliedschaften bestätigen.
    </div>

    <template v-else>
      <p class="mt-4 text-sm text-white/60">
        Diese Personen sagen von sich, Klubmitglied zu sein. Bestätige nur Leute, die du aus dem Klub kennst. Eine Bestätigung genügt; wer bestätigt hat, wird mit Datum gespeichert.
      </p>
      <p v-if="loading" class="mt-5 text-center text-white/50">Lade…</p>
      <p v-else-if="!membership.open.length" class="glass mt-5 p-5 text-center text-white/60" data-testid="claims-empty">Keine offenen Anfragen.</p>
      <ul v-else class="mt-4 space-y-2" data-testid="claims-list">
        <li v-for="c in membership.open" :key="c.uid" class="glass flex items-center gap-3 p-3" :data-testid="`claim-${c.uid}`">
          <PlayerAvatar :id="1" :name="c.displayName" size="md" />
          <div class="min-w-0 flex-1">
            <p class="truncate font-bold">{{ c.displayName }}</p>
            <p class="text-xs text-white/50">angefragt am {{ formatDate(c.createdAt) }}</p>
          </div>
          <button type="button" class="btn btn-primary !px-3 !py-2 text-sm" :disabled="busy === c.uid" data-testid="claim-confirm" @click="decide(c, 'confirmed')">Bestätigen</button>
          <button type="button" class="btn btn-ghost !px-3 !py-2 text-sm" :disabled="busy === c.uid" data-testid="claim-reject" @click="decide(c, 'rejected')">Ablehnen</button>
        </li>
      </ul>
      <p v-if="error" class="msg err mt-3">{{ error }}</p>
    </template>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import AppIcon from '../components/AppIcon.vue'
import PlayerAvatar from '../components/PlayerAvatar.vue'
import { useMembershipStore } from '../stores/membership'
import { formatDate } from '../lib/members'

const membership = useMembershipStore()
const loading = ref(true)
const busy = ref('')
const error = ref('')

onMounted(async () => {
  await membership.refreshOpen()
  loading.value = false
})

async function decide(c, decision) {
  busy.value = c.uid
  error.value = ''
  try {
    await membership.decide(c.uid, decision)
  } catch (e) {
    error.value = e?.message || 'Das hat nicht geklappt.'
  } finally {
    busy.value = ''
  }
}
</script>

<style scoped>
@reference "../style.css";
.msg { @apply text-sm font-semibold; }
.err { @apply text-[#ff8b84]; }
</style>
