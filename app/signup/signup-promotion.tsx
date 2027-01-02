'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, Tag } from 'lucide-react'
import { fetchWithTimeout } from '@/lib/fetch-with-timeout'
import type { SignupPromotion } from '@/lib/promotion-campaigns'
import { sendSignupFunnel } from '@/lib/signup-analytics-client'
import styles from './signup-promotion.module.css'

type Failure = 'invalid' | 'network' | 'limit' | 'expired' | 'pending'
const messages: Record<Failure, [string, string]> = {
  invalid: ['Codul nu este valid sau campania nu este activă.', 'This code is invalid or the offer is inactive.'],
  network: ['Nu am putut verifica oferta. Încearcă din nou.', 'We could not verify the offer. Please try again.'],
  limit: ['Prea multe verificări. Încearcă din nou într-un minut.', 'Too many attempts. Try again in a minute.'],
  expired: ['Oferta a expirat. Alege altă ofertă sau elimină codul.', 'This offer has expired. Choose another offer or remove the code.'],
  pending: ['Aplică sau șterge codul înainte de a continua.', 'Apply or clear the code before continuing.'],
}
const empty: SignupPromotion[] = []
const deadline = (offer: SignupPromotion) => offer.endsAt ? Date.parse(offer.endsAt) : Infinity

export function useSignupPromotion({
  offers = empty, lockedCode, initial, active = true,
}: { offers?: SignupPromotion[]; lockedCode?: string; initial?: SignupPromotion; active?: boolean }) {
  const [code, setCode] = useState(initial?.code ?? lockedCode ?? '')
  const [choice, setChoice] = useState<SignupPromotion | null>(initial ?? null)
  const [checking, setChecking] = useState(false)
  const [failure, setFailure] = useState<Failure | null>(null)
  const [now, setNow] = useState(0)
  const request = useRef<AbortController | null>(null)
  const [locked, setLocked] = useState(Boolean(lockedCode))
  const expired = Boolean(choice && deadline(choice) <= now)
  const selected = expired ? null : choice

  // Keep expired offers out of a form left open overnight. Registration also
  // checks the time window and the version of the accepted offer on the server.
  useEffect(() => {
    const dates = offers.map(deadline)
    if (choice) dates.push(deadline(choice))
    if (!dates.some(Number.isFinite)) return
    let timer: number
    function update() {
      window.clearTimeout(timer)
      const current = Date.now()
      setNow(current)
      const next = Math.min(...dates.filter(date => date > current))
      if (Number.isFinite(next)) timer = window.setTimeout(update, Math.min(next - current, 2_147_483_647))
    }
    update()
    document.addEventListener('visibilitychange', update)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', update)
    }
  }, [choice, offers])

  function change(value: string, offer: SignupPromotion | null = null) {
    request.current?.abort()
    setLocked(false)
    setChecking(false)
    setFailure(null)
    setChoice(offer)
    setCode(value)
  }

  const apply = useCallback(async (value: string) => {
    const normalized = value.trim().toUpperCase()
    if (!normalized) return
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setChecking(true)
    setChoice(null)
    setFailure(null)
    try {
      const response = await fetchWithTimeout('/api/promotions/validate', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: normalized }), signal: controller.signal,
      })
      const data = await response.json()
      if (controller.signal.aborted) return
      if (!response.ok || !data?.version) {
        setFailure(response.status === 429 ? 'limit' : response.status === 400 ? 'invalid' : 'network')
        sendSignupFunnel('blocked', normalized)
        return
      }
      setChoice({ ...data, code: normalized })
      setCode(normalized)
    } catch {
      if (!controller.signal.aborted) setFailure('network')
    } finally {
      if (!controller.signal.aborted) setChecking(false)
    }
  }, [])

  useEffect(() => {
    if (active && locked && lockedCode && !choice) void apply(lockedCode)
  }, [active, locked, lockedCode, choice, apply])
  useEffect(() => () => request.current?.abort(), [])

  function ready() {
    if (checking) return false
    if (!code.trim() || (selected && deadline(selected) > Date.now())) return true
    if (selected) setNow(Date.now())
    else if (!failure) setFailure('pending')
    document.getElementById('promo-code')?.focus()
    return false
  }

  const visible = locked ? [] : offers.filter(offer => deadline(offer) > now)
  const list = !selected ? visible : visible.some(offer => offer.code === selected.code)
    ? visible.map(offer => offer.code === selected.code ? selected : offer)
    : [selected, ...visible]
  return { code, locked, list, selected, checking, failure: expired ? 'expired' as const : failure,
    ready, apply: () => apply(code), edit: (value: string) => change(value),
    choose: (offer: SignupPromotion) => change(offer.code, offer), clear: () => change('') }
}

function description(offer: SignupPromotion, en: boolean) {
  if (offer.freeUntilNotice) return en ? 'Free until further notice' : 'Gratuit fără termen stabilit'
  const months = offer.freeMonths
  const price = (offer.regularMinor / 100).toLocaleString(en ? 'en-GB' : 'ro-RO')
  return en
    ? months + (months === 1 ? ' month free' : ' months free') + ', then ' + price + ' RON/month'
    : months + (months === 1 ? ' lună gratuită' : ' luni gratuite') + ', apoi ' + price + ' lei/lună'
}

export function SignupPromotionPicker({ promotion, english, disabled = false }: {
  promotion: ReturnType<typeof useSignupPromotion>; english: boolean; disabled?: boolean
}) {
  const { code, locked, list, selected, checking, failure, apply, edit, choose, clear } = promotion
  return <section className={styles.picker} translate="no" aria-label={english ? 'Promotions' : 'Promoții'}>
    {list.length > 0 && <fieldset disabled={disabled}>
      <legend>{locked ? (english ? 'Your invitation' : 'Oferta din link') : (english ? 'Special offers' : 'Oferte promoționale')}</legend>
      {list.map(offer => {
        const checked = selected?.code === offer.code
        return <label key={offer.code} className={styles.option}>
          <input type="radio" name="team" value={'CAMPAIGN:' + offer.code} checked={checked} onChange={() => choose(offer)} />
          <span>
            <strong>{description(offer, english)}</strong>
            <small><b>{offer.code}</b>{offer.endsAt && <> · {english ? 'Join by ' : 'Înscrieri până la '}
              <time dateTime={offer.endsAt}>{new Date(offer.endsAt).toLocaleString(english ? 'en-GB' : 'ro-RO', {
                timeZone: 'Europe/Bucharest', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
              })}</time> {english ? '(Romania)' : '(ora României)'}</>}</small>
          </span>
          <span className={styles.mark}>{checked && <Check size={14} strokeWidth={3} aria-hidden />}</span>
        </label>
      })}
    </fieldset>}
    {selected ? <div className={styles.applied}>
      <span role="status">{english ? 'Code applied. PRO features while enrolled.' : 'Cod aplicat. Acces PRO cât timp ești în campanie.'}</span>
      {!locked && <button type="button" disabled={disabled} onClick={clear}>{english ? 'Remove' : 'Elimină'}</button>}
    </div> : <div>
      <label htmlFor="promo-code"><Tag size={15} aria-hidden />{english ? 'Promo code' : 'Cod promoțional'}
        {!locked && <span>{english ? '(optional)' : '(opțional)'}</span>}
      </label>
      <div className={styles.entry}>
        <input id="promo-code" className="input-field" autoComplete="off" autoCapitalize="characters" spellCheck={false}
          placeholder={english ? 'Enter code' : 'Introdu codul'} maxLength={64} readOnly={locked} disabled={disabled}
          value={code} onChange={event => edit(event.target.value)} aria-invalid={Boolean(failure)}
          aria-describedby={failure ? 'promo-error' : undefined}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault()
              if (!checking) void apply()
            }
          }} />
        <button type="button" disabled={disabled || checking || !code.trim()} onClick={apply}>
          {checking ? (english ? 'Checking…' : 'Verific…') : (english ? 'Apply' : 'Aplică')}
        </button>
      </div>
      {failure && <div className={styles.applied}>
        <span id="promo-error" role="alert">{messages[failure][english ? 1 : 0]}</span>
        <button type="button" disabled={disabled} onClick={clear}>{english ? 'Remove code' : 'Elimină codul'}</button>
      </div>}
    </div>}
  </section>
}
