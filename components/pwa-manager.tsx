'use client'

import Image from 'next/image'
import { usePathname } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { Download, Share, WifiOff, X } from 'lucide-react'
import { claimInstallSuggestion, dismissInstallSuggestion, installWasDismissed, INSTALL_PREFERENCE_EVENT, markAppInstalled, isStandaloneApp } from '@/lib/client-pwa'

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

function isStandaloneAppSafe() {
  return typeof window !== 'undefined' && isStandaloneApp()
}

function scheduleServiceWorker() {
  if (!('serviceWorker' in navigator)) return
  let started = false
  let idleId: number | undefined
  let timerId: number | undefined

  async function register() {
    if (started || !navigator.onLine) return
    started = true
    try {
      // The browser checks for updates on navigation. Forcing update() here
      // fetches the script again while the first install may still be running.
      await navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' })
    } catch (error) {
      started = false
      console.error('[pwa] Service worker registration failed:', error)
    }
  }

  function afterLoad() {
    window.addEventListener('online', register)
    if (typeof window.requestIdleCallback === 'function') {
      idleId = window.requestIdleCallback(register, { timeout: 3000 })
    } else {
      timerId = window.setTimeout(register, 1500)
    }
  }

  if (document.readyState === 'complete') afterLoad()
  else window.addEventListener('load', afterLoad, { once: true })
  return () => {
    window.removeEventListener('load', afterLoad)
    window.removeEventListener('online', register)
    if (idleId !== undefined) window.cancelIdleCallback(idleId)
    if (timerId !== undefined) window.clearTimeout(timerId)
  }
}

export default function PwaManager() {
  const pathname = usePathname()
  const previousPath = useRef(pathname)
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null)
  const [iosInstallable, setIosInstallable] = useState(false)
  const [online, setOnline] = useState(true)
  const [dismissed, setDismissed] = useState(true)
  const [manualInstall, setManualInstall] = useState(false)

  useEffect(scheduleServiceWorker, [])

  useEffect(() => {
    if (previousPath.current === pathname) return
    previousPath.current = pathname
    setManualInstall(false)
    setDismissed(true)
  }, [pathname])

  useEffect(() => {
    setOnline(navigator.onLine)
    const standalone = isStandaloneApp()
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent)
    const wasDismissed = installWasDismissed()
    setIosInstallable(ios && !standalone)
    if (wasDismissed) setDismissed(true)

    const onAppInstalled = () => {
      markAppInstalled()
      setInstallPrompt(null)
      setManualInstall(false)
      setDismissed(true)
      window.dispatchEvent(new Event('bookeasy-app-installed'))
    }
    const onInstall = (event: Event) => {
      event.preventDefault()
      setInstallPrompt(event as BeforeInstallPromptEvent)
    }
    const hideSuggestion = () => { setDismissed(true); setManualInstall(false) }
    window.addEventListener(INSTALL_PREFERENCE_EVENT, hideSuggestion)
    window.addEventListener('storage', hideSuggestion)
    const onOnline = () => setOnline(true)
    const onOffline = () => setOnline(false)
    window.addEventListener('beforeinstallprompt', onInstall)
    window.addEventListener('appinstalled', onAppInstalled)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener(INSTALL_PREFERENCE_EVENT, hideSuggestion)
      window.removeEventListener('storage', hideSuggestion)
      window.removeEventListener('beforeinstallprompt', onInstall)
      window.removeEventListener('appinstalled', onAppInstalled)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [])

  useEffect(() => {
    const onInstallRequest = () => {
      if (isStandaloneApp()) return
      if (installPrompt) void install()
      else { setManualInstall(true); setDismissed(false) }
    }
    window.addEventListener('bookeasy-install-request', onInstallRequest)
    return () => window.removeEventListener('bookeasy-install-request', onInstallRequest)
  }, [installPrompt])

  async function install() {
    if (!installPrompt) return
    await installPrompt.prompt()
    const choice = await installPrompt.userChoice
    if (choice.outcome === 'accepted') setInstallPrompt(null)
  }

  function dismiss() {
    dismissInstallSuggestion()
    setManualInstall(false)
    setDismissed(true)
  }

  const isClientPage = /^\/(descopera|harta|fitness|cont)(\/|$)/.test(pathname) || /^\/[^/]+\/(rezerva|recenzie)(\/|$)/.test(pathname)
  const manualInstallOnly = isClientPage || pathname === '/pentru-afaceri' || /^\/dashboard\/(calendar|programari)(\/|$)/.test(pathname)
  useEffect(() => {
    if (!manualInstallOnly && online && (installPrompt || iosInstallable) && claimInstallSuggestion()) {
      setDismissed(false)
    }
  }, [manualInstallOnly, online, installPrompt, iosInstallable])

  const showInstallCard = online && !dismissed && !isStandaloneAppSafe() && (manualInstall || (!manualInstallOnly && Boolean(installPrompt || iosInstallable)))

  return (
    <>
      {!online && (
        <div className="screen-only fixed left-1/2 bottom-4 -translate-x-1/2 z-[100] flex items-center gap-2 rounded-full bg-gray-900 px-4 py-2 text-sm text-white shadow-lg" role="status">
          <WifiOff size={15} /> Ești offline. Modificările necesită internet.
        </div>
      )}
      {showInstallCard && (
        <div className={`screen-only fixed left-3 right-3 ${isClientPage ? 'bottom-[calc(5rem+env(safe-area-inset-bottom))]' : 'bottom-3'} sm:bottom-3 sm:left-auto sm:right-5 sm:w-96 z-[99] card p-4 shadow-xl border border-[var(--border-soft)]`} role="dialog" aria-label="Instalează BookEasy">
          <button onClick={dismiss} className="absolute right-3 top-3 text-gray-400" aria-label="Închide"><X size={17} /></button>
          <div className="flex items-start gap-3 pr-6">
            <Image src="/pwa-icon-192-white-v2.png" width={44} height={44} alt="" className="h-11 w-11 rounded-xl" />
            <div>
              <p className="font-medium">Instalează {isClientPage ? 'BookEasy pentru clienți' : 'BookEasy'}</p>
              {installPrompt ? (
                <p className="text-xs text-gray-500 mt-0.5">Acces rapid din ecranul principal, ca o aplicație.</p>
              ) : (
                <p className="text-xs text-gray-500 mt-0.5 flex items-center gap-1"><Share size={13} /> {iosInstallable ? 'În Safari: Partajează → Adăugați la ecranul principal.' : 'Din meniul browserului: Instalează aplicația sau Adaugă pe ecranul principal.'}</p>
              )}
            </div>
          </div>
          {installPrompt && <button onClick={install} className="btn-primary w-full mt-3 flex items-center justify-center gap-2"><Download size={16} /> Instalează aplicația</button>}
        </div>
      )}
    </>
  )
}
