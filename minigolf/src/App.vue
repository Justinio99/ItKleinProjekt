<template>
  <div class="min-h-dvh" :class="{ 'consent-open': consent.bannerOpen }">
    <div class="top-stack">
      <PwaStatus />
      <VerifyBanner />
    </div>
    <router-view v-slot="{ Component }">
      <transition name="page" mode="out-in">
        <component :is="Component" />
      </transition>
    </router-view>
    <TournamentModeBanner />
    <transition name="page">
      <div
        v-if="auth.sessionExpired && route.name !== 'login'"
        class="fixed inset-x-3 top-3 z-50 mx-auto max-w-md rounded-2xl bg-[#1d2a12]/95 px-4 py-3 shadow-xl ring-1 ring-sun/40 backdrop-blur"
        role="alert"
      >
        <p class="text-sm font-bold text-sun">Deine Sitzung ist abgelaufen.</p>
        <p class="text-xs text-white/65">Bitte melde dich erneut an, um Runden zu speichern.</p>
        <div class="mt-2 flex gap-2">
          <router-link :to="{ path: '/login', query: { redirect: route.fullPath } }" class="btn btn-sun !py-2 !px-4 text-sm">Einloggen</router-link>
          <button type="button" class="btn btn-ghost !py-2 !px-4 text-sm" @click="auth.dismissSessionExpired()">Später</button>
        </div>
      </div>
    </transition>
    <TabBar />
    <ConsentBanner />
    <BadgeToast />
    <OnboardingGuide />
  </div>
</template>

<script setup>
import { watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import TabBar from './components/TabBar.vue'
import ConsentBanner from './components/ConsentBanner.vue'
import VerifyBanner from './components/VerifyBanner.vue'
import BadgeToast from './components/BadgeToast.vue'
import PwaStatus from './components/PwaStatus.vue'
import TournamentModeBanner from './components/TournamentModeBanner.vue'
import OnboardingGuide from './components/OnboardingGuide.vue'
import { useConsentStore } from './stores/consent'
import { useAuthStore } from './stores/auth'
import { useBadgesStore, trackFeature } from './stores/badges'
import { useRoleStore } from './stores/role'
import { useRole } from './composables/useRole'
import { setAnalyticsUser } from './lib/analytics'
import { useOnboardingStore } from './stores/onboarding'
import { useGameStore } from './stores/game'
import { useLiveStore } from './stores/live'
import { DEFERRED_ROUTES, readSeen, shouldAutoOpen } from './lib/onboarding'

const route = useRoute()
const router = useRouter()
const consent = useConsentStore()
const auth = useAuthStore()
consent.init()
const badges = useBadgesStore()

// Badge system: follow the logged-in user (guests keep feature use in localStorage and it is
// merged into the account on login); a verified e-mail counts as a feature use.
watch(
  () => [auth.user?.uid || null, auth.user?.emailVerified],
  ([uid, verified]) => {
    badges.setUser(uid)
    if (uid && verified) trackFeature('email_verified')
  },
  { immediate: true },
)

// Loads the role + lock of the logged-in user app-wide; locked accounts are sent to /gesperrt
// (the router guard covers later navigations, this covers the moment the lock becomes known).
const roleStore = useRoleStore()
useRole()
watch(
  () => roleStore.locked,
  (locked) => {
    if (locked && !['gesperrt', 'login', 'datenschutz', 'account'].includes(String(route.name))) {
      router.replace({ name: 'gesperrt' })
    }
  },
  { immediate: true },
)

watch(
  [() => auth.user, () => consent.granted],
  ([user]) => setAnalyticsUser(user),
  { immediate: true },
)

// First-run guide: once per device, only on a normal start. Deep links (QR join, shared game,
// live leaderboard) and running games defer it to the next normal start without marking it seen.
const onboarding = useOnboardingStore()
router.isReady().then(() => {
  const game = useGameStore()
  const live = useLiveStore()
  // A guest opening the live leaderboard is redirected to the guest hint: judge the original target.
  const redirectedFrom = typeof route.redirectedFrom?.name === 'string' ? route.redirectedFrom.name : null
  const show = shouldAutoOpen({
    routeName: redirectedFrom && DEFERRED_ROUTES.has(redirectedFrom) ? redirectedFrom : route.name,
    seen: readSeen(),
    gameActive: game.hasGame && !game.isGameComplete,
    liveActive: Boolean(live.code),
  })
  if (show) onboarding.openAuto()
})
</script>

<style>
/* Offline / update strips + e-mail banner share one sticky slot at the top. */
.top-stack { position: sticky; top: 0; z-index: 35; }
.top-stack > * { position: static !important; }

/* Keep page content scrollable above the consent banner while it is open. */
.consent-open .page { padding-bottom: calc(var(--tabbar) + 17rem); }
</style>

<style>
.page-enter-active,
.page-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}
.page-enter-from {
  opacity: 0;
  transform: translateY(8px);
}
.page-leave-to {
  opacity: 0;
}
</style>
