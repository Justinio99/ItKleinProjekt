import { trackPageView } from '../lib/analytics'
import { createRouter, createWebHistory } from 'vue-router'
import { resolveRole } from '../composables/useRole'
import { useGameStore } from '../stores/game'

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
    path: '/turniere/:id/bearbeiten',
    name: 'turnier-bearbeiten',
    component: () => import('../views/TournamentEditView.vue'),
    meta: { can: 'tournament.manage' },
  },
  {
    path: '/admin/rollen',
    name: 'rollen',
    component: () => import('../views/RolesView.vue'),
    meta: { can: 'roles.manage' },
  },
  {
    path: '/anmelden-erforderlich',
    name: 'gast-hinweis',
    component: () => import('../views/GuestPromptView.vue'),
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

router.beforeEach(async (to) => {
  // Role check (central, see lib/roles.js): guests get a friendly "Melde dich an, um …" page.
  const action = to.meta.can
  if (action || to.meta.requiresAuth) {
    const roles = await resolveRole()
    if (roles.role === 'gast') {
      return { name: 'gast-hinweis', query: { feature: action || 'account', redirect: to.fullPath } }
    }
    if (action && !roles.can(action)) return { name: 'start' }
  }
  if (to.meta.requiresGame) {
    const game = useGameStore()
    if (!game.hasGame) return { name: 'start' }
  }
  return true
})

router.afterEach((to) => {
  trackPageView(to.fullPath)
})

export default router
