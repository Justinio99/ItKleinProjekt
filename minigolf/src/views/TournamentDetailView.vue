<template>
  <div class="page">
    <header class="flex items-center gap-3">
      <router-link to="/turniere" class="icon-btn" aria-label="Zurück zu den Turnieren">
        <AppIcon name="left" :size="22" />
      </router-link>
      <p class="kicker flex-1">Klub-Turnier</p>
      <router-link v-if="tstore.admin && t" :to="`/turniere/${id}/bearbeiten`" class="pill">Bearbeiten</router-link>
    </header>

    <p v-if="loading" class="mt-10 text-center text-white/50">Lade Turnier…</p>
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

      <!-- Saved rounds picker -->
      <section v-if="showSaved" class="glass mt-4 p-4 anim-pop">
        <div class="flex items-center justify-between">
          <h2 class="font-display text-lg font-bold">Gespeicherte Runden</h2>
          <button type="button" class="icon-btn !h-9 !w-9" aria-label="Schliessen" @click="showSaved = false">
            <AppIcon name="x" :size="18" />
          </button>
        </div>
        <p class="text-xs text-white/50 mt-1">Nur vollständige Runden (18 Bahnen) im Turnierzeitraum.</p>
        <p v-if="savedLoading" class="py-4 text-center text-white/50 text-sm">Lade…</p>
        <p v-else-if="!saved.length" class="py-4 text-center text-white/50 text-sm">Keine gespeicherten Runden gefunden.</p>
        <ul v-else class="mt-3 space-y-2">
          <li v-for="r in saved" :key="r.id">
            <button
              type="button"
              class="pick"
              :disabled="Boolean(r.reason) || busy"
              @click="submitSaved(r)"
            >
              <span class="flex-1 text-left">
                <span class="block font-semibold">{{ formatDay(r.playedAt) }}</span>
                <span class="block text-[11px]" :class="r.reason ? 'text-white/40' : 'text-mint'">
                  {{ r.reason || 'Einreichen' }}
                </span>
              </span>
              <span class="font-display text-xl font-bold tabular-nums">{{ r.total }}</span>
            </button>
          </li>
        </ul>
      </section>

      <TournamentLeaderboard
        class="mt-4"
        :rows="rows"
        :counted-rounds="Number(t.countedRounds) || 0"
        :me-uid="uid"
        :is-admin="tstore.admin"
        :can-remove="canRemove"
        :replay-key="replayKey"
        @remove="remove"
      />

      <!-- Admin -->
      <section v-if="tstore.admin" class="glass mt-4 p-4">
        <p class="kicker">Admin</p>
        <div class="mt-2 grid grid-cols-2 gap-2">
          <button v-if="t.status !== 'offen'" type="button" class="btn btn-ghost" :disabled="busy" @click="setStatus('offen')">Eröffnen</button>
          <button v-if="t.status !== 'abgeschlossen'" type="button" class="btn btn-ghost" :disabled="busy" @click="setStatus('abgeschlossen')">Abschliessen</button>
          <router-link :to="`/turniere/${id}/bearbeiten`" class="btn btn-ghost">Bearbeiten</router-link>
        </div>
        <p class="mt-2 text-xs text-white/45">Ungültige Einträge: in der Rangliste auf den Spieler tippen und die Runde entfernen.</p>
      </section>
    </template>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppIcon from '../components/AppIcon.vue'
import TournamentStatusChip from '../components/TournamentStatusChip.vue'
import TournamentLeaderboard from '../components/TournamentLeaderboard.vue'
import {
  acceptsRounds,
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
import { track } from '../lib/analytics'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const game = useGameStore()
const tstore = useTournamentStore()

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

const me = computed(() => participants.value.find((p) => p.uid === uid.value) || null)
const myEntries = computed(() => entries.value.filter((e) => e.uid === uid.value))
const accepting = computed(() => acceptsRounds(t.value))
const rows = computed(() =>
  t.value ? buildLeaderboard(entries.value, t.value, { participants: participants.value }) : [],
)

// Replay the podium when the top 3 changes (live updates).
const topSig = computed(() => rows.value.slice(0, 3).map((r) => `${r.uid}:${r.score}`).join('|'))
watch(topSig, (a, b) => {
  if (b !== undefined && a !== b) replayKey.value++
})

const unsubs = []
onMounted(async () => {
  await auth.ready()
  tstore.loadAdmin(uid.value)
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
    say('Du bist angemeldet. Viel Glück!')
  } catch (e) {
    say('Anmeldung fehlgeschlagen: ' + (e?.message || ''), false)
  } finally {
    busy.value = false
  }
}

async function leave() {
  if (!window.confirm('Nicht mehr an diesem Turnier teilnehmen?')) return
  try {
    await leaveTournament(id, uid.value)
    say('Abgemeldet.')
  } catch (e) {
    say('Abmelden fehlgeschlagen: ' + (e?.message || ''), false)
  }
}

function playTournament() {
  if (game.hasGame && !window.confirm('Es läuft bereits ein Spiel. Neues Turnierspiel starten? (Das aktuelle wird gelöscht.)')) return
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
  busy.value = true
  try {
    await submitRound(t.value, {
      uid: uid.value,
      displayName: me.value.displayName,
      hits: r.hits,
      source: 'gespeichert',
      sourceGameId: r.id,
      playedAt: r.playedAt,
    })
    track('tournament_submit', { source: 'gespeichert' })
    showSaved.value = false
    say(`Runde mit ${r.total} Schlägen eingereicht.`)
  } catch (e) {
    say(e?.message || 'Einreichen fehlgeschlagen.', false)
  } finally {
    busy.value = false
  }
}

function canRemove(e) {
  if (tstore.admin) return true
  return e.uid === uid.value && t.value?.status === 'offen'
}

async function remove(e) {
  const own = e.uid === uid.value
  const q = own && !tstore.admin
    ? `Deine Runde (${e.total}) zurückziehen?`
    : `Eintrag von ${e.displayName} (${e.total} Schläge, ${formatDay(e.playedAt)}) entfernen?`
  if (!window.confirm(q)) return
  try {
    await removeEntry(id, e.id)
    track('tournament_entry_remove', { by_admin: tstore.admin && !own })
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
