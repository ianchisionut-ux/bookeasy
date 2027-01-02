'use client'

import { fetchWithTimeout } from '@/lib/fetch-with-timeout'
import type { BusinessType } from '@prisma/client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useInterfaceLanguage } from '@/lib/interface-language'
import {formatPlanPrice,type PlanPrices} from '@/lib/plan-pricing-display'
import { SignupPromotionPicker, useSignupPromotion } from './signup-promotion'
import type { SignupPromotion } from '@/lib/promotion-campaigns'
import { useRouter } from 'next/navigation'
import { signIn } from 'next-auth/react'
import Link from 'next/link'
import SignupConsent from './signup-consent'
import { SIGNUP_TERMS_VERSION, signupOffer } from '@/lib/signup-agreement'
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
  selectedPromotion?: SignupPromotion
  publicPromotions?: SignupPromotion[]
  prices: PlanPrices
  embedded?: boolean
  campaignProfile?: { name: string; city: string; category: BusinessType }
}

export default function SignupForm({ launchOpen, lockedPromoCode, prices, embedded = false, initialPlan = 'STANDARD', campaignProfile, selectedPromotion, publicPromotions }: SignupFormProps) {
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
  const promotion = useSignupPromotion({ initial: selectedPromotion, offers: publicPromotions, lockedCode: lockedPromoCode })
  const { code: promoCode, selected: promoOffer } = promotion
  const [special, setSpecial] = useState(false)
  const [termsAccepted, setTermsAccepted] = useState(false)
  const hasPromo = Boolean(promoOffer)
  const locale = english ? 'en' : 'ro'
  const offer = promoCode.trim() && !promoOffer ? null : signupOffer({
    plan: hasPromo ? 'CAMPAIGN' : plan, monthlyMinor: monthly, locale, promoCode,
    campaign: promoOffer ?? undefined, priceVersion: promoOffer?.version ?? prices.version,
  })
  useEffect(() => { setTermsAccepted(false); setSpecial(false) }, [offer?.text, offer?.priceVersion, locale])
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
    sendSignupFunnel('start', promoCode)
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
    if (!promotion.ready()) return
    if (promoOffer && !termsAccepted) {
      markBlocked(promoCode)
      setError(english ? 'Accept the offer terms to continue.' : 'Acceptă condițiile ofertei pentru a continua.')
      return
    }
    setLoading(true)
    sendSignupFunnel('submit', promoCode)
    try {

    const res = await fetchWithTimeout('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email, password, campaignProfile, plan: hasPromo ? undefined : plan,
        promoCode: promoCode.trim() || undefined, utmCampaign: signupAttribution(promoCode).utmCampaign,
        acceptSubscriptionTerms: termsAccepted, acceptLaunchTerms: hasPromo ? termsAccepted : undefined,
        termsVersion: SIGNUP_TERMS_VERSION, acceptSpecialClauses: special, locale,
        launchOfferVersion: promoOffer?.version, planPriceVersion: prices.version,
      }),
    })
    const data = await res.json().catch(() => null)

    if (!res.ok) {
      sendSignupFunnel('rejected', promoCode)
      setError(data?.error?.password?.[0] ?? data?.error ?? 'A apărut o eroare la înscriere.')
      setLoading(false)
      return
    }

    if (!data?.success) {
      sendSignupFunnel('rejected', promoCode)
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
      sendSignupFunnel('connection_error', promoCode)
      setError('Conexiunea a eșuat. Încearcă din nou.')
    } finally {
      setLoading(false)
    }
  }

  const signupCard = (
    <div className="ui-stack w-full">
      {embedded ? <h3 id="signup-title" className="ui-section-title">{english ? 'Account details' : 'Datele contului'}</h3> : <header className="space-y-2" translate="no">
        <h1 id="signup-title" className="ui-page-title">{english ? 'Create your business account' : 'Creează contul afacerii'}</h1>
        <p className="ui-muted text-sm leading-relaxed">{english
          ? 'Get a booking calendar, a booking link and client records. Start setting up right away without email confirmation.'
          : 'Primești un calendar de programări, link de rezervare și evidența clienților. Configurarea începe imediat, fără confirmare prin email.'}</p>
      </header>}

      <form ref={formRef} aria-labelledby="signup-title" method="post" onSubmit={handleSubmit} onFocusCapture={event => {
        if (embedded) markEmbeddedView()
        if (event.target instanceof HTMLInputElement && !event.target.readOnly && !event.target.disabled) markStarted()
      }} onInvalidCapture={() => markBlocked(promoCode)} className="ui-stack">
        {!campaign && launchOpen && <SignupPromotionPicker promotion={promotion} english={english} disabled={loading} />}
        {campaign && selectedPromotion && <p className="ui-feedback break-all" data-tone={promoOffer ? 'success' : 'error'} role="status" translate="no">
          {promoOffer ? (english ? 'Applied code' : 'Cod aplicat') + ' · ' + promoCode
            : (english ? 'The offer expired. Go back to choose another option.' : 'Oferta a expirat. Revino la pasul anterior și alege o altă opțiune.')}
        </p>}
        {!promotion.locked && !promoOffer && !selectedPromotion && (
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
            <Input id="signup-email" type="email" autoComplete="email" placeholder={english ? 'name@example.com' : 'nume@exemplu.ro'} value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          <div className="ui-form-field">
            <label htmlFor="signup-password" className="ui-form-label">{english ? 'Password' : 'Parolă'}</label>
            <Input
              type="password"
              id="signup-password"
              autoComplete="new-password"
              placeholder={english ? 'At least 8 characters' : 'Minimum 8 caractere'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={8}
              required
            />
          </div>
        </div>

        {error && <p role="alert" className="ui-feedback" data-tone="error">{error}</p>}
        <SignupConsent offer={offer} english={english} checked={termsAccepted} special={special}
          onCheck={setTermsAccepted} onSpecial={setSpecial} busy={loading} />

        <Button type="submit" disabled={loading || promotion.checking || Boolean(selectedPromotion && !promoOffer)} className="mt-1 w-full">
          {loading ? (english ? 'Creating account…' : 'Se creează contul…') : (english ? 'Create account' : 'Creează cont')}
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
      <Link href="/login" className="ui-touch-target mt-3 inline-flex items-center justify-center text-sm font-medium text-[var(--accent-hover)] hover:underline">{english ? 'Already have a business account? Sign in' : 'Ai deja o afacere? Intră în cont'}</Link>
    </AccountShell>
  )
}
