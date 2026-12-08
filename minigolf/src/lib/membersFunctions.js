// Cloud Functions client (region europe-west6, Zurich). `firebase/functions` is loaded lazily, so
// it only ends up in the admin screens' chunk, never in the main bundle.
//   deleteMember({ uid })                       full deletion of another member
//   setMemberDisabled({ uid, disabled, reason }) lock / unlock (Firestore lock doc + Auth disabled)
import { functionsErrorInfo } from './members'

export const FUNCTIONS_REGION = 'europe-west6'

let fnsPromise = null
async function getFns() {
  if (!fnsPromise) {
    fnsPromise = (async () => {
      const [{ firebaseApp }, , fn] = await Promise.all([
        import('./firebaseApp'),
        import('./firebaseAuth'), // registers Auth, so the callable sends the ID token
        import('firebase/functions'),
      ])
      const fns = fn.getFunctions(firebaseApp, FUNCTIONS_REGION)
      if (import.meta.env.DEV && import.meta.env.VITE_USE_EMULATORS === '1') {
        fn.connectFunctionsEmulator(fns, '127.0.0.1', Number(import.meta.env.VITE_FUNCTIONS_EMULATOR_PORT) || 5001)
      }
      return { fns, httpsCallable: fn.httpsCallable }
    })()
    fnsPromise.catch(() => {
      fnsPromise = null
    })
  }
  return fnsPromise
}

/** Error carrying a German message and the classified kind (see functionsErrorInfo). */
export class FunctionError extends Error {
  constructor(info, cause) {
    super(info.message)
    this.kind = info.kind
    this.cause = cause
  }
}

export async function callFunction(name, data, timeoutMs = 120000) {
  try {
    const { fns, httpsCallable } = await getFns()
    const res = await httpsCallable(fns, name, { timeout: timeoutMs })(data)
    return res.data
  } catch (e) {
    throw new FunctionError(functionsErrorInfo(e), e)
  }
}

export const deleteMemberAccount = (uid) => callFunction('deleteMember', { uid }, 300000)
export const setMemberDisabled = (uid, disabled, reason = '') => callFunction('setMemberDisabled', { uid, disabled, reason })
