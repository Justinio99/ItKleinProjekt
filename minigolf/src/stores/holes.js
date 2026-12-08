import { defineStore } from 'pinia'
import { mergeHoles } from '../lib/holes'
import { useAuthStore } from './auth'
import { assertOnline, readDocs } from '../lib/offline'

const fs = () =>
  Promise.all([import('../lib/firebaseDb'), import('firebase/firestore')]).then(([{ db }, f]) => ({
    db,
    ...f,
  }))

/** Public course info holes/{1..18}. Without data (or while the rules are not live) the placeholders show. */
export const useHolesStore = defineStore('holes', {
  state: () => ({
    docs: {}, // number -> raw doc
    loaded: false,
    loading: false,
    unavailable: false, // holes collection not readable (rules not deployed yet) or offline
  }),
  getters: {
    holes: (s) => mergeHoles(s.docs),
    byNumber() {
      return (n) => this.holes[n - 1]
    },
  },
  actions: {
    async load(force = false) {
      if ((this.loaded && !force) || this.loading) return
      this.loading = true
      try {
        const { db, collection } = await fs()
        const snap = await readDocs(collection(db, 'holes')) // offline: tips/photo URLs from the local cache
        const docs = {}
        snap.docs.forEach((d) => {
          docs[d.id] = d.data()
        })
        this.docs = docs
        this.unavailable = false
        this.loaded = true
      } catch {
        this.unavailable = true
        this.loaded = true
      } finally {
        this.loading = false
      }
    },
    /** Admin only (rules enforce it). `value` comes from validateHoleInput(). */
    async save(number, value) {
      assertOnline()
      const uid = useAuthStore().user?.uid
      if (!uid) throw new Error('Nicht eingeloggt.')
      const { db, doc, setDoc, serverTimestamp } = await fs()
      await setDoc(doc(db, 'holes', String(number)), { ...value, updatedAt: serverTimestamp(), updatedBy: uid })
      await this.load(true)
    },
  },
})
