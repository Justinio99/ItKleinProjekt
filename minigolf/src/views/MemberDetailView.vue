<template>
  <div class="page">
    <header class="flex items-center gap-3">
      <router-link to="/admin/mitglieder" class="icon-btn" aria-label="Zurück zur Mitgliederliste"><AppIcon name="left" :size="22" /></router-link>
      <div class="min-w-0">
        <p class="kicker">Mitglied</p>
        <h1 class="text-3xl font-bold truncate">{{ member?.name || 'Mitglied' }}</h1>
      </div>
    </header>

    <div v-if="!isAdmin" class="glass mt-5 p-5 text-center text-white/60">Nur Admins können Mitglieder verwalten.</div>
    <p v-else-if="loading" class="mt-8 text-center text-white/50">Lade Mitglied…</p>
    <p v-else-if="error" class="mt-8 text-center text-brand font-bold">{{ error }}</p>
    <div v-else-if="!member" class="glass mt-5 p-5 text-center text-white/60">Mitglied nicht gefunden.</div>

    <template v-else>
      <!-- overview -->
      <section class="glass mt-4 p-4">
        <div class="flex items-center gap-3">
          <PlayerAvatar :id="hash(member.uid)" :name="member.name" size="lg" />
          <div class="min-w-0 flex-1">
            <p class="font-display text-lg font-bold truncate">{{ member.name }}<span v-if="isSelf" class="text-sun"> · Du</span></p>
            <p class="text-xs text-white/55 truncate" data-testid="member-email">{{ member.email || 'keine E-Mail gespeichert' }}</p>
            <p class="text-[11px] text-white/35 truncate">UID {{ member.uid }}</p>
          </div>
        </div>
        <div class="mt-3 flex flex-wrap gap-1.5">
          <span class="badge" :class="`badge-${rowRole(member)}`">{{ ROLE_LABELS[rowRole(member)] }}</span>
          <span v-if="member.clubStatus === 'confirmed'" class="badge badge-club">Klubmitglied</span>
          <span v-else-if="member.clubStatus === 'pending'" class="badge badge-pending">Klubmitglied (unbestätigt)</span>
          <span v-else-if="member.clubStatus === 'rejected'" class="badge badge-locked">Klub abgelehnt</span>
          <span v-if="member.clubOptIn || member.rounds != null" class="badge badge-club">In Rangliste</span>
          <span v-if="member.locked" class="badge badge-locked" data-testid="locked-badge">Gesperrt</span>
        </div>
        <p v-if="!member.email" class="mt-2 text-[11px] text-white/40">Die E-Mail wird beim nächsten Login des Mitglieds im Profil gespeichert.</p>
      </section>

      <section v-if="member.locked" class="glass mt-3 p-4 ring-brand/40" data-testid="lock-info">
        <p class="font-display font-bold text-[#ff8b86]">Konto gesperrt</p>
        <p class="mt-1 text-sm text-white/70">
          Seit {{ formatDate(member.lockedAt) }}<span v-if="member.lockReason"> · Grund: {{ member.lockReason }}</span>
        </p>
        <p class="mt-1 text-xs text-white/45">
          Keine neuen Runden, Turniereinträge oder Live-Spiele. Bestehende Daten bleiben erhalten.
          <span v-if="member.authDisabled" data-testid="auth-disabled">Die Anmeldung ist ebenfalls gesperrt.</span>
        </p>
      </section>

      <!-- profile -->
      <section class="glass mt-3 p-4">
        <h2 class="font-display font-bold">Profil bearbeiten</h2>
        <form class="mt-3 space-y-3" @submit.prevent="saveProfile">
          <label class="block text-xs font-bold text-white/55">Vorname
            <input v-model="form.firstname" class="input mt-1" maxlength="60" autocomplete="off" data-testid="edit-firstname" />
          </label>
          <label class="block text-xs font-bold text-white/55">Nachname
            <input v-model="form.lastname" class="input mt-1" maxlength="60" autocomplete="off" data-testid="edit-lastname" />
          </label>
          <label class="flex items-center gap-3 rounded-2xl bg-white/[0.07] ring-1 ring-white/10 px-4 py-3">
            <input v-model="form.isClubMember" type="checkbox" class="h-5 w-5 accent-[#ffd23f]" data-testid="edit-club" />
            <span class="text-sm font-semibold">Klubmitglied (MC Bern / Waldau)</span>
          </label>
          <p v-if="formError" class="text-sm font-bold text-brand">{{ formError }}</p>
          <button type="submit" class="btn btn-sun w-full" :disabled="!dirty || busy === 'profile'" data-testid="save-profile">
            {{ busy === 'profile' ? 'Speichere…' : 'Speichern' }}
          </button>
        </form>
      </section>

      <!-- club membership claim -->
      <section v-if="member.claim && !isSelf" class="glass mt-3 p-4" data-testid="claim-section">
        <h2 class="font-display font-bold">Klub-Mitgliedschaft</h2>
        <p class="mt-1 text-sm text-white/65" data-testid="claim-text">
          <template v-if="member.claim.status === 'pending'">Sagt von sich, Klubmitglied zu sein – noch von niemandem bestätigt.</template>
          <template v-else-if="member.claim.status === 'confirmed'">Bestätigt<template v-if="member.claim.confirmedByName"> von {{ member.claim.confirmedByName }}</template><template v-if="member.claim.confirmedAt"> am {{ formatDate(member.claim.confirmedAt) }}</template>.</template>
          <template v-else>Abgelehnt<template v-if="member.claim.rejectedByName"> von {{ member.claim.rejectedByName }}</template><template v-if="member.claim.rejectedAt"> am {{ formatDate(member.claim.rejectedAt) }}</template>.</template>
        </p>
        <div class="mt-3 flex gap-2">
          <button v-if="member.claim.status === 'pending'" type="button" class="btn btn-primary flex-1 !py-2.5 text-sm" :disabled="busy === 'claim'" data-testid="admin-claim-confirm" @click="decide('confirmed')">Bestätigen</button>
          <button v-if="member.claim.status !== 'rejected'" type="button" class="btn btn-ghost flex-1 !py-2.5 text-sm" :disabled="busy === 'claim'" data-testid="admin-claim-reject" @click="decide('rejected')">{{ member.claim.status === 'confirmed' ? 'Bestätigung widerrufen' : 'Ablehnen' }}</button>
        </div>
      </section>

      <!-- role -->
      <section class="glass mt-3 p-4">
        <h2 class="font-display font-bold">Rolle</h2>
        <div v-if="!isSelf" class="mt-3 seg-wrap" role="group" :aria-label="`Rolle für ${member.name}`">
          <button
            v-for="r in ROLE_OPTIONS"
            :key="r.value"
            type="button"
            class="seg-btn"
            :class="{ on: rowRole(member) === r.value }"
            :disabled="busy === 'role'"
            :data-testid="`role-${r.value}`"
            @click="changeRole(r.value)"
          >{{ r.label }}</button>
        </div>
        <p v-else class="mt-2 text-xs text-white/50">Deine eigene Rolle kannst du nicht ändern. So bleibt immer mindestens ein Admin übrig.</p>
      </section>

      <!-- stats -->
      <section class="glass mt-3 p-4" data-testid="member-stats">
        <h2 class="font-display font-bold">Statistik</h2>
        <div v-if="member.rounds != null" class="mt-3 grid grid-cols-3 gap-2 text-center">
          <div class="stat"><b>{{ member.rounds }}</b><span>Runden</span></div>
          <div class="stat"><b>{{ member.avg != null ? member.avg.toFixed(1) : '–' }}</b><span>Schnitt</span></div>
          <div class="stat"><b>{{ member.best ?? '–' }}</b><span>Beste</span></div>
          <div class="stat"><b>{{ member.aces ?? '–' }}</b><span>Asse</span></div>
          <div class="stat"><b>{{ formatDate(member.lastGameAt) }}</b><span>Aktualisiert</span></div>
          <div class="stat"><b>–</b><span>Handicap</span></div>
        </div>
        <p v-else class="mt-2 text-sm text-white/55">Keine Statistik einsehbar: Das Mitglied ist nicht in der Klub-Rangliste.</p>
        <p class="mt-2 text-[11px] text-white/40">
          Gelesen wird nur der Rangliste-Eintrag. Die einzelnen Spiele (und damit das Handicap) sind privat und für Admins nicht lesbar.
        </p>
      </section>

      <!-- ranking -->
      <section class="glass mt-3 p-4">
        <h2 class="font-display font-bold">Klub-Rangliste</h2>
        <p class="mt-1 text-xs text-white/55">Entfernt den Eintrag aus der Rangliste und schaltet die Teilnahme des Mitglieds aus. Das Mitglied kann sich später selbst wieder anmelden.</p>
        <button
          type="button"
          class="btn btn-ghost mt-3 w-full"
          :disabled="busy === 'ranking' || !(member.clubOptIn || member.rounds != null)"
          data-testid="remove-ranking"
          @click="removeRanking"
        >Aus Rangliste entfernen</button>
        <p v-if="!(member.clubOptIn || member.rounds != null)" class="mt-2 text-[11px] text-white/40">Nicht in der Rangliste.</p>
      </section>

      <!-- lock -->
      <section class="glass mt-3 p-4">
        <h2 class="font-display font-bold">Konto sperren</h2>
        <p class="mt-1 text-xs text-white/55">Gesperrte Mitglieder können sich nicht mehr anmelden und keine Runden, Turniereinträge oder Live-Spiele mehr anlegen. Ihre Daten bleiben erhalten.</p>
        <template v-if="member.locked">
          <button type="button" class="btn btn-sun mt-3 w-full" :disabled="busy === 'lock' || isSelf" data-testid="unlock" @click="unlock">Entsperren</button>
        </template>
        <template v-else>
          <button type="button" class="btn btn-primary mt-3 w-full" :disabled="busy === 'lock' || !canLock" data-testid="lock" @click="lock">Sperren</button>
          <p v-if="isSelf" class="mt-2 text-[11px] text-white/45">Du kannst dich nicht selbst sperren.</p>
          <p v-else-if="rowRole(member) === 'admin'" class="mt-2 text-[11px] text-white/45">Admins können nicht gesperrt werden. Ändere zuerst die Rolle.</p>
        </template>
      </section>

      <p v-if="msg" class="mt-3 text-center text-sm font-bold" :class="msgOk ? 'text-mint' : 'text-brand'" role="status" data-testid="msg">{{ msg }}</p>

      <!-- delete -->
      <section class="glass mt-3 p-4 ring-brand/30" data-testid="delete-section">
        <h2 class="font-display font-bold text-[#ff8b86]">Konto löschen</h2>
        <p class="mt-1 text-xs text-white/55">
          Löscht das Anmelde-Konto, das Profil, alle Runden, den Ranglisten-Eintrag, die Rolle und alle Turnier-Einträge dieses Mitglieds. Das lässt sich nicht rückgängig machen.
        </p>
        <button
          type="button"
          class="btn btn-primary mt-3 w-full"
          :disabled="!canDelete || busy === 'delete'"
          data-testid="delete-member"
          @click="deleteAccount"
        >{{ busy === 'delete' ? 'Lösche…' : 'Konto endgültig löschen' }}</button>
        <p v-if="busy === 'delete'" class="mt-3 text-center text-sm text-white/70" role="status" data-testid="delete-progress">
          Das Konto wird gelöscht. Bitte diese Seite nicht schliessen…
        </p>
        <p v-if="isSelf" class="mt-2 text-[11px] text-white/45">Dein eigenes Konto löschst du unter «Mein Konto».</p>
        <p v-else-if="rowRole(member) === 'admin'" class="mt-2 text-[11px] text-white/45">Admins können nicht gelöscht werden. Ändere zuerst die Rolle.</p>
        <p v-if="deleteHint" class="mt-3 rounded-2xl bg-white/[0.07] px-3 py-2 text-xs text-sun ring-1 ring-sun/30" data-testid="delete-hint">{{ deleteHint }}</p>
      </section>
    </template>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppIcon from '../components/AppIcon.vue'
import PlayerAvatar from '../components/PlayerAvatar.vue'
import { ROLE_LABELS, assignRole, removeRole } from '../lib/roles'
import { deletePhrase, formatDate, phraseMatches, rowRole, validateProfile } from '../lib/members'
import { decideClaim, claimName, membershipState } from '../lib/memberClaims'
import { useMembershipStore } from '../stores/membership'
import { deleteMember, loadMember, lockMember, removeFromRanking, saveMemberProfile, unlockMember } from '../lib/membersDb'
import { FunctionError } from '../lib/membersFunctions'
import { useAuthStore } from '../stores/auth'
import { useRole } from '../composables/useRole'
import { alertDialog, confirmDialog, promptDialog } from '../lib/dialog'

const ROLE_OPTIONS = [
  { value: 'mitglied', label: 'Mitglied' },
  { value: 'turnierleiter', label: 'Turnierleiter' },
  { value: 'admin', label: 'Admin' },
]

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const { isAdmin } = useRole()
const uid = computed(() => String(route.params.uid || ''))
const me = computed(() => auth.user?.uid || '')
const isSelf = computed(() => uid.value === me.value)

const member = ref(null)
const loading = ref(true)
const error = ref('')
const busy = ref('')
const msg = ref('')
const msgOk = ref(true)
const formError = ref('')
const deleteHint = ref('')
const form = reactive({ firstname: '', lastname: '', isClubMember: false })

const canDelete = computed(() => member.value && !isSelf.value && rowRole(member.value) !== 'admin')
const canLock = computed(() => member.value && !isSelf.value && rowRole(member.value) !== 'admin')
const dirty = computed(
  () =>
    member.value &&
    (form.firstname.trim() !== member.value.firstname ||
      form.lastname.trim() !== member.value.lastname ||
      form.isClubMember !== member.value.isClubMember),
)

function hash(id) {
  let h = 0
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 8
  return h + 1
}

function fillForm() {
  form.firstname = member.value?.firstname || ''
  form.lastname = member.value?.lastname || ''
  form.isClubMember = Boolean(member.value?.isClubMember)
}

function say(text, ok = true) {
  msg.value = text
  msgOk.value = ok
}

async function load() {
  loading.value = true
  error.value = ''
  try {
    member.value = await loadMember(uid.value)
    fillForm()
  } catch (e) {
    error.value = 'Mitglied konnte nicht geladen werden: ' + (e?.message || 'unbekannter Fehler')
  } finally {
    loading.value = false
  }
}

/** Runs a write; shows a German error instead of throwing. */
async function run(key, fn, okText) {
  busy.value = key
  msg.value = ''
  try {
    await fn()
    say(okText)
    return true
  } catch (e) {
    const denied = e?.code === 'permission-denied'
    say('Fehlgeschlagen: ' + (denied ? 'keine Berechtigung (sind die neuen Firestore-Regeln aktiv?)' : e?.message || 'unbekannter Fehler'), false)
    return false
  } finally {
    busy.value = ''
  }
}

async function decide(decision) {
  const m = member.value
  const own = useMembershipStore()
  const ok = await run('claim', () => decideClaim(m.uid, decision, { uid: me.value, name: claimName(own.profile) }), decision === 'confirmed' ? 'Mitgliedschaft bestätigt.' : 'Mitgliedschaft abgelehnt.')
  if (ok) await load()
}

async function saveProfile() {
  formError.value = validateProfile(form)
  if (formError.value || !dirty.value) return
  const m = member.value
  const ok = await run('profile', () => saveMemberProfile(m.uid, form), 'Profil gespeichert.')
  if (ok) {
    m.firstname = form.firstname.trim()
    m.lastname = form.lastname.trim()
    m.isClubMember = form.isClubMember
    if (!form.isClubMember) m.claim = null
    m.clubStatus = membershipState(m.isClubMember, m.claim)
    m.name = [m.firstname, m.lastname].filter(Boolean).join(' ')
  }
}

async function changeRole(role) {
  const m = member.value
  if (rowRole(m) === role || isSelf.value) return
  const ok = await confirmDialog({
    text: `${m.name}: Rolle von «${ROLE_LABELS[rowRole(m)]}» zu «${ROLE_LABELS[role]}» ändern?`,
    confirmText: 'Ändern',
    danger: rowRole(m) === 'admin', // taking away admin rights is destructive
  })
  if (!ok) return
  const done = await run(
    'role',
    () => (role === 'mitglied' ? removeRole(m.uid, me.value) : assignRole(m.uid, role, me.value)),
    `${m.name} ist jetzt ${ROLE_LABELS[role]}.`,
  )
  if (done) {
    m.role = role === 'mitglied' ? null : role
  }
}

async function removeRanking() {
  const m = member.value
  const ok = await confirmDialog({
    title: 'Aus Rangliste entfernen?',
    text: `${m.name} verschwindet aus der Klub-Rangliste und die Teilnahme wird ausgeschaltet.`,
    confirmText: 'Entfernen',
    danger: true,
  })
  if (!ok) return
  const done = await run('ranking', () => removeFromRanking(m.uid), 'Aus der Rangliste entfernt.')
  if (done) {
    m.clubOptIn = false
    m.rounds = m.avg = m.best = m.aces = m.lastGameAt = null
  }
}

async function lock() {
  const m = member.value
  if (!canLock.value) return
  const reason = await promptDialog({
    title: `${m.name} sperren`,
    text: 'Grund (optional). Das Mitglied sieht ihn nach dem Login.',
    placeholder: 'z. B. Regelverstoss im Turnier',
    confirmText: 'Weiter',
    inputAttributes: { maxlength: '200' },
  })
  if (reason === null) return
  const ok = await confirmDialog({
    title: 'Konto sperren?',
    text: `${m.name} kann danach keine Runden, Turniereinträge und Live-Spiele mehr anlegen.`,
    confirmText: 'Sperren',
    danger: true,
  })
  if (!ok) return
  let res = null
  const done = await run('lock', async () => { res = await lockMember(m.uid, reason, me.value) }, `${m.name} ist gesperrt.`)
  if (done) {
    if (res && !res.viaFunction) {
      say(`${m.name} ist in der App gesperrt. Die Anmeldung bleibt möglich, weil die Cloud Functions noch nicht aktiv sind.`)
    } else {
      say(`${m.name} ist gesperrt und kann sich nicht mehr anmelden.`)
    }
    m.authDisabled = Boolean(res?.authDisabled)
    m.locked = true
    m.lockReason = reason.trim().slice(0, 200)
    m.lockedAt = Date.now()
    m.lockedBy = me.value
    if (m.clubOptIn || m.rounds != null) {
      const rank = await confirmDialog({
        title: 'Auch aus der Rangliste entfernen?',
        text: 'Gesperrte Mitglieder bleiben sonst in der Klub-Rangliste sichtbar.',
        confirmText: 'Entfernen',
      })
      if (rank) await removeRankingSilently(m)
    }
  }
}

async function removeRankingSilently(m) {
  const done = await run('ranking', () => removeFromRanking(m.uid), `${m.name} ist gesperrt und aus der Rangliste entfernt.`)
  if (done) {
    m.clubOptIn = false
    m.rounds = m.avg = m.best = m.aces = m.lastGameAt = null
  }
}

async function unlock() {
  const m = member.value
  const ok = await confirmDialog({
    title: 'Konto entsperren?',
    text: `${m.name} kann danach wieder Runden speichern und an Turnieren teilnehmen.`,
    confirmText: 'Entsperren',
  })
  if (!ok) return
  const done = await run('lock', () => unlockMember(m.uid, me.value, { authDisabled: m.authDisabled }), `${m.name} ist wieder entsperrt.`)
  if (done) {
    m.authDisabled = false
    m.locked = false
    m.lockReason = ''
    m.lockedAt = null
  }
}

async function deleteAccount() {
  const m = member.value
  if (!canDelete.value) return
  deleteHint.value = ''
  msg.value = ''
  const ok = await confirmDialog({
    title: 'Konto endgültig löschen?',
    text: `${m.name}: Anmelde-Konto, Profil, alle Runden, Ranglisten- und Turnier-Einträge und die Rolle werden gelöscht. Das lässt sich nicht rückgängig machen.`,
    confirmText: 'Weiter',
    danger: true,
    icon: 'warning',
  })
  if (!ok) return
  const phrase = deletePhrase(m)
  const typed = await promptDialog({
    title: 'Zur Bestätigung eintippen',
    text: `Tippe «${phrase}» ein, um das Konto zu löschen.`,
    placeholder: phrase,
    confirmText: 'Endgültig löschen',
    danger: true,
    validate: (v) => (phraseMatches(v, phrase) ? '' : 'Der Name stimmt nicht überein.'),
  })
  if (typed === null) return
  busy.value = 'delete'
  try {
    const res = await deleteMember(m.uid)
    busy.value = ''
    const parts = []
    if (res?.games) parts.push(`${res.games} Runden`)
    if (res?.entries) parts.push(`${res.entries} Turnier-Einträge`)
    await alertDialog({
      title: 'Konto gelöscht',
      text: parts.length ? `${m.name} wurde gelöscht (${parts.join(', ')}).` : `${m.name} wurde gelöscht.`,
      icon: 'success',
    })
    router.replace('/admin/mitglieder')
  } catch (e) {
    busy.value = ''
    if (e instanceof FunctionError && e.kind === 'unavailable') {
      deleteHint.value = 'Hinweis: ' + e.message + ' Es wurde nichts gelöscht.'
    } else {
      say('Löschen fehlgeschlagen: ' + (e?.message || 'unbekannter Fehler') + (e?.kind === 'other' ? ' Du kannst es gefahrlos erneut versuchen.' : ''), false)
    }
  }
}

onMounted(() => {
  load().catch((e) => alertDialog({ text: e?.message || 'Fehler', icon: 'error' }))
})
</script>

<style scoped>
@reference "../style.css";
.seg-wrap { @apply flex gap-1 rounded-2xl bg-white/[0.07] ring-1 ring-white/10 p-1; }
.seg-btn { @apply flex-1 rounded-xl px-1.5 py-2 text-[13px] font-bold text-white/55 transition disabled:opacity-40; }
.seg-btn.on { @apply bg-sun text-ink shadow-md shadow-sun/20; }
.badge { @apply shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ring-1; }
.badge-mitglied { @apply bg-white/8 text-white/60 ring-white/15; }
.badge-turnierleiter { @apply bg-mint/15 text-mint ring-mint/35; }
.badge-admin { @apply bg-sun/15 text-sun ring-sun/40; }
.badge-pending { @apply bg-sun/15 text-sun ring-sun/40; }
.badge-club { @apply bg-white/8 text-white/75 ring-white/20; }
.badge-locked { @apply bg-brand/20 text-[#ff8b86] ring-brand/50; }
.stat { @apply rounded-2xl bg-white/[0.06] ring-1 ring-white/10 px-2 py-2.5; }
.stat b { @apply block font-display text-lg font-bold; }
.stat span { @apply block text-[10px] font-bold uppercase tracking-wider text-white/45; }
</style>
