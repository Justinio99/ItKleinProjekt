import { trackPageView } from '../lib/analytics'
import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '../stores/auth'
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
    meta: { requiresAuth: true },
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
    meta: { requiresAuth: true },
  },
  { path: '/chart', redirect: '/statistik' },
  // Club tournaments (MBM-4)
  {
    path: '/turniere',
    name: 'turniere',
    component: () => import('../views/TournamentsView.vue'),
    meta: { requiresAuth: true },
  },
  {
    path: '/turniere/neu',
    name: 'turnier-neu',
    component: () => import('../views/TournamentEditView.vue'),
    meta: { requiresAuth: true },
  },
  {
    path: '/turniere/:id',
    name: 'turnier',
    component: () => import('../views/TournamentDetailView.vue'),
    meta: { requiresAuth: true },
  },
  {
    path: '/turniere/:id/bearbeiten',
    name: 'turnier-bearbeiten',
    component: () => import('../views/TournamentEditView.vue'),
    meta: { requiresAuth: true },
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
  if (to.meta.requiresAuth) {
    const authStore = useAuthStore()
    await authStore.ready()
    if (!authStore.isLoggedIn) return { name: 'login', query: { redirect: to.fullPath } }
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
