<template>
  <section class="glass p-4">
    <div class="flex items-start gap-3">
      <div class="flex-1">
        <h2 class="font-display text-lg font-bold">In Klub-Rangliste erscheinen</h2>
        <p class="text-xs text-white/50 mt-0.5">
          Freiwillig. Sichtbar sind nur dein Anzeigename und Kennzahlen (Runden, Ø, Bestes, Ø pro Bahn) –
          nie deine einzelnen Runden.
        </p>
      </div>
      <button
        type="button"
        role="switch"
        class="switch"
        :class="{ on: draftOptIn }"
        :aria-checked="draftOptIn"
        aria-label="In Klub-Rangliste erscheinen"
        @click="draftOptIn = !draftOptIn"
      ><i></i></button>
    </div>
    <label v-if="draftOptIn" class="block mt-3">
      <span class="label">Anzeigename</span>
      <input v-model="draftName" class="input" maxlength="30" placeholder="z. B. Justin S." autocomplete="nickname" />
    </label>
    <p v-if="error" class="mt-2 text-sm text-[#ff8b84] font-semibold">{{ error }}</p>
    <p v-if="savedMsg" class="mt-2 text-sm font-semibold" :class="pending ? 'text-sun' : 'text-mint'">{{ savedMsg }}</p>
    <p
      v-else-if="statsStore.profile.clubOptIn && (statsStore.clubPending || statsStore.clubLocked)"
      class="mt-2 text-sm text-sun font-semibold"
    >Deine Einstellung ist gespeichert. Du erscheinst automatisch, sobald die Klub-Rangliste freigeschaltet ist.</p>
    <button
      v-if="dirty"
      type="button"
      class="btn btn-sun w-full mt-3"
      :disabled="busy || (draftOptIn && !draftName.trim())"
      @click="save"
    >{{ busy ? 'Wird gespeichert…' : 'Einstellung speichern' }}</button>
  </section>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useStatsStore } from '../../stores/stats'

const statsStore = useStatsStore()

const draftOptIn = ref(statsStore.profile.clubOptIn)
const draftName = ref(statsStore.suggestedDisplayName)
const busy = ref(false)
const error = ref('')
const savedMsg = ref('')
const pending = ref(false)

watch(
  () => statsStore.profile,
  (p) => {
    draftOptIn.value = p.clubOptIn
    draftName.value = statsStore.suggestedDisplayName
  },
)
const dirty = computed(
  () =>
    draftOptIn.value !== statsStore.profile.clubOptIn ||
    (draftOptIn.value && draftName.value.trim() !== (statsStore.profile.clubDisplayName || '')),
)

onMounted(() => statsStore.load())

async function save() {
  busy.value = true
  error.value = ''
  savedMsg.value = ''
  pending.value = false
  try {
    await statsStore.setClubOptIn(draftOptIn.value, draftName.value)
    if (!draftOptIn.value) savedMsg.value = 'Du bist nicht mehr in der Rangliste.'
    else if (statsStore.clubPending || statsStore.clubLocked) {
      pending.value = true
      savedMsg.value = 'Deine Einstellung ist gespeichert. Du erscheinst automatisch, sobald die Klub-Rangliste freigeschaltet ist.'
    } else savedMsg.value = 'Du erscheinst jetzt in der Klub-Rangliste.'
  } catch {
    error.value = 'Speichern fehlgeschlagen. Bitte später erneut versuchen.'
  } finally {
    busy.value = false
  }
}
</script>

<style scoped>
@reference "../../style.css";
.label { @apply block text-xs font-bold uppercase tracking-wider text-white/50 mb-1.5; }
.switch {
  @apply relative h-8 w-14 shrink-0 rounded-full bg-white/15 ring-1 ring-white/15 transition;
}
.switch i { @apply absolute top-1 left-1 h-6 w-6 rounded-full bg-white shadow transition-transform; }
.switch.on { @apply bg-mint; }
.switch.on i { transform: translateX(24px); }
</style>
