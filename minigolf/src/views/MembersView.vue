<template>
  <div class="page">
    <header class="flex items-center gap-3">
      <router-link to="/konto" class="icon-btn" aria-label="Zurück zu Mein Konto"><AppIcon name="left" :size="22" /></router-link>
      <div>
        <p class="kicker">Admin</p>
        <h1 class="text-3xl font-bold">Mitglieder</h1>
      </div>
    </header>

    <div v-if="!isAdmin" class="glass mt-5 p-5 text-center text-white/60">Nur Admins können Mitglieder verwalten.</div>

    <template v-else>
      <input
        v-model="filters.q"
        class="input mt-4"
        type="search"
        placeholder="Name oder E-Mail suchen…"
        aria-label="Mitglied suchen"
        data-testid="member-search"
      />

      <div class="mt-3 grid grid-cols-3 gap-2" role="group" aria-label="Filter">
        <label class="sel">
          <span>Rolle</span>
          <select v-model="filters.role" data-testid="filter-role">
            <option value="all">Alle</option>
            <option value="admin">Admin</option>
            <option value="turnierleiter">Turnierleiter</option>
            <option value="mitglied">Mitglied</option>
          </select>
        </label>
        <label class="sel">
          <span>Klub</span>
          <select v-model="filters.club" data-testid="filter-club">
            <option value="all">Alle</option>
            <option value="yes">Klubmitglied (bestätigt)</option>
            <option value="pending">Unbestätigt / abgelehnt</option>
            <option value="no">Kein Klubmitglied</option>
          </select>
        </label>
        <label class="sel">
          <span>Konto</span>
          <select v-model="filters.locked" data-testid="filter-locked">
            <option value="all">Alle</option>
            <option value="yes">Gesperrt</option>
            <option value="no">Nicht gesperrt</option>
          </select>
        </label>
      </div>

      <div class="mt-3 flex items-center justify-between gap-3">
        <p class="text-sm text-white/55" data-testid="member-count">
          {{ filtered.length }} von {{ rows.length }}
          <button v-if="filterCount || filters.q" type="button" class="ml-2 underline text-white/70" @click="reset">Zurücksetzen</button>
        </p>
        <button type="button" class="btn btn-ghost !px-4 !py-2.5 text-sm" :disabled="!filtered.length" data-testid="csv-export" @click="exportCsv">
          <AppIcon name="download" :size="16" /> CSV
        </button>
      </div>

      <p v-if="!loading && !error && (!locksAvailable || !statsAvailable)" class="glass mt-3 p-3 text-xs text-sun" data-testid="rules-warning">
        Hinweis: Sperren{{ !statsAvailable ? ' und Ranglisten-Daten' : '' }} können noch nicht gelesen werden, die neuen Firestore-Regeln sind noch nicht aktiv.
      </p>

      <p v-if="loading" class="mt-8 text-center text-white/50">Lade Mitglieder…</p>
      <p v-else-if="error" class="mt-8 text-center text-brand font-bold">{{ error }}</p>

      <ul v-else class="mt-3 space-y-2" data-testid="member-list">
        <li v-for="m in filtered" :key="m.uid">
          <router-link :to="`/admin/mitglieder/${m.uid}`" class="glass !rounded-2xl p-3.5 flex items-center gap-3" :data-testid="`member-${m.uid}`">
            <PlayerAvatar :id="hash(m.uid)" :name="m.name" size="md" />
            <div class="min-w-0 flex-1">
              <p class="font-display font-bold truncate">
                {{ m.name }}<span v-if="m.uid === me" class="text-sun"> · Du</span>
              </p>
              <p class="text-[11px] text-white/45 truncate">{{ m.email || 'keine E-Mail gespeichert' }}</p>
              <div class="mt-1.5 flex flex-wrap items-center gap-1.5">
                <span class="badge" :class="`badge-${rowRole(m)}`">{{ ROLE_LABELS[rowRole(m)] }}</span>
                <span v-if="m.clubStatus === 'confirmed'" class="badge badge-club">Klub</span>
                <span v-else-if="m.clubStatus === 'pending'" class="badge badge-pending" data-testid="badge-pending">Klub (unbestätigt)</span>
                <span v-else-if="m.clubStatus === 'rejected'" class="badge badge-locked">Klub abgelehnt</span>
                <span v-if="m.locked" class="badge badge-locked">Gesperrt</span>
                <span v-if="m.lastGameAt" class="text-[11px] text-white/40">Letzte Runde {{ formatDate(m.lastGameAt) }}</span>
              </div>
            </div>
            <AppIcon name="right" :size="18" class="text-white/30" />
          </router-link>
        </li>
        <li v-if="!filtered.length" class="py-6 text-center text-sm text-white/50">Keine Mitglieder gefunden.</li>
      </ul>

      <p v-if="!loading && !error" class="mt-4 text-center text-[11px] text-white/35">
        «Letzte Runde» und «Runden» sind nur bei Mitgliedern in der Klub-Rangliste bekannt. Die einzelnen Spiele sind privat.
      </p>
      <router-link to="/admin/rollen" class="mt-3 block text-center text-sm text-white/55 underline">Nur Rollen bearbeiten</router-link>
    </template>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import AppIcon from '../components/AppIcon.vue'
import PlayerAvatar from '../components/PlayerAvatar.vue'
import { ROLE_LABELS } from '../lib/roles'
import {
  EMPTY_FILTERS,
  activeFilterCount,
  csvFileName,
  filterMembers,
  formatDate,
  membersToCsv,
  rowRole,
  sortMembers,
} from '../lib/members'
import { loadMembers } from '../lib/membersDb'
import { useAuthStore } from '../stores/auth'
import { useRole } from '../composables/useRole'
import { alertDialog } from '../lib/dialog'

const auth = useAuthStore()
const { isAdmin } = useRole()
const me = computed(() => auth.user?.uid || '')

const rows = ref([])
const loading = ref(true)
const error = ref('')
const locksAvailable = ref(true)
const statsAvailable = ref(true)
const filters = reactive({ ...EMPTY_FILTERS })

const filtered = computed(() => sortMembers(filterMembers(rows.value, filters)))
const filterCount = computed(() => activeFilterCount(filters))

function reset() {
  Object.assign(filters, EMPTY_FILTERS)
}

function hash(uid) {
  let h = 0
  for (const c of uid) h = (h * 31 + c.charCodeAt(0)) % 8
  return h + 1
}

async function load() {
  loading.value = true
  error.value = ''
  try {
    const res = await loadMembers()
    rows.value = res.rows
    locksAvailable.value = res.locksAvailable
    statsAvailable.value = res.statsAvailable
  } catch (e) {
    error.value = 'Mitglieder konnten nicht geladen werden: ' + (e?.message || 'unbekannter Fehler')
  } finally {
    loading.value = false
  }
}

/** Exports exactly what is listed (search + filters applied). */
async function exportCsv() {
  try {
    const blob = new Blob([membersToCsv(filtered.value)], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = csvFileName()
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
  } catch (e) {
    await alertDialog({ title: 'Export fehlgeschlagen', text: e?.message || 'Unbekannter Fehler', icon: 'error' })
  }
}

onMounted(load)
</script>

<style scoped>
@reference "../style.css";
.sel {
  @apply flex flex-col gap-1 rounded-2xl bg-white/[0.07] ring-1 ring-white/10 px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-white/45;
}
.sel select {
  @apply w-full bg-transparent text-[13px] font-semibold normal-case tracking-normal text-white outline-none;
  color-scheme: dark;
}
.sel select option { @apply bg-night text-white; }
.badge {
  @apply shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ring-1;
}
.badge-mitglied { @apply bg-white/8 text-white/60 ring-white/15; }
.badge-turnierleiter { @apply bg-mint/15 text-mint ring-mint/35; }
.badge-admin { @apply bg-sun/15 text-sun ring-sun/40; }
.badge-pending { @apply bg-sun/15 text-sun ring-sun/40; }
.badge-club { @apply bg-white/8 text-white/75 ring-white/20; }
.badge-locked { @apply bg-brand/20 text-[#ff8b86] ring-brand/50; }
</style>
