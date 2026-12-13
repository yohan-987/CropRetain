// Offline behaviour for the Android app: network first, saved copy as fallback.
// Writes are never queued -- an offer sent hours late could be a wrong offer.
import { Capacitor } from '@capacitor/core'
import { Network } from '@capacitor/network'
import { readCache, writeCache } from './cache'

export const offlineEnabled = Capacitor.isNativePlatform() || import.meta.env.VITE_OFFLINE === 'true'

const SLOW_AFTER_MS = 4000
// POSTs that only calculate something and change nothing on the server.
const READ_POSTS = ['/advisor/recommend', '/profit/simulate', '/profit/compare', '/soil/advise', '/assistant/ask', '/logistics/farmpool', '/quality/grade']
// Must always be answered live.
const NEVER_SAVE = [/^\/auth\//, /^\/admin\//, /^\/receipts\/[^/]+\/verify/, /^\/buyer-verification\?/]

let online = typeof navigator === 'undefined' ? true : navigator.onLine
let lastWriteAt = 0
const listeners = new Set()

export const isOnline = () => online
export function onConnectionChange(callback) {
  listeners.add(callback)
  return () => listeners.delete(callback)
}
function setOnline(next) {
  if (next === online) return
  online = next
  listeners.forEach((callback) => callback(next))
}

if (offlineEnabled) {
  if (Capacitor.isNativePlatform()) {
    Network.getStatus().then((s) => setOnline(s.connected)).catch(() => {})
    Network.addListener('networkStatusChange', (s) => setOnline(s.connected))
  } else {
    window.addEventListener('online', () => setOnline(true))
    window.addEventListener('offline', () => setOnline(false))
  }
}

const announceStale = (savedAt) => window.dispatchEvent(new CustomEvent('cropretain:stale', { detail: { savedAt } }))

function userKey(auth) {
  if (!auth) return 'public'
  try {
    const user = JSON.parse(localStorage.getItem('cropretain_user'))
    return `${localStorage.getItem('cropretain_role')}:${user.id ?? user.email}`
  } catch (e) {
    return null
  }
}

export async function offlineRequest(path, { method = 'GET', body, auth = false, token = null }, network) {
  if (!offlineEnabled) return network()

  const isRead = method === 'GET' || (method === 'POST' && READ_POSTS.includes(path.split('?')[0]))
  if (!isRead) {
    if (!online) {
      window.dispatchEvent(new Event('cropretain:blocked'))
      throw new Error("You're offline. Connect to the internet to do this.")
    }
    const result = await network()
    lastWriteAt = Date.now()
    return result
  }

  const owner = userKey(auth)
  if (token || !owner || NEVER_SAVE.some((rule) => rule.test(path))) return network()

  const key = `${owner}|${method}|${path}|${body ? JSON.stringify(body) : ''}`
  const saved = await readCache(key)
  if (!online) {
    if (!saved) throw new Error("You're offline, and this hasn't been saved on this phone yet.")
    announceStale(saved.savedAt)
    return saved.data
  }

  const live = network().then((data) => {
    writeCache(key, data)
    return data
  })
  if (!saved) return live

  const SLOW = Symbol('slow')
  // Just after a change, wait for the server so the change doesn't seem to vanish.
  const waitForServer = saved.savedAt < lastWriteAt
  try {
    const result = await (waitForServer
      ? live
      : Promise.race([live, new Promise((resolve) => setTimeout(resolve, SLOW_AFTER_MS, SLOW))]))
    if (result !== SLOW) return result
    live.catch(() => {})
  } catch (e) {
    if (e.status && e.status < 500) throw e // the server answered; don't hide its answer
  }
  announceStale(saved.savedAt)
  return saved.data
}
