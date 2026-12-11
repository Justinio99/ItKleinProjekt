<template>
  <section v-if="membership.loaded" class="glass mt-4 p-4" data-testid="membership-card">
    <div class="flex items-start justify-between gap-3">
      <div class="min-w-0">
        <p class="kicker">Klub</p>
        <p class="font-display text-lg font-bold" data-testid="membership-state">{{ label }}</p>
      </div>
      <span v-if="membership.state === 'pending'" class="chip chip-wait">unbestätigt</span>
      <span v-else-if="membership.state === 'rejected'" class="chip chip-no">abgelehnt</span>
      <span v-else-if="membership.state === 'confirmed' && membership.claimsAvailable" class="chip chip-ok">bestätigt</span>
    </div>

    <p v-if="membership.state === 'none'" class="mt-1 text-sm text-white/60">
      <template v-if="membership.claimsAvailable">Du kannst dich als Klubmitglied melden – ein bereits bestätigtes Klubmitglied oder ein Admin bestätigt das danach.</template>
      <template v-else>Du kannst dich als Klubmitglied eintragen.</template>
    </p>
    <p v-else-if="membership.state === 'pending'" class="mt-1 text-sm text-white/60">
      Deine Anfrage ist offen. Ein bereits bestätigtes Klubmitglied oder ein Admin muss sie bestätigen – du kannst dich selbst nicht bestätigen.
    </p>
    <p v-else-if="membership.state === 'rejected'" class="mt-1 text-sm text-white/60">
      Deine Anfrage wurde abgelehnt<template v-if="membership.claim?.rejectedByName"> (von {{ membership.claim.rejectedByName }})</template>. Du kannst sie erneut stellen oder zurückziehen.
    </p>
    <p v-else-if="membership.claim?.confirmedAt" class="mt-1 text-sm text-white/60" data-testid="confirmed-by">
      Bestätigt<template v-if="membership.claim.confirmedByName"> von {{ membership.claim.confirmedByName }}</template> am {{ dateLabel(membership.claim.confirmedAt) }}.
    </p>

    <div class="mt-3 flex flex-wrap gap-2">
      <button v-if="membership.state === 'none'" type="button" class="btn btn-primary !py-2.5 text-sm" :disabled="busy" data-testid="declare-member" @click="run(() => membership.declare())">
        Ich bin Klubmitglied
      </button>
      <button v-if="membership.state === 'rejected'" type="button" class="btn btn-primary !py-2.5 text-sm" :disabled="busy" @click="run(() => membership.resubmit())">
        Erneut anfragen
      </button>
      <button
        v-if="membership.state === 'pending' || membership.state === 'rejected' || (membership.state === 'confirmed' && membership.declared)"
        type="button"
        class="btn btn-ghost !py-2.5 text-sm"
        :disabled="busy"
        data-testid="withdraw-member"
        @click="withdraw"
      >{{ membership.state === 'confirmed' ? 'Kein Klubmitglied mehr' : 'Anfrage zurückziehen' }}</button>
    </div>
    <p v-if="error" class="msg err mt-2">{{ error }}</p>

    <router-link v-if="membership.canDecide" to="/mitglieder-bestaetigen" class="mt-3 flex items-center gap-3 rounded-2xl bg-white/[0.07] px-4 py-3 ring-1 ring-white/10" data-testid="claims-link">
      <span class="flex-1">
        <span class="block font-bold">Mitgliedschaften bestätigen</span>
        <span class="block text-xs text-white/55">Wer sagt, im Klub zu sein, braucht deine Bestätigung.</span>
      </span>
      <span v-if="membership.openCount" class="grid h-6 min-w-6 place-items-center rounded-full bg-brand px-1.5 text-xs font-black text-white" data-testid="claims-count">{{ membership.openCount }}</span>
      <AppIcon name="right" :size="20" class="text-white/35" />
    </router-link>
  </section>
</template>

<script setup>
import { computed, ref } from 'vue'
import AppIcon from './AppIcon.vue'
import { useMembershipStore } from '../stores/membership'
import { STATE_LABELS } from '../lib/memberClaims'
import { formatDate } from '../lib/members'
import { confirmDialog } from '../lib/dialog'

const membership = useMembershipStore()
const busy = ref(false)
const error = ref('')
const label = computed(() => STATE_LABELS[membership.state])
const dateLabel = formatDate

async function withdraw() {
  if (membership.state === 'confirmed' && membership.claimsAvailable) {
    const ok = await confirmDialog({
      text: 'Wirklich kein Klubmitglied mehr? Wenn du dich später wieder meldest, muss dich jemand erneut bestätigen.',
      confirmText: 'Ja, zurückziehen',
      danger: true,
    })
    if (!ok) return
  }
  return run(() => membership.withdraw())
}

async function run(fn) {
  busy.value = true
  error.value = ''
  try {
    await fn()
  } catch (e) {
    error.value = e?.message || 'Das hat nicht geklappt.'
  } finally {
    busy.value = false
  }
}
</script>

<style scoped>
@reference "../style.css";
.msg { @apply text-sm font-semibold; }
.err { @apply text-[#ff8b84]; }
.chip { @apply rounded-full px-2.5 py-1 text-[11px] font-bold ring-1; }
.chip-wait { @apply bg-sun/15 text-sun ring-sun/40; }
.chip-no { @apply bg-brand/20 text-[#ff8b86] ring-brand/50; }
.chip-ok { @apply bg-mint/15 text-mint ring-mint/35; }
</style>
