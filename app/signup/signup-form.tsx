'use client'

import { fetchWithTimeout } from '@/lib/fetch-with-timeout'
import type { BusinessType } from '@prisma/client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useInterfaceLanguage } from '@/lib/interface-language'
import {formatPlanPrice,type PlanPrices} from '@/lib/plan-pricing-display'
import PromoCodeField,{type PromoOffer} from '@/components/promo-code-field'
import { useRouter } from 'next/navigation'
import { signIn } from 'next-auth/react'
import Link from 'next/link'
import AccountShell from '../login/account-shell'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import ClientPageLinks from '@/components/client-page-links'
import { CookiePreferencesButton } from '@/components/cookie-preferences-button'
import { completeSignupPixel, sendSignupFunnel, signupAttribution, startSignupPixel, stopSignupPixel } from '@/lib/signup-analytics-client'
import { COOKIE_CONSENT_CHANGED_EVENT, hasMarketingConsent } from '@/lib/cookie-consent'

type SignupFormProps = {
  initialPlan?: 'STANDARD' | 'PRO'
  launchOpen: boolean
  lockedPromoCode?: string
  prices: PlanPrices
  embedded?: boolean
  campaignProfile?: { name: string; city: string; category: BusinessType }
}

export default function SignupForm({ launchOpen, lockedPromoCode, prices, embedded = false, initialPlan = 'STANDARD', campaignProfile }: SignupFormProps) {
  const router = useRouter()
  const { english } = useInterfaceLanguage()
  const [selectedPlan, setPlan] = useState(initialPlan)
  const campaign = campaignProfile !== undefined
  const plan = campaign ? initialPlan : selectedPlan
  const monthly = plan === 'PRO' ? prices.proMinor : prices.standardMinor
  const label = plan === 'PRO' ? 'PRO' : 'Standard'
  const displayPrice = (minor: number | null) => english && minor != null ? (minor / 100) + ' RON/month' : formatPlanPrice(minor)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [promoCode, setPromoCode] = useState(lockedPromoCode ?? '')
  const [promoAccepted, setPromoAccepted] = useState(false)
  const [termsAccepted, setTermsAccepted] = useState(false)
  const [promoOffer,setPromoOffer]=useState<PromoOffer|null>(null)
  const hasPromo = Boolean(promoOffer)
  useEffect(()=>{setTermsAccepted(false);setPromoAccepted(false)},[promoOffer?.version])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const started = useRef(false)
  const lastBlockedAt = useRef(0)
  const formRef = useRef<HTMLFormElement>(null)
  const embeddedViewed = useRef(false)

  const markEmbeddedView = useCallback(() => {
    if (campaign || embeddedViewed.current) return
    embeddedViewed.current = true
    sendSignupFunnel('view', lockedPromoCode ?? '')
    startSignupPixel()
  }, [campaign, lockedPromoCode])

  useEffect(() => {
    // The campaign wizard already records the visit and the first interaction.
    if (campaign) return
    let observer: IntersectionObserver | undefined
    if (!embedded) {
      sendSignupFunnel('view', lockedPromoCode ?? '')
      startSignupPixel()
    } else if (formRef.current && typeof IntersectionObserver === 'function') {
      observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting && entry.intersectionRatio > 0)) {
          markEmbeddedView()
          observer?.disconnect()
        }
      }, { threshold: 0.01 })
      observer.observe(formRef.current)
    }

    const onConsentChange = () => {
      if (embedded && !embeddedViewed.current) return
      if (hasMarketingConsent()) startSignupPixel()
      else stopSignupPixel()
    }
    window.addEventListener(COOKIE_CONSENT_CHANGED_EVENT, onConsentChange)
    return () => {
      observer?.disconnect()
      window.removeEventListener(COOKIE_CONSENT_CHANGED_EVENT, onConsentChange)
    }
  }, [campaign, embedded, lockedPromoCode, markEmbeddedView])

  function markStarted() {
    if (campaign || started.current) return
    started.current = true
    sendSignupFunnel('start', lockedPromoCode ?? promoCode)
  }

  const markBlocked = useCallback((code: string) => {
    const now = Date.now()
    if (now - lastBlockedAt.current < 500) return
    lastBlockedAt.current = now
    sendSignupFunnel('blocked', code)
  }, [])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    if(promoCode.trim()&&(!promoOffer||!promoAccepted)){markBlocked(lockedPromoCode ?? promoCode);setError(lockedPromoCode?'Codul din invitație trebuie să fie valid și condițiile ofertei acceptate.':'Verifică codul și acceptă condițiile ofertei sau șterge codul pentru a continua fără ofertă.');return}
    setLoading(true)
    sendSignupFunnel('submit', lockedPromoCode ?? promoCode)
    try {

    const res = await fetchWithTimeout('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email, password, campaignProfile, plan: hasPromo ? undefined : plan,
        promoCode: promoCode.trim() || undefined, utmCampaign: signupAttribution(promoCode).utmCampaign,
        acceptSubscriptionTerms: termsAccepted, acceptLaunchTerms: hasPromo ? promoAccepted : undefined,
        launchOfferVersion: promoOffer?.version, planPriceVersion: prices.version,
      }),
    })
    const data = await res.json().catch(() => null)

    if (!res.ok) {
      sendSignupFunnel('rejected', lockedPromoCode ?? promoCode)
      setError(data?.error?.password?.[0] ?? data?.error ?? 'A apărut o eroare la înscriere.')
      setLoading(false)
      return
    }

    if (!data?.success) {
      sendSignupFunnel('rejected', lockedPromoCode ?? promoCode)
      setError('Răspunsul de la server nu a putut fi confirmat. Verifică dacă există deja contul înainte să reîncerci.')
      return
    }

    if (!campaign) completeSignupPixel()
    const result = await signIn('credentials', { email, password, accountType: 'business', redirect: false }).catch(() => null)
    if (!result || result.error) {
      router.push('/login?registered=1')
      return
    }
    router.push('/onboarding/step-1')
    router.refresh()
    } catch {
      sendSignupFunnel('connection_error', lockedPromoCode ?? promoCode)
      setError('Conexiunea a eșuat. Încearcă din nou.')
    } finally {
      setLoading(false)
    }
  }

  const promoField = <PromoCodeField value={promoCode} onChange={setPromoCode} open={launchOpen} onValidated={setPromoOffer} onVerificationError={markBlocked} locked={Boolean(lockedPromoCode)} />
  const signupCard = (
    <div className="ui-stack w-full">
      {embedded ? <h3 id="signup-title" className="ui-section-title">Datele contului</h3> : <header className="space-y-2">
        <h1 id="signup-title" className="ui-page-title">Creează contul afacerii</h1>
        <p className="ui-muted text-sm leading-relaxed">Primești un calendar de programări, link de rezervare și evidența clienților. Configurarea începe imediat, fără confirmare prin email.</p>
      </header>}
      {lockedPromoCode && <div className="ui-feedback" data-tone={promoOffer ? 'success' : 'info'} role="status">
        <strong>Oferta din link: {lockedPromoCode}</strong>
        <p>{promoOffer
          ? promoOffer.freeUntilNotice
            ? 'Activare gratuită fără termen și fără trecere automată la plată. Funcțiile PRO rămân disponibile cât timp înscrierea ta în campanie este activă.'
            : `${promoOffer.freeMonths} ${promoOffer.freeMonths === 1 ? 'lună gratuită' : 'luni gratuite'} de la finalizarea configurării, apoi ${formatPlanPrice(promoOffer.regularMinor)}. Fără debitare automată. Funcțiile PRO rămân disponibile cât timp înscrierea ta în campanie este activă.`
          : 'Verificăm automat codul. Vei vedea condițiile exacte și le vei accepta înainte de a crea contul.'}</p>
      </div>}

      <form ref={formRef} aria-labelledby="signup-title" method="post" onSubmit={handleSubmit} onFocusCapture={event => {
        if (embedded) markEmbeddedView()
        if (event.target instanceof HTMLInputElement && !event.target.readOnly && !event.target.disabled) markStarted()
      }} onInvalidCapture={() => markBlocked(lockedPromoCode ?? promoCode)} className="ui-stack">
        {!lockedPromoCode && !promoOffer && (
          <div className="ui-form-field" translate="no">
            {campaign ? (
              <p className="ui-form-label">{english ? 'After your free trial' : 'După perioada gratuită'} · {label} · {displayPrice(monthly)}</p>
            ) : <>
              <label htmlFor="signup-plan" className="ui-form-label">{english ? 'Plan after the free trial' : 'Abonament după perioada gratuită'}</label>
              <select id="signup-plan" className="input-field w-full min-w-0" value={plan} disabled={loading}
                onChange={event => {
                  setTermsAccepted(false)
                  setPlan(event.target.value === 'PRO' ? 'PRO' : 'STANDARD')
                  markStarted()
                }}>
                <option value="STANDARD">Standard · 1–3 {english ? 'professionals' : 'profesioniști'} · {displayPrice(prices.standardMinor)}</option>
                {prices.proMinor != null && <option value="PRO">PRO · {english ? 'up to 10 professionals' : 'până la 10 profesioniști'} · {displayPrice(prices.proMinor)}</option>}
              </select>
            </>}
            <p className="ui-muted text-xs leading-relaxed">{english
              ? '30 days free with assisted setup. No card or commission on your own bookings. Extra SMS messages are billed separately.'
              : '30 de zile gratuite, fără card, cu instalare asistată. Fără comision la programările proprii. SMS-urile suplimentare se plătesc separat.'}</p>
            <Link href="/pentru-afaceri#planuri-asistenta" className="text-sm font-semibold text-[var(--accent)] underline underline-offset-2">{english ? 'Clinics and custom integrations · Request a quote' : 'Clinici și integrări speciale · Cere ofertă'}</Link>
          </div>
        )}
        <div className={embedded ? 'ui-form-grid' : 'ui-stack'}>
          <div className="ui-form-field">
            <label htmlFor="signup-email" className="ui-form-label">Email</label>
            <Input id="signup-email" type="email" autoComplete="email" placeholder="nume@exemplu.ro" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          <div className="ui-form-field">
            <label htmlFor="signup-password" className="ui-form-label">Parolă</label>
            <Input
              type="password"
              id="signup-password"
              autoComplete="new-password"
              placeholder="Minimum 8 caractere"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={8}
              required
            />
          </div>
        </div>

        {embedded && !lockedPromoCode ? <details className="rounded-xl border border-[var(--border-soft)] px-3">
          <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-medium text-[var(--accent-hover)]">Ai un cod promoțional?</summary>
          <div className="pb-3">{promoField}</div>
        </details> : promoField}
        {promoOffer && !lockedPromoCode && <p className="text-xs leading-relaxed text-emerald-800">Ai acces la funcțiile PRO cât timp înscrierea ta în campanie este activă. Tariful ulterior afișat în ofertă este separat de acest acces.</p>}
        {error && <p role="alert" className="ui-feedback" data-tone="error">{error}</p>}
        <label className="flex min-h-11 items-start gap-3 text-xs leading-relaxed text-gray-600"><input type="checkbox" checked={termsAccepted} onChange={event => {setTermsAccepted(event.target.checked);setPromoAccepted(event.target.checked&&hasPromo)}} disabled={Boolean(promoCode.trim())&&!promoOffer} required className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--accent)]" /><span>Accept <Link href="/termeni-si-conditii" className="underline" target="_blank" rel="noopener noreferrer">termenii de utilizare</Link>{promoOffer?.freeUntilNotice?<> și <Link href="/legal/termeni#campanie-gratuita" className="underline" target="_blank" rel="noopener noreferrer">condițiile campaniei gratuite</Link>, fără obligație de plată. Un plan plătit viitor necesită notificare cu minimum 30 de zile înainte și acordul meu expres.</>:promoCode.trim()&&!promoOffer?' și oferta care va fi afișată după verificarea codului.':promoOffer?` și oferta validată: ${promoOffer.freeMonths} ${promoOffer.freeMonths === 1 ? 'lună gratuită' : 'luni gratuite'}, apoi ${formatPlanPrice(promoOffer.regularMinor)}.`:<span translate="no">{english
          ? ' and the ' + label + ' plan. The first 30 days after setup are free, then ' + displayPrice(monthly) + '. No automatic charges. Clinics receive a separate quote.'
          : ' și planul ' + label + '. Primele 30 de zile după configurare sunt gratuite, apoi ' + displayPrice(monthly) + '. Fără debitare automată. Clinicile primesc o ofertă separată.'}</span>}</span></label>

        <Button type="submit" disabled={loading} className="mt-1 w-full">
          {loading ? 'Se creează contul...' : 'Creează cont'}
        </Button>
      </form>
    </div>
  )

  if (embedded) return signupCard

  return (
    <AccountShell footer={<>
      <ClientPageLinks />
      <CookiePreferencesButton className="ui-touch-target ui-muted text-xs underline hover:text-[var(--accent-hover)]" />
    </>}>
      {signupCard}
      <Link href="/login" className="ui-touch-target mt-3 inline-flex items-center justify-center text-sm font-medium text-[var(--accent-hover)] hover:underline">Ai deja o afacere? Intră în cont</Link>
    </AccountShell>
  )
}
