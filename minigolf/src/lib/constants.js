export const HOLE_COUNT = 18
export const MAX_HITS = 7

// One YouTube "how to play this hole" video per hole (same as the original app, /Traks slider).
export const HOLE_VIDEOS = [
  'jiQ5CGZbXfc',
  'qq7YH0ExIic',
  '5lgEQwx-_iw',
  'rKUwYjLk-ls',
  'lLEzRYh-dVY',
  'MQ7kxKIRX_8',
  'tKX8cH3v3nA',
  'OEifzchsPeM',
  'Iuv58hIpyw8',
  '8Y0okLtfP3g',
  '5uy1asZvu_0',
  'BE5oxJMiBj8',
  'DPebiFKciRQ',
  'mju8AkNplnY',
  'LtmXHGjNXMM',
  'RUKkGaUfWoY',
  '1DlmWa67miE',
  'CenDfj10tEo',
]

// Additional login providers. Wired in code but OFF until enabled in the Firebase console
// (see README). Turn on with VITE_ENABLE_GOOGLE_LOGIN=1 / VITE_ENABLE_APPLE_LOGIN=1.
export const AUTH_PROVIDERS = {
  google: import.meta.env.VITE_ENABLE_GOOGLE_LOGIN === '1',
  apple: import.meta.env.VITE_ENABLE_APPLE_LOGIN === '1',
}
