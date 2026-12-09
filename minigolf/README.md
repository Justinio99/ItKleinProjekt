# Minigolf Bern-Waldau – Scoring App

Vue 3 + Vite rewrite of the Minigolf-Club Bern (Waldau) scoring app.

## Stack

| | Before (master) | Now (modern-vue3) |
|---|---|---|
| Framework | Vue 2.6 | Vue 3.5 |
| Bundler | Webpack 3 (vue-cli webpack template) | Vite 8 |
| State | Vuex 3 | Pinia 4 |
| Router | vue-router 3 | vue-router 4 |
| Styling | SCSS (node-sass) + vue-material / Vuetify 1 (declared) | Tailwind CSS 4, dark theme, bundled fonts (`@fontsource-variable` Space Grotesk + Inter) |
| Firebase | firebase 7 (compat API) | firebase 13 (modular API) |
| Charts | vue-chartjs 3 / chart.js 2 | vue-chartjs 5 / chart.js 4 |
| Carousel | vue-flickity | native scroll-snap swipe between holes |

## UI (redesign-ui)

Dark, native-app-style UI: deep course-green background, MC Bern red/yellow accents, glass cards,
bottom tab bar (Start · Spiel · Statistik · Reglement · Login/Logout), player setup with coloured
avatar chips, one full-screen card per hole (swipe or arrows, 1–7 stroke pad, 18-segment progress bar and
ring, pull-up live leaderboard sheet), animated podium, scorecard with sticky names, dark Chart.js
statistics. Firebase Auth and Firestore are loaded lazily (separate chunks), the main bundle is ~120 kB
(was ~685 kB).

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

## Handicap (feature/handicap) – Vorschlag

The formula is a **proposal** and still has to be confirmed by the club. All parameters are in one
object, `HANDICAP_CONFIG` in `src/lib/handicap.js`:

| Parameter | Default | Meaning |
| --- | --- | --- |
| `referenceScore` | 36 | Course reference (Par 2 × 18 holes) |
| `windowSize` | 8 | Only the last 8 counted rounds are considered |
| `bestOf` | 4 | Of those, the best (lowest) 4 are averaged |
| `minRounds` | 3 | Fewer counted rounds → handicap is "provisorisch" |
| `maxHandicap` / `minHandicap` | 36 / −10 | Caps |
| `decimals` | 1 | Rounding |
| `maxChangePerRound` | `null` | Optional limit on the change per counted round |

**Handicap** = average of the best 4 of the last 8 complete 18-hole rounds − 36, rounded to 1 decimal.
**Netto** = Brutto − Handicap.

- Counted rounds: saved games in `playedGames/{uid}/{uid}` whose legacy `playedGame[0].track` has all
  18 holes marked `played` (if there is no per-hole data, the game is assumed complete).
- UI: handicap card with history chart and explanation sheet "So wird dein Handicap berechnet" on
  **Statistik**; optional manual handicap per player in **Neues Spiel**; **Brutto / Netto** toggle in
  the **Rangliste** (players without a handicap are ranked by their gross score).
- For other features: pure functions in `src/lib/handicap.js` (`computeHandicap`, `handicapHistory`,
  `netScore`, `rankPlayers`, …) and the composable `useHandicap()` (logged-in user's handicap, cached).
- Nothing new is written to Firestore; manual handicaps live only in the local game state.

The Firestore document layout and field names (`playedGame`, `caclHits`, `userId`, `createdAt`)
are unchanged, so existing saved games keep showing up in the statistics.

## Bahn-Infos (feature/hole-info)

Foto, Tipp und Klub-Schnitt pro Bahn (18 Bahnen): Übersicht unter `/bahnen` (verlinkt von Start und
Statistik › Bahnen), Info-Button (i) bei jeder Bahn im Spiel, Admin-Seite `/admin/bahnen`.

- **Daten:** `holes/{1..18}` = `{ number, title, tip, par|null, difficulty|null, photoUrl|null, photoPath|null, updatedAt, updatedBy }`.
  Lesen: alle (auch Gäste/ausgeloggt). Schreiben: nur Admins (Turnierleiter bewusst nicht). Ohne Dokument zeigt die App
  Platzhalter („Tipp folgt“, Symbolbild).
- **Klub-Schnitt:** wird nicht gespeichert, sondern im Browser aus den freiwilligen `publicStats/{uid}` aggregiert
  (nur für eingeloggte Mitglieder, nur wenn mind. 3 Mitglieder zur Bahn beitragen). Dafür schreibt jedes Mitglied mit
  Klub-Rangliste zusätzlich `holeN` (wie oft gespielt) und `holeAces` (Asse) je Bahn – reine Zähler. Ältere Dokumente
  ohne diese Felder werden nach Rundenzahl gewichtet („ungefähr“).
- **Fotos:** liegen im Bucket `minigolf-club-bern-holes` (us-central1, Standard, Uniform bucket-level access,
  für Firebase verknüpft). Der frühere Standard-Bucket in der EU-Multi-Region wurde mit Justins OK gelöscht.
  `storageBucket` in `firebaseApp.js` zeigt auf `minigolf-club-bern-holes`. Upload (Verkleinern auf max. 1200 px,
  WebP/JPEG) ist im Code eingeschaltet (`STORAGE_ENABLED = true` in `src/lib/holePhoto.js`).
- **Regeln:** `firestore.rules` (Block `holes`, `publicStats` + `holeN`/`holeAces`) und `storage.rules` – nicht ohne OK deployen.
  Tests (Emulator): `npx firebase-tools emulators:exec --only firestore,storage --config firebase.rules-test.json --project demo-minigolf "node tests/rules/holes.rules.check.mjs"`.

## PWA & Offline (feature/pwa)

- **Installierbar:** Manifest + Icons (`public/icon-*.png`, `apple-touch-icon.png`), erzeugt durch `vite-plugin-pwa` (Workbox `generateSW`, `registerType: 'prompt'`). Installieren: Start-Seite / Mein Konto («App installieren», Android/Desktop) bzw. iOS: Teilen → Zum Home-Bildschirm.
- **Service Worker:** precacht App-Shell + alle Route-Chunks (ohne nicht-lateinische Schriften), SPA-Fallback auf `index.html` (ausser `/__/…`, `/api/…`, Dateien). Firestore/Auth-Aufrufe sind cross-origin und werden vom SW **nie** angefasst.
- **Updates:** nie automatisch. Ein Hinweis «Neue Version verfügbar – Aktualisieren» erscheint oben (`PwaStatus.vue`), erst der Tipp wendet die neue Version an. Das laufende Spiel liegt in `localStorage` und bleibt erhalten.
- **Offline:** Solo-Spiel zählen/beenden geht ohne Netz. «Resultat speichern» schreibt in den persistenten Firestore-Cache (`persistentLocalCache`) und synchronisiert automatisch (`stores/stats.js` → `saveGame`, wartet offline nicht auf den Server). Live/QR-Spiele, Turniere, Klub-Rangliste, Login und Konto-Aktionen brauchen Netz und zeigen einen Hinweis (`OfflineNote.vue`, `lib/offline.js`).
- **Hosting-Header (`firebase.json`):** `sw.js`, `index.html` (alle SPA-Routen) und `manifest.webmanifest` → `no-cache`; `/assets/**` (gehasht) → 1 Jahr `immutable`.
- Lokal testen: `npm run build && npm run preview` (der SW ist nur im Produktions-Build aktiv).

## Development

Requires Node.js ≥ 20.19.

```bash
npm install
npm run dev       # http://localhost:3000
npm run build     # production build -> dist/
npm run preview   # preview dist/
npm run lint
npm test      # unit tests (vitest)
```

## Anonyme Nutzungsstatistik (statt Google Analytics)

Google / Firebase Analytics ist **vollständig entfernt** (SDK, Init, Consent-Banner, Einstellungen). Stattdessen zählt die
App anonym und aggregiert in Firestore, **ohne Einwilligung** (nDSG / DSGVO): `src/lib/usageCore.js` (Logik, Tests),
`src/lib/usage.js` (Browser), Admin-Seite `/admin/statistik` (`UsageStatsView.vue`, nur Admins).

- **Nur Zähler**, `increment()` auf feste Schlüssel; keine Nutzer-/Geräte-ID, keine Cookies, keine IP-Speicherung, keine
  Verknüpfung zwischen Sitzungen, kein `localStorage`. Der Sitzungszustand (verstrichene Zeit, «schon gezählt»-Marker) liegt nur
  in `sessionStorage` des Tabs und wird nie gesendet. Einzige Dimension: `mitglied` (eingeloggtes Konto, auch Admin/Turnierleiter) oder `gast`.
- **Dokumente pro UTC-Tag** (`usageStats/…`): `{tag}` = `sessions`, `durations.{typ}.{ge1m|ge5m|ge15m|ge30m}` (Sessions, deren aktive Zeit
  1/5/15/30 Min. erreicht hat; die Stufen «unter 1 Min.» … «über 30 Min.» werden daraus abgeleitet), `rounds`, `actions`, `pwa`, `onboarding`;
  `{tag}_f` = Features (aus `features.js`, ohne `usage:false`), `{tag}_v` = Seitennamen (nie Parameter/Codes).
  Aufgeteilt, weil eine Regel-Auswertung höchstens 1000 Ausdrücke haben darf.
- **Session:** Beginn beim Start, Ende nach 30 Min. im Hintergrund. Features zählen höchstens einmal pro Session und Typ.
  Schreiben gesammelt alle 30–60 s und beim Verlassen; Fehler (offline, Regeln nicht aktiv) bleiben stumm.
- **Nicht gezählt:** localhost, Emulator, `?nostats` (gilt für die aktuelle Tab-Sitzung, `?nostats=0` hebt auf), Build-Flag `VITE_DISABLE_USAGE_STATS=1`.
- **Regeln:** Block `usageStats` in `firestore.rules` wird mit `node tools/genUsageRules.mjs --write` aus den Listen in `usageCore.js` erzeugt
  (`tests/usage.test.js` prüft, dass beides übereinstimmt). Jeder darf nur ganzzahlige, nicht sinkende Zähler (max. +200 pro Schreibvorgang)
  auf erlaubte Schlüssel schreiben, Tag ±1 Tag um die Serverzeit; lesen nur Admins. Test:
  `npx firebase-tools emulators:exec --only firestore --config <config mit freiem Port> --project demo-minigolf "node tests/rules/usage.rules.check.mjs"`.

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

### Preview channel (keeps the main test site untouched)

```bash
npm run build
npx firebase-tools hosting:channel:deploy redesign --only test --expires 30d --project minigolf-club-bern
```

Prints a URL like `https://minigolf-club-bern-test--redesign-<hash>.web.app`.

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

## Abzeichen & Funktionsnutzung (`feature/more-badges`)

* Badge-Logik: `src/lib/badges.js` (reine Funktionen, Tests in `tests/badges.test.js`). Kategorien:
  Leistung, Ausdauer, Entdecker, Gemeinschaft, Turnier; Stufen Bronze/Silber/Gold wo eine Zahl Sinn macht.
* **`trackFeature(key)`** (`src/stores/badges.js`) merkt sich die *erste* Nutzung einer Funktion:
  `users/{uid}.featureUse = { key: epochMillis }`. Gäste/Anonyme: `localStorage` (`mcbern.featureUse.v1`),
  beim Login automatisch ins Konto gemerged. Die Schlüssel stehen in `src/lib/features.js`.
  Keine Firestore-Regeländerung nötig (`users/{uid}` ist für den Besitzer frei beschreibbar).
* `users/{uid}.badgeMeta = { announced, seen }` merkt, was schon gefeiert (Toast) bzw. angesehen («Neu») wurde.
* Funktionen, die noch auf anderen Branches liegen, stehen in `FEATURES` mit `available: false`; ihre Abzeichen
  sind erst sichtbar, wenn beim Merge `available: true` gesetzt und der Aufruf eingebaut ist:

| Branch | Schlüssel | Aufruf einbauen |
| --- | --- | --- |
| feature/season | `season_view` | beim Öffnen der Saison-/Jahreswertung (`onMounted`) |
| feature/hole-info | `hole_info` | beim Öffnen der Bahn-Infos (Sheet/Seite geöffnet) |
| feature/pwa | `pwa_installed` | im `appinstalled`-Event und wenn `matchMedia('(display-mode: standalone)').matches` |

(`live_view` ist schon eingebaut: `TournamentLiveView.vue`, `available: true`.)

`import { trackFeature } from '../stores/badges'` → `trackFeature('live_view')`.
