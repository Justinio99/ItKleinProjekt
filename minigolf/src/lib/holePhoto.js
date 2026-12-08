// Hole photos (Firebase Storage). READY BUT OFF: the project has no Storage bucket yet.
// Turn on after Storage was enabled in the Firebase console and storage.rules were deployed:
//   VITE_ENABLE_STORAGE=1   (and, if the console shows a different bucket than firebaseApp.js:
//   VITE_STORAGE_BUCKET=minigolf-club-bern.firebasestorage.app)
// Photos are resized/compressed in the browser first (max 1200 px, WebP or JPEG).

export const STORAGE_ENABLED = import.meta.env.VITE_ENABLE_STORAGE === '1'
export const MAX_PHOTO_PX = 1200
export const MAX_PHOTO_BYTES = 1_500_000
const QUALITY = 0.82

/** Target size keeping the aspect ratio, never upscaling. */
export function fitSize(width, height, max = MAX_PHOTO_PX) {
  const scale = Math.min(1, max / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

function toBlob(canvas, type) {
  return new Promise((resolve) => canvas.toBlob(resolve, type, QUALITY))
}

/** Resizes an image File to <= 1200 px and returns { blob, type, ext, width, height }. */
export async function compressImage(file) {
  if (!file || !/^image\//.test(file.type)) throw new Error('Bitte ein Bild auswählen.')
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const { width, height } = fitSize(bitmap.width, bitmap.height)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  canvas.getContext('2d').drawImage(bitmap, 0, 0, width, height)
  bitmap.close?.()
  let blob = await toBlob(canvas, 'image/webp')
  let type = 'image/webp'
  if (!blob || blob.type !== 'image/webp') {
    blob = await toBlob(canvas, 'image/jpeg')
    type = 'image/jpeg'
  }
  if (!blob) throw new Error('Das Bild konnte nicht verarbeitet werden.')
  if (blob.size > MAX_PHOTO_BYTES) throw new Error('Das Bild ist auch nach dem Verkleinern zu gross.')
  return { blob, type, ext: type === 'image/webp' ? 'webp' : 'jpg', width, height }
}

async function storage() {
  const [{ firebaseApp }, s] = await Promise.all([import('./firebaseApp'), import('firebase/storage')])
  const bucket = import.meta.env.VITE_STORAGE_BUCKET
  return { s, st: bucket ? s.getStorage(firebaseApp, `gs://${bucket}`) : s.getStorage(firebaseApp) }
}

/** Uploads a (compressed) hole photo to holes/{n}/{timestamp}.{ext}; returns { url, path }. */
export async function uploadHolePhoto(number, file) {
  if (!STORAGE_ENABLED) throw new Error('Foto-Upload ist noch nicht aktiviert (Firebase Storage fehlt).')
  const img = await compressImage(file)
  const { s, st } = await storage()
  const path = `holes/${number}/${Date.now()}.${img.ext}`
  const r = s.ref(st, path)
  await s.uploadBytes(r, img.blob, { contentType: img.type, cacheControl: 'public,max-age=31536000' })
  return { url: await s.getDownloadURL(r), path }
}

export async function deleteHolePhoto(path) {
  if (!STORAGE_ENABLED || !path) return
  const { s, st } = await storage()
  await s.deleteObject(s.ref(st, path)).catch(() => {})
}
