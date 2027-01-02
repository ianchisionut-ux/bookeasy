'use client'

import { useEffect, useRef } from 'react'
import { ArrowRight, BellRing, Check, X } from 'lucide-react'
import BrandLogo from '@/components/ui/brand-logo'
import { useInterfaceLanguage } from '@/lib/interface-language'
import { COOKIE_CONSENT_CHANGED_EVENT } from '@/lib/cookie-consent'
import styles from './standard-offer.module.css'

const key = 'bookeasy-standard-offer-v1'

function openOffer(dialog: HTMLDialogElement | null) {
  if (!dialog?.isConnected || dialog.open || !dialog.showModal) return
  dialog.showModal()
  try { sessionStorage.setItem(key, 'seen') } catch { /* Remains dismissible if storage is disabled. */ }
}

export default function StandardOffer({ standardMinor }: { standardMinor: number }) {
  const panel = useRef<HTMLDialogElement>(null)
  const { english } = useInterfaceLanguage()
  const price = (standardMinor / 100).toLocaleString(english ? 'en-GB' : 'ro-RO', {maximumFractionDigits:2})

  useEffect(() => {
    // Don't interrupt deep links, visitors filling out a form or consent choices.
    if (location.hash) return
    try { if (sessionStorage.getItem(key)) return } catch { return }
    let timer: number
    const cancel = () => window.clearTimeout(timer)
    function schedule() {
      cancel()
      if (document.visibilityState !== 'visible') return
      timer = window.setTimeout(() => {
        if (location.hash || window.scrollY > window.innerHeight * .65 ||
          document.querySelector('.cookie-consent-layer, dialog[open], [role="dialog"], header details[open]') ||
          document.activeElement?.matches('input, textarea, select, [contenteditable], button, a, summary')) return
        try { if (sessionStorage.getItem(key)) return } catch { return }
        openOffer(panel.current)
      }, 5500)
    }
    schedule()
    document.addEventListener('visibilitychange', schedule)
    window.addEventListener(COOKIE_CONSENT_CHANGED_EVENT, schedule)
    window.addEventListener('hashchange', cancel)
    return () => {
      cancel()
      document.removeEventListener('visibilitychange', schedule)
      window.removeEventListener(COOKIE_CONSENT_CHANGED_EVENT, schedule)
      window.removeEventListener('hashchange', cancel)
    }
  }, [])

  const close = () => panel.current?.close()
  return <>
    <button className="business-text-link" type="button" onClick={() => openOffer(panel.current)} aria-haspopup="dialog">
      {english ? 'View Standard plan' : 'Vezi oferta Standard'}
    </button>
    <dialog ref={panel} aria-labelledby="standard-title" aria-describedby="standard-text" className={styles.offer}
      onClick={event => { if (event.target === event.currentTarget) close() }} translate="no">
      <div className={styles.grid}>
        <button type="button" className={styles.close} onClick={close} aria-label={english ? 'Close offer' : 'Închide oferta'}><X size={20} aria-hidden /></button>
        <div className={styles.art} aria-hidden="true">
          <div className={styles.pass}>
            <BrandLogo className={styles.logo} />
            <p className={styles.label}>{english ? '1–3 professionals' : '1–3 profesioniști'}</p>
            <div className={styles.price}><strong>{price}</strong> {english ? 'RON / month' : 'lei / lună'}</div>
            <div className={styles.line}><Check size={18} /> {english ? 'Online scheduling' : 'Programări online'}</div>
            <div className={styles.line}><BellRing size={17} /> {english ? 'Automatic reminders' : 'Reamintiri automate'}</div>
          </div>
        </div>
        <div className={styles.copy}>
          <p className={styles.label}>{english ? 'BookEasy for businesses' : 'BookEasy pentru afaceri'}</p>
          <h2 id="standard-title">{english ? 'Standard plan' : 'Pachetul Standard'}</h2>
          <div className={styles.price}><strong>{price}</strong> {english ? 'RON / month' : 'lei / lună'}</div>
          <p id="standard-text">{english ? 'For 1–3 professionals. We’ll help you set up your calendar so clients can book online.' : 'Pentru 1–3 profesioniști. Te ajutăm să configurezi calendarul ca să primești programări online.'}</p>
          <p className={styles.check}><Check size={16} aria-hidden />{english ? '30 days free, no card needed' : '30 de zile gratuite, fără card'}</p>
          <div className={styles.actions}>
            <a href="#creare-cont" className={styles.cta} onClick={close}>{english ? 'Start free trial' : 'Încearcă gratuit'}<ArrowRight size={17} aria-hidden /></a>
            <button type="button" onClick={close}>{english ? 'Not now' : 'Nu acum'}</button>
          </div>
          <small>{english ? 'No commission on your own bookings. Extra text messages are billed separately.' : 'Fără comision la programările proprii. SMS-urile suplimentare se plătesc separat.'} <a href="#planuri" onClick={close}>{english ? 'Compare plans' : 'Compară planurile'}</a></small>
        </div>
      </div>
    </dialog>
  </>
}
