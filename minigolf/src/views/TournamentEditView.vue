<template>
  <div class="page">
    <header class="flex items-center gap-3">
      <button type="button" class="icon-btn" aria-label="Zurück" @click="back">
        <AppIcon name="left" :size="22" />
      </button>
      <div>
        <p class="kicker">{{ roleLabel }}</p>
        <h1 class="text-3xl font-bold">{{ id ? 'Turnier bearbeiten' : 'Neues Turnier' }}</h1>
      </div>
    </header>

    <p v-if="loading" class="mt-10 text-center text-white/50">Lade…</p>
    <div v-else-if="!can('tournament.manage')" class="glass mt-5 p-5 text-center text-white/60">
      Nur Turnierleiter und Admins können Turniere erstellen und bearbeiten.
    </div>

    <form v-else class="glass mt-5 p-4 space-y-4" @submit.prevent="save">
      <label class="block">
        <span class="lbl">Name</span>
        <input v-model="form.name" class="input" maxlength="80" placeholder="z. B. Herbstcup 2026" required />
      </label>
      <label class="block">
        <span class="lbl">Beschreibung</span>
        <textarea v-model="form.description" class="input min-h-24" maxlength="1000" placeholder="Modus, Preise, Hinweise…"></textarea>
      </label>
      <div class="grid grid-cols-2 gap-3">
        <label class="block">
          <span class="lbl">Start</span>
          <input v-model="form.startDate" type="date" class="input" required />
        </label>
        <label class="block">
          <span class="lbl">Ende</span>
          <input v-model="form.endDate" type="date" class="input" required />
        </label>
      </div>

      <div>
        <span class="lbl">Gezählte Runden</span>
        <div class="seg-wrap">
          <button
            v-for="opt in countOptions"
            :key="opt.value"
            type="button"
            class="seg-btn"
            :class="{ on: Number(form.countedRounds) === opt.value }"
            @click="form.countedRounds = opt.value"
          >{{ opt.label }}</button>
        </div>
        <p class="mt-1.5 text-xs text-white/45">
          {{ countedLabel(Number(form.countedRounds)) }}. Bei Gleichstand entscheidet die beste Runde, dann die Anzahl 1er.
        </p>
      </div>

      <div>
        <span class="lbl">Status</span>
        <div class="seg-wrap">
          <button
            v-for="s in statuses"
            :key="s"
            type="button"
            class="seg-btn"
            :class="{ on: form.status === s }"
            @click="form.status = s"
          >{{ STATUS_LABELS[s] }}</button>
        </div>
      </div>

      <label class="block">
        <span class="lbl">Saison / Jahreswertung</span>
        <select v-model="form.seasonId" class="input">
          <option value="">Keine Saison</option>
          <option v-for="s in seasonOptions" :key="s.id" :value="s.id">
            {{ s.name }}{{ s.status === 'abgeschlossen' ? ' (abgeschlossen)' : '' }}
          </option>
        </select>
        <p class="mt-1.5 text-xs text-white/45">
          Abgeschlossene Turniere dieser Saison zählen für die Jahreswertung.
        </p>
      </label>

      <p v-if="error" class="text-sm text-brand font-bold">{{ error }}</p>
      <button type="submit" class="btn btn-sun w-full" :disabled="saving">
        {{ saving ? 'Wird gespeichert…' : id ? 'Änderungen speichern' : 'Turnier erstellen' }}
      </button>
    </form>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppIcon from '../components/AppIcon.vue'
import {
  STATUS,
  STATUS_LABELS,
  countedLabel,
  getTournament,
  saveTournament,
  toDate,
  toIsoDay,
  validateTournament,
} from '../lib/tournaments'
import { useAuthStore } from '../stores/auth'
import { useRole } from '../composables/useRole'
import { track } from '../lib/analytics'
import { SEASON_STATUS, listSeasons } from '../lib/season'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const { can, label: roleLabel } = useRole()

const id = route.params.id || null
const statuses = [STATUS.planned, STATUS.open, STATUS.closed]
const countOptions = [
  { value: 0, label: 'Alle' },
  { value: 1, label: '1' },
  { value: 2, label: '2' },
  { value: 3, label: '3' },
  { value: 5, label: '5' },
]

const today = new Date()
const in30 = new Date(today.getTime() + 30 * 86400000)
const form = reactive({
  name: '',
  description: '',
  startDate: toIsoDay(today),
  endDate: toIsoDay(in30),
  countedRounds: 2,
  status: STATUS.planned,
  seasonId: '',
})
const seasons = ref([])
// Closed seasons can't get new tournaments (firestore.rules), except the one it already belongs to.
const seasonOptions = computed(() =>
  seasons.value
    .filter((s) => s.status === SEASON_STATUS.active || s.id === form.seasonId)
    .sort((a, b) => (b.year || 0) - (a.year || 0) || a.name.localeCompare(b.name, 'de-CH')),
)
const loading = ref(true)
const saving = ref(false)
const error = ref('')

onMounted(async () => {
  try {
    await auth.ready()
    seasons.value = await listSeasons().catch(() => [])
    if (id) {
      const t = await getTournament(id)
      if (!t) {
        error.value = 'Turnier nicht gefunden.'
      } else {
        Object.assign(form, {
          name: t.name || '',
          description: t.description || '',
          startDate: toIsoDay(toDate(t.startAt)),
          endDate: toIsoDay(toDate(t.endAt)),
          countedRounds: Number(t.countedRounds) || 0,
          status: t.status || STATUS.planned,
          seasonId: t.seasonId || '',
        })
        if (!countOptions.some((o) => o.value === form.countedRounds)) {
          countOptions.push({ value: form.countedRounds, label: String(form.countedRounds) })
        }
      }
    }
  } finally {
    loading.value = false
  }
})

async function save() {
  error.value = validateTournament(form)
  if (error.value) return
  saving.value = true
  try {
    const newId = await saveTournament(id, form, auth.user.uid)
    track(id ? 'tournament_update' : 'tournament_create', { status: form.status })
    router.replace(`/turniere/${newId}`)
  } catch (e) {
    error.value = 'Speichern fehlgeschlagen: ' + (e?.message || 'unbekannter Fehler')
  } finally {
    saving.value = false
  }
}

function back() {
  router.push(id ? `/turniere/${id}` : '/turniere')
}
</script>

<style scoped>
@reference "../style.css";
.lbl {
  @apply block mb-1.5 text-[11px] font-bold uppercase tracking-wider text-white/50;
}
.seg-wrap {
  @apply flex gap-1 rounded-2xl bg-white/[0.07] ring-1 ring-white/10 p-1;
}
.seg-btn {
  @apply flex-1 rounded-xl px-2 py-2.5 text-sm font-bold text-white/55 transition;
}
.seg-btn.on {
  @apply bg-sun text-ink shadow-md shadow-sun/20;
}
input[type='date'] {
  color-scheme: dark;
}
</style>
