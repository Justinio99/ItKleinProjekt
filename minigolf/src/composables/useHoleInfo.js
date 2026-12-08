import { computed, watch } from 'vue'
import { useAuthStore } from '../stores/auth'
import { useHolesStore } from '../stores/holes'
import { useStatsStore } from '../stores/stats'
import { useRole } from './useRole'
import { clubHoleStats, holeCounts, ownHoleStats, MIN_CLUB_MEMBERS } from '../lib/holes'

/**
 * Everything the hole cards need: public hole texts for everybody, own + club numbers for
 * logged-in members only (club numbers are aggregated client-side from the opt-in publicStats).
 *   const { hole, club, own, hint, load } = useHoleInfo()
 *   hole(5) -> { number, title, tip, photoUrl, placeholder, par, difficulty }
 */
export function useHoleInfo() {
  const holes = useHolesStore()
  const stats = useStatsStore()
  const auth = useAuthStore()
  const { isMember } = useRole()

  async function load() {
    holes.load()
    if (!isMember.value) return
    await stats.load()
    await stats.loadClub()
  }
  watch(() => [isMember.value, auth.user?.uid], load)

  const clubList = computed(() => (isMember.value ? clubHoleStats(stats.club) : []))
  const ownList = computed(() =>
    isMember.value && stats.loaded ? ownHoleStats(stats.stats, holeCounts(stats.games)) : [],
  )

  const hint = computed(() => {
    if (!isMember.value) return 'Melde dich an, um Klub-Schnitt und deine eigenen Zahlen zu sehen.'
    if (stats.clubLocked) return 'Der Klub-Vergleich ist noch nicht freigeschaltet.'
    if (stats.clubError) return 'Klub-Zahlen konnten nicht geladen werden.'
    return `Klub-Zahlen erscheinen ab ${MIN_CLUB_MEMBERS} Mitgliedern mit Klub-Rangliste.`
  })

  return {
    holes,
    isMember,
    hole: (n) => holes.holes[n - 1],
    club: (n) => clubList.value[n - 1] || null,
    own: (n) => ownList.value[n - 1] || null,
    hint,
    load,
  }
}
