import React, { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useI18n } from '../i18n/I18nContext'
import { isOnline, offlineEnabled, onConnectionChange } from '../offline/offline'
import { syncNow } from '../offline/sync'

// English and Hindi only for now; other languages fall back to English.
const TEXT = {
  en: { offline: 'Offline', saved: 'showing data saved', slow: 'Slow connection', updated: 'Back online. Tap to refresh', blocked: 'This needs internet. Nothing was sent.' },
  hi: { offline: 'ऑफ़लाइन', saved: 'सहेजा गया डेटा', slow: 'धीमा नेटवर्क', updated: 'नेटवर्क वापस आ गया। रीफ़्रेश करने के लिए टैप करें', blocked: 'इसके लिए इंटरनेट चाहिए। कुछ नहीं भेजा गया।' },
}

export default function OfflineBanner({ onRefresh }) {
  const { code } = useI18n()
  const { pathname } = useLocation()
  const [online, setOnline] = useState(isOnline())
  const [savedAt, setSavedAt] = useState(null) // oldest saved data shown on this screen
  const [updated, setUpdated] = useState(false)
  const [blocked, setBlocked] = useState(false)
  const text = TEXT[code] || TEXT.en

  useEffect(() => { setSavedAt(null) }, [pathname])

  useEffect(() => {
    if (!blocked) return undefined
    const timer = setTimeout(() => setBlocked(false), 3500)
    return () => clearTimeout(timer)
  }, [blocked])

  useEffect(() => {
    if (!offlineEnabled) return undefined
    let wasOffline = !isOnline()
    const onStale = (e) => setSavedAt((old) => (old ? Math.min(old, e.detail.savedAt) : e.detail.savedAt))
    const onSynced = () => { if (wasOffline) { wasOffline = false; setUpdated(true) } }
    const stop = onConnectionChange((next) => {
      setOnline(next)
      setUpdated(false)
      if (next) syncNow()
      else wasOffline = true
    })
    const onVisible = () => { if (document.visibilityState === 'visible') syncNow() }
    const onBlocked = () => setBlocked(true)
    window.addEventListener('cropretain:blocked', onBlocked)
    window.addEventListener('cropretain:stale', onStale)
    window.addEventListener('cropretain:synced', onSynced)
    document.addEventListener('visibilitychange', onVisible)
    syncNow()
    return () => {
      stop()
      window.removeEventListener('cropretain:stale', onStale)
      window.removeEventListener('cropretain:blocked', onBlocked)
      window.removeEventListener('cropretain:synced', onSynced)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  if (!offlineEnabled || (online && !savedAt && !updated && !blocked)) return null

  const when = savedAt && new Date(savedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
  const message = blocked ? text.blocked : updated ? text.updated
    : [online ? text.slow : text.offline, when && `${text.saved} ${when}`].filter(Boolean).join(' · ')

  return (
    <button
      type="button"
      role="status"
      onClick={updated ? () => { setUpdated(false); setSavedAt(null); onRefresh() } : undefined}
      className={`fixed bottom-20 md:bottom-4 left-4 right-4 z-50 mx-auto max-w-md rounded-xl px-4 py-2.5 text-xs font-semibold text-white shadow-lg ${updated ? 'bg-emerald-700' : 'bg-amber-800'}`}
    >
      {message}
    </button>
  )
}
