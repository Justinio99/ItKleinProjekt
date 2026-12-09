<template>
  <div class="page">
    <header>
      <p class="kicker">Club Member</p>
      <h1 class="text-4xl font-bold">Mein Konto</h1>
    </header>

    <!-- Overview -->
    <section class="glass mt-5 p-4">
      <div class="flex items-center gap-4">
        <PlayerAvatar :id="1" :name="fullName || auth.user?.email || '?'" size="lg" />
        <div class="min-w-0 flex-1">
          <p class="font-display text-xl font-bold truncate">{{ fullName || 'Ohne Namen' }}</p>
          <p class="text-sm text-white/60 truncate">{{ auth.user?.email }}</p>
        </div>
        <button type="button" class="icon-btn" aria-label="Aktualisieren" :disabled="refreshing" @click="refresh">
          <AppIcon name="replay" :size="18" />
        </button>
      </div>
      <dl class="mt-4 grid grid-cols-2 gap-2 text-sm">
        <div class="info">
          <dt>E-Mail-Status</dt>
          <dd :class="auth.user?.emailVerified ? 'text-mint' : 'text-sun'">
            {{ auth.user?.emailVerified ? 'Bestätigt' : 'Nicht bestätigt' }}
          </dd>
        </div>
        <div class="info">
          <dt>Konto erstellt</dt>
          <dd>{{ createdLabel }}</dd>
        </div>
        <div class="info col-span-2">
          <dt>Rolle</dt>
          <dd>
            <span class="role-badge" :class="`role-${role}`">{{ roleLabel }}</span>
            <span class="ml-2 text-xs font-medium text-white/45">{{ roleHint }}</span>
          </dd>
        </div>
        <div v-if="profile && typeof profile.isClubMember === 'boolean'" class="info col-span-2">
          <dt>Club-Mitglied</dt>
          <dd>{{ profile.isClubMember ? 'Ja' : 'Nein' }}</dd>
        </div>
      </dl>
      <button
        v-if="auth.user && !auth.user.emailVerified"
        type="button"
        class="btn btn-ghost w-full mt-3"
        :disabled="verifyBusy"
        @click="sendVerification"
      >{{ verifySent ? 'Bestätigungs-E-Mail gesendet ✓' : 'Bestätigungs-E-Mail senden' }}</button>
      <p v-if="verifyError" class="msg err mt-2">{{ verifyError }}</p>
    </section>

    <InstallCard variant="account" />

    <!-- Admin tools (role: admin only) -->
    <router-link v-if="isAdmin" to="/admin/mitglieder" class="glass mt-4 p-4 flex items-center gap-3">
      <span class="grid h-11 w-11 place-items-center rounded-2xl bg-sun/15 text-sun ring-1 ring-sun/25"><AppIcon name="user" :size="20" /></span>
      <span class="flex-1"><span class="block font-display font-bold">Mitglieder verwalten</span><span class="block text-xs text-white/55">Suchen, bearbeiten, sperren, CSV-Export</span></span>
      <AppIcon name="right" :size="20" class="text-white/35" />
    </router-link>
    <router-link v-if="isAdmin" to="/admin/rollen" class="glass mt-4 p-4 flex items-center gap-3">
      <span class="grid h-11 w-11 place-items-center rounded-2xl bg-sun/15 text-sun ring-1 ring-sun/25"><AppIcon name="user" :size="20" /></span>
      <span class="flex-1"><span class="block font-display font-bold">Rollen verwalten</span><span class="block text-xs text-white/55">Admins und Turnierleiter festlegen</span></span>
      <AppIcon name="right" :size="20" class="text-white/35" />
    </router-link>
    <router-link v-if="isAdmin" to="/admin/statistik" class="glass mt-4 p-4 flex items-center gap-3">
      <span class="grid h-11 w-11 place-items-center rounded-2xl bg-sun/15 text-sun ring-1 ring-sun/25"><AppIcon name="chart" :size="20" /></span>
      <span class="flex-1"><span class="block font-display font-bold">Nutzungsstatistik</span><span class="block text-xs text-white/55">Sessions, Features, Dauer – anonym</span></span>
      <AppIcon name="right" :size="20" class="text-white/35" />
    </router-link>
    <router-link v-if="can('tournament.manage')" to="/turniere/neu" class="glass mt-4 p-4 flex items-center gap-3">
      <span class="grid h-11 w-11 place-items-center rounded-2xl bg-mint/15 text-mint ring-1 ring-mint/25"><AppIcon name="trophy" :size="20" /></span>
      <span class="flex-1"><span class="block font-display font-bold">Neues Turnier</span><span class="block text-xs text-white/55">Turnier erstellen</span></span>
      <AppIcon name="right" :size="20" class="text-white/35" />
    </router-link>

    <!-- Handicap -->
    <HandicapMiniCard class="mt-4" />

    <!-- Klub-Rangliste (opt-in) -->
    <div class="mt-4">
      <ClubOptInCard />
      <router-link :to="{ path: '/statistik', query: { tab: 'club' } }" class="mt-2 block text-center text-sm font-bold text-sun underline">
        Zur Klub-Rangliste
      </router-link>
    </div>

    <!-- Name -->
    <section class="glass mt-4 p-4">
      <h2 class="sec-title">Name ändern</h2>
      <form class="mt-3 space-y-3" @submit.prevent="saveName">
        <div class="grid grid-cols-2 gap-3">
          <label class="block">
            <span class="label">Vorname</span>
            <input v-model.trim="firstname" type="text" class="input" autocomplete="given-name" />
          </label>
          <label class="block">
            <span class="label">Nachname</span>
            <input v-model.trim="lastname" type="text" class="input" autocomplete="family-name" />
          </label>
        </div>
        <p v-if="nameMsg" class="msg" :class="nameMsg.ok ? 'ok' : 'err'">{{ nameMsg.text }}</p>
        <button type="submit" class="btn btn-sun w-full" :disabled="nameBusy">
          {{ nameBusy ? 'Speichern…' : 'Name speichern' }}
        </button>
      </form>
    </section>

    <!-- Email -->
    <section class="glass mt-4 p-4">
      <h2 class="sec-title">E-Mail-Adresse ändern</h2>
      <p class="mt-1 text-sm text-white/55">
        Wir senden einen Bestätigungslink an die neue Adresse. Die Änderung gilt erst, wenn du ihn öffnest.
      </p>
      <form class="mt-3 space-y-3" @submit.prevent="saveEmail">
        <label class="block">
          <span class="label">Neue E-Mail</span>
          <input v-model.trim="newEmail" type="email" class="input" autocomplete="email" inputmode="email" />
        </label>
        <label class="block">
          <span class="label">Aktuelles Passwort</span>
          <input v-model="emailPassword" type="password" class="input" autocomplete="current-password" />
        </label>
        <p v-if="emailMsg" class="msg" :class="emailMsg.ok ? 'ok' : 'err'">{{ emailMsg.text }}</p>
        <button type="submit" class="btn btn-sun w-full" :disabled="emailBusy">
          {{ emailBusy ? 'Wird gesendet…' : 'Bestätigungslink senden' }}
        </button>
      </form>
    </section>

    <!-- Password -->
    <section class="glass mt-4 p-4">
      <h2 class="sec-title">Passwort ändern</h2>
      <form class="mt-3 space-y-3" @submit.prevent="savePassword">
        <label class="block">
          <span class="label">Aktuelles Passwort</span>
          <input v-model="pwCurrent" type="password" class="input" autocomplete="current-password" />
        </label>
        <label class="block">
          <span class="label">Neues Passwort</span>
          <input v-model="pwNew" type="password" class="input" autocomplete="new-password" />
        </label>
        <div class="strength" aria-hidden="true">
          <i v-for="i in 4" :key="i" :class="{ on: strength.score >= i }" :style="{ '--s': strength.color }"></i>
        </div>
        <p class="text-xs text-white/50">
          {{ strength.label }} · Mindestens 6 Zeichen, besser 8+ mit Gross-/Kleinbuchstaben, Zahlen und Sonderzeichen.
        </p>
        <label class="block">
          <span class="label">Neues Passwort wiederholen</span>
          <input v-model="pwRepeat" type="password" class="input" autocomplete="new-password" />
        </label>
        <p v-if="pwMsg" class="msg" :class="pwMsg.ok ? 'ok' : 'err'">{{ pwMsg.text }}</p>
        <button type="submit" class="btn btn-sun w-full" :disabled="pwBusy">
          {{ pwBusy ? 'Speichern…' : 'Passwort ändern' }}
        </button>
      </form>
    </section>

    <button type="button" class="btn btn-ghost w-full mt-4" @click="logout">
      <AppIcon name="logout" :size="18" /> Logout
    </button>

    <button type="button" class="btn btn-ghost w-full mt-3" data-testid="replay-onboarding" @click="onboarding.openManual()">
      <AppIcon name="sparkle" :size="18" /> Einführung erneut ansehen
    </button>

    <!-- Danger zone -->
    <section class="glass mt-4 p-4 ring-brand/40">
      <h2 class="sec-title !text-[#ff8b84]">Konto löschen</h2>
      <p class="mt-1 text-sm text-white/55">
        Löscht dein Konto und alle gespeicherten Resultate unwiderruflich.
      </p>
      <button type="button" class="btn btn-danger w-full mt-3" @click="openDelete">Konto löschen…</button>
    </section>

    <!-- Delete dialog -->
    <div v-if="deleteOpen" class="modal" @click.self="deleteOpen = false">
      <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="del-title">
        <h2 id="del-title" class="font-display text-xl font-bold text-[#ff8b84]">Konto wirklich löschen?</h2>
        <p class="mt-2 text-sm text-white/70">
          Dein Konto, dein Profil und alle gespeicherten Spiele werden <b>unwiderruflich gelöscht</b>.
        </p>
        <p v-if="lastAdmin" class="mt-3 rounded-2xl bg-white/[0.07] px-4 py-3 text-sm text-sun ring-1 ring-sun/30" role="alert" data-testid="last-admin-hint">{{ LAST_ADMIN_MESSAGE }}</p>
        <label class="block mt-4">
          <span class="label">Zur Bestätigung <b class="text-white">LÖSCHEN</b> eingeben</span>
          <input v-model="deleteConfirm" type="text" class="input" autocomplete="off" autocapitalize="characters" />
        </label>
        <label class="block mt-3">
          <span class="label">Dein Passwort</span>
          <input v-model="deletePassword" type="password" class="input" autocomplete="current-password" />
        </label>
        <p v-if="deleteMsg" class="msg err mt-2">{{ deleteMsg }}</p>
        <div class="mt-4 flex flex-col-reverse gap-2">
          <button type="button" class="btn btn-ghost w-full" :disabled="deleteBusy" @click="deleteOpen = false">Abbrechen</button>
          <button
            type="button"
            class="btn btn-danger w-full whitespace-nowrap"
            :disabled="!canDelete || deleteBusy || lastAdmin"
            @click="confirmDelete"
          >{{ deleteBusy ? 'Wird gelöscht…' : 'Endgültig löschen' }}</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import AppIcon from '../components/AppIcon.vue'
import PlayerAvatar from '../components/PlayerAvatar.vue'
import InstallCard from '../components/InstallCard.vue'
import HandicapMiniCard from '../components/HandicapMiniCard.vue'
import ClubOptInCard from '../components/stats/ClubOptInCard.vue'
import { useAuthStore } from '../stores/auth'
import { useAccountStore } from '../stores/account'
import { useBadgesStore } from '../stores/badges'
import { useRole } from '../composables/useRole'
import { LAST_ADMIN_MESSAGE, checkLastAdmin } from '../lib/lastAdmin'
import { useOnboardingStore } from '../stores/onboarding'

const router = useRouter()
const auth = useAuthStore()
const onboarding = useOnboardingStore()
const badgeStore = useBadgesStore()
const account = useAccountStore()
const { role, label: roleLabel, isAdmin, can } = useRole()
const roleHint = computed(
  () =>
    ({
      admin: 'Alles, inkl. Rollen verwalten',
      turnierleiter: 'Turniere verwalten',
      mitglied: 'Spielen, speichern, an Turnieren teilnehmen',
      gast: '',
    })[role.value],
)

const profile = ref(null)
const refreshing = ref(false)

const firstname = ref('')
const lastname = ref('')
const nameBusy = ref(false)
const nameMsg = ref(null)

const newEmail = ref('')
const emailPassword = ref('')
const emailBusy = ref(false)
const emailMsg = ref(null)

const pwCurrent = ref('')
const pwNew = ref('')
const pwRepeat = ref('')
const pwBusy = ref(false)
const pwMsg = ref(null)

const verifyBusy = ref(false)
const verifySent = ref(false)
const verifyError = ref('')

const deleteOpen = ref(false)
const deleteConfirm = ref('')
const deletePassword = ref('')
const deleteBusy = ref(false)
const deleteMsg = ref('')
// true when the signed-in user is the only admin: self-deletion is refused (see lib/lastAdmin.js)
const lastAdmin = ref(false)

const fullName = computed(() => {
  const p = profile.value || {}
  const n = [p.firstname, p.lastname].filter(Boolean).join(' ').trim()
  return n || auth.user?.displayName || ''
})

const createdLabel = computed(() => {
  const c = auth.user?.createdAt
  if (!c) return '–'
  const d = new Date(c)
  return Number.isNaN(d.getTime())
    ? '–'
    : new Intl.DateTimeFormat('de-CH', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(d)
})

const strength = computed(() => {
  const v = pwNew.value
  let score = 0
  if (v.length >= 6) score++
  if (v.length >= 8) score++
  if (/[a-z]/.test(v) && /[A-Z]/.test(v)) score++
  if (/\d/.test(v) && /[^A-Za-z0-9]/.test(v)) score++
  else if (/\d/.test(v) || /[^A-Za-z0-9]/.test(v)) score += 0.5
  score = Math.min(4, Math.floor(score))
  if (v && v.length < 6) score = 1
  const labels = ['Noch kein Passwort', 'Schwach', 'Mittel', 'Gut', 'Stark']
  const colors = ['#ff8b84', '#ff8b84', '#ffd23f', '#9be28a', '#3ddc97']
  return { score: v ? score : 0, label: labels[v ? score : 0], color: colors[score] }
})

const canDelete = computed(
  () => deleteConfirm.value.trim().toUpperCase() === 'LÖSCHEN' && deletePassword.value.length > 0,
)

const ERRORS = {
  'auth/wrong-password': 'Das Passwort ist falsch.',
  'auth/invalid-credential': 'Das Passwort ist falsch.',
  'auth/missing-password': 'Bitte gib dein Passwort ein.',
  'auth/requires-recent-login': 'Aus Sicherheitsgründen bitte zuerst mit deinem Passwort bestätigen.',
  'auth/invalid-email': 'Bitte gib eine gültige E-Mail-Adresse ein.',
  'auth/email-already-in-use': 'Diese E-Mail-Adresse wird bereits verwendet.',
  'auth/weak-password': 'Das Passwort muss mindestens 6 Zeichen lang sein.',
  'auth/too-many-requests': 'Zu viele Versuche. Bitte versuche es später erneut.',
  'auth/network-request-failed': 'Keine Verbindung. Bitte Internetverbindung prüfen.',
  'auth/operation-not-allowed': 'Diese Änderung ist derzeit nicht möglich.',
}
function errText(err) {
  return ERRORS[err?.code] || 'Etwas ist schiefgelaufen. Bitte versuche es später erneut.'
}

async function loadProfile() {
  const uid = auth.user?.uid
  if (!uid) return
  try {
    profile.value = await account.loadProfile(uid)
    firstname.value = profile.value?.firstname || ''
    lastname.value = profile.value?.lastname || ''
    if (!firstname.value && !lastname.value && auth.user?.displayName) {
      const [f, ...rest] = auth.user.displayName.split(' ')
      firstname.value = f || ''
      lastname.value = rest.join(' ')
    }
  } catch {
    profile.value = null
  }
}

async function refresh() {
  refreshing.value = true
  try {
    const u = await account.reloadUser()
    auth.setUserSnapshot(u)
    await loadProfile()
  } catch {
    /* ignore */
  } finally {
    refreshing.value = false
  }
}

async function sendVerification() {
  verifyBusy.value = true
  try {
    await account.sendVerification()
    verifySent.value = true
  } catch (err) {
    verifySent.value = false
    verifyError.value = errText(err)
  } finally {
    verifyBusy.value = false
  }
}

async function saveName() {
  nameMsg.value = null
  nameBusy.value = true
  try {
    await account.updateName({ firstname: firstname.value, lastname: lastname.value })
    const u = await account.reloadUser()
    auth.setUserSnapshot(u)
    await loadProfile()
    nameMsg.value = { ok: true, text: 'Name gespeichert.' }
  } catch (err) {
    nameMsg.value = { ok: false, text: errText(err) }
  } finally {
    nameBusy.value = false
  }
}

async function saveEmail() {
  emailMsg.value = null
  if (!newEmail.value) {
    emailMsg.value = { ok: false, text: 'Bitte gib eine neue E-Mail-Adresse ein.' }
    return
  }
  if (!emailPassword.value) {
    emailMsg.value = { ok: false, text: 'Bitte bestätige die Änderung mit deinem aktuellen Passwort.' }
    return
  }
  emailBusy.value = true
  try {
    await account.changeEmail(newEmail.value, emailPassword.value)
    emailMsg.value = {
      ok: true,
      text: 'Bestätigungslink gesendet. Öffne ihn, um die neue E-Mail-Adresse zu bestätigen.',
    }
    emailPassword.value = ''
  } catch (err) {
    emailMsg.value = { ok: false, text: errText(err) }
  } finally {
    emailBusy.value = false
  }
}

async function savePassword() {
  pwMsg.value = null
  if (pwNew.value.length < 6) {
    pwMsg.value = { ok: false, text: 'Das neue Passwort muss mindestens 6 Zeichen lang sein.' }
    return
  }
  if (pwNew.value !== pwRepeat.value) {
    pwMsg.value = { ok: false, text: 'Die neuen Passwörter stimmen nicht überein.' }
    return
  }
  pwBusy.value = true
  try {
    await account.changePassword(pwCurrent.value, pwNew.value)
    pwCurrent.value = pwNew.value = pwRepeat.value = ''
    pwMsg.value = { ok: true, text: 'Passwort geändert.' }
  } catch (err) {
    pwMsg.value = { ok: false, text: errText(err) }
  } finally {
    pwBusy.value = false
  }
}

async function logout() {
  await auth.logout()
  router.push('/')
}

function openDelete() {
  deleteConfirm.value = ''
  deletePassword.value = ''
  deleteMsg.value = ''
  deleteOpen.value = true
  lastAdmin.value = false
  if (isAdmin.value && auth.user?.uid) {
    // best effort: the account store checks again right before deleting
    checkLastAdmin(auth.user.uid).then((v) => { lastAdmin.value = v }).catch(() => {})
  }
}

async function confirmDelete() {
  if (!canDelete.value || lastAdmin.value) return
  deleteBusy.value = true
  deleteMsg.value = ''
  try {
    await account.deleteAccount(deletePassword.value)
    deleteOpen.value = false
    router.push('/')
  } catch (err) {
    if (err?.code === 'app/last-admin') lastAdmin.value = true
    deleteMsg.value =
      err?.code === 'app/last-admin' || err?.code === 'app/admin-check-failed'
        ? err.message
        : err?.code === 'auth/requires-recent-login'
        ? 'Bitte melde dich erneut an und versuche es nochmals.'
        : errText(err)
  } finally {
    deleteBusy.value = false
  }
}

onMounted(async () => {
  await auth.ready()
  await loadProfile()
  // E-mail verified + name + club display name filled in → badge "Profil-Profi".
  badgeStore.checkProfile({
    firstname: profile.value?.firstname,
    lastname: profile.value?.lastname,
    clubDisplayName: profile.value?.clubDisplayName,
  })
})
</script>

<style scoped>
.role-badge { display: inline-block; border-radius: 9999px; padding: 2px 10px; font-size: 11px; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase; background: rgba(255,255,255,0.1); color: rgba(255,255,255,0.7); }
.role-turnierleiter { background: rgba(61,220,151,0.15); color: #3ddc97; }
.role-admin { background: rgba(255,210,63,0.16); color: #ffd23f; }
@reference "../style.css";
.label { @apply block text-xs font-bold uppercase tracking-wider text-white/50 mb-1.5; }
.sec-title { @apply font-display text-lg font-bold; }
.info { @apply rounded-2xl bg-white/5 px-3 py-2.5; }
.info dt { @apply text-[11px] font-bold uppercase tracking-wider text-white/45; }
.info dd { @apply font-bold mt-0.5; }
.msg { @apply text-sm font-semibold; }
.msg.ok { @apply text-mint; }
.msg.err { @apply text-[#ff8b84]; }
.btn-danger {
  @apply bg-brand/15 text-[#ff8b84] ring-1 ring-brand/50 hover:bg-brand/25;
}
.strength { @apply flex gap-1.5; }
.strength i { @apply h-1.5 flex-1 rounded-full bg-white/10 transition-colors; }
.strength i.on { background: var(--s); }
.modal {
  position: fixed;
  inset: 0;
  z-index: 70;
  display: grid;
  place-items: end center;
  padding: 0.75rem;
  padding-bottom: calc(var(--tabbar) + 0.75rem);
  background: rgba(0, 0, 0, 0.7);
  -webkit-backdrop-filter: blur(6px);
  backdrop-filter: blur(6px);
}
.modal-card {
  width: 100%;
  max-width: 28rem;
  padding: 1.25rem;
  border-radius: 1.75rem;
  background: #0d1f14;
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.12), 0 30px 80px rgba(0, 0, 0, 0.6);
}
</style>
