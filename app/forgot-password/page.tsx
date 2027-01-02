'use client'

import { fetchWithTimeout } from '@/lib/fetch-with-timeout'
import { useState } from 'react'
import Link from 'next/link'
import AccountShell from '../login/account-shell'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      const response = await fetchWithTimeout('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      })
      if (!response.ok) throw new Error('Request failed')
      setSent(true)
    } catch {
      setError('Cererea nu a putut fi trimisă. Așteaptă puțin și încearcă din nou.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <AccountShell>
      <h1 className="ui-page-title">{sent ? 'Verifică-ți emailul' : 'Ai uitat parola?'}</h1>
      {sent ? (
        <div role="status" className="ui-muted mt-3 space-y-3 text-sm">
          <p>Dacă există un cont asociat adresei, vei primi instrucțiuni de resetare prin email. Verifică și folderul Spam.</p>
          <p>Dacă nu ajunge, încearcă din nou mai târziu sau <Link href="/contact" className="underline">contactează-ne</Link>.</p>
          <button type="button" onClick={() => setSent(false)} className="btn-secondary w-full">Cere alt link</button>
        </div>
      ) : (
        <>
          <p className="ui-muted mb-5 mt-2 text-sm leading-relaxed">Introdu adresa de email asociată contului pentru a primi un link de resetare.</p>
          <form method="post" onSubmit={handleSubmit} className="ui-stack">
            <div className="ui-form-field">
              <label className="ui-form-label" htmlFor="reset-email">Email</label>
              <Input id="reset-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="nume@exemplu.ro" />
            </div>
            <Button type="submit" disabled={loading} className="w-full">
              {loading ? 'Se trimite...' : 'Trimite link de resetare'}
            </Button>
            {error && <p role="alert" className="ui-feedback" data-tone="error">{error}</p>}
          </form>
        </>
      )}
      <Link href="/cont" className="mt-3 inline-flex min-h-11 items-center justify-center text-sm font-medium text-[var(--accent-hover)] hover:underline">Înapoi la autentificare</Link>
    </AccountShell>
  )
}
