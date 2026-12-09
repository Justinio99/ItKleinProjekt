import { defineStore } from 'pinia'
import { readSeen, writeSeen } from '../lib/onboarding'
import { track } from '../lib/analytics'

// UI state of the first-run guide. Opened automatically once per device (see App.vue) or
// manually via «Einführung erneut ansehen» (Mein Konto, Reglement).
export const useOnboardingStore = defineStore('onboarding', {
  state: () => ({
    open: false,
    /** 'auto' = first app start, 'manual' = reopened by the user */
    source: 'auto',
  }),
  actions: {
    openAuto() {
      this.source = 'auto'
      this.open = true
      track('onboarding_open', { source: 'auto' })
    },
    openManual() {
      this.source = 'manual'
      this.open = true
      track('onboarding_open', { source: 'manual' })
    },
    /**
     * Closes the guide and remembers it on this device.
     * @param {'complete'|'skip'} reason
     * @param {number} slide 1-based slide the user was on
     */
    close(reason = 'skip', slide = 1) {
      if (!this.open) return
      this.open = false
      writeSeen()
      track(reason === 'complete' ? 'onboarding_complete' : 'onboarding_skip', {
        source: this.source,
        slide,
      })
    },
    hasSeen() {
      return readSeen()
    },
  },
})
