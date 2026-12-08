<template>
  <div class="page">
    <header class="flex items-center gap-3">
      <button type="button" class="icon-btn" aria-label="Zurück" @click="back">
        <AppIcon name="left" :size="22" />
      </button>
      <div>
        <p class="kicker">{{ roleLabel }}</p>
        <h1 class="text-3xl font-bold">{{ id ? 'Saison bearbeiten' : 'Neue Saison' }}</h1>
      </div>
    </header>

    <OfflineNote v-if="!online" class="mt-4">Offline – Saisons bearbeiten oder erstellen geht nur mit Internetverbindung.</OfflineNote>
    <p v-if="loading" class="mt-10 text-center text-white/50">Lade…</p>
    <div v-else-if="!can('tournament.manage')" class="glass mt-5 p-5 text-center text-white/60">
      Nur Turnierleiter und Admins können Saisons erstellen und bearbeiten.
    </div>
    <p v-else-if="notFound" class="mt-10 text-center text-white/55">Diese Saison gibt es nicht (mehr).</p>

    <form v-else class="glass mt-5 p-4 space-y-4" @submit.prevent="save">
      <label class="block">
        <span class="lbl">Name</span>
        <input v-model="form.name" class="input" maxlength="60" placeholder="z. B. Saison 2026" required />
      </label>
      <label class="block">
        <span class="lbl">Jahr</span>
        <input v-model.number="form.year" type="number" inputmode="numeric" min="2000" max="2100" class="input" required />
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

      <label class="block">
        <span class="lbl">Punkte pro Platz</span>
        <input v-model="form.placement" class="input" inputmode="text" placeholder="25, 20, 16, 13, …" />
        <p class="mt-1.5 text-xs text-white/45">
          Platz 1, 2, 3, … durch Komma getrennt. Alle weiteren Plätze erhalten 0 Platzpunkte.
          Bei geteiltem Platz werden die Punkte geteilt.
        </p>
      </label>
      <label class="block">
        <span class="lbl">Teilnahmepunkte pro Turnier</span>
        <input v-model.number="form.participation" type="number" inputmode="numeric" min="0" class="input" />
      </label>

      <div>
        <span class="lbl">Zählende Turniere</span>
        <div class="seg-wrap">
          <button
            v-for="opt in bestOptions"
            :key="opt.value"
            type="button"
            class="seg-btn"
            :class="{ on: Number(form.bestOf) === opt.value }"
            @click="form.bestOf = opt.value"
          >{{ opt.label }}</button>
        </div>
        <p class="mt-1.5 text-xs text-white/45">
          {{ Number(form.bestOf) > 0 ? `Nur die besten ${form.bestOf} Turnier-Resultate pro Person zählen.` : 'Alle Turnier-Resultate zählen.' }}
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
          >{{ SEASON_STATUS_LABELS[s] }}</button>
        </div>
      </div>

      <p v-if="error" class="text-sm text-brand font-bold">{{ error }}</p>
      <button type="submit" class="btn btn-sun w-full" :disabled="saving || !online">
        {{ saving ? 'Wird gespeichert…' : id ? 'Änderungen speichern' : 'Saison erstellen' }}
      </button>
    </form>
  </div>
</template>

<script setup>
import OfflineNote from '../components/OfflineNote.vue'
import { online } from '../lib/pwa'
import { onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppIcon from '../components/AppIcon.vue'
import {
  SEASON_STATUS,
  SEASON_STATUS_LABELS,
  defaultSeasonForm,
  getSeason,
  saveSeason,
  schemeOf,
  validateSeason,
} from '../lib/season'
import { toDate, toIsoDay } from '../lib/tournaments'
import { useAuthStore } from '../stores/auth'
import { useRole } from '../composables/useRole'
import { track } from '../lib/analytics'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const { can, label: roleLabel } = useRole()

const id = route.params.id || null
const statuses = [SEASON_STATUS.active, SEASON_STATUS.closed]
const bestOptions = [
  { value: 0, label: 'Alle' },
  { value: 2, label: 'Beste 2' },
  { value: 3, label: 'Beste 3' },
  { value: 4, label: 'Beste 4' },
  { value: 5, label: 'Beste 5' },
]

const form = reactive(defaultSeasonForm())
const loading = ref(true)
const saving = ref(false)
const notFound = ref(false)
const error = ref('')

onMounted(async () => {
  try {
    await auth.ready()
    if (id) {
      const s = await getSeason(id)
      if (!s) {
        notFound.value = true
      } else {
        const scheme = schemeOf(s)
        Object.assign(form, {
          name: s.name || '',
          year: Number(s.year) || new Date().getFullYear(),
          startDate: toIsoDay(toDate(s.startAt)),
          endDate: toIsoDay(toDate(s.endAt)),
          status: s.status || SEASON_STATUS.active,
          placement: scheme.placement.join(', '),
          participation: scheme.participation,
          bestOf: scheme.bestOf,
        })
        if (!bestOptions.some((o) => o.value === form.bestOf)) {
          bestOptions.push({ value: form.bestOf, label: `Beste ${form.bestOf}` })
        }
      }
    }
  } catch (e) {
    error.value = 'Laden fehlgeschlagen: ' + (e?.message || 'unbekannter Fehler')
  } finally {
    loading.value = false
  }
})

async function save() {
  error.value = validateSeason(form)
  if (error.value) return
  saving.value = true
  try {
    const sid = await saveSeason(id, form, auth.user.uid)
    track(id ? 'season_update' : 'season_create', { status: form.status })
    router.replace({ path: '/turniere', query: { tab: 'jahreswertung', saison: sid } })
  } catch (e) {
    error.value = 'Speichern fehlgeschlagen: ' + (e?.message || 'unbekannter Fehler')
  } finally {
    saving.value = false
  }
}

function back() {
  router.push({ path: '/turniere', query: { tab: 'jahreswertung' } })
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
