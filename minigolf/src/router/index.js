import { usageView } from '../lib/usage'
import { createRouter, createWebHistory } from 'vue-router'
import { resolveRole } from '../composables/useRole'
import { useGameStore } from '../stores/game'
import { useLiveStore } from '../stores/live'
import { useRoleStore } from '../stores/role'
import { normalizeCode } from '../lib/live'

const routes = [
  { path: '/', name: 'start', component: () => import('../views/StartView.vue') },
  { path: '/neu', name: 'setup', component: () => import('../views/SetupView.vue') },
  { path: '/login', name: 'login', component: () => import('../views/LoginView.vue') },
  {
    path: '/passwort-vergessen',
    name: 'password-reset',
    component: () => import('../views/PasswordResetView.vue'),
  },
  {
    path: '/konto',
    name: 'account',
    component: () => import('../views/AccountView.vue'),
    meta: { can: 'account' },
  },
  {
    path: '/mitglieder-bestaetigen',
    name: 'member-claims',
    component: () => import('../views/MemberClaimsView.vue'),
    meta: { can: 'account' },
  },
  { path: '/signup', name: 'signup', component: () => import('../views/SignupView.vue') },
  {
    path: '/Traks',
    name: 'play',
    component: () => import('../views/PlayView.vue'),
    meta: { requiresGame: true },
  },
  { path: '/spiel', redirect: '/Traks' },
  {
    path: '/ranking',
    name: 'ranking',
    component: () => import('../views/RankingView.vue'),
    meta: { requiresGame: true },
  },
  {
    path: '/statistik',
    name: 'statistik',
    component: () => import('../views/StatsView.vue'),
    meta: { can: 'stats' },
  },
  { path: '/chart', redirect: '/statistik' },
  // Club tournaments (MBM-4)
  {
    path: '/turniere',
    name: 'turniere',
    component: () => import('../views/TournamentsView.vue'),
    meta: { can: 'tournament.view' },
  },
  {
    path: '/turniere/neu',
    name: 'turnier-neu',
    component: () => import('../views/TournamentEditView.vue'),
    meta: { can: 'tournament.manage' },
  },
  {
    path: '/turniere/:id',
    name: 'turnier',
    component: () => import('../views/TournamentDetailView.vue'),
    meta: { can: 'tournament.view' },
  },
  {
    // Live leaderboard + big-screen mode (needs a login: reads need isAccount() in the rules)
    path: '/turniere/:id/live',
    name: 'turnier-live',
    component: () => import('../views/TournamentLiveView.vue'),
    meta: { can: 'tournament.view' },
  },
  {
    path: '/turniere/:id/bearbeiten',
    name: 'turnier-bearbeiten',
    component: () => import('../views/TournamentEditView.vue'),
    meta: { can: 'tournament.manage' },
  },
  // Head-to-head («Direktvergleich»): me vs. one opted-in club member (publicStats only)
  {
    path: '/vergleich/:uid?',
    name: 'vergleich',
    component: () => import('../views/HeadToHeadView.vue'),
    meta: { can: 'compare' },
  },
  // Seasons / Jahreswertung: the ranking itself lives on /turniere (tab "Jahreswertung")
  {
    path: '/saisons/neu',
    name: 'saison-neu',
    component: () => import('../views/SeasonEditView.vue'),
    meta: { can: 'tournament.manage' },
  },
  {
    path: '/saisons/:id/bearbeiten',
    name: 'saison-bearbeiten',
    component: () => import('../views/SeasonEditView.vue'),
    meta: { can: 'tournament.manage' },
  },
  {
    path: '/admin/rollen',
    name: 'rollen',
    component: () => import('../views/RolesView.vue'),
    meta: { can: 'roles.manage' },
  },
  // Hole info (Bahn-Infos): the overview is public (course info), editing is admin only.
  // Practice mode (Trainingsmodus): local-only, available for guests too
  { path: '/training', name: 'training', component: () => import('../views/PracticeView.vue') },
  { path: '/bahnen', name: 'bahnen', component: () => import('../views/HolesView.vue') },
  {
    path: '/admin/bahnen',
    name: 'bahnen-bearbeiten',
    component: () => import('../views/HoleEditView.vue'),
    meta: { can: 'holes.edit' },
  },
  {
    path: '/admin/bahnen/:n(\\d+)/linie',
    name: 'bahn-linie-bearbeiten',
    component: () => import('../views/HoleLineEditView.vue'),
    meta: { requiresAuth: true }, // members: local draft; admins: also «Für alle speichern»
  },
  {
    path: '/anmelden-erforderlich',
    name: 'gast-hinweis',
    component: () => import('../views/GuestPromptView.vue'),
  },
  {
    path: '/admin/statistik',
    name: 'admin-statistik',
    component: () => import('../views/UsageStatsView.vue'),
    meta: { can: 'usage.view' },
  },
  // Member management (admin only) and the screen for locked accounts
  {
    path: '/admin/mitglieder',
    name: 'mitglieder',
    component: () => import('../views/MembersView.vue'),
    meta: { can: 'members.manage' },
  },
  {
    path: '/admin/mitglieder/:uid',
    name: 'mitglied',
    component: () => import('../views/MemberDetailView.vue'),
    meta: { can: 'members.manage' },
  },
  { path: '/gesperrt', name: 'gesperrt', component: () => import('../views/LockedView.vue') },
  { path: '/join/:code?', name: 'join', component: () => import('../views/JoinView.vue') },
  {
    path: '/live/:code',
    name: 'live-play',
    component: () => import('../views/PlayView.vue'),
    meta: { live: true },
  },
  {
    path: '/live/:code/ranking',
    name: 'live-ranking',
    component: () => import('../views/RankingView.vue'),
    meta: { live: true },
  },
  { path: '/gameinfo', name: 'gameinfo', component: () => import('../views/RulesView.vue') },
  { path: '/datenschutz', name: 'datenschutz', component: () => import('../views/PrivacyView.vue') },
  { path: '/:pathMatch(.*)*', redirect: '/' },
]

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior: () => ({ top: 0 }),
})

// Locked accounts (locks/{uid}) only see the "Konto gesperrt" screen, login, privacy and their own account.
const LOCKED_ALLOWED = new Set(['gesperrt', 'login', 'datenschutz', 'account'])

router.beforeEach(async (to) => {
  if (useRoleStore().locked && !LOCKED_ALLOWED.has(to.name)) return { name: 'gesperrt' }
  if (to.name === 'gesperrt') {
    const roles = await resolveRole()
    if (roles.role === 'gast') return { name: 'start' } // nothing to see without an account
  }
  // Role check (central, see lib/roles.js): guests get a friendly "Melde dich an, um …" page.
  const action = to.meta.can
  if (action || to.meta.requiresAuth) {
    const roles = await resolveRole()
    if (roles.role === 'gast') {
      return { name: 'gast-hinweis', query: { feature: action || 'account', redirect: to.fullPath } }
    }
    if (roles.locked && !LOCKED_ALLOWED.has(to.name)) return { name: 'gesperrt' }
    if (action && !roles.can(action)) return { name: 'start' }
  }
  if (to.meta.live) {
    const code = normalizeCode(to.params.code)
    if (!code) return { name: 'join' }
    const live = useLiveStore()
    try {
      await live.connect(code)
    } catch {
      return { name: 'join', params: { code } }
    }
    // Only people who joined (or the host) may score; others see the join screen first.
    if (to.name === 'live-play') {
      if (live.isFinished) return { name: 'live-ranking', params: { code } }
      if (!live.isMember) return { name: 'join', params: { code } }
    }
    return true
  }
  if (to.meta.requiresGame) {
    const game = useGameStore()
    if (!game.hasGame) return { name: 'start' }
  }
  return true
})

// Anonymous usage statistics: only the route NAME is counted (never params / query / join codes).
router.afterEach((to, from, failure) => {
  if (!failure) usageView(to.name)
})

export default router
