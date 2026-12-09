// Bahn-Videos (YouTube-Playlist «Ass Linien Minigolf Waldau», Justin).
// hole number -> { id, aspect, title, alt: [{ id, aspect, title }] }
//   id      primary video (the plain «Bahn N» clip, filmed from the tee towards the hole)
//   aspect  width / height of the video (YouTube reports it); the player box uses it
//   alt     further clips of the same hole (e.g. «Asslinie» portrait clips)
// Playlist: https://www.youtube.com/playlist?list=PL67Pny-jJINxh30Zn7_BZVKqLB92enuID
export const PLAYLIST_URL = 'https://www.youtube.com/playlist?list=PL67Pny-jJINxh30Zn7_BZVKqLB92enuID'

const V43 = 4 / 3
const V169 = 16 / 9
const P916 = 480 / 848

export const HOLE_VIDEOS_BY_HOLE = {
  1: { id: 'jiQ5CGZbXfc', aspect: V43, title: 'Bahn 1' },
  2: { id: 'qq7YH0ExIic', aspect: V43, title: 'Bahn 2', alt: [{ id: 'n2SibIaHXbU', aspect: P916, title: 'Bahn 2 · Asslinie' }] },
  3: { id: '5lgEQwx-_iw', aspect: V43, title: 'Bahn 3' },
  4: { id: 'rKUwYjLk-ls', aspect: V43, title: 'Bahn 4' },
  5: { id: 'lLEzRYh-dVY', aspect: V43, title: 'Bahn 5' },
  6: { id: 'MQ7kxKIRX_8', aspect: V43, title: 'Bahn 6' },
  7: { id: 'tKX8cH3v3nA', aspect: V43, title: 'Bahn 7' },
  8: { id: 'OEifzchsPeM', aspect: V43, title: 'Bahn 8' },
  9: { id: 'Iuv58hIpyw8', aspect: V43, title: 'Bahn 9' },
  10: { id: '8Y0okLtfP3g', aspect: V43, title: 'Bahn 10' },
  11: { id: 'BE5oxJMiBj8', aspect: V169, title: 'Bahn 11' },
  12: { id: '5uy1asZvu_0', aspect: V43, title: 'Bahn 12' },
  13: { id: 'uOzdr8726e4', aspect: V43, title: 'Bahn 13', alt: [{ id: 'cjK8Hjd0HBU', aspect: P916, title: 'Bahn 13 · Asslinie' }] },
  14: {
    id: 'mju8AkNplnY', aspect: V43, title: 'Bahn 14',
    alt: [
      { id: '6Oo-DZLTWH4', aspect: P916, title: 'Bahn 14 · Asslinie 1' },
      { id: 'o5ft-i_7KWs', aspect: P916, title: 'Bahn 14 · Asslinie 2' },
      { id: 'UjH6hm-9f8U', aspect: P916, title: 'Bahn 14 · Asslinie 3' },
    ],
  },
  15: { id: 'LtmXHGjNXMM', aspect: V169, title: 'Bahn 15' },
  16: { id: 'RUKkGaUfWoY', aspect: V43, title: 'Bahn 16' },
  17: { id: '1DlmWa67miE', aspect: V43, title: 'Bahn 17' },
  18: { id: 'V9PaxT7AK88', aspect: V43, title: 'Bahn 18' },
}

/** All clips of a hole (primary first); [] when unknown. */
export function videosFor(n) {
  const v = HOLE_VIDEOS_BY_HOLE[Number(n)]
  return v ? [{ id: v.id, aspect: v.aspect, title: v.title }, ...(v.alt || [])] : []
}

/** Privacy-friendly embed URL (youtube-nocookie.com); only ever built after a user click. */
export const embedUrl = (id) => `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?rel=0&playsinline=1&autoplay=1`
