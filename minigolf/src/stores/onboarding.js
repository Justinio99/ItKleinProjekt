import { defineStore } from 'pinia'
import { readSeen, writeSeen } from '../lib/onboarding'
import { usageOnboarding } from '../lib/usage'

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
      usageOnboarding('open')
    },
    openManual() {
      this.source = 'manual'
      this.open = true
      usageOnboarding('open')
    },
    /**
     * Closes the guide and remembers it on this device.
     * @param {'complete'|'skip'} reason
     */
    close(reason = 'skip') {
      if (!this.open) return
      this.open = false
      writeSeen()
      usageOnboarding(reason === 'complete' ? 'complete' : 'skip')
    },
    hasSeen() {
      return readSeen()
    },
  },
})
