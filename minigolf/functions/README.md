# Cloud Functions – Mitglieder-Verwaltung

Region **europe-west6** (Zürich), Runtime **Node 22**, `firebase-functions` v7 (v2 callables) + `firebase-admin` 13.
Braucht den **Blaze-Plan**.

| Function | Typ | Zweck |
|---|---|---|
| `deleteMember({uid})` | Callable (v2) | Admin löscht ein anderes Mitglied komplett |
| `setMemberDisabled({uid, disabled, reason})` | Callable (v2) | Sperren/Entsperren: `locks/{uid}` **und** Auth-Konto `disabled` |
| `cleanupDeletedUser` | Auth `onDelete` (v1) | räumt auf, wenn sich jemand selbst löscht (oder `deleteMember` das Auth-Konto löscht) |

## Regeln der Callables
- nur eingeloggte, nicht anonyme **Admins** (`roles/{caller}.role == 'admin'`)
- nie sich selbst, nie einen anderen Admin (zuerst Rolle ändern)
- Fehlermeldungen sind deutsch (`HttpsError`)

## deleteMember – Ablauf (idempotent)
1. Prüfen (Admin, nicht selbst, kein Admin) → `auditLog/{autoId}` mit `status: 'started'`
2. `locks/{uid}` setzen (blockt Schreibzugriffe über die Rules), Auth-Konto sperren + Refresh-Tokens widerrufen
3. Daten löschen (`purgeUserData`): `playedGames/{uid}` (rekursiv), `users/{uid}` (rekursiv), `publicStats`, Turnier-`participants`/`entries` (pro Turnier, ohne Collection-Group-Index), `liveGames` als Host, `roles`, `locks`. Bei fremden Einträgen, die das Mitglied als Zähler bestätigt hat, wird nur `markerName` zu «Gelöschtes Mitglied».
4. Auth-Konto löschen (fehlt es schon, ist das ok)
5. Audit-Eintrag → `status: 'done'` + Zähler

Ein erneuter Aufruf nach einem Teilabbruch macht dort weiter, wo es hängt, und ist bei bereits gelöschten Mitgliedern ein No-op.

## Audit-Log (`auditLog/{autoId}`)
Nur `action` (`delete_member` | `lock_member` | `unlock_member`), `targetUid`, `by` (Admin-UID), `at`, `status` und bei Löschungen Zähler (`games`, `entries`, …).
**Keine Namen, keine E-Mails, kein Sperrgrund** (der steht nur in `locks/{uid}` und wird mit dem Mitglied gelöscht). UIDs bleiben als Pseudonym im Log. Lesen nur Admins, schreiben nur Functions (Rules: `allow write: if false`).

## Auth-Trigger
`cleanupDeletedUser` ruft dieselbe `purgeUserData` auf. Nach `deleteMember` findet er nichts mehr (kein Doppel-Effekt, kein zweiter Audit-Eintrag). Bei Selbstlöschung schreibt er bewusst **kein** Audit-Log.

## Tests (Emulator, eigene Ports 351xx)
```
cd functions && npm install && npm test      # Auth + Firestore + Functions Emulator
```
Aufruf der echten Callables per HTTP mit Emulator-ID-Tokens (`test/members.test.js`).

## Deploy
```
cd minigolf
npx firebase-tools deploy --only functions,firestore:rules --project minigolf-club-bern
```
`predeploy` führt `npm ci` + `eslint` in `functions/` aus.
