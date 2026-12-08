import { computed, watch } from 'vue'
import { useAuthStore } from '../stores/auth'
import { useRoleStore } from '../stores/role'
import { ROLE, ROLE_LABELS } from '../lib/roles'

/**
 * Central role helper.
 *   const { role, can, isGuest, isManager, isAdmin, label } = useRole()
 *   role.value              -> 'gast' | 'mitglied' | 'turnierleiter' | 'admin'
 *   can('tournament.manage') -> boolean   (see ACTIONS in lib/roles.js)
 * Logged-out and anonymous (QR game) users are 'gast'. The role document is read once per login.
 */
export function useRole() {
  const auth = useAuthStore()
  const store = useRoleStore()
  watch(
    () => [auth.user?.uid, auth.user?.isAnonymous],
    () => {
      store.load(auth.user)
    },
    { immediate: true },
  )
  const role = computed(() => store.role)
  return {
    role,
    label: computed(() => ROLE_LABELS[store.role]),
    loading: computed(() => store.loading),
    can: (action) => store.can(action),
    isGuest: computed(() => store.role === ROLE.guest),
    isMember: computed(() => store.role !== ROLE.guest),
    isManager: computed(() => store.can('tournament.manage')),
    isAdmin: computed(() => store.role === ROLE.admin),
    reload: async () => {
      await store.load(null)
      await store.load(auth.user)
    },
  }
}

/** For router guards: waits for auth + role. */
export async function resolveRole() {
  const auth = useAuthStore()
  const store = useRoleStore()
  await auth.ready()
  await store.load(auth.user)
  return store
}
