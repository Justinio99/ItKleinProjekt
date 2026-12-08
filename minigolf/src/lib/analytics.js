// Google Analytics (GA4) via the Firebase modular SDK, loaded lazily and ONLY after the user
// gives consent (Consent Mode v2: analytics/ad storage denied by default in index.html).
//
// The measurement ID comes from VITE_FIREBASE_MEASUREMENT_ID (build-time env) or, once a
// Firebase web app with Google Analytics exists, can be added to firebaseConfig below.
// Without a measurement ID analytics stays disabled.

import { firebaseApp, firebaseConfig } from './firebaseApp'

const MEASUREMENT_ID = import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || firebaseConfig.measurementId || ''
export const CONSENT_KEY = 'mcbern.analytics.consent' // 'granted' | 'denied'

let analyticsPromise = null
let consentGranted = false
let currentUser = null // { uid } – only the Firebase uid, never name/email

function gtagSafe(...args) {
  if (typeof window === 'undefined') return
  window.dataLayer = window.dataLayer || []
  if (typeof window.gtag === 'function') window.gtag(...args)
  else window.dataLayer.push(args)
}

/**
 * Join codes (/join/ABCD2345, /live/ABCD2345/…) act like a password for a shared game, so they
 * must never reach Google Analytics: strip them from every path / page_location we send.
 * The same goes for the member id in the admin detail page (/admin/mitglieder/<uid>).
 */
export function sanitizePath(path) {
  return String(path || '')
    .replace(/(\/(?:join|live|admin\/mitglieder)\/)[^/?#]+/g, '$1_')
    .replace(/[?#].*$/, '')
}

function currentPath() {
  return typeof location !== 'undefined' ? sanitizePath(location.pathname) : ''
}

export function readConsent() {
  try {
    const v = localStorage.getItem(CONSENT_KEY)
    return v === 'granted' || v === 'denied' ? v : null
  } catch {
    return null
  }
}

export function writeConsent(value) {
  try {
    localStorage.setItem(CONSENT_KEY, value)
  } catch {
    /* ignore */
  }
}

export function isAnalyticsConfigured() {
  return Boolean(MEASUREMENT_ID)
}

async function getAnalyticsInstance() {
  if (!consentGranted || !MEASUREMENT_ID) return null
  if (!analyticsPromise) {
    analyticsPromise = (async () => {
      const { isSupported, initializeAnalytics, setDefaultEventParameters } = await import('firebase/analytics')
      if (!(await isSupported())) return null
      const inst = initializeAnalytics(firebaseApp, {
        config: {
          measurementId: MEASUREMENT_ID,
          // page views are sent manually on every route change
          send_page_view: false,
        },
      })
      // gtag adds the real URL to every event: override it so join codes are never sent
      setDefaultEventParameters({ page_location: location.origin + currentPath() })
      return inst
    })().catch(() => null)
  }
  return analyticsPromise
}

async function applyUser(a) {
  const { setUserId, setUserProperties } = await import('firebase/analytics')
  setUserId(a, currentUser?.uid || null)
  setUserProperties(a, { logged_in: currentUser ? 'yes' : 'no' })
}

/** Grant or revoke analytics consent. Initialises Analytics lazily on first grant. */
export async function setAnalyticsConsent(granted) {
  consentGranted = Boolean(granted)
  gtagSafe('consent', 'update', {
    analytics_storage: consentGranted ? 'granted' : 'denied',
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
  })
  if (!consentGranted) {
    if (analyticsPromise) {
      const a = await analyticsPromise
      if (a) {
        const { setAnalyticsCollectionEnabled } = await import('firebase/analytics')
        setAnalyticsCollectionEnabled(a, false)
      }
    }
    return
  }
  const a = await getAnalyticsInstance()
  if (a) {
    const { setAnalyticsCollectionEnabled } = await import('firebase/analytics')
    setAnalyticsCollectionEnabled(a, true)
    await applyUser(a)
  }
}

/** Track the logged-in state (Firebase uid only). */
export async function setAnalyticsUser(user) {
  currentUser = user && user.uid ? { uid: user.uid } : null
  if (!consentGranted) return
  const a = await getAnalyticsInstance()
  if (a) await applyUser(a)
}

/** Log a custom event. No-op without consent or measurement ID. */
export async function track(name, params = {}) {
  if (!consentGranted) return
  const a = await getAnalyticsInstance()
  if (!a) return
  const { logEvent } = await import('firebase/analytics')
  logEvent(a, name, params)
}

export async function trackPageView(rawPath, title) {
  const path = sanitizePath(rawPath)
  if (consentGranted && MEASUREMENT_ID) {
    const a = await getAnalyticsInstance()
    if (a) {
      const { setDefaultEventParameters } = await import('firebase/analytics')
      setDefaultEventParameters({ page_location: location.origin + path })
    }
  }
  await track('page_view', {
    page_path: path,
    page_location: typeof location !== 'undefined' ? location.origin + path : path,
    page_title: title || (typeof document !== 'undefined' ? document.title : ''),
  })
}
