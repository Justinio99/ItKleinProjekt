<template>
  <div class="page">
    <header class="flex items-center gap-3">
      <router-link to="/turniere" class="icon-btn" aria-label="Zurück zu den Turnieren">
        <AppIcon name="left" :size="22" />
      </router-link>
      <p class="kicker flex-1">Klub-Turnier</p>
      <router-link v-if="manage && t" :to="`/turniere/${id}/bearbeiten`" class="pill">Bearbeiten</router-link>
    </header>

    <OfflineNote v-if="!online && !t" class="mt-8">Offline – dieses Turnier kann erst mit Internetverbindung geladen werden. Einreichen und Bestätigen geht nur online.</OfflineNote>
    <p v-else-if="loading" class="mt-10 text-center text-white/50">Lade Turnier…</p>
    <p v-else-if="error" class="mt-10 text-center text-brand font-bold">{{ error }}</p>
    <p v-else-if="!t" class="mt-10 text-center text-white/55">Dieses Turnier gibt es nicht (mehr).</p>

    <template v-else>
      <section class="mt-3">
        <h1 class="text-3xl font-bold leading-tight">{{ t.name }}</h1>
        <div class="mt-2 flex flex-wrap items-center gap-2">
          <TournamentStatusChip :status="t.status" />
          <span class="text-xs font-semibold text-white/55">{{ formatRange(t) }}</span>
        </div>
        <p v-if="t.description" class="mt-3 text-sm text-white/70 whitespace-pre-line">{{ t.description }}</p>
        <div class="mt-3 grid grid-cols-3 gap-2">
          <div class="glass stat"><span class="v">{{ participants.length }}</span><span class="l">Teilnehmer</span></div>
          <div class="glass stat"><span class="v">{{ entries.length }}</span><span class="l">Runden</span></div>
          <div class="glass stat"><span class="v text-sun">{{ t.countedRounds || 'Alle' }}</span><span class="l">zählen</span></div>
        </div>
      </section>

      <!-- Live-Rangliste / Bildschirm-Modus -->
      <section class="glass mt-4 flex items-center gap-3 p-3">
        <router-link :to="`/turniere/${id}/live`" class="flex min-w-0 flex-1 items-center gap-3">
          <span class="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-mint/15 text-mint ring-1 ring-mint/30">
            <AppIcon name="chart" :size="22" />
          </span>
          <span class="min-w-0">
            <span class="block font-display font-bold">Live-Rangliste</span>
            <span class="block text-xs text-white/55">Für Zuschauer und als Bildschirm im Klubhaus</span>
          </span>
        </router-link>
        <button type="button" class="icon-btn shrink-0" aria-label="Link und QR-Code zur Live-Rangliste" @click="liveShareOpen = true">
          <AppIcon name="qr" :size="20" />
        </button>
      </section>
      <LiveBoardShare v-if="liveShareOpen" :tournament-id="id" :name="t.name" @close="liveShareOpen = false" />

      <!-- Participation -->
      <section class="glass mt-4 p-4">
        <template v-if="t.status === 'abgeschlossen'">
          <p class="font-display font-bold flex items-center gap-2"><AppIcon name="trophy" :size="18" class="text-sun" /> Turnier abgeschlossen</p>
          <p class="text-sm text-white/55 mt-1">Die Rangliste ist definitiv.</p>
        </template>

        <template v-else-if="!me">
          <p class="font-display font-bold">Mitmachen</p>
          <p class="text-sm text-white/55 mt-1">Unter diesem Namen erscheinst du in der Rangliste.</p>
          <input v-model="joinName" class="input mt-3" maxlength="40" placeholder="Dein Name" />
          <button type="button" class="btn btn-sun w-full mt-3" :disabled="!joinName.trim() || busy" @click="join">
            {{ busy ? 'Moment…' : 'Teilnehmen' }}
          </button>
        </template>

        <template v-else>
          <p class="font-display font-bold flex items-center gap-2">
            <AppIcon name="check" :size="18" class="text-mint" /> Du bist dabei als «{{ me.displayName }}»
          </p>
          <template v-if="accepting">
            <div class="mt-3 grid gap-2">
              <button type="button" class="btn btn-primary" @click="playTournament">
                <AppIcon name="flag" :size="18" /> Im Turniermodus spielen
              </button>
              <button type="button" class="btn btn-ghost" @click="openSaved">
                Gespeicherte Runde einreichen
              </button>
            </div>
            <p class="mt-2 text-xs text-white/45">
              Im Turniermodus wird deine Runde nach Bahn 18 automatisch eingereicht.
            </p>
          </template>
          <p v-else class="mt-2 text-sm text-white/55">
            {{ t.status === 'geplant' ? 'Das Turnier ist noch nicht eröffnet.' : 'Heute können keine Runden eingereicht werden (ausserhalb des Zeitraums).' }}
          </p>
          <button v-if="!myEntries.length" type="button" class="mt-3 text-xs text-white/45 underline" @click="leave">
            Nicht mehr teilnehmen
          </button>
        </template>

        <p v-if="msg" class="mt-3 text-sm font-bold" :class="msgOk ? 'text-mint' : 'text-brand'">{{ msg }}</p>
      </section>

      <!-- Zähler: entries waiting for my confirmation -->
      <section v-if="toConfirm.length" class="glass mt-4 p-4 ring-sun/40">
        <p class="kicker text-sun">Zu bestätigen</p>
        <p class="text-xs text-white/50 mt-1">Du wurdest als Zähler genannt. Bestätige nur, was du selbst gesehen hast.</p>
        <ul class="mt-3 space-y-3">
          <li v-for="e in toConfirm" :key="e.id" class="rounded-2xl bg-white/5 p-3">
            <div class="flex items-center justify-between gap-2">
              <span class="font-display font-bold truncate">{{ e.displayName }}</span>
              <span class="font-display text-2xl font-bold tabular-nums">{{ e.total }}</span>
            </div>
            <div class="mt-2 grid grid-cols-9 gap-1">
              <span v-for="(h, i) in e.hits" :key="i" class="hole" :class="{ ace: h === 1 }">{{ h }}</span>
            </div>
            <div class="mt-3 grid grid-cols-2 gap-2">
              <button type="button" class="btn btn-ghost !py-2.5 text-sm" :disabled="busy" @click="decide(e, false)">Ablehnen</button>
              <button type="button" class="btn btn-sun !py-2.5 text-sm" :disabled="busy" @click="decide(e, true)">Bestätigen</button>
            </div>
          </li>
        </ul>
      </section>

      <!-- Turnierleiter / Admin: flagged rounds -->
      <section v-if="manage && toReview.length" class="glass mt-4 p-4 ring-brand/40">
        <p class="kicker text-brand">Zur Prüfung ({{ toReview.length }})</p>
        <p class="text-xs text-white/50 mt-1">Der Zähler hat bestätigt, die automatische Prüfung hat aber etwas bemerkt.</p>
        <ul class="mt-3 space-y-3">
          <li v-for="e in toReview" :key="e.id" class="rounded-2xl bg-white/5 p-3">
            <div class="flex items-center justify-between gap-2">
              <span class="font-display font-bold truncate">{{ e.displayName }}</span>
              <span class="font-display text-2xl font-bold tabular-nums">{{ e.total }}</span>
            </div>
            <p class="text-[11px] text-white/45">Zähler: {{ e.markerName }} · {{ formatDay(e.playedAt) }}</p>
            <ul class="mt-2 space-y-1">
              <li v-for="f in e.flags" :key="f" class="flag">⚠ {{ FLAG_LABELS[f] || f }}</li>
            </ul>
            <input v-model="notes[e.id]" class="input mt-2 !py-2 text-sm" maxlength="300" placeholder="Notiz (optional)" />
            <div class="mt-2 grid grid-cols-2 gap-2">
              <button type="button" class="btn btn-ghost !py-2.5 text-sm" :disabled="busy" @click="review(e, false)">Ablehnen</button>
              <button type="button" class="btn btn-sun !py-2.5 text-sm" :disabled="busy" @click="review(e, true)">Freigeben</button>
            </div>
          </li>
        </ul>
      </section>

      <!-- Saved rounds picker -->
      <section v-if="showSaved" class="glass mt-4 p-4 anim-pop">
        <div class="flex items-center justify-between">
          <h2 class="font-display text-lg font-bold">Gespeicherte Runden</h2>
          <button type="button" class="icon-btn !h-9 !w-9" aria-label="Schliessen" @click="showSaved = false">
            <AppIcon name="x" :size="18" />
          </button>
        </div>
        <p class="text-xs text-white/50 mt-1">Nur vollständige Runden (18 Bahnen) im Turnierzeitraum.</p>
        <label class="block mt-3">
          <span class="text-[11px] font-bold uppercase tracking-wider text-white/50">Zähler (bestätigt deine Runde)</span>
          <select v-model="savedMarker" class="input mt-1.5">
            <option value="" disabled>{{ markerOptions.length ? 'Zähler wählen…' : 'Noch keine anderen Teilnehmer' }}</option>
            <option v-for="m in markerOptions" :key="m.uid" :value="m.uid">{{ m.displayName }}</option>
          </select>
        </label>
        <p v-if="savedLoading" class="py-4 text-center text-white/50 text-sm">Lade…</p>
        <p v-else-if="!saved.length" class="py-4 text-center text-white/50 text-sm">Keine gespeicherten Runden gefunden.</p>
        <ul v-else class="mt-3 space-y-2">
          <li v-for="r in saved" :key="r.id">
            <button
              type="button"
              class="pick"
              :disabled="Boolean(r.reason) || busy || !savedMarker"
              @click="submitSaved(r)"
            >
              <span class="flex-1 text-left">
                <span class="block font-semibold">{{ formatDay(r.playedAt) }}</span>
                <span class="block text-[11px]" :class="r.reason ? 'text-white/40' : 'text-mint'">
                  {{ r.reason || (savedMarker ? 'Einreichen' : 'Erst Zähler wählen') }}
                </span>
              </span>
              <span class="font-display text-xl font-bold tabular-nums">{{ r.total }}</span>
            </button>
          </li>
        </ul>
      </section>

      <div v-if="anyHandicap" class="seg-wrap mt-4" role="tablist" aria-label="Wertung">
        <button type="button" class="seg-btn" :class="{ on: !netto }" @click="netto = false">Brutto</button>
        <button type="button" class="seg-btn" :class="{ on: netto }" @click="netto = true">Netto (Handicap)</button>
      </div>

      <TournamentLeaderboard
        class="mt-4"
        :rows="rows"
        :counted-rounds="Number(t.countedRounds) || 0"
        :me-uid="uid"
        :is-admin="manage"
        :can-remove="canRemove"
        :replay-key="replayKey"
        @remove="remove"
      />

      <!-- Admin -->
      <section v-if="manage" class="glass mt-4 p-4">
        <p class="kicker">{{ roleLabel }}</p>
        <div class="mt-2 grid grid-cols-2 gap-2">
          <button v-if="t.status !== 'offen'" type="button" class="btn btn-ghost" :disabled="busy" @click="setStatus('offen')">Eröffnen</button>
          <button v-if="t.status !== 'abgeschlossen'" type="button" class="btn btn-ghost" :disabled="busy" @click="setStatus('abgeschlossen')">Abschliessen</button>
          <router-link :to="`/turniere/${id}/bearbeiten`" class="btn btn-ghost">Bearbeiten</router-link>
        </div>
        <p class="mt-2 text-xs text-white/45">Ungültige Einträge: in der Rangliste auf den Spieler tippen und die Runde entfernen. Auffällige Runden erscheinen oben unter «Zur Prüfung».</p>
      </section>
    </template>
  </div>
</template>

<script setup>
import OfflineNote from '../components/OfflineNote.vue'
import { online } from '../lib/pwa'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppIcon from '../components/AppIcon.vue'
import TournamentStatusChip from '../components/TournamentStatusChip.vue'
import TournamentLeaderboard from '../components/TournamentLeaderboard.vue'
import LiveBoardShare from '../components/LiveBoardShare.vue'
import {
  FLAG_LABELS,
  ENTRY,
  acceptsRounds,
  computeFlags,
  historyTotals,
  markerDecision,
  resolveReview,
  roundStats,
  buildLeaderboard,
  formatDay,
  formatRange,
  inWindow,
  joinTournament,
  leaveTournament,
  loadSavedRounds,
  removeEntry,
  setTournamentStatus,
  submitRound,
  suggestDisplayName,
  watchEntries,
  watchParticipants,
  watchTournament,
} from '../lib/tournaments'
import { rememberNames } from '../lib/players'
import { useAuthStore } from '../stores/auth'
import { useGameStore } from '../stores/game'
import { useTournamentStore } from '../stores/tournament'
import { useRole } from '../composables/useRole'
import { useHandicap } from '../composables/useHandicap'
import { track } from '../lib/analytics'
import { trackFeature } from '../stores/badges'
import { tournamentFeatureKeys } from '../lib/tournamentBadges'
import { confirmDialog } from '../lib/dialog'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const game = useGameStore()
const tstore = useTournamentStore()
const { can, label: roleLabel } = useRole()
const hcp = useHandicap()
const manage = computed(() => can('tournament.manage'))
const netto = ref(false)
const notes = ref({})
const savedMarker = ref('')

const id = route.params.id
const uid = computed(() => auth.user?.uid || '')
const t = ref(null)
const entries = ref([])
const participants = ref([])
const loading = ref(true)
const error = ref('')
const busy = ref(false)
const msg = ref('')
const msgOk = ref(true)
const joinName = ref('')
const showSaved = ref(false)
const saved = ref([])
const savedLoading = ref(false)
const replayKey = ref(0)
const liveShareOpen = ref(false)

const me = computed(() => participants.value.find((p) => p.uid === uid.value) || null)
const myEntries = computed(() => entries.value.filter((e) => e.uid === uid.value))
const accepting = computed(() => acceptsRounds(t.value))
const rows = computed(() =>
  t.value
    ? buildLeaderboard(entries.value, t.value, { participants: participants.value, rankBy: netto.value ? 'net' : 'gross' })
    : [],
)
// Badges: registered (also for people who joined earlier) and the result of a closed tournament.
watch(
  [me, () => t.value?.status, entries, participants],
  () => {
    if (!uid.value) return
    if (me.value) trackFeature('tournament_registered')
    tournamentFeatureKeys(t.value, entries.value, participants.value, uid.value).forEach((k) => trackFeature(k))
  },
)
const anyHandicap = computed(() => buildLeaderboard(entries.value, t.value || {}, {}).some((r) => r.hasHandicap))
const markerOptions = computed(() => participants.value.filter((p) => p.uid !== uid.value))
const toConfirm = computed(() => entries.value.filter((e) => e.markerUid === uid.value && e.status === ENTRY.pending))
const toReview = computed(() => entries.value.filter((e) => e.status === ENTRY.review))

// Replay the podium when the top 3 changes (live updates).
const topSig = computed(() => rows.value.slice(0, 3).map((r) => `${r.uid}:${r.score}`).join('|'))
watch(topSig, (a, b) => {
  if (b !== undefined && a !== b) replayKey.value++
})

const unsubs = []
onMounted(async () => {
  await auth.ready()
  const fail = (e) => {
    error.value = 'Turnier konnte nicht geladen werden: ' + (e?.message || 'unbekannter Fehler')
    loading.value = false
  }
  try {
    unsubs.push(
      await watchTournament(id, (v) => {
        t.value = v
        loading.value = false
      }, fail),
      await watchEntries(id, (v) => (entries.value = v), fail),
      await watchParticipants(id, (v) => (participants.value = v), fail),
    )
    joinName.value = await suggestDisplayName(uid.value, auth.user?.email)
  } catch (e) {
    fail(e)
  }
})
onBeforeUnmount(() => unsubs.forEach((u) => u && u()))

function say(text, ok = true) {
  msg.value = text
  msgOk.value = ok
}

async function join() {
  busy.value = true
  try {
    await joinTournament(id, uid.value, joinName.value)
    track('tournament_join')
    trackFeature('tournament_registered')
    say('Du bist angemeldet. Viel Glück!')
  } catch (e) {
    say('Anmeldung fehlgeschlagen: ' + (e?.message || ''), false)
  } finally {
    busy.value = false
  }
}

async function leave() {
  const ok = await confirmDialog({ text: 'Nicht mehr an diesem Turnier teilnehmen?', confirmText: 'Abmelden' })
  if (!ok) return
  try {
    await leaveTournament(id, uid.value)
    say('Abgemeldet.')
  } catch (e) {
    say('Abmelden fehlgeschlagen: ' + (e?.message || ''), false)
  }
}

async function playTournament() {
  if (
    game.hasGame &&
    !(await confirmDialog({
      text: 'Es läuft bereits ein Spiel. Neues Turnierspiel starten? (Das aktuelle wird gelöscht.)',
      confirmText: 'Neues Spiel',
      danger: true,
    }))
  )
    return
  game.resetGame()
  // Put the member's tournament name first in the name suggestions on the setup page.
  rememberNames([me.value.displayName])
  tstore.startMode({ id, name: t.value.name, displayName: me.value.displayName, uid: uid.value })
  track('tournament_mode_start')
  router.push('/neu')
}

async function openSaved() {
  showSaved.value = true
  savedLoading.value = true
  try {
    const submitted = new Set(myEntries.value.filter((e) => e.source === 'gespeichert').map((e) => e.sourceGameId))
    saved.value = (await loadSavedRounds(uid.value)).map((r) => ({
      ...r,
      reason: submitted.has(r.id)
        ? 'Bereits eingereicht'
        : r.error
          ? 'Unvollständig (nicht 18 Bahnen)'
          : !inWindow(t.value, r.playedAt)
            ? 'Ausserhalb des Turnierzeitraums'
            : '',
    }))
  } catch (e) {
    say('Runden konnten nicht geladen werden: ' + (e?.message || ''), false)
  } finally {
    savedLoading.value = false
  }
}

async function submitSaved(r) {
  const marker = markerOptions.value.find((m) => m.uid === savedMarker.value)
  if (!marker) return say('Bitte zuerst einen Zähler wählen.', false)
  busy.value = true
  try {
    // Plausibility check against the player's other saved rounds (soft, client-side).
    const history = historyTotals(saved.value, { before: r.playedAt, excludeId: r.id })
    const handicap = hcp.handicap.value?.value ?? null
    const flags = computeFlags({ ...roundStats(r.hits), history, handicap })
    await submitRound(t.value, {
      uid: uid.value,
      displayName: me.value.displayName,
      hits: r.hits,
      source: 'gespeichert',
      sourceGameId: r.id,
      playedAt: r.playedAt,
      marker,
      flags,
      handicap,
    })
    track('tournament_submit', { source: 'gespeichert', flagged: flags.length > 0 })
    showSaved.value = false
    say(`Runde mit ${r.total} Schlägen eingereicht. ${marker.displayName} muss sie noch bestätigen.`)
  } catch (e) {
    say(e?.message || 'Einreichen fehlgeschlagen.', false)
  } finally {
    busy.value = false
  }
}

async function decide(e, approve) {
  if (
    !approve &&
    !(await confirmDialog({
      text: `Runde von ${e.displayName} (${e.total}) wirklich ablehnen?`,
      confirmText: 'Ablehnen',
      danger: true,
    }))
  )
    return
  busy.value = true
  try {
    const status = await markerDecision(id, e, approve)
    track('tournament_marker', { result: status })
    if (approve) trackFeature('marker_confirmed')
    say(approve ? (status === ENTRY.review ? 'Bestätigt. Die Runde geht zur Prüfung an die Turnierleitung.' : 'Bestätigt. Die Runde zählt jetzt.') : 'Abgelehnt.')
  } catch (err) {
    say('Fehlgeschlagen: ' + (err?.message || ''), false)
  } finally {
    busy.value = false
  }
}

async function review(e, approve) {
  busy.value = true
  try {
    await resolveReview(id, e.id, approve, uid.value, notes.value[e.id] || '')
    track('tournament_review', { approved: approve })
    say(approve ? 'Freigegeben.' : 'Abgelehnt.')
  } catch (err) {
    say('Fehlgeschlagen: ' + (err?.message || ''), false)
  } finally {
    busy.value = false
  }
}

function canRemove(e) {
  if (manage.value) return true
  // Players may only withdraw rounds that are not counted yet (rules enforce the same).
  return e.uid === uid.value && t.value?.status === 'offen' && [ENTRY.pending, ENTRY.rejected].includes(e.status)
}

async function remove(e) {
  const mine = e.uid === uid.value
  const q = mine && !manage.value
    ? `Deine Runde (${e.total}) zurückziehen?`
    : `Eintrag von ${e.displayName} (${e.total} Schläge, ${formatDay(e.playedAt)}) entfernen?`
  if (!(await confirmDialog({ text: q, confirmText: mine && !manage.value ? 'Zurückziehen' : 'Entfernen', danger: true }))) return
  try {
    await removeEntry(id, e.id)
    track('tournament_entry_remove', { by_manager: manage.value && !mine })
  } catch (err) {
    say('Entfernen fehlgeschlagen: ' + (err?.message || ''), false)
  }
}

async function setStatus(status) {
  busy.value = true
  try {
    await setTournamentStatus(id, status)
  } catch (e) {
    say('Status ändern fehlgeschlagen: ' + (e?.message || ''), false)
  } finally {
    busy.value = false
  }
}
</script>

<style scoped>
@reference "../style.css";
.hole {
  @apply rounded-lg bg-white/[0.07] py-1 text-center text-xs font-bold tabular-nums;
}
.hole.ace { @apply bg-mint/20 text-mint; }
.flag { @apply text-xs text-sun; }
.seg-wrap {
  @apply flex gap-1 rounded-2xl bg-white/[0.07] ring-1 ring-white/10 p-1;
}
.seg-btn {
  @apply flex-1 rounded-xl px-2 py-2.5 text-sm font-bold text-white/55 transition;
}
.seg-btn.on {
  @apply bg-sun text-ink shadow-md shadow-sun/20;
}
.pill {
  @apply inline-flex items-center gap-1.5 rounded-full bg-white/10 ring-1 ring-white/10 px-3.5 py-2 text-xs font-bold;
}
.stat {
  @apply !rounded-2xl p-3 text-center flex flex-col gap-0.5;
}
.stat .v {
  @apply font-display text-2xl font-bold tabular-nums leading-tight;
}
.stat .l {
  @apply text-[10px] font-bold uppercase tracking-wider text-white/45;
}
.pick {
  @apply w-full flex items-center gap-3 rounded-2xl bg-white/5 ring-1 ring-white/10 px-4 py-3 transition
    active:scale-[0.98] disabled:opacity-50;
}
</style>
