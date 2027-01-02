'use client'

import { fetchWithTimeout } from '@/lib/fetch-with-timeout'
import { useState, Suspense } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import AccountShell from '../login/account-shell'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'

function ResetPasswordForm() {
  const params = useSearchParams()
  const router = useRouter()
  const token = params.get('token') ?? ''
  const accountType = params.get('type') === 'customer' ? 'customer' : 'business'

  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')

    if (newPassword !== confirmPassword) {
      setError('Parolele nu se potrivesc.')
      return
    }
    if (!token) {
      setError('Link invalid — lipsește token-ul.')
      return
    }

    setLoading(true)
    try {
      const res = await fetchWithTimeout('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, newPassword }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error ?? 'A apărut o eroare.')
        return
      }
      setDone(true)
      setTimeout(() => router.push(accountType === 'customer' ? '/cont' : '/login'), 2500)
    } catch {
      setError('Conexiune eșuată. Verifică internetul și încearcă din nou.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="w-full">
      <h1 className="ui-page-title">Setează parola</h1>

      {!token ? (
        <div className="mt-4 space-y-4">
          <p role="alert" className="ui-feedback" data-tone="error">Linkul de resetare este invalid sau incomplet.</p>
          <Link className="btn-primary flex w-full items-center justify-center" href="/forgot-password">Cere alt link</Link>
        </div>
      ) : done ? (
        <p role="status" className="ui-feedback mt-3" data-tone="success">Parola a fost setată! Te redirecționăm spre autentificare…</p>
      ) : (
        <>
          <p className="ui-muted mb-5 mt-2 text-sm">Alege o parolă nouă de cel puțin 8 caractere.</p>
          <form method="post" onSubmit={handleSubmit} className="ui-stack">
            <div className="ui-form-field">
              <label className="ui-form-label" htmlFor="password-new">Parolă nouă</label>
              <Input type="password" id="password-new" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} minLength={8} required />
            </div>
            <div className="ui-form-field">
              <label className="ui-form-label" htmlFor="password-repeat">Confirmă parola</label>
              <Input type="password" id="password-repeat" autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} minLength={8} required />
            </div>
            {error && <p role="alert" className="ui-feedback" data-tone="error">{error}</p>}
            <Button type="submit" disabled={loading} className="mt-2 w-full">
              {loading ? 'Se salvează...' : 'Setează parola'}
            </Button>
          </form>
        </>
      )}
    </div>
  )
}

export default function ResetPasswordPage() {
  return (
    <AccountShell>
      <Suspense fallback={<p className="ui-muted text-sm">Se încarcă...</p>}>
        <ResetPasswordForm />
      </Suspense>
    </AccountShell>
  )
}
