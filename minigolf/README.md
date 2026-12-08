# MC Bern Minigolf · Waldau – Scoring App

Vue 3 + Vite rewrite of the Minigolf-Club Bern (Waldau) scoring app.

## Stack

| | Before (master) | Now (modern-vue3) |
|---|---|---|
| Framework | Vue 2.6 | Vue 3.5 |
| Bundler | Webpack 3 (vue-cli webpack template) | Vite 8 |
| State | Vuex 3 | Pinia 4 |
| Router | vue-router 3 | vue-router 4 |
| Styling | SCSS (node-sass) + vue-material / Vuetify 1 (declared) | Tailwind CSS 4 |
| Firebase | firebase 7 (compat API) | firebase 13 (modular API) |
| Charts | vue-chartjs 3 / chart.js 2 | vue-chartjs 5 / chart.js 4 |
| Carousel | vue-flickity | native hole navigation |

## Features

- **Spieler erfassen** – add players, resume or discard a running game (saved in `localStorage`).
- **Score tracking** (`/Traks`) – 18 holes, per-hole navigation (arrows + hole strip), big 1–7 tap
  buttons, automatic advance to the next player, players list with hole score and total,
  optional YouTube hole videos, "Aktuelles Ergebnis" standings, link to the rules.
- **Rangliste** (`/ranking`) – animated podium (3rd → 2nd → 1st rise, count-up scores, crown bounce,
  confetti; respects `prefers-reduced-motion`; replay button), full ranking with shared ranks for ties,
  scorecard, optional saving of your result when logged in.
- **Login / Registrierung** – Firebase Auth (e-mail/password). Signup writes `users/{uid}`
  (`firstname`, `lastname`, `isClubMember`) as before.
- **Statistik** (`/statistik`, login required) – saved games from
  `playedGames/{uid}/{uid}` with interval filter (letzter Monat / 3 Monate / Jahr), summary
  (games, average, best) and chart.
- Local scoring works without login.

The Firestore document layout and field names (`playedGame`, `caclHits`, `userId`, `createdAt`)
are unchanged, so existing saved games keep showing up in the statistics.

## Development

Requires Node.js ≥ 20.19.

```bash
npm install
npm run dev       # http://localhost:3000
npm run build     # production build -> dist/
npm run preview   # preview dist/
npm run lint
```

## Deployment (Firebase Hosting)

`firebase.json` defines two hosting **targets**:

| Target | Site (in `.firebaserc`) | Purpose |
|---|---|---|
| `prod` | `minigolf-club-bern` (default site) | production |
| `test` | `minigolf-club-bern-test` (placeholder – create it first) | test / preview |

Scripts:

```bash
npm run deploy:test   # build + firebase deploy --only hosting:test
npm run deploy:prod   # build + firebase deploy --only hosting:prod
```

### One-time setup for the test deployment

1. Install and log in to the Firebase CLI: `npm i -g firebase-tools && firebase login`
   (or use `firebase login:ci` / a service account for CI).
2. In the Firebase console (project **minigolf-club-bern**) → Hosting → *Add another site*,
   create a site, e.g. `minigolf-club-bern-test`
   (CLI: `firebase hosting:sites:create minigolf-club-bern-test`).
3. If the site id differs, update the `test` entry in `.firebaserc`, or run
   `firebase target:apply hosting test <site-id>`.
4. `npm run deploy:test` → available at `https://<site-id>.web.app`.

Firebase Auth: the test site's domain (`<site-id>.web.app` / `.firebaseapp.com`) is normally an
authorized domain automatically; if login fails with `auth/unauthorized-domain`, add it under
Authentication → Settings → Authorized domains. Test and prod share the same Firestore data.
