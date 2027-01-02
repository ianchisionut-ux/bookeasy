'use client'

import { useEffect, useRef, useState } from 'react'
import { authDeadline, clearNativeGoogleFlow, isNativeGoogleApp, nativeGoogleStatus, openNativeGoogle, prepareNativeGoogle, readNativeGoogleFlow, type NativeGoogleFlow } from '@/lib/native-google-client'
import { signIn, signOut } from 'next-auth/react'
import Link from 'next/link'
import Image from 'next/image'
import { LogOut, UserRound } from 'lucide-react'
import ClientProfileForm from '@/components/client-profile-form'
import type { ClientProfileData } from '@/lib/client-profile'
import AccountDeletionCard from '@/components/account-deletion-card'

type Props = { email: string | null; name: string | null; googleAccount: boolean; businessSession: boolean; googleAvailable: boolean; oauthError: boolean; profile: ClientProfileData | null; returnTo?: string }

export default function CustomerAccount({ email, name, googleAccount, businessSession, googleAvailable, oauthError, profile, returnTo = '/cont' }: Props) {
  const [register, setRegister] = useState(false)
  const [needsAccountChoice, setNeedsAccountChoice] = useState(false)
  const [address, setAddress] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [nativeFlow, setNativeFlow] = useState<NativeGoogleFlow | null>(null)
  const [notice, setNotice] = useState('')
  const polling = useRef(false)
  const operation = useRef(0)
  const authenticated = useRef(Boolean(email || businessSession))
  const [error, setError] = useState(oauthError ? 'Conectarea Google nu a reușit. Încearcă din nou.' : '')

  useEffect(() => {
    authenticated.current = Boolean(email || businessSession)
    let active = true
    if (!isNativeGoogleApp() || email || businessSession || !googleAvailable) return
    const saved = readNativeGoogleFlow()
    if (saved) setNativeFlow(saved)
    else void prepareNativeGoogle().then((flow) => { if (active) setNativeFlow(flow) }).catch(() => {})
    return () => { active = false }
  }, [email, businessSession, googleAvailable])

  useEffect(() => {
    let active = true
    async function resume(resetBusy = false) {
      if (document.visibilityState === 'hidden' || polling.current) return
      if (authenticated.current) { clearNativeGoogleFlow(); return }
      // iOS can restore the old page with its previous busy flag still set.
      if (resetBusy) setBusy(false)
      const flow = isNativeGoogleApp() ? readNativeGoogleFlow() : null
      if (!flow?.started || polling.current) return
      polling.current = true
      let attempt = operation.current
      try {
        const state = await nativeGoogleStatus(flow)
        if (!active || attempt !== operation.current) return
        if (state.expired) {
          clearNativeGoogleFlow(flow.id)
          setNativeFlow(null)
          setNotice('')
          setError('Conectarea Google a expirat. Încearcă din nou.')
        } else if (state.ready && readNativeGoogleFlow()?.id === flow.id) {
          attempt = ++operation.current
          setBusy(true)
          const result = await authDeadline(signIn('credentials', { nativeFlowId: flow.id, nativeVerifier: flow.verifier, accountType: 'customer', redirect: false }))
          if (!active || attempt !== operation.current) return
          if (!result || result.error) throw new Error('Conectarea Google nu a putut fi preluată. Încearcă din nou.')
          clearNativeGoogleFlow(flow.id)
          window.location.assign(returnTo)
        } else setNotice('Finalizează conectarea Google, apoi revino în aplicație.')
      } catch (error) {
        if (active && attempt === operation.current) setError(error instanceof Error ? error.message : 'Conexiunea a fost întreruptă. Încearcă din nou.')
      } finally {
        polling.current = false
        if (active && attempt === operation.current) setBusy(false)
      }
    }
    const onReturn = () => { void resume(true) }
    window.addEventListener('pageshow', onReturn)
    window.addEventListener('focus', onReturn)
    document.addEventListener('visibilitychange', onReturn)
    const timer = window.setInterval(() => { if (readNativeGoogleFlow()?.started) void resume() }, 3000)
    void resume(true)
    return () => {
      active = false
      window.clearInterval(timer)
      window.removeEventListener('pageshow', onReturn)
      window.removeEventListener('focus', onReturn)
      document.removeEventListener('visibilitychange', onReturn)
    }
  }, [returnTo])

  function changeRegister(value: boolean) {
    setRegister(value)
    setNeedsAccountChoice(false)
    setPassword('')
    setConfirm('')
    setError('')
  }

  async function submitCredentials(accountType?: 'customer' | 'business') {
    setError('')
    if (register && password !== confirm) { setError('Parolele nu coincid.'); return }
    const attempt = ++operation.current
    clearNativeGoogleFlow()
    setNativeFlow(null)
    setNotice('')
    setBusy(true)
    try {
      if (register) {
        const response = await fetch('/api/auth/customer/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: address, password }) })
        const data = await response.json()
        if (!response.ok) { setError(data.error || 'Contul nu a putut fi creat.'); return }
      }
      const result = await authDeadline(signIn('credentials', {
        email: address,
        password,
        accountType: register ? 'customer' : accountType ?? 'auto',
        redirect: false,
      }))
      if (attempt !== operation.current) return
      if (!result || result.error) {
        if (result?.code === 'account_choice_required') {
          setNeedsAccountChoice(true)
          return
        }
        setNeedsAccountChoice(false)
        if (result?.code === 'email_not_verified') {
          window.location.assign(`/verify-email?type=customer&email=${encodeURIComponent(address.trim().toLowerCase())}`)
          return
        }
        setError(register ? 'Contul a fost creat. Autentifică-te cu emailul și parola alese.' : 'Email sau parolă incorectă.')
        if (register) setRegister(false)
        return
      }
      setPassword('')
      setConfirm('')
      window.location.assign(returnTo === '/fitness' ? '/cont?next=/fitness' : returnTo)
    } catch {
      setError('Conexiunea a fost întreruptă. Încearcă din nou.')
    } finally { setBusy(false) }
  }

  async function googleLogin() {
    const attempt = ++operation.current
    setNeedsAccountChoice(false)
    setBusy(true)
    setError('')
    try {
      if (isNativeGoogleApp()) {
        const flow = readNativeGoogleFlow() || await prepareNativeGoogle()
        if (attempt !== operation.current) return
        if (flow.expiresAt <= Date.now()) { clearNativeGoogleFlow(); throw new Error('Conectarea a expirat. Apasă din nou pe Google.') }
        setNativeFlow({ ...flow, started: true })
        openNativeGoogle(flow)
        setNotice('Finalizează conectarea Google, apoi revino în aplicație.')
      } else {
        const result = await authDeadline(signIn('google', { callbackUrl: returnTo, redirect: false }))
        if (attempt !== operation.current) return
        if (!result?.url || result.error) throw new Error('Conectarea Google nu a putut fi pornită.')
        window.location.assign(result.url)
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Conectarea Google nu a putut fi pornită.')
    } finally { if (attempt === operation.current) setBusy(false) }
  }

  if (email) return (
    <section className="card ui-stack p-4 sm:p-6">
      <div className="flex items-center gap-3 border-b border-[var(--border-soft)] pb-4">
        <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-[var(--accent-soft)] text-[var(--brand-ink)]"><UserRound size={24} aria-hidden="true" /></span>
        <div className="min-w-0"><h2 className="ui-section-title">{name || 'Bine ai revenit!'}</h2><p className="ui-muted [overflow-wrap:anywhere] text-sm">{email}</p></div>
      </div>
      <p className="ui-muted text-sm leading-relaxed">{googleAccount ? 'Ești conectat cu Google. Folosește acest cont la rezervare pentru recenzii verificate după vizită.' : 'Ești conectat cu email și parolă. Alege o afacere și rezervă serviciul dorit.'}</p>
      {profile && <ClientProfileForm profile={profile} />}
      <Link href="/descopera" className="btn-primary flex min-h-11 items-center justify-center">Descoperă și rezervă</Link>
      <button type="button" onClick={() => signOut({ callbackUrl: '/cont' })} className="ui-touch-target ui-muted flex w-full items-center justify-center gap-2 text-sm"><LogOut size={17} aria-hidden /> Deconectare</button>
      <AccountDeletionCard kind="customer" accountName={email} />
    </section>
  )

  if (businessSession) return (
    <section className="card ui-stack p-4 sm:p-6">
      <p className="ui-muted text-sm leading-relaxed">Ești conectat la contul unei afaceri. Pentru a folosi contul personal, deconectează-te mai întâi.</p>
      <Link href="/dashboard" className="btn-primary flex min-h-11 w-full items-center justify-center">Deschide afacerea</Link>
      <button type="button" onClick={() => signOut({ callbackUrl: '/cont' })} className="btn-secondary min-h-11 w-full">Deconectare</button>
    </section>
  )

  return (
    <section className="ui-stack p-4 sm:p-7 lg:p-9">
      <h1 className="ui-page-title tracking-tight">{register ? 'Creează cont personal' : 'Intră în cont'}</h1>
      {googleAvailable && (
        <div>
          <button type="button" disabled={busy} onClick={googleLogin} aria-describedby="google-account-note" className="btn-secondary flex min-h-12 w-full items-center justify-center gap-2.5">
            <Image src="/google-sign-in-g.png" alt="" width={200} height={204} unoptimized className="h-auto w-5 shrink-0" />
            Continuă cu Google
          </button>
          <p id="google-account-note" className="ui-form-hint mt-1.5 text-center">Pentru contul personal</p>
        </div>
      )}
      {notice && <div role="status" className="ui-feedback" data-tone="info"><p>{notice}</p>{nativeFlow && <a href={`/api/auth/native/login?flow=${encodeURIComponent(nativeFlow.id)}`} target="_blank" rel="noopener noreferrer" className="ui-touch-target inline-flex items-center underline">Deschide Google</a>}</div>}
      <form method="post" aria-label={register ? 'Date cont personal' : 'Date de autentificare'} onSubmit={event => {
        event.preventDefault()
        if (!busy && !needsAccountChoice) void submitCredentials()
      }} className="ui-stack">
        <div className="ui-form-field"><label htmlFor="customer-email" className="ui-form-label">Email</label><input id="customer-email" className="input-field w-full" type="email" autoComplete="email" maxLength={254} required value={address} disabled={busy} onChange={(event) => { setAddress(event.target.value); setNeedsAccountChoice(false) }} /></div>
        <div className="ui-form-field"><label htmlFor="customer-password" className="ui-form-label">Parolă</label><input id="customer-password" className="input-field w-full" type="password" aria-describedby={register ? 'customer-password-hint' : undefined} autoComplete={register ? 'new-password' : 'current-password'} minLength={register ? 8 : undefined} maxLength={register ? 72 : undefined} required value={password} disabled={busy} onChange={(event) => { setPassword(event.target.value); setNeedsAccountChoice(false) }} />{register && <p id="customer-password-hint" className="ui-form-hint">Cel puțin 8 caractere.</p>}</div>
        {register && <div className="ui-form-field"><label htmlFor="customer-confirm" className="ui-form-label">Confirmă parola</label><input id="customer-confirm" className="input-field w-full" type="password" autoComplete="new-password" minLength={8} maxLength={72} required value={confirm} disabled={busy} onChange={(event) => setConfirm(event.target.value)} /></div>}
        {error && <p role="alert" className="ui-feedback" data-tone="error">{error}</p>}
        {needsAccountChoice ? (
          <div className="ui-feedback space-y-2" data-tone="info">
            <p role="status">Datele se potrivesc ambelor conturi. Alege contul pe care vrei să-l deschizi.</p>
            <div className="ui-form-grid">
              <button type="button" className="btn-secondary min-h-11 text-sm" disabled={busy} onClick={() => void submitCredentials('customer')}>Cont personal</button>
              <button type="button" className="btn-secondary min-h-11 text-sm" disabled={busy} onClick={() => void submitCredentials('business')}>Afacerea mea</button>
            </div>
          </div>
        ) : (
          <button type="submit" disabled={busy} className="btn-primary min-h-12 w-full">{busy ? 'Se procesează...' : register ? 'Creează contul' : 'Intră în cont'}</button>
        )}
        {!register && <Link href="/forgot-password" className="ui-touch-target inline-flex items-center justify-center text-sm text-[var(--accent-hover)] hover:underline">Ai uitat parola?</Link>}
      </form>
      <div className="grid grid-cols-2 gap-2 border-t border-[var(--border-soft)] pt-3 text-center text-sm font-semibold text-[var(--brand-ink)]">
        <button type="button" disabled={busy} onClick={() => changeRegister(!register)} className="ui-touch-target rounded-[var(--radius-control)] bg-[var(--accent-soft)] p-2 hover:brightness-95">{register ? 'Înapoi la autentificare' : 'Creează cont personal'}</button>
        <Link href="/signup" className="ui-touch-target inline-flex items-center justify-center rounded-[var(--radius-control)] bg-[var(--surface-muted)] p-2 hover:brightness-95">Creează cont de afacere</Link>
      </div>
      <p className="ui-caption ui-muted text-center">Prin continuare accepți <Link href="/termeni-si-conditii" className="underline">Termenii</Link> și <Link href="/politica-de-confidentialitate" className="underline">Politica de confidențialitate</Link>.</p>
      <Link href="/stergere-cont" className="ui-touch-target ui-caption ui-muted inline-flex items-center justify-center text-center underline">Ștergerea unui cont existent și a datelor</Link>
    </section>
  )
}
