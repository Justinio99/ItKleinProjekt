import { HOLE_VIDEOS_BY_HOLE } from '../data/holeVideos'

export const HOLE_COUNT = 18
export const MAX_HITS = 7

// Primary YouTube clip per hole (index = hole - 1); full list incl. alternatives: src/data/holeVideos.js
export const HOLE_VIDEOS = Array.from({ length: HOLE_COUNT }, (_, i) => HOLE_VIDEOS_BY_HOLE[i + 1].id)

// Additional login providers. Wired in code but OFF until enabled in the Firebase console
// (see README). Turn on with VITE_ENABLE_GOOGLE_LOGIN=1 / VITE_ENABLE_APPLE_LOGIN=1.
export const AUTH_PROVIDERS = {
  google: import.meta.env.VITE_ENABLE_GOOGLE_LOGIN === '1',
  apple: import.meta.env.VITE_ENABLE_APPLE_LOGIN === '1',
}
