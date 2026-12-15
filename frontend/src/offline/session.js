// Keeps the login in Android's own storage as well as localStorage.
// The web view can lose localStorage when the phone kills the app, which
// logged people out every time they reopened it.
import { Capacitor } from '@capacitor/core'
import { Preferences } from '@capacitor/preferences'

const KEYS = ['cropretain_token', 'cropretain_role', 'cropretain_user']
const native = Capacitor.isNativePlatform()

// Call before the app starts: puts a saved login back into localStorage.
export async function restoreSession() {
  if (!native) return
  try {
    if (localStorage.getItem('cropretain_token')) return saveSession()
    for (const key of KEYS) {
      const { value } = await Preferences.get({ key })
      if (value) localStorage.setItem(key, value)
    }
  } catch (e) {
    // A failed restore only means logging in again.
  }
}

// Call after the login in localStorage changes (login, logout, profile edit).
export function saveSession() {
  if (!native) return Promise.resolve()
  return Promise.all(KEYS.map((key) => {
    const value = localStorage.getItem(key)
    return (value === null ? Preferences.remove({ key }) : Preferences.set({ key, value })).catch(() => {})
  }))
}
