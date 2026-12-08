<template>
  <div class="modal" @click.self="$emit('close')">
    <div class="card" role="dialog" aria-modal="true" aria-labelledby="live-title">
      <div class="flex items-center justify-between mb-3">
        <div>
          <p class="kicker">Gemeinsames Spiel</p>
          <h2 id="live-title" class="font-display text-2xl font-bold leading-tight">Mitspielen per QR-Code</h2>
        </div>
        <button type="button" class="icon-btn" aria-label="Schliessen" @click="$emit('close')">
          <AppIcon name="x" :size="20" />
        </button>
      </div>

      <!-- QR -->
      <div class="qr-wrap">
        <img v-if="qr" :src="qr" alt="QR-Code zum Beitreten" class="qr" width="220" height="220" />
        <div v-else class="qr qr-skel"></div>
      </div>
      <p class="text-center text-xs text-white/50 mt-2">Andere scannen den Code mit der Kamera ihres Handys.</p>

      <div class="code-box" aria-label="Spiel-Code">
        <span class="code">{{ formatCode(live.code) }}</span>
      </div>

      <div class="grid grid-cols-2 gap-2 mt-3">
        <button type="button" class="btn btn-sun !py-3" @click="share">
          <AppIcon name="share" :size="18" /> Teilen
        </button>
        <button type="button" class="btn btn-ghost !py-3" @click="copy">
          <AppIcon :name="copied ? 'check' : 'copy'" :size="18" /> {{ copied ? 'Kopiert' : 'Link kopieren' }}
        </button>
      </div>
      <p class="mt-2 text-center text-[11px] text-white/40 break-all select-all">{{ live.joinUrl }}</p>

      <!-- Participants / players -->
      <section class="mt-5">
        <div class="flex items-center justify-between">
          <h3 class="font-display font-bold">Spieler ({{ live.playerCount }})</h3>
          <span class="text-xs text-white/50">
            <AppIcon name="users" :size="14" class="inline -mt-0.5" /> {{ live.memberCount }}
            {{ live.memberCount === 1 ? 'Gerät verbunden' : 'Geräte verbunden' }}
          </span>
        </div>
        <ul class="mt-2 space-y-1.5">
          <li v-for="p in live.players" :key="p.id" class="prow">
            <PlayerAvatar :id="p.id" :name="p.name" size="sm" />
            <span class="flex-1 min-w-0 truncate font-bold">{{ p.name }}</span>
            <button
              v-if="live.isHost && !live.readOnly && live.players.length > 1"
              type="button"
              class="rm"
              :aria-label="`${p.name} entfernen`"
              @click="remove(p)"
            >
              <AppIcon name="x" :size="16" />
            </button>
          </li>
        </ul>
        <form v-if="live.isHost && !live.readOnly" class="mt-2 flex gap-2" @submit.prevent="add">
          <input
            v-model="draft"
            type="text"
            class="input flex-1 !py-2.5"
            placeholder="Spieler hinzufügen…"
            maxlength="20"
            autocomplete="off"
            enterkeyhint="done"
          />
          <button
            type="submit"
            class="h-[46px] w-[46px] shrink-0 rounded-2xl bg-sun text-ink grid place-items-center active:scale-90 transition disabled:opacity-40"
            :disabled="!draft.trim() || live.players.length >= MAX_PLAYERS"
            aria-label="Spieler hinzufügen"
          >
            <AppIcon name="plus" :size="22" />
          </button>
        </form>
        <p v-else-if="!live.isHost" class="mt-2 text-xs text-white/45">Nur der Host kann Spieler hinzufügen oder entfernen.</p>
      </section>

      <p class="mt-4 text-xs text-white/40">
        Das Spiel wird nach 24 Stunden automatisch gesperrt und gelöscht.
        <template v-if="live.expiresAtMs">Läuft ab: {{ expiresLabel }}.</template>
      </p>

      <div class="mt-4 grid gap-2">
        <button v-if="live.isHost && !live.isFinished" type="button" class="btn btn-primary" @click="finish">
          <AppIcon name="trophy" :size="18" /> Spiel für alle beenden
        </button>
        <button type="button" class="btn btn-ghost" @click="leave">Gemeinsames Spiel verlassen</button>
        <button v-if="live.isHost" type="button" class="btn !text-brand !bg-transparent !ring-1 !ring-brand/40" @click="removeGame">
          <AppIcon name="trash" :size="16" /> Spiel für alle löschen
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import AppIcon from './AppIcon.vue'
import PlayerAvatar from './PlayerAvatar.vue'
import { useLiveStore } from '../stores/live'
import { formatCode, MAX_PLAYERS } from '../lib/live'
import { track } from '../lib/analytics'
import { confirmDialog, promptDialog } from '../lib/dialog'

const emit = defineEmits(['close'])
const router = useRouter()
const live = useLiveStore()

const qr = ref('')
const copied = ref(false)
const draft = ref('')

const expiresLabel = computed(() =>
  new Date(live.expiresAtMs).toLocaleString('de-CH', { weekday: 'short', hour: '2-digit', minute: '2-digit' }),
)

onMounted(async () => {
  // lazy: the QR library is only loaded when the sheet opens
  const QRCode = (await import('qrcode')).default
  qr.value = await QRCode.toDataURL(live.joinUrl, {
    errorCorrectionLevel: 'M',
    margin: 1,
    width: 440,
    color: { dark: '#050b07', light: '#ffffff' },
  })
})

async function share() {
  const data = {
    title: 'Minigolf Bern-Waldau',
    text: 'Spiel mit! Gemeinsames Minigolf-Spiel:',
    url: live.joinUrl,
  }
  try {
    if (navigator.share) {
      await navigator.share(data)
      track('live_game_share', { method: 'native' })
      return
    }
  } catch {
    return // user cancelled
  }
  await copy()
}

async function copy() {
  try {
    await navigator.clipboard.writeText(live.joinUrl)
  } catch {
    // Clipboard blocked (e.g. no permission): show the link selected so it can be copied by hand.
    await promptDialog({ text: 'Link kopieren:', value: live.joinUrl, readonly: true })
  }
  copied.value = true
  track('live_game_share', { method: 'copy' })
  setTimeout(() => (copied.value = false), 2000)
}

function add() {
  live.addPlayer(draft.value)
  draft.value = ''
}

async function remove(p) {
  const hasScores = p.played.some(Boolean)
  const ok = await confirmDialog({
    text:
      hasScores ? `${p.name} und alle eingetragenen Resultate entfernen?` : `${p.name} entfernen?`,
    confirmText: 'Entfernen',
    danger: true,
  })
  if (ok) live.removePlayer(p.id)
}

async function finish() {
  const ok = await confirmDialog({
    text: 'Spiel für alle beenden? Danach sind keine Änderungen mehr möglich.',
    confirmText: 'Beenden',
  })
  if (!ok) return
  live.finish()
  track('live_game_finish', { player_count: live.playerCount, device_count: live.memberCount })
  emit('close')
}

async function leave() {
  const ok = await confirmDialog({
    text:
    live.isFinished || live.readOnly
      ? 'Gemeinsames Spiel auf diesem Gerät schliessen?'
      : 'Gemeinsames Spiel verlassen? Es läuft für die anderen weiter, du kannst über den Link zurückkehren.',
  })
  if (!ok) return
  live.leave()
  router.push('/')
}

async function removeGame() {
  const ok = await confirmDialog({
    text: 'Spiel für ALLE löschen? Alle Resultate gehen verloren.',
    confirmText: 'Löschen',
    danger: true,
  })
  if (!ok) return
  try {
    await live.removeGame()
  } catch {
    /* already gone */
  }
  router.push('/')
}
</script>

<style scoped>
.modal {
  position: fixed;
  inset: 0;
  z-index: 70;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  background: rgba(0, 0, 0, 0.65);
  backdrop-filter: blur(6px);
}
.card {
  width: 100%;
  max-width: 36rem;
  max-height: 92dvh;
  overflow-y: auto;
  padding: 1.25rem 1.25rem calc(1.25rem + env(safe-area-inset-bottom, 0px));
  border-radius: 1.75rem 1.75rem 0 0;
  background: linear-gradient(180deg, #10281a, #08140d);
  box-shadow: 0 -10px 40px rgba(0, 0, 0, 0.5), inset 0 0 0 1px rgba(255, 255, 255, 0.1);
  animation: rise 0.3s cubic-bezier(0.2, 0.8, 0.2, 1) both;
}
@keyframes rise {
  from { transform: translateY(40px); opacity: 0; }
  to { transform: none; opacity: 1; }
}
.qr-wrap {
  display: grid;
  place-items: center;
  margin: 0 auto;
  width: 248px;
  padding: 14px;
  border-radius: 1.5rem;
  background: #fff;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.4), 0 0 0 4px rgba(255, 210, 63, 0.35);
}
.qr { width: 220px; height: 220px; image-rendering: pixelated; }
.qr-skel { background: #eee; border-radius: 8px; }
.code-box { margin-top: 0.9rem; text-align: center; }
.code {
  display: inline-block;
  padding: 0.4rem 1rem;
  border-radius: 1rem;
  font-family: var(--font-display);
  font-weight: 700;
  font-size: 1.6rem;
  letter-spacing: 0.18em;
  color: #ffd23f;
  background: rgba(255, 210, 63, 0.1);
  box-shadow: inset 0 0 0 1px rgba(255, 210, 63, 0.3);
}
.prow {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.45rem 0.6rem;
  border-radius: 1rem;
  background: rgba(255, 255, 255, 0.06);
}
.rm {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 9999px;
  color: #ff8b84;
}
</style>
