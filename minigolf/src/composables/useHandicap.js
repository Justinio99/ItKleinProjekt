import { computed, ref, shallowRef, watch } from 'vue'
import { useAuthStore } from '../stores/auth'
import { readDocs } from '../lib/offline'
import {
  HANDICAP_CONFIG,
  computeHandicap,
  countedRounds,
  handicapHistory,
} from '../lib/handicap'

// Shared cache so several components / features use one Firestore read per login.
const rounds = shallowRef([]) // raw playedGames docs of the logged-in user
const loading = ref(false)
const error = ref('')
let loadedFor = null
let inflight = null
let inflightUid = null

async function fetchRounds(uid) {
  const [{ db }, { collection }] = await Promise.all([
    import('../lib/firebaseDb'),
    import('firebase/firestore'),
  ])
  // Same path as the statistics: playedGames/{uid}/{uid}/{doc}. Offline: from the local cache.
  const snap = await readDocs(collection(db, 'playedGames', uid, uid))
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
}

/**
 * Handicap of the logged-in user, computed from the saved rounds in Firestore.
 *
 * Usage (other features can plug in):
 *   const { handicap, history, hasHandicap, reload } = useHandicap()
 *   handicap.value.value        → number | null
 *   handicap.value.provisional → boolean
 */
export function useHandicap(config = HANDICAP_CONFIG) {
  const auth = useAuthStore()

  async function reload(force = false) {
    await auth.ready()
    const uid = auth.user?.uid
    if (!uid) {
      rounds.value = []
      loadedFor = null
      return
    }
    if (inflight && inflightUid === uid) return inflight
    if (!force && loadedFor === uid) return
    loading.value = true
    error.value = ''
    inflightUid = uid
    inflight = fetchRounds(uid)
      .then((docs) => {
        if (inflightUid === uid) {
          rounds.value = docs
          loadedFor = uid
        }
      })
      .catch((err) => {
        if (inflightUid === uid) {
          loadedFor = null
          error.value = 'Handicap konnte nicht geladen werden: ' + (err?.message || '')
        }
      })
      .finally(() => {
        if (inflightUid === uid) {
          loading.value = false
          inflight = null
        }
      })
    return inflight
  }

  watch(
    () => auth.user?.uid,
    () => reload(),
    { immediate: true },
  )

  const counted = computed(() => countedRounds(rounds.value, config))
  const handicap = computed(() => computeHandicap(rounds.value, config))
  const history = computed(() => handicapHistory(rounds.value, config))
  const hasHandicap = computed(() => handicap.value.value != null)

  return {
    config,
    loading,
    error,
    rounds: counted,
    handicap,
    history,
    hasHandicap,
    reload: () => reload(true),
  }
}
