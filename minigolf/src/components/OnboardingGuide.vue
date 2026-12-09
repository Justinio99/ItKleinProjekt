<template>
  <Teleport to="body">
    <transition name="ob">
      <div
        v-if="onboarding.open"
        ref="root"
        class="ob-overlay"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ob-title"
        tabindex="-1"
        data-testid="onboarding"
        @keydown="onKeydown"
      >
        <div class="ob-bg" aria-hidden="true"></div>

        <!-- Top bar: label + always visible skip -->
        <header class="ob-top">
          <span class="ob-label">
            <img :src="logo" alt="" class="h-7 w-7 rounded-full ring-1 ring-white/20" />
            Was ist neu
          </span>
          <button
            type="button"
            class="ob-skip"
            data-testid="onboarding-skip"
            @click="finish('skip')"
          >Überspringen</button>
        </header>

        <!-- Slides (swipeable) -->
        <div
          class="ob-viewport"
          ref="viewport"
          @pointerdown="onPointerDown"
          @pointerup="onPointerUp"
        >
          <div
            class="ob-track"
            :class="{ dragging }"
            :style="{ transform: `translate3d(calc(${-index * 100}% + ${dragX}px), 0, 0)` }"
          >
            <section
              v-for="(s, i) in slides"
              :key="s.key"
              class="ob-slide"
              :aria-hidden="i === index ? undefined : 'true'"
              :inert="i === index ? undefined : true"
              :data-testid="`onboarding-slide-${i + 1}`"
            >
              <div class="ob-visual" aria-hidden="true">
                <div class="ob-glow" :style="{ background: s.glow }"></div>
                <div class="ob-badge" :style="{ '--accent': s.accent }">
                  <img v-if="s.logo" :src="logo" alt="" class="h-[62%] w-[62%] rounded-full" />
                  <span v-else-if="s.emoji" class="text-[4.2rem] leading-none">{{ s.emoji }}</span>
                  <AppIcon v-else :name="s.icon" :size="76" />
                </div>
                <span v-for="(d, di) in s.deco" :key="di" class="ob-deco" :class="`ob-deco-${di}`">{{ d }}</span>
              </div>

              <!-- Mini navigation preview on the welcome slide -->
              <div v-if="s.nav" class="ob-nav" aria-hidden="true">
                <span v-for="t in NAV" :key="t.label" class="ob-nav-item" :class="{ on: t.on }">
                  <AppIcon :name="t.icon" :size="18" />
                  <small>{{ t.label }}</small>
                </span>
              </div>

              <p class="kicker mt-6 !text-sun">{{ s.kicker }}</p>
              <h2 :id="i === index ? 'ob-title' : undefined" class="mt-1.5 font-display text-[2rem] font-bold leading-[1.05]">
                {{ s.title }}
              </h2>
              <p class="mt-3 max-w-sm text-[15px] leading-relaxed text-white/70">{{ s.text }}</p>

              <!-- Install slide: use the existing PWA install logic -->
              <template v-if="s.install">
                <button
                  v-if="installMode === 'prompt'"
                  type="button"
                  class="btn btn-ghost mt-4 !py-2.5"
                  @click="install"
                >
                  <AppIcon name="download" :size="18" /> Jetzt installieren
                </button>
                <p v-else-if="installMode === 'ios'" class="ob-hint mt-4">
                  <AppIcon name="share" :size="16" class="inline -mt-0.5 text-sun" />
                  Auf dem iPhone: in Safari auf <b class="text-white">Teilen</b> tippen, dann auf
                  <b class="text-white">«Zum Home-Bildschirm»</b>.
                </p>
                <p v-else-if="standalone" class="ob-hint mt-4">
                  <AppIcon name="check" :size="16" class="inline -mt-0.5 text-mint" />
                  Du nutzt die App bereits vom Home-Bildschirm. 🎉
                </p>
              </template>

              <router-link
                v-if="s.link"
                :to="s.link.to"
                class="ob-try mt-4"
                @click="tryFeature(s)"
              >
                {{ s.link.label }} <AppIcon name="right" :size="16" />
              </router-link>
            </section>
          </div>
        </div>

        <p class="sr-only" aria-live="polite">Folie {{ index + 1 }} von {{ slides.length }}: {{ slides[index].title }}</p>

        <!-- Bottom controls -->
        <footer class="ob-bottom">
          <div class="ob-dots" role="tablist" aria-label="Folien">
            <button
              v-for="(s, i) in slides"
              :key="s.key"
              type="button"
              class="ob-dot"
              :class="{ on: i === index }"
              role="tab"
              :aria-selected="i === index"
              :aria-label="`Folie ${i + 1}: ${s.title}`"
              @click="go(i)"
            ></button>
          </div>
          <div class="ob-actions">
            <button
              type="button"
              class="btn btn-ghost ob-back"
              :disabled="index === 0"
              data-testid="onboarding-back"
              @click="go(index - 1)"
            >
              <AppIcon name="left" :size="18" /> Zurück
            </button>
            <button
              v-if="!isLast"
              type="button"
              class="btn btn-sun ob-next"
              data-testid="onboarding-next"
              @click="go(index + 1)"
            >
              Weiter <AppIcon name="right" :size="18" />
            </button>
            <button
              v-else
              type="button"
              class="btn btn-sun ob-next"
              data-testid="onboarding-done"
              @click="finish('complete')"
            >
              Los geht's <AppIcon name="right" :size="18" />
            </button>
          </div>
        </footer>
      </div>
    </transition>
  </Teleport>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import logo from '../assets/logo-mcbern.png'
import { useOnboardingStore } from '../stores/onboarding'
import { clampIndex, swipeDirection } from '../lib/onboarding'
import { installMode, isStandalone, promptInstall } from '../lib/pwa'
import { track } from '../lib/analytics'

const onboarding = useOnboardingStore()

const NAV = [
  { icon: 'home', label: 'Start', on: true },
  { icon: 'chart', label: 'Statistik' },
  { icon: 'trophy', label: 'Turniere' },
  { icon: 'user', label: 'Konto' },
]

// Slide texts: names and places match the app (Start page, tab bar, Statistik tabs, Turniere tabs).
const slides = [
  {
    key: 'welcome',
    kicker: 'Neu gestaltet',
    title: 'Willkommen in der neuen App',
    text: 'Minigolf Bern-Waldau hat ein neues Design. Unten findest du die Navigation: Start, Statistik, Turniere und Konto. Alles Weitere erreichst du über die Startseite.',
    logo: true,
    nav: true,
    accent: '#ffd23f',
    glow: 'rgba(255, 210, 63, 0.35)',
    deco: ['✨', '⛳'],
  },
  {
    key: 'play',
    kicker: 'Spielen',
    title: 'Runden zählen & live teilen',
    text: 'Tippe «Neues Spiel» und trage die Schläge pro Bahn mit einem Tipp ein. Per QR-Code spielst du gemeinsam auf mehreren Handys, und alle sehen dieselben Resultate live.',
    icon: 'flag',
    accent: '#3ddc97',
    glow: 'rgba(61, 220, 151, 0.32)',
    deco: ['🏌️', '📱'],
  },
  {
    key: 'stats',
    kicker: 'Statistik & Abzeichen',
    title: 'Deine Entwicklung im Blick',
    text: 'Eingeloggt siehst du unter Statistik deinen Verlauf, eine Bahnen-Heatmap und deine Rekorde. Im Tab «Abzeichen» sammelst du Auszeichnungen für Leistung, Ausdauer und Entdecken.',
    icon: 'medal',
    accent: '#ffd23f',
    glow: 'rgba(255, 210, 63, 0.32)',
    deco: ['🏅', '📈'],
    link: { to: { path: '/statistik', query: { tab: 'badges' } }, label: 'Abzeichen ansehen' },
  },
  {
    key: 'practice',
    kicker: 'Üben',
    title: 'Trainingsmodus & Bahn-Infos',
    text: 'Im Training übst du einzelne Bahnen und siehst Ass-Quote und Trend – ohne Wertung. Unter «Bahnen» findest du zu jeder Bahn Foto, Tipp und den Klub-Schnitt.',
    emoji: '🏋️',
    accent: '#3ddc97',
    glow: 'rgba(61, 220, 151, 0.3)',
    deco: ['🚩', '💡'],
    link: { to: '/training', label: 'Training ausprobieren' },
  },
  {
    key: 'compare',
    kicker: 'Klub',
    title: 'Direktvergleich & Klub-Rangliste',
    text: 'Unter Statistik im Tab «Klub» tippst du auf ein Mitglied und vergleichst dich Kopf an Kopf: Durchschnitt, beste Runde, Asse und jede der 18 Bahnen.',
    icon: 'users',
    accent: '#ffd23f',
    glow: 'rgba(229, 50, 43, 0.28)',
    deco: ['⚔️', '📊'],
    link: { to: '/vergleich', label: 'Direktvergleich öffnen' },
  },
  {
    key: 'tournaments',
    kicker: 'Wettkampf',
    title: 'Turniere, Live-Rangliste & Jahreswertung',
    text: 'Melde dich für Klubturniere an und verfolge die Live-Rangliste. Deine Turnierrunde bestätigt ein Zähler. Im Tab «Jahreswertung» siehst du den Stand über die ganze Saison.',
    icon: 'trophy',
    accent: '#ffd23f',
    glow: 'rgba(255, 210, 63, 0.34)',
    deco: ['🥇', '📡'],
    link: { to: '/turniere', label: 'Turniere ansehen' },
  },
  {
    key: 'install',
    kicker: 'Immer dabei',
    title: 'App installieren',
    text: 'Leg die App auf deinen Home-Bildschirm: Sie startet im Vollbild wie eine richtige App und funktioniert auf der Anlage auch ohne Netz.',
    icon: 'download',
    install: true,
    accent: '#3ddc97',
    glow: 'rgba(61, 220, 151, 0.32)',
    deco: ['📲', '🔌'],
  },
]

const index = ref(0)
const isLast = computed(() => index.value === slides.length - 1)
const standalone = computed(() => isStandalone())
const root = ref(null)
const viewport = ref(null)
let lastFocused = null

function go(i) {
  index.value = clampIndex(i, slides.length)
}

function finish(reason) {
  onboarding.close(reason, index.value + 1)
}

function tryFeature(s) {
  track('onboarding_try', { slide: s.key })
  finish('complete')
}

async function install() {
  const outcome = await promptInstall()
  track('pwa_install_prompt', { outcome, source: 'onboarding' })
}

// ---- swipe ------------------------------------------------------------------------------------
// Touch events (not pointer events): on touch screens the browser cancels the pointer stream
// (pointercancel) as soon as it treats the gesture as a pan, so pointerup never arrives.
const dragX = ref(0)
const dragging = ref(false)
let startX = 0
let startY = 0
let touching = false
let viewportEl = null

function onTouchStart(e) {
  if (e.touches.length !== 1) return
  touching = true
  startX = e.touches[0].clientX
  startY = e.touches[0].clientY
  dragging.value = true
}
function onTouchMove(e) {
  if (!touching || e.touches.length !== 1) return
  const dx = e.touches[0].clientX - startX
  const dy = e.touches[0].clientY - startY
  if (Math.abs(dx) <= Math.abs(dy)) return
  // Keep a horizontal swipe for the slides: stops the browser's swipe-back navigation.
  if (e.cancelable) e.preventDefault()
  // resistance at the ends
  const atStart = index.value === 0 && dx > 0
  const atEnd = isLast.value && dx < 0
  dragX.value = atStart || atEnd ? dx / 3 : dx
}
function onTouchEnd(e) {
  if (!touching) return
  const t = e.changedTouches[0]
  const dir = t ? swipeDirection(t.clientX - startX, t.clientY - startY) : 0
  resetSwipe()
  if (dir) go(index.value + dir)
}
function resetSwipe() {
  touching = false
  dragging.value = false
  dragX.value = 0
}

// Mouse drag (desktop)
let mouseDown = false
function onPointerDown(e) {
  if (e.pointerType !== 'mouse' || e.button !== 0) return
  mouseDown = true
  startX = e.clientX
  startY = e.clientY
}
function onPointerUp(e) {
  if (!mouseDown || e.pointerType !== 'mouse') return
  mouseDown = false
  const dir = swipeDirection(e.clientX - startX, e.clientY - startY)
  if (dir) go(index.value + dir)
}

// ---- keyboard + focus trap ----------------------------------------------------------------------
const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"]), input, select, textarea'

function focusables() {
  if (!root.value) return []
  return [...root.value.querySelectorAll(FOCUSABLE)].filter(
    (el) => !el.closest('[inert]') && el.offsetParent !== null,
  )
}

function onKeydown(e) {
  if (e.key === 'Escape') {
    e.preventDefault()
    finish('skip')
  } else if (e.key === 'ArrowRight') {
    e.preventDefault()
    if (!isLast.value) go(index.value + 1)
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault()
    go(index.value - 1)
  } else if (e.key === 'Tab') {
    const list = focusables()
    if (!list.length) {
      e.preventDefault()
      root.value?.focus()
      return
    }
    const first = list[0]
    const last = list[list.length - 1]
    const active = document.activeElement
    if (e.shiftKey && (active === first || active === root.value || !root.value.contains(active))) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && (active === last || !root.value.contains(active))) {
      e.preventDefault()
      first.focus()
    }
  }
}

// Keep focus inside if something outside tries to grab it (e.g. a late-loading view).
function onFocusIn(e) {
  if (onboarding.open && root.value && !root.value.contains(e.target)) {
    const list = focusables()
    ;(list[0] || root.value).focus()
  }
}

watch(
  () => onboarding.open,
  async (open) => {
    if (open) {
      lastFocused = document.activeElement
      index.value = 0
      document.documentElement.classList.add('ob-lock')
      document.addEventListener('focusin', onFocusIn)
      await nextTick()
      root.value?.focus()
    } else {
      document.documentElement.classList.remove('ob-lock')
      document.removeEventListener('focusin', onFocusIn)
      if (lastFocused && typeof lastFocused.focus === 'function' && document.contains(lastFocused)) {
        lastFocused.focus()
      }
      lastFocused = null
    }
  },
  { immediate: true },
)

// Non-passive touchmove so a horizontal swipe can be kept from triggering the browser back gesture.
watch(viewport, (el) => {
  if (viewportEl) {
    viewportEl.removeEventListener('touchstart', onTouchStart)
    viewportEl.removeEventListener('touchmove', onTouchMove)
    viewportEl.removeEventListener('touchend', onTouchEnd)
    viewportEl.removeEventListener('touchcancel', resetSwipe)
  }
  viewportEl = el || null
  if (!viewportEl) return
  viewportEl.addEventListener('touchstart', onTouchStart, { passive: true })
  viewportEl.addEventListener('touchmove', onTouchMove, { passive: false })
  viewportEl.addEventListener('touchend', onTouchEnd, { passive: true })
  viewportEl.addEventListener('touchcancel', resetSwipe, { passive: true })
})

onBeforeUnmount(() => {
  document.documentElement.classList.remove('ob-lock')
  document.removeEventListener('focusin', onFocusIn)
})
</script>

<style scoped>
.ob-overlay {
  position: fixed;
  inset: 0;
  z-index: 100; /* above tab bar (40), consent banner (60), sheets (61–80); below dialogs (1200) */
  display: flex;
  flex-direction: column;
  outline: none;
  color: #f2f7f3;
  background: #07120b;
  padding-top: env(safe-area-inset-top, 0px);
  padding-bottom: env(safe-area-inset-bottom, 0px);
  overflow: hidden;
}
.ob-bg {
  position: absolute;
  inset: 0;
  z-index: -1;
  background:
    radial-gradient(120% 70% at 50% -10%, rgba(31, 110, 60, 0.55), transparent 60%),
    radial-gradient(80% 50% at 100% 100%, rgba(229, 50, 43, 0.14), transparent 60%),
    linear-gradient(180deg, #0a1d11 0%, #050b07 100%);
}
.ob-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.9rem 1rem 0.25rem;
}
.ob-label {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.65);
}
.ob-skip {
  min-height: 40px;
  padding: 0.45rem 0.95rem;
  border-radius: 9999px;
  font-size: 0.9rem;
  font-weight: 700;
  color: #fff;
  background: rgba(255, 255, 255, 0.1);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.22);
}
.ob-skip:active { background: rgba(255, 255, 255, 0.18); }

.ob-viewport {
  flex: 1;
  min-height: 0;
  overflow: hidden;
  touch-action: pan-y;
  overscroll-behavior-x: none;
}
.ob-track {
  display: flex;
  height: 100%;
  transition: transform 0.38s cubic-bezier(0.2, 0.9, 0.25, 1);
  will-change: transform;
}
.ob-track.dragging { transition: none; }
.ob-slide {
  flex: 0 0 100%;
  min-width: 0;
  height: 100%;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 0.5rem 1.5rem 1rem;
}

.ob-visual {
  position: relative;
  display: grid;
  place-items: center;
  width: 11.5rem;
  height: 11.5rem;
  flex-shrink: 0;
}
.ob-glow {
  position: absolute;
  inset: -1.5rem;
  border-radius: 9999px;
  filter: blur(38px);
  opacity: 0.9;
}
.ob-badge {
  position: relative;
  display: grid;
  place-items: center;
  width: 9.5rem;
  height: 9.5rem;
  border-radius: 2.4rem;
  color: var(--accent);
  background: linear-gradient(160deg, rgba(255, 255, 255, 0.12), rgba(255, 255, 255, 0.03));
  box-shadow:
    inset 0 0 0 1px rgba(255, 255, 255, 0.16),
    0 24px 50px rgba(0, 0, 0, 0.45);
  -webkit-backdrop-filter: blur(12px);
  backdrop-filter: blur(12px);
}
.ob-deco {
  position: absolute;
  display: grid;
  place-items: center;
  width: 2.9rem;
  height: 2.9rem;
  border-radius: 9999px;
  font-size: 1.45rem;
  background: rgba(10, 26, 16, 0.9);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.16), 0 10px 24px rgba(0, 0, 0, 0.4);
}
.ob-deco-0 { top: 0.2rem; right: -0.4rem; transform: rotate(8deg); }
.ob-deco-1 { bottom: 0.3rem; left: -0.6rem; transform: rotate(-8deg); }

.ob-nav {
  display: flex;
  gap: 2px;
  margin-top: 0.9rem;
  padding: 0.35rem 0.5rem;
  border-radius: 1.1rem;
  background: rgba(7, 18, 11, 0.8);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.12);
}
.ob-nav-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  width: 4.1rem;
  padding: 0.3rem 0;
  border-radius: 0.8rem;
  color: rgba(255, 255, 255, 0.5);
}
.ob-nav-item small { font-size: 0.62rem; font-weight: 700; }
.ob-nav-item.on { color: #ffd23f; background: rgba(255, 210, 63, 0.12); }

.ob-hint {
  max-width: 22rem;
  padding: 0.65rem 0.9rem;
  border-radius: 1rem;
  font-size: 0.85rem;
  line-height: 1.4;
  color: rgba(255, 255, 255, 0.75);
  background: rgba(255, 255, 255, 0.06);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.12);
}
.ob-try {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  min-height: 40px;
  padding: 0.4rem 1rem;
  border-radius: 9999px;
  font-size: 0.9rem;
  font-weight: 700;
  color: #ffd23f;
  background: rgba(255, 210, 63, 0.1);
  box-shadow: inset 0 0 0 1px rgba(255, 210, 63, 0.35);
}

.ob-bottom {
  padding: 0.5rem 1rem 1rem;
}
.ob-dots {
  display: flex;
  justify-content: center;
  gap: 0.45rem;
  padding: 0.4rem 0 0.9rem;
}
.ob-dot {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 9999px;
  background: rgba(255, 255, 255, 0.25);
  transition: width 0.25s, background 0.25s;
}
.ob-dot.on { width: 1.5rem; background: #ffd23f; }
.ob-actions {
  display: grid;
  grid-template-columns: 1fr 1.4fr;
  gap: 0.6rem;
  max-width: 30rem;
  margin: 0 auto;
}
.ob-back:disabled { opacity: 0.35; }
.ob-next { font-size: 1.05rem; }

.ob-enter-active,
.ob-leave-active { transition: opacity 0.28s ease, transform 0.32s cubic-bezier(0.2, 0.9, 0.25, 1); }
.ob-enter-from,
.ob-leave-to { opacity: 0; transform: translateY(18px); }

@media (max-height: 680px) {
  .ob-visual { width: 8.5rem; height: 8.5rem; }
  .ob-badge { width: 7rem; height: 7rem; border-radius: 1.8rem; }
}
@media (min-width: 640px) {
  .ob-slide { padding-left: 3rem; padding-right: 3rem; }
}
</style>

<style>
html.ob-lock,
html.ob-lock body { overflow: hidden; }
</style>
