'use client'

import { useState } from 'react'
import AccountShell from '../login/account-shell'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { fetchWithTimeout } from '@/lib/fetch-with-timeout'

export default function VerificationForm({ token, initialEmail, deliveryFailed = false, accountType }: { token: string; initialEmail: string; deliveryFailed?: boolean; accountType: 'customer' | 'business' }) {
  const [email, setEmail] = useState(initialEmail)
  const [verified, setVerified] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [resend, setResend] = useState(!token)

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setLoading(true); setError(''); setMessage('')
    try {
      const response = await fetchWithTimeout(resend ? '/api/auth/resend-verification' : '/api/auth/verify-email', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(resend ? { email, accountType } : { token }),
      })
      const data = await response.json()
      if (!response.ok) { setError(data.error || 'Încearcă din nou.'); return }
      if (resend) setMessage(data.message)
      else { setVerified(true); window.history.replaceState(null, '', '/verify-email') }
    } catch { setError('Conexiunea a eșuat. Încearcă din nou.') } finally { setLoading(false) }
  }

  return <AccountShell>
    <div className="w-full space-y-4">
      <section>
        <h1 className="ui-page-title mb-3">{verified ? 'Email confirmat' : token && !resend ? 'Confirmă adresa de email' : 'Verifică-ți emailul'}</h1>
        {verified ? <><p className="text-sm text-gray-600 mb-5">Adresa ta este confirmată. Intră în cont pentru a continua.</p><div className="public-flow-actions"><Link href="/login" className="btn-primary">Intră în cont</Link></div></> : <>
          <p className="ui-muted mb-5 text-sm leading-relaxed">{token && !resend ? 'Apasă pe buton pentru a confirma că această adresă îți aparține. Linkul este valabil 24 de ore.' : deliveryFailed ? 'Contul este creat, dar emailul nu a putut fi trimis. Cere un email nou pentru a confirma adresa și a continua.' : 'Am trimis un link de confirmare la înscriere. Verifică și folderul Spam. Dacă nu găsești mesajul, poți cere un email nou.'}</p>
          <form onSubmit={submit} className="space-y-4">
            {resend && <div><label htmlFor="verification-email" className="block text-sm mb-1">Adresa de email</label><Input id="verification-email" type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} /></div>}
            {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
            {message && <p role="status" className="text-sm text-emerald-700">{message}</p>}
            <Button type="submit" className="w-full" disabled={loading}>{loading ? 'Se procesează...' : resend ? 'Trimite un email nou' : 'Confirmă emailul'}</Button>
          </form>
          {!resend && <div className="public-flow-actions mt-4"><button type="button" onClick={() => { setResend(true); setError('') }} className="text-sm text-[var(--accent-hover)] underline">Link expirat? Cere unul nou</button></div>}
        </>}
      </section>
      {!verified && <Link href="/login" className="flex min-h-11 items-center justify-center text-sm font-medium text-[var(--accent-hover)] hover:underline">Ai confirmat deja? Intră în cont</Link>}
    </div>
  </AccountShell>
}
