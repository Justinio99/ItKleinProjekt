// Recomputes the suggested ideal line + strength of every bundled hole scene with the mirror method
// (src/lib/holeScene.js: direct > one bank > two banks, obstacles respected) and writes it into
// src/data/holeScenes/<n>.json (line.banks / banksAfter / speed). Holes without a valid line get
// `unsolved: true` + «Vorschlag nicht berechenbar – bitte im Editor setzen».
//   node tools/genHoleLines.mjs            (writes)
//   node tools/genHoleLines.mjs --check    (exit 1 when a file is not up to date)
// Lines admins saved for everybody (Firestore holeLines/{n}) and local drafts still take precedence
// in the app; this only changes the bundled default.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dir = join(root, 'src/data/holeScenes')

// holeScene.js is pure except for the Vite-only lazy registry at the bottom: load it without that.
const src = readFileSync(join(root, 'src/lib/holeScene.js'), 'utf8').replace("import.meta.glob('../data/holeScenes/*.json')", '{}')
const hs = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'))

const check = process.argv.includes('--check')
let stale = 0
const report = []
for (const f of readdirSync(dir).filter((x) => /^\d+\.json$/.test(x)).sort((a, b) => parseInt(a) - parseInt(b))) {
  const file = join(dir, f)
  const raw = readFileSync(file, 'utf8')
  const scene = JSON.parse(raw)
  const line = { tee: scene.line.tee, banks: [] }
  if (scene.line.hole) line.hole = scene.line.hole
  if (scene.line.portal) line.portal = scene.line.portal
  const res = hs.suggestLine(scene, line)
  const out = { ...res.line, example: true, note: res.ok ? hs.suggestedNote(scene, line) : hs.UNSOLVED_NOTE }
  if (res.ok) {
    out.speed = res.speed
    out.speedRough = true
    delete out.unsolved
  }
  const next = { ...scene, line: out }
  const txt = JSON.stringify(next, null, 1)
    .replace(/\[\s+(-?[\d.]+),\s+(-?[\d.]+)\s*\]/g, '[$1, $2]')
    .replace(/\[\s+(-?[\d.]+),\s+(-?[\d.]+),\s+(-?[\d.]+)\s*\]/g, '[$1, $2, $3]')
    .replace(/(\[-?\d[^[\]]*?\])\s*,\s*\n\s*(?=\[)/g, '$1, ') + '\n'
  if (txt !== raw) {
    stale++
    if (!check) writeFileSync(file, txt)
  }
  const how = res.parts.filter(Boolean).map((p) => p.how).join(' + ')
  report.push(`Bahn ${scene.title.replace('Bahn ', '')}: ${res.ok ? how : 'NICHT BERECHENBAR'}  banks=${JSON.stringify(out.banks)}${out.banksAfter ? ' after=' + JSON.stringify(out.banksAfter) : ''}  speed=${out.speed ?? '–'}`)
}
console.log(report.join('\n'))
if (check && stale) {
  console.error(`${stale} scene file(s) not up to date – run node tools/genHoleLines.mjs`)
  process.exit(1)
}
