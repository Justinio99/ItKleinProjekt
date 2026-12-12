// Legend entries (label + small SVG swatch) for the obstacle / feature kinds drawn by HoleScene.
export const LEGEND = {
  block: { label: 'Betonblock', swatch: '<rect x="3" y="2" width="16" height="10" rx="1" fill="#a2a9ad" stroke="#5d666b"/>' },
  stone: { label: 'Stein', swatch: '<ellipse cx="11" cy="7" rx="8" ry="5.5" fill="#8c8172" stroke="#4e463c"/>' },
  rock: { label: 'Felsen', swatch: '<path d="M3 11L6 4L12 2L19 6L18 12Z" fill="#8c8172" stroke="#4e463c"/>' },
  wall: { label: 'Mauer', swatch: '<rect x="1" y="4" width="20" height="6" fill="#cfc6b3" stroke="#7d7462"/>' },
  planter: { label: 'Blumenkasten', swatch: '<rect x="2" y="2" width="18" height="10" fill="#8a5a3c" stroke="#4c2f1c"/><rect x="5" y="4" width="12" height="6" fill="#4f8a3a"/>' },
  tunnel: { label: 'Tunnelblock', swatch: '<rect x="2" y="2" width="18" height="10" fill="#8e979c" stroke="#3d4448"/><rect x="7" y="4.5" width="8" height="5" fill="#5a6268"/>' },
  post: { label: 'Pfosten', swatch: '<circle cx="11" cy="7" r="4" fill="#3a3f44"/>' },
  tube: { label: 'Röhre', swatch: '<rect x="1" y="4" width="20" height="6" rx="3" fill="#6b7ea0" stroke="#2c3b55"/>' },
  offlimits: { label: 'Unbespielbare Fläche (wirkt als Bande)', swatch: '<rect x="2" y="3" width="18" height="8" fill="#b9bcc0" stroke="#5d666b" stroke-dasharray="3 2"/>' },
  portal: { label: 'Einlauf → Auslauf (unterirdisch)', swatch: '<circle cx="4" cy="7" r="3.5" fill="#2a1830" stroke="#c9a7ff" stroke-width="1.5"/><path d="M8 7H15" stroke="#c9a7ff" stroke-width="1.5" stroke-dasharray="1.5 2.5"/><circle cx="18" cy="7" r="3.5" fill="rgba(201,167,255,.3)" stroke="#c9a7ff" stroke-width="1.5"/>' },
  plate: { label: 'Platte ums Loch', swatch: '<rect x="5" y="1.5" width="12" height="11" fill="#e48a73" stroke="#fff" stroke-width=".8"/>' },
  steps: { label: 'Stufe (Pfeil = abwärts)', swatch: '<path d="M2 7H20" stroke="#fff2c4" stroke-width="2"/><path d="M8 3L11 6L14 3" stroke="#fff2c4" fill="none" stroke-width="1.4"/>' },
  slope: { label: 'Gefälle', swatch: '<path d="M2 7H18M14 3L18 7L14 11" stroke="#9be7ff" fill="none" stroke-width="1.8"/>' },
  hill: { label: 'Hügel (Ring ums Loch: Gugelhopf)', swatch: '<ellipse cx="11" cy="7" rx="9" ry="5.5" fill="none" stroke="#ffeec8"/><ellipse cx="11" cy="7" rx="4.5" ry="2.6" fill="none" stroke="#ffeec8"/>' },
  ramp: { label: 'Schanze / Rampe (Pfeil = aufwärts)', swatch: '<rect x="1" y="2" width="20" height="10" fill="#e7b04a" stroke="#8a5a10"/><path d="M8 4L12 7L8 10" stroke="#4a2c00" fill="none" stroke-width="1.4"/>' },
  gate: { label: 'Tor', swatch: '<circle cx="4" cy="7" r="2.5" fill="#33363a" stroke="#fff"/><circle cx="18" cy="7" r="2.5" fill="#33363a" stroke="#fff"/><path d="M7 7H15" stroke="#ffe08a" stroke-dasharray="2 2"/>' },
  zone: { label: 'Fläche laut Plan (dunkel = geneigt / Steilkurve, grün = Grünfläche)', swatch: '<rect x="2" y="2" width="18" height="10" fill="rgba(120,18,18,.45)" stroke="#fff" stroke-dasharray="2 2" stroke-width=".8"/>' },
  wave: { label: 'Welle (Hügel quer; je breiter und heller, desto höher)', swatch: '<defs><linearGradient id="w"><stop offset="0" stop-color="#fff0cd" stop-opacity=".2"/><stop offset=".5" stop-color="#fffaf0"/><stop offset=".75" stop-color="#2a0f0a" stop-opacity=".5"/><stop offset="1" stop-opacity="0"/></linearGradient></defs><rect x="1" y="1" width="11" height="12" fill="url(#w)"/><rect x="14" y="3" width="7" height="10" fill="url(#w)" opacity=".6"/>' },
  water: { label: 'Wassergraben (mit Tempo überqueren)', swatch: '<rect x="1" y="3" width="20" height="8" rx="4" fill="#56b2ec" stroke="#cdeeff"/><path d="M5 7q2-2 4 0t4 0t4 0" stroke="#fff" fill="none" stroke-width="1"/>' },
  ride: { label: 'Fahrt in der Steilkurve', swatch: '<path d="M2 11Q8 2 20 4" stroke="#fff" stroke-width="2" fill="none" stroke-dasharray="2 3"/>' },
  groove: { label: 'Führungsrille (Ball muss hindurch)', swatch: '<rect x="2" y="5" width="18" height="4" fill="#96141c" stroke="#ffd9d9"/>' },
  lawn: { label: 'Rasenfläche', swatch: '<rect x="2" y="2" width="18" height="10" rx="5" fill="#46b258" stroke="#16602c"/>' },
  podest: { label: 'Podest (erhöhte Fläche)', swatch: '<rect x="2" y="2" width="18" height="10" fill="rgba(255,255,255,.25)" stroke="#fff" stroke-width="1.6"/>' },
  net: { label: 'Netz', swatch: '<rect x="2" y="2" width="18" height="10" fill="none" stroke="#fff"/><path d="M2 2L20 12M20 2L2 12" stroke="#fff" stroke-width=".8"/>' },
}

/** Kinds present in a scene, in legend order (obstacles, portals, features). */
export function obstacleKinds(scene) {
  const set = new Set()
  for (const o of scene.obstacles || []) set.add(o.kind || 'block')
  for (const p of scene.portals || []) set.add(p.kind === 'ride' ? 'ride' : 'portal')
  for (const f of scene.features || []) set.add(f.kind)
  return Object.keys(LEGEND).filter((k) => set.has(k))
}
