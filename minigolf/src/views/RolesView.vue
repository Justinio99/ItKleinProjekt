<template>
  <div class="page">
    <header class="flex items-center gap-3">
      <router-link to="/konto" class="icon-btn" aria-label="Zurück zu Mein Konto"><AppIcon name="left" :size="22" /></router-link>
      <div>
        <p class="kicker">Admin</p>
        <h1 class="text-3xl font-bold">Rollen verwalten</h1>
      </div>
    </header>

    <div v-if="!isAdmin" class="glass mt-5 p-5 text-center text-white/60">Nur Admins können Rollen verwalten.</div>

    <template v-else>
      <section class="glass mt-4 p-4 text-sm text-white/65">
        <p><b class="text-white">Admin</b>: alles, inkl. Rollen. <b class="text-white">Turnierleiter</b>: Turniere erstellen, bearbeiten, abschliessen, Einträge prüfen und entfernen. Alle anderen sind <b class="text-white">Mitglieder</b>: mitspielen und Runden einreichen.</p>
      </section>

      <input v-model="q" class="input mt-4" type="search" placeholder="Mitglied suchen…" aria-label="Mitglied suchen" />

      <p v-if="loading" class="mt-8 text-center text-white/50">Lade Mitglieder…</p>
      <p v-else-if="error" class="mt-8 text-center text-brand font-bold">{{ error }}</p>

      <ul v-else class="mt-4 space-y-2">
        <li v-for="m in filtered" :key="m.uid" class="glass !rounded-2xl p-3.5">
          <div class="flex items-center gap-3">
            <PlayerAvatar :id="hash(m.uid)" :name="m.name" size="md" />
            <div class="min-w-0 flex-1">
              <p class="font-display font-bold truncate">
                {{ m.name }}<span v-if="m.uid === me" class="text-sun"> · Du</span>
              </p>
              <p class="text-[11px] text-white/40 truncate">UID {{ m.uid.slice(0, 8) }}…</p>
            </div>
            <span class="badge" :class="`badge-${m.role || 'mitglied'}`">{{ ROLE_LABELS[m.role || 'mitglied'] }}</span>
          </div>

          <div v-if="m.uid !== me" class="mt-3 seg-wrap" role="group" :aria-label="`Rolle für ${m.name}`">
            <button
              v-for="r in options"
              :key="r.value"
              type="button"
              class="seg-btn"
              :class="{ on: (m.role || 'mitglied') === r.value }"
              :disabled="busy === m.uid"
              @click="change(m, r.value)"
            >{{ r.label }}</button>
          </div>
          <p v-else class="mt-2 text-xs text-white/45">
            Deine eigene Rolle kannst du nicht ändern. So bleibt immer mindestens ein Admin übrig.
          </p>
        </li>
        <li v-if="!filtered.length" class="py-6 text-center text-sm text-white/50">Keine Mitglieder gefunden.</li>
      </ul>
      <p v-if="msg" class="mt-3 text-center text-sm font-bold" :class="msgOk ? 'text-mint' : 'text-brand'">{{ msg }}</p>
    </template>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import AppIcon from '../components/AppIcon.vue'
import PlayerAvatar from '../components/PlayerAvatar.vue'
import { ROLE_LABELS, assignRole, listMembersWithRoles, removeRole } from '../lib/roles'
import { useAuthStore } from '../stores/auth'
import { useRole } from '../composables/useRole'
import { track } from '../lib/analytics'
import { confirmDialog } from '../lib/dialog'

const auth = useAuthStore()
const { isAdmin } = useRole()
const me = computed(() => auth.user?.uid || '')

const members = ref([])
const loading = ref(true)
const error = ref('')
const q = ref('')
const busy = ref('')
const msg = ref('')
const msgOk = ref(true)

const options = [
  { value: 'mitglied', label: 'Mitglied' },
  { value: 'turnierleiter', label: 'Turnierleiter' },
  { value: 'admin', label: 'Admin' },
]

const ORDER = { admin: 0, turnierleiter: 1 }
const filtered = computed(() => {
  const s = q.value.trim().toLowerCase()
  return members.value
    .filter((m) => !s || m.name.toLowerCase().includes(s) || m.uid.toLowerCase().startsWith(s))
    .sort((a, b) => (ORDER[a.role] ?? 2) - (ORDER[b.role] ?? 2) || a.name.localeCompare(b.name, 'de-CH'))
})

function hash(uid) {
  let h = 0
  for (const c of uid) h = (h * 31 + c.charCodeAt(0)) % 8
  return h + 1
}

async function load() {
  loading.value = true
  error.value = ''
  try {
    members.value = await listMembersWithRoles()
  } catch (e) {
    error.value = 'Mitglieder konnten nicht geladen werden: ' + (e?.message || 'unbekannter Fehler')
  } finally {
    loading.value = false
  }
}

async function change(m, role) {
  if ((m.role || 'mitglied') === role) return
  const from = ROLE_LABELS[m.role || 'mitglied']
  const ok = await confirmDialog({
    text: `${m.name}: Rolle von «${from}» zu «${ROLE_LABELS[role]}» ändern?`,
    confirmText: 'Ändern',
  })
  if (!ok) return
  busy.value = m.uid
  msg.value = ''
  try {
    if (role === 'mitglied') await removeRole(m.uid, me.value)
    else await assignRole(m.uid, role, me.value)
    m.role = role === 'mitglied' ? null : role
    msgOk.value = true
    msg.value = `${m.name} ist jetzt ${ROLE_LABELS[role]}.`
    track('role_change', { role })
  } catch (e) {
    msgOk.value = false
    msg.value = 'Fehlgeschlagen: ' + (e?.message || 'unbekannter Fehler')
  } finally {
    busy.value = ''
  }
}

onMounted(load)
</script>

<style scoped>
@reference "../style.css";
.seg-wrap {
  @apply flex gap-1 rounded-2xl bg-white/[0.07] ring-1 ring-white/10 p-1;
}
.seg-btn {
  @apply flex-1 rounded-xl px-1.5 py-2 text-[13px] font-bold text-white/55 transition disabled:opacity-40;
}
.seg-btn.on {
  @apply bg-sun text-ink shadow-md shadow-sun/20;
}
.badge {
  @apply shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ring-1;
}
.badge-mitglied { @apply bg-white/8 text-white/60 ring-white/15; }
.badge-turnierleiter { @apply bg-mint/15 text-mint ring-mint/35; }
.badge-admin { @apply bg-sun/15 text-sun ring-sun/40; }
</style>
