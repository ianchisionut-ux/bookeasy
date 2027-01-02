'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useInterfaceLanguage } from '@/lib/interface-language'
import { INVALID_PHONE, isPlausiblePhone } from '@/lib/contact-phone'
import { useRouter } from 'next/navigation'
import { fetchWithTimeout } from '@/lib/fetch-with-timeout'
import { OnboardingProgress } from '@/components/onboarding-progress'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { ROMANIAN_CITIES } from '@/lib/romanian-cities'
import { canonicalCategory, CATEGORY_LABEL, isPublicCategory, SIGNUP_CATEGORY_GROUPS, type PublicCategory } from '@/lib/business-categories'

type Step1Props = { currentCategory: string; categoryLocked: boolean; initialName: string; initialCity: string }

export default function Step1Form({ currentCategory, categoryLocked, initialName, initialCity }: Step1Props) {
  const router = useRouter()
  const { english } = useInterfaceLanguage()
  const categoryIsFixed = categoryLocked || !SIGNUP_CATEGORY_GROUPS.some(group => group.categories.some(value => value === canonicalCategory(currentCategory)))

  const [form, setForm] = useState({
    name: initialName,
    category: (isPublicCategory(currentCategory) ? canonicalCategory(currentCategory) : 'SALON') as PublicCategory,
    contactPhone: '',
    city: initialCity,
    address: '',
  })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [phoneTouched, setPhoneTouched] = useState(false)
  const invalidPhone = phoneTouched && !isPlausiblePhone(form.contactPhone)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setPhoneTouched(true)
    if (!isPlausiblePhone(form.contactPhone)) {
      document.getElementById('business-phone')?.focus()
      return
    }
    setLoading(true)
    setError('')

    try {
      const res = await fetchWithTimeout('/api/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // Categoria stabilită de superadmin se păstrează pe server.
        body: JSON.stringify({ step: 1, data: categoryIsFixed ? { ...form, category: undefined } : form }),
      })

      if (!res.ok) {
        setError('Verifică datele completate.')
        return
      }

      router.push('/onboarding/step-2')
    } catch {
      setError('Conexiune eșuată. Încearcă din nou.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Card>
      <OnboardingProgress step={1} />
      <p className="mb-4 text-sm leading-relaxed" translate="no">
        {english ? 'Account created. ' : 'Cont creat. '}
        <Link className="font-medium underline underline-offset-2" href="/cont/oferta-acceptata" target="_blank" rel="noopener noreferrer" prefetch={false}>
          {english ? 'View and save your signup receipt' : 'Vezi și salvează confirmarea înscrierii'}
        </Link>
      </p>
      <p className="mb-1.5 text-xs font-semibold tracking-wide text-[var(--accent)]">Pasul 1 din 4</p>
      <h1 className="mb-2 text-2xl font-bold tracking-tight">Spune-ne despre afacerea ta</h1>
      <p className="ui-muted mb-6 text-sm leading-relaxed">
        Aceste informații apar pe pagina ta publică și în conversațiile cu clienții.
      </p>

      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div>
          <label className="ui-form-label mb-1.5 block" htmlFor="business-name">Nume afișat public (brand)</label>
          <Input
            id="business-name"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="Numele afacerii tale"
            required
          />
        </div>

        {categoryIsFixed ? (
          <div>
            <p className="ui-form-label mb-1.5">Tip de afacere</p>
            <div className="rounded-xl p-4 border border-[var(--border-soft)] bg-[var(--surface-muted)]">
              <p className="text-sm font-medium">{CATEGORY_LABEL[currentCategory as keyof typeof CATEGORY_LABEL] ?? currentCategory}</p>
              <p className="text-xs ui-muted mt-0.5">Stabilit la crearea contului — pentru schimbare, contactează-ne.</p>
            </div>
          </div>
        ) : (
          <div>
            <p className="ui-form-label mb-2">Tip de afacere</p>
            <div className="space-y-3">
              {SIGNUP_CATEGORY_GROUPS.map(group => <details key={group.id} open={group.categories.some(value => value === form.category)} className="rounded-xl border border-[var(--border-soft)] px-3"><summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold marker:text-[var(--accent)]">{group.label}</summary><div className="grid grid-cols-1 gap-2 pb-3 sm:grid-cols-2">{group.categories.map((category) => (
                <button key={category} type="button" aria-pressed={form.category === category} onClick={() => setForm({ ...form, category })}
                  className="min-h-11 rounded-lg p-3 text-left transition-colors"
                  style={{ border: form.category === category ? '2px solid var(--accent)' : '1px solid var(--border-soft)', background: form.category === category ? 'var(--accent-soft)' : 'white' }}>
                  <p className="text-sm font-medium" style={{ color: form.category === category ? 'var(--accent)' : undefined }}>{CATEGORY_LABEL[category]}</p>
                </button>
              ))}</div></details>)}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="ui-form-label mb-1.5 block" htmlFor="business-phone">Telefon contact</label>
            <Input
              id="business-phone"
              type="tel"
              maxLength={30}
              autoComplete="tel"
              aria-invalid={invalidPhone}
              aria-describedby={invalidPhone ? 'business-phone-error' : undefined}
              onBlur={() => setPhoneTouched(true)}
              value={form.contactPhone}
              onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
              placeholder="07XX XXX XXX"
              required
            />
            {invalidPhone && <p id="business-phone-error" className="mt-1 text-sm text-red-700" role="alert" translate="no">
              {english ? 'Enter a valid phone number. Include the country code for numbers outside Romania.' : INVALID_PHONE}
            </p>}
          </div>
          <div>
            <label className="ui-form-label mb-1.5 block" htmlFor="business-city">Oraș</label>
            <select id="business-city" className="input-field w-full" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} required>
              <option value="" disabled>Alege orașul</option>
              {ROMANIAN_CITIES.map((city) => <option key={city} value={city}>{city}</option>)}
            </select>
          </div>
        </div>

        <div>
          <label className="ui-form-label mb-1.5 block" htmlFor="business-address">Adresa publică a afacerii (opțional)</label>
          <Input id="business-address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          <p className="mt-1 text-xs ui-muted">Poți adăuga pinul pe hartă din Setări, după ce configurezi afacerea.</p>
        </div>

        {error && <p className="text-sm text-red-600">{error}</p>}

        <div className="flex justify-end mt-2">
          <Button className="w-full sm:w-auto" type="submit" disabled={loading}>
            {loading ? 'Se salvează...' : 'Continuă →'}
          </Button>
        </div>
      </form>
    </Card>
  )
}
