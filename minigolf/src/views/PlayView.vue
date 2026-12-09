<template>
  <div class="play">
    <!-- Top bar -->
    <header class="top">
      <div class="flex items-center justify-between gap-3">
        <button v-if="isLive" type="button" class="icon-btn !bg-sun/20 !text-sun" aria-label="Gemeinsames Spiel: QR-Code & Verwaltung" @click="showShare = true">
          <AppIcon name="qr" :size="22" />
        </button>
        <button v-else type="button" class="icon-btn" aria-label="Spiel zurücksetzen" @click="confirmReset">
          <AppIcon name="trash" :size="20" />
        </button>
        <router-link v-if="game.isGameComplete || game.isFinished" :to="rankingPath" class="pill pill-sun anim-pop">
          <AppIcon name="trophy" :size="16" /> Zur Rangliste
        </router-link>
        <div v-else class="flex items-center gap-2">
          <button type="button" class="pill" @click="openVideo">
            <AppIcon name="play" :size="13" /> Video
          </button>
          <router-link to="/gameinfo" class="pill">
            <AppIcon name="book" :size="15" /> Regeln
          </router-link>
        </div>
        <ProgressRing :value="game.playedHolesCount" :max="18" :size="46" :stroke="4" />
      </div>

      <!-- 18 hole segments -->
      <div class="segs" role="tablist" aria-label="Bahnen">
        <button
          v-for="h in 18"
          :key="h"
          type="button"
          role="tab"
          class="seg"
          :class="{
            'seg-done': game.isHoleComplete(h),
            'seg-partial': !game.isHoleComplete(h) && scoredCount(h) > 0,
            'seg-current': h === hole,
          }"
          :aria-label="`Bahn ${h}`"
          :aria-selected="h === hole"
          @click="goHole(h)"
        ></button>
      </div>
    </header>

    <!-- Live status -->
    <div v-if="isLive" class="livebar">
      <span class="conn" :class="`conn-${game.connection}`">
        <i></i>
        {{ game.connection === 'live' ? 'Live' : game.connection === 'syncing' ? 'Sende…' : 'Offline – Änderungen werden später gesendet' }}
      </span>
      <span class="text-white/50">{{ game.memberCount }} {{ game.memberCount === 1 ? 'Gerät' : 'Geräte' }}</span>
    </div>
    <p v-if="isLive && game.notice" class="livenote" role="alert" @click="game.notice = ''">{{ game.notice }}</p>
    <p v-if="isLive && game.readOnly" class="livenote livenote-sun">
      {{ game.isFinished ? 'Das Spiel ist beendet.' : 'Das Spiel ist abgelaufen (24 h).' }}
      <router-link :to="rankingPath" class="font-bold underline">Zur Rangliste</router-link>
    </p>

    <!-- Swipeable hole cards -->
    <div ref="scroller" class="scroller no-scrollbar" @scroll.passive="onScroll">
      <section v-for="h in 18" :key="h" class="slide no-scrollbar" :aria-label="`Bahn ${h}`">
        <div class="head">
          <button type="button" class="arrow" :disabled="h === 1" aria-label="Vorherige Bahn" @click="goHole(h - 1)">
            <AppIcon name="left" :size="26" />
          </button>
          <div class="text-center">
            <p class="kicker flex items-center justify-center gap-1.5">
              Bahn
              <button type="button" class="info-btn" :aria-label="`Bahn ${h}: Foto, Tipp und Klub-Schnitt`" @click="openInfo">
                <AppIcon name="info" :size="16" />
              </button>
            </p>
            <p class="hole-num">{{ h }}</p>
            <p class="text-xs font-semibold" :class="game.isHoleComplete(h) ? 'text-mint' : 'text-white/45'">
              {{ scoredCount(h) }}/{{ game.playerCount }} eingetragen
            </p>
          </div>
          <button type="button" class="arrow" :disabled="h === 18" aria-label="Nächste Bahn" @click="goHole(h + 1)">
            <AppIcon name="right" :size="26" />
          </button>
        </div>

        <ul class="rows">
          <li v-for="p in game.players" :key="p.id" class="row glass !rounded-2xl">
            <div class="flex items-center gap-3">
              <PlayerAvatar :id="p.id" :name="p.name" size="md" />
              <div class="min-w-0 flex-1 leading-tight">
                <p class="font-display font-bold truncate">{{ p.name }}</p>
                <p class="text-xs text-white/45">Total {{ total(p) }}</p>
              </div>
              <span class="cur" :class="{ 'cur-empty': !p.played[h - 1] }" :style="{ '--c': colorFor(p.id) }">
                {{ p.played[h - 1] ? p.hits[h - 1] : '–' }}
              </span>
            </div>
            <div class="pad" role="radiogroup" :aria-label="`Schläge ${p.name}`">
              <button
                v-for="n in 7"
                :key="n"
                type="button"
                role="radio"
                class="num"
                :class="{ 'num-on': p.played[h - 1] && p.hits[h - 1] === n, 'num-max': n === 7 }"
                :style="{ '--c': colorFor(p.id) }"
                :aria-checked="p.played[h - 1] && p.hits[h - 1] === n"
                :disabled="game.readOnly"
                @click="score(p, h, n)"
              >{{ n }}</button>
            </div>
          </li>
        </ul>

        <p class="hint"><b>7</b> = Maximum (6 Schläge + 1 Zusatzpunkt) · nochmals tippen löscht</p>

        <div class="foot">
          <button
            v-if="h === 18"
            type="button"
            class="btn flex-1"
            :class="game.isGameComplete ? 'btn-primary' : 'btn-ghost'"
            @click="finish"
          >
            <AppIcon name="trophy" :size="18" /> Rangliste
          </button>
          <button
            v-else
            type="button"
            class="btn flex-1"
            :class="game.isHoleComplete(h) ? 'btn-sun' : 'btn-ghost'"
            @click="goHole(h + 1)"
          >
            Nächste Bahn <AppIcon name="right" :size="18" />
          </button>
        </div>
      </section>
    </div>

    <!-- Live leaderboard bottom sheet -->
    <div v-if="open" class="backdrop" @click="open = false"></div>
    <aside
      ref="sheet"
      class="sheet"
      :class="{ dragging }"
      :style="{ transform: `translateY(${sheetOffset}px)` }"
      aria-label="Live-Rangliste"
    >
      <div
        class="grab"
        @pointerdown="dragStart"
        @pointermove="dragMove"
        @pointerup="dragEnd"
        @pointercancel="dragEnd"
      >
        <span class="bar"></span>
        <div class="peek no-scrollbar">
          <span class="kicker !tracking-widest shrink-0">Live</span>
          <span v-for="r in standings" :key="r.id" class="chipmini">
            <b>{{ r.rank }}</b>
            <i :style="{ background: colorFor(r.id) }"></i>
            {{ r.name }} <em>{{ r.result }}</em>
          </span>
        </div>
      </div>
      <div class="sheet-body">
        <h2 class="font-display text-xl font-bold">Aktuelle Resultate</h2>
        <p class="text-xs text-white/45 mb-3">
          {{ doneHoles.length ? `Wertung nach ${doneHoles.length} abgeschlossenen Bahnen` : 'Noch keine Bahn abgeschlossen' }}
        </p>
        <ol class="space-y-2">
          <li v-for="r in standings" :key="r.id" class="lb" :class="{ 'lb-first': r.rank === 1 && r.result > 0 }">
            <span class="rk">{{ r.rank }}</span>
            <PlayerAvatar :id="r.id" :name="r.name" size="sm" />
            <span class="flex-1 min-w-0 truncate font-bold">{{ r.name }}</span>
            <span class="text-xs text-white/45 mr-2">{{ playedOf(r.player) }}/18</span>
            <span class="font-display text-xl font-bold tabular-nums">{{ r.result }}</span>
          </li>
        </ol>
      </div>
    </aside>

    <LiveShare v-if="isLive && showShare" @close="showShare = false" />

    <!-- Hole info (photo, tip, club average) -->
    <HoleInfoSheet
      v-if="showInfo"
      :number="hole"
      :hole="holeInfo.hole(hole)"
      :club="holeInfo.club(hole)"
      :own="holeInfo.own(hole)"
      :hint="holeInfo.hint.value"
      :is-member="holeInfo.isMember.value"
      @close="showInfo = false"
    />

    <!-- Video modal -->
    <div v-if="showVideo" class="modal" @click.self="showVideo = false">
      <div class="modal-card">
        <div class="flex items-center justify-between mb-3">
          <p class="font-display font-bold text-lg">Bahn {{ hole }} · Video</p>
          <button type="button" class="icon-btn" aria-label="Schliessen" @click="showVideo = false">
            <AppIcon name="x" :size="20" />
          </button>
        </div>
        <div
class="relative mx-auto w-full overflow-hidden rounded-2xl bg-black"
          :style="{ aspectRatio: videoAspect, maxWidth: videoAspect < 1 ? '280px' : '100%' }">
          <iframe
            class="absolute inset-0 h-full w-full"
            :src="`https://www.youtube-nocookie.com/embed/${videoId}`"
            title="Bahn-Video"
            frameborder="0"
            allow="accelerometer; encrypted-media; gyroscope; picture-in-picture"
            allowfullscreen
          ></iframe>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppIcon from '../components/AppIcon.vue'
import PlayerAvatar from '../components/PlayerAvatar.vue'
import ProgressRing from '../components/ProgressRing.vue'
import LiveShare from '../components/LiveShare.vue'
import HoleInfoSheet from '../components/holes/HoleInfoSheet.vue'
import { useHoleInfo } from '../composables/useHoleInfo'
import { useGameStore, playerTotal } from '../stores/game'
import { useLiveStore } from '../stores/live'
import { HOLE_VIDEOS } from '../lib/constants'
import { HOLE_VIDEOS_BY_HOLE } from '../data/holeVideos'
import { colorFor } from '../lib/players'
import { track } from '../lib/analytics'
import { confirmDialog } from '../lib/dialog'

const router = useRouter()
const route = useRoute()
// Same screen for the local game and for a shared live game (both stores have the same interface).
const isLive = route.meta.live === true
const game = isLive ? useLiveStore() : useGameStore()
const showShare = ref(isLive && route.query.share === '1')
const rankingPath = computed(() => (isLive ? `/live/${game.code}/ranking` : '/ranking'))

const hole = computed(() => game.currentHole)
const videoId = computed(() => HOLE_VIDEOS[hole.value - 1])
const videoAspect = computed(() => HOLE_VIDEOS_BY_HOLE[hole.value]?.aspect || 4 / 3)
const showVideo = ref(false)
// Live ranking: compared over the holes every player has finished, so players who
// have not played yet are not ranked "best" with 0 strokes.
const doneHoles = computed(() => {
  const list = []
  for (let h = 1; h <= 18; h++) if (game.isHoleComplete(h)) list.push(h)
  return list
})
const standings = computed(() => {
  const list = game.players
    .map((p) => ({
      id: p.id,
      name: p.name,
      player: p,
      result: doneHoles.value.reduce((s, h) => s + p.hits[h - 1], 0),
    }))
    .sort((a, b) => a.result - b.result)
  let rank = 0
  return list.map((e, i) => {
    if (i === 0 || e.result !== list[i - 1].result) rank = i + 1
    return { ...e, rank }
  })
})
const scroller = ref(null)

const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

function total(p) {
  return playerTotal(p)
}
function playedOf(p) {
  return p.played.filter(Boolean).length
}
function scoredCount(h) {
  return game.players.filter((p) => p.played[h - 1]).length
}

/* ---------- swipe between holes (native scroll-snap) ---------- */
function scrollToHole(h, smooth) {
  const el = scroller.value
  if (!el) return
  el.scrollTo({ left: (h - 1) * el.clientWidth, behavior: smooth && !reduced ? 'smooth' : 'instant' })
}

function goHole(h) {
  const target = Math.min(18, Math.max(1, h))
  // short hops animate, long jumps (via the progress segments) are instant
  scrollToHole(target, Math.abs(target - game.currentHole) <= 2)
  if (reduced) game.setHole(target)
}

function onScroll() {
  const el = scroller.value
  if (!el || !el.clientWidth) return
  const idx = Math.round(el.scrollLeft / el.clientWidth) + 1
  if (idx >= 1 && idx <= 18 && idx !== game.currentHole) game.setHole(idx)
}

/* ---------- scoring ---------- */
let advanceTimer = null

function trackGameCompleteIfDone() {
  if (!game.isGameComplete) return
  const totals = game.players.map((p) => playerTotal(p))
  const avg = totals.reduce((a, b) => a + b, 0) / (totals.length || 1)
  track('game_complete', {
    player_count: game.playerCount,
    holes: 18,
    avg_score: Math.round(avg * 10) / 10,
    best_score: Math.min(...totals),
  })
}

function score(p, h, n) {
  if (p.played[h - 1] && p.hits[h - 1] === n) {
    game.clearScore(p.id, h)
    return
  }
  const wasComplete = game.isHoleComplete(h)
  game.setScore(p.id, h, n)
  track('hole_scored', { hole: h, strokes: n })
  trackGameCompleteIfDone()
  if (!wasComplete && game.isHoleComplete(h) && h < 18) {
    clearTimeout(advanceTimer)
    advanceTimer = setTimeout(() => {
      if (game.currentHole === h) goHole(h + 1)
    }, 650)
  }
}

function finish() {
  if (game.isGameComplete) router.push(rankingPath.value)
  else {
    const open = game.firstOpenHole
    goHole(open)
  }
}

const holeInfo = useHoleInfo()
const showInfo = ref(false)
function openInfo() {
  showInfo.value = true
  holeInfo.load()
  track('hole_info_open', { hole: hole.value })
}

function openVideo() {
  showVideo.value = true
  track('video_view', { hole: hole.value })
}

async function confirmReset() {
  const ok = await confirmDialog({
    text:
      'Sämtliche Daten vom aktuellen Spiel werden gelöscht. Willst du das Spiel wirklich zurücksetzen?',
    confirmText: 'Zurücksetzen',
    danger: true,
  })
  if (!ok) return
  game.resetGame()
  router.push('/')
}

/* ---------- bottom sheet ---------- */
const PEEK = 74
const sheet = ref(null)
const open = ref(false)
const dragging = ref(false)
const closedOffset = ref(0)
const dragOffset = ref(null)
let startY = 0
let startOffset = 0
let moved = 0

function measure() {
  closedOffset.value = Math.max(0, (sheet.value?.offsetHeight || 0) - PEEK)
}

const sheetOffset = computed(() => {
  if (dragOffset.value !== null) return dragOffset.value
  return open.value ? 0 : closedOffset.value
})

function dragStart(e) {
  measure()
  dragging.value = true
  startY = e.clientY
  startOffset = open.value ? 0 : closedOffset.value
  moved = 0
  e.currentTarget.setPointerCapture?.(e.pointerId)
}
function dragMove(e) {
  if (!dragging.value) return
  const dy = e.clientY - startY
  moved = Math.max(moved, Math.abs(dy))
  dragOffset.value = Math.min(closedOffset.value, Math.max(0, startOffset + dy))
}
function dragEnd() {
  if (!dragging.value) return
  dragging.value = false
  const end = dragOffset.value ?? startOffset
  const delta = end - startOffset // negative = dragged up
  if (moved < 6) open.value = !open.value
  else if (delta < -40) open.value = true
  else if (delta > 40) open.value = false
  else open.value = end < closedOffset.value / 2
  dragOffset.value = null
}

onMounted(async () => {
  if (route.query.share) router.replace({ query: {} })
  await nextTick()
  scrollToHole(game.currentHole, false)
  measure()
  window.addEventListener('resize', measure)
})
// When the host finishes the game, everybody lands on the podium.
const stopFinishWatch = isLive
  ? watch(
      () => game.isFinished,
      (done) => {
        if (done) router.push(rankingPath.value)
      },
    )
  : null
onBeforeUnmount(() => {
  stopFinishWatch?.()
  clearTimeout(advanceTimer)
  window.removeEventListener('resize', measure)
})
</script>

<style scoped>
@reference "../style.css";

.play {
  height: calc(100dvh - var(--tabbar));
  display: flex;
  flex-direction: column;
  max-width: 36rem;
  margin: 0 auto;
  overflow: hidden;
}
.top {
  padding: max(0.75rem, env(safe-area-inset-top, 0px)) 1rem 0.5rem;
}

/* live status */
.livebar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 1rem 0.35rem;
  font-size: 0.72rem;
  font-weight: 700;
}
.conn { display: inline-flex; align-items: center; gap: 6px; }
.conn i { width: 8px; height: 8px; border-radius: 9999px; background: #3ddc97; box-shadow: 0 0 8px #3ddc97; }
.conn-live { color: #3ddc97; }
.conn-syncing { color: #ffd23f; }
.conn-syncing i { background: #ffd23f; box-shadow: 0 0 8px #ffd23f; }
.conn-offline { color: #ff8b84; }
.conn-offline i { background: #ff5a4f; box-shadow: 0 0 8px #ff5a4f; }
.livenote {
  margin: 0 1rem 0.4rem;
  padding: 0.5rem 0.75rem;
  border-radius: 1rem;
  font-size: 0.8rem;
  background: rgba(229, 50, 43, 0.18);
  box-shadow: inset 0 0 0 1px rgba(229, 50, 43, 0.4);
}
.livenote-sun { background: rgba(255, 210, 63, 0.12); box-shadow: inset 0 0 0 1px rgba(255, 210, 63, 0.35); color: #ffd23f; }

/* progress segments */
.segs {
  display: grid;
  grid-template-columns: repeat(18, 1fr);
  gap: 3px;
  margin-top: 0.85rem;
}
.seg {
  height: 22px;
  position: relative;
  background: none;
  border: 0;
  padding: 0;
}
.seg::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  top: 9px;
  height: 5px;
  border-radius: 9999px;
  background: rgba(255, 255, 255, 0.14);
  transition: background 0.3s, height 0.25s, top 0.25s, box-shadow 0.25s;
}
.seg-partial::after { background: rgba(255, 210, 63, 0.45); }
.seg-done::after { background: #3ddc97; }
.seg-current::after {
  background: #ffd23f;
  top: 7px;
  height: 9px;
  box-shadow: 0 0 12px rgba(255, 210, 63, 0.7);
}

/* swipe track */
.scroller {
  flex: 1;
  min-height: 0;
  display: flex;
  overflow-x: auto;
  overflow-y: hidden;
  scroll-snap-type: x mandatory;
  overscroll-behavior-x: contain;
}
.slide {
  flex: 0 0 100%;
  width: 100%;
  scroll-snap-align: center;
  scroll-snap-stop: always;
  overflow-y: auto;
  padding: 0.25rem 1rem calc(74px + 1rem);
}
.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 0 0.4rem;
}
.hole-num {
  font-family: var(--font-display);
  font-weight: 700;
  font-size: 4.75rem;
  line-height: 0.95;
  letter-spacing: -0.05em;
  background: linear-gradient(180deg, #ffffff 30%, #ffd23f);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  text-shadow: 0 8px 40px rgba(255, 210, 63, 0.25);
}
.arrow {
  height: 52px;
  width: 52px;
  border-radius: 9999px;
  display: grid;
  place-items: center;
  color: rgba(255, 255, 255, 0.85);
  background: rgba(255, 255, 255, 0.08);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.1);
  transition: transform 0.15s, opacity 0.2s;
}
.arrow:active { transform: scale(0.88); }
.arrow:disabled { opacity: 0.2; }

.rows { display: grid; gap: 0.5rem; }
.row { padding: 0.55rem 0.65rem 0.6rem; }
.cur {
  min-width: 2.4rem;
  text-align: center;
  font-family: var(--font-display);
  font-weight: 700;
  font-size: 2rem;
  line-height: 1;
  color: var(--c);
}
.cur-empty { color: rgba(255, 255, 255, 0.25); }

.pad {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 5px;
  margin-top: 0.5rem;
}
.num {
  height: 43px;
  border-radius: 0.85rem;
  font-family: var(--font-display);
  font-weight: 700;
  font-size: 1.25rem;
  color: rgba(255, 255, 255, 0.9);
  background: rgba(255, 255, 255, 0.09);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.08);
  transition: transform 0.12s, background 0.2s, color 0.2s, box-shadow 0.2s;
}
.num:active { transform: scale(0.88); }
.num-max { color: #ff8b84; box-shadow: inset 0 0 0 1px rgba(229, 50, 43, 0.45); }
.num-on {
  background: var(--c);
  color: #07110b;
  box-shadow: 0 6px 18px color-mix(in oklab, var(--c) 45%, transparent);
  animation: pop-in 0.25s cubic-bezier(0.3, 1.6, 0.5, 1);
}

.hint {
  margin-top: 0.55rem;
  text-align: center;
  font-size: 0.72rem;
  color: rgba(255, 255, 255, 0.4);
}
.hint b { color: #ff8b84; }
.foot { display: flex; gap: 0.5rem; margin-top: 0.6rem; }
.foot .btn { padding-top: 0.75rem; padding-bottom: 0.75rem; font-size: 0.95rem; }
.pill {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.5rem 0.85rem;
  border-radius: 9999px;
  background: rgba(255, 255, 255, 0.09);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.1);
  font-size: 0.8rem;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.85);
}
.pill:active { transform: scale(0.94); }
.pill-sun { background: #ffd23f; color: #07110b; box-shadow: 0 6px 20px rgba(255, 210, 63, 0.35); }

/* bottom sheet */
.backdrop {
  position: fixed;
  inset: 0;
  z-index: 20;
  background: rgba(0, 0, 0, 0.5);
  -webkit-backdrop-filter: blur(3px);
  backdrop-filter: blur(3px);
  animation: fade 0.2s ease;
}
@keyframes fade { from { opacity: 0; } }
.sheet {
  position: fixed;
  z-index: 30;
  left: 0;
  right: 0;
  bottom: var(--tabbar);
  margin: 0 auto;
  max-width: 36rem;
  height: min(68dvh, 540px);
  display: flex;
  flex-direction: column;
  border-radius: 1.75rem 1.75rem 0 0;
  background: rgba(10, 26, 16, 0.92);
  -webkit-backdrop-filter: blur(24px);
  backdrop-filter: blur(24px);
  box-shadow: 0 -12px 40px rgba(0, 0, 0, 0.5), inset 0 1px 0 rgba(255, 255, 255, 0.14);
  transition: transform 0.38s cubic-bezier(0.2, 0.9, 0.25, 1);
}
.sheet.dragging { transition: none; }
.grab {
  height: 74px;
  flex-shrink: 0;
  padding: 0.5rem 1rem 0;
  touch-action: none;
  cursor: grab;
}
.bar {
  display: block;
  margin: 0 auto 0.55rem;
  height: 5px;
  width: 44px;
  border-radius: 9999px;
  background: rgba(255, 255, 255, 0.28);
}
.peek { display: flex; align-items: center; gap: 0.45rem; overflow-x: auto; touch-action: pan-x; }
.chipmini {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  flex-shrink: 0;
  padding: 0.4rem 0.7rem;
  border-radius: 9999px;
  background: rgba(255, 255, 255, 0.09);
  font-size: 0.82rem;
  font-weight: 700;
  white-space: nowrap;
}
.chipmini b { color: #ffd23f; }
.chipmini i { width: 8px; height: 8px; border-radius: 9999px; }
.chipmini em { font-style: normal; font-family: var(--font-display); color: #fff; margin-left: 0.15rem; }
.sheet-body { flex: 1; min-height: 0; overflow-y: auto; padding: 0.5rem 1rem 1.25rem; }
.lb {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.6rem 0.8rem;
  border-radius: 1rem;
  background: rgba(255, 255, 255, 0.06);
}
.lb-first { background: rgba(255, 210, 63, 0.14); box-shadow: inset 0 0 0 1px rgba(255, 210, 63, 0.35); }
.rk {
  width: 1.4rem;
  text-align: center;
  font-family: var(--font-display);
  font-weight: 700;
  color: #ffd23f;
}

.info-btn {
  display: inline-grid;
  place-items: center;
  height: 28px;
  width: 28px;
  border-radius: 9999px;
  color: #ffd23f;
  background: rgba(255, 210, 63, 0.14);
  box-shadow: inset 0 0 0 1px rgba(255, 210, 63, 0.35);
  transition: transform 0.15s;
}
.info-btn:active { transform: scale(0.9); }

/* video modal */
.modal {
  position: fixed;
  inset: 0;
  z-index: 50;
  display: grid;
  place-items: center;
  padding: 1rem;
  background: rgba(0, 0, 0, 0.75);
  -webkit-backdrop-filter: blur(6px);
  backdrop-filter: blur(6px);
}
.modal-card {
  width: 100%;
  max-width: 24rem;
  padding: 1rem;
  border-radius: 1.75rem;
  background: #0d1f14;
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.1), 0 30px 80px rgba(0, 0, 0, 0.6);
}
</style>
