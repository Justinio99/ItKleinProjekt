# Bahn-Diagramme (`<n>.json`)

Jede Bahn mit einer Datei `src/data/holeScenes/<n>.json` (n = 1..18) bekommt automatisch das animierte
Diagramm (`HoleScene.vue`) – kein neuer Code nötig. Koordinaten: Draufsicht, **1/100 Bahnbreite** (Bahnbreite = 100),
x nach rechts, y nach unten.

```jsonc
{
  "schema": 2,
  "hole": 1,
  "title": "Bahn 1",
  "unit": "1/100 Bahnbreite (Bahnbreite = 100)",
  "source": { "method": "…", "notes": "…" },          // Herkunft der Masse (nur Doku)

  "surface": { "outline": [[x, y], …] },               // geschlossener Ring = Spielfläche; seine Kanten = BANDE
  "obstacles": [ { "kind": "block", "points": [[x, y], …] } ],  // optional: Hindernisse, ebenfalls bandenfähig
  "hole": { "at": [x, y], "r": 4 },                    // Standard-Lochposition + Radius

  "line": {                                            // <- der editierbare Teil (Editor)
    "tee": [x, y],
    "banks": [[x, y], …],                              // 0..n Banden-Punkte, immer AUF einer Randkante
    "hole": [x, y],                                    // optional, überschreibt hole.at
    "example": true,                                   // true = Platzhalter «Beispiel – bitte im Editor anpassen»
    "note": "Beispiel – bitte im Editor anpassen"
  },

  "context": { "pavingMargin": 120, "landmarks": [ { "kind": "lamp" | "tree", "at": [x, y], "r": 16 } ] }
}
```

Der Ballweg ist immer `tee → bank 1 → … → bank n → hole` (nur gerade Strecken).
Banden-Punkte werden beim Ziehen/Anlegen auf die nächste Randkante gerastet (`snapToBorder`).

## Was pro weitere Bahn nötig ist
1. **Umriss** als `surface.outline` (Polygon der Spielfläche, im Uhrzeigersinn oder dagegen). Für Rundungen mit ~40 Punkten.
   Messen: Bahnbreite = 100, alles andere im gleichen Mass (Länge, Kreisdurchmesser, Lochposition).
   Bahn 1 wurde so aus dem Video-Panorama entzerrt (Homographie + Kreis-/Randfit).
2. **Lochposition** (`hole`) und **Abschlag** (`line.tee`).
3. Optional: Hindernisse (`obstacles`) und Dekor (`context`).
4. Die Linie (Banden-Punkte) setzt der Admin im Editor `/admin/bahnen/<n>/linie` (Prototyp: lokal gespeichert,
   «JSON kopieren» liefert das Dokument; danach `example: false`).

## Später: Firestore `holes/{n}.line`
Firestore kennt keine verschachtelten Arrays, daher das Dokument-Format (`lineToDoc` / `lineFromDoc`):

```json
{ "tee": {"x": 45, "y": 12}, "banks": [{"x": 547.6, "y": 100}], "hole": {"x": 785.8, "y": 58.3}, "example": false }
```

**Nicht deployt** – Vorschlag für `firestore.rules` (`match /holes/{n}`): `'line'` in die `hasOnly([...])`-Liste aufnehmen und
```
&& (!('line' in request.resource.data) || (
     request.resource.data.line.tee.x is number && request.resource.data.line.tee.y is number
     && request.resource.data.line.banks is list && request.resource.data.line.banks.size() <= 6))
```


## Schema 3 additions (Bahn 1 reference scene)

- `confidence`: `"gut"` | `"grob"`. `grob` shows a «Grob nach Video – bitte prüfen» tag + a correction link to `/admin/bahnen/<n>/linie`.
- `surface.rim`: closed ring = outer edge of the border (drawn grey under the surface; used in both views). `context.paving`: closed ring of the paved area.
- `tee.at`: where the ball starts in the video.
- `filmed`: `{ label, points:[[x,y,tMs],…], extrapolatedFromMs, dropAtMs, outcome, notes }` – the tracked ball path with real timing (layer «Gefilmter Schlag»; the part after `extrapolatedFromMs` is drawn dashed).
- `camera`: `{ H:[9], size:[w,h] }` – row-major homography from scene units to the pixels of the video's reference frame; drives the view «Wie im Video». Without it only the top view is offered.
- Test hooks: `?sceneT=<s>` freezes the animation, the top view is the default for every hole (Bahn 1 offers «Wie im Video» as an extra), and a `hole-scene-seek` window event (detail = seconds) moves a frozen scene.

## Hindernisse, Schanzen, Tunnel (schema 3, Erweiterung)

- `obstacles[].kind`: `block` | `stone` | `rock` | `wall` | `planter` | `tunnel` | `post` | `tube` – feste Hindernisse
  auf der Spielfläche (Ball prallt ab, Linien dürfen nicht hindurch). `outside: true` = nur Dekoration ausserhalb der
  Bande (z. B. Steingarten Bahn 11, Betonwand Bahn 7).
- `features[]` (nicht fest, nur eingezeichnet): `plate` (Platte ums Loch), `steps` (Stufe, `dir` = abwärts),
  `slope`, `hill`, `ramp` (`points`, `dir` = aufwärts, optional `landing` → Sprung), `gate`, `net`.
- `portals[]`: `{ id, kind, entry, exits:[…] }` – der Ball verschwindet beim Einlauf und kommt bei einem Auslauf heraus.
  Die Linie nutzt ihn über `line.portal = { id, exit, entry?, exitAt? }` und `line.banksAfter` (Banden nach dem Auslauf).
- `teeShot`: `{ text, at?, animate:false }` – erster Schlag wird nur beschrieben (Bahn 7), die Animation startet bei `line.tee`.
- `notes[]`: Unsicherheiten pro Bahn.
- Eine von Admins «für alle» gespeicherte Linie liegt in Firestore `holeLines/{n}` und ersetzt `line` (Reihenfolge:
  lokaler Entwurf > holeLines > JSON).
- **Linien-Varianten** (bis zu 4 pro Bahn, z. B. «Standard», «Sicher», «Risiko», je mit eigener Linie und Stärke 1–10; die erste ist
  der Standard): Firestore `holeLines/{n}.variants = [{ id, name, line }]`, `holeLines/{n}.line` spiegelt immer die Standard-Variante
  (alte App-Versionen / Regeln ohne Varianten funktionieren weiter). Lokal auf dem Gerät: `localStorage holeVariants:v1:{n}`.
  Ohne gespeicherte Varianten ist die bisherige einzelne Linie (oder der Vorschlag aus der JSON-Datei) die Variante «Standard».
