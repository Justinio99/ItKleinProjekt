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
