import { defineStore } from 'pinia'
import { readConsent, writeConsent, setAnalyticsConsent } from '../lib/analytics'

export const useConsentStore = defineStore('consent', {
  state: () => ({
    choice: readConsent(), // null = not decided yet
    bannerOpen: false,
  }),
  getters: {
    granted: (s) => s.choice === 'granted',
  },
  actions: {
    init() {
      if (this.choice === 'granted') setAnalyticsConsent(true)
      else if (this.choice === null) this.bannerOpen = true
    },
    decide(granted) {
      this.choice = granted ? 'granted' : 'denied'
      writeConsent(this.choice)
      this.bannerOpen = false
      setAnalyticsConsent(granted)
    },
    openBanner() {
      this.bannerOpen = true
    },
  },
})
