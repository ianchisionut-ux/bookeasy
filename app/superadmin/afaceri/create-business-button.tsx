'use client'

import { fetchWithTimeout } from '@/lib/fetch-with-timeout'
import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, X } from 'lucide-react'
import styles from './business-list.module.css'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { BusinessCategoryOptions } from '@/components/business-category-options'
import { type BusinessCategory } from '@/lib/business-categories'
import PromoCodeField from '@/components/promo-code-field'

export default function CreateBusinessButton() {
  const router = useRouter()
  const dialog = useRef<HTMLDialogElement>(null)
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState({ slug: '', name: '', email: '', category: 'SALON' as BusinessCategory, promoCode: '' })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit() {
    setSaving(true)
    setError('')
    try {
      const res = await fetchWithTimeout('/api/superadmin/businesses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(typeof data.error === 'string' ? data.error : 'Verifică datele completate.')
        return
      }
      dialog.current?.close()
      setForm({ slug: '', name: '', email: '', category: 'SALON', promoCode: '' })
      router.push(`/superadmin/afaceri/${data.business.id}`)
    } catch {
      setError('Conexiune eșuată. Verifică internetul și încearcă din nou.')
    } finally {
      setSaving(false)
    }
  }


  return (
    <>
      <Button type="button" onClick={() => {
        setOpen(true)
        dialog.current?.showModal()
      }}>
        <Plus size={17} aria-hidden="true" />Creează afacere
      </Button>
      <dialog ref={dialog} className={styles.create} aria-labelledby="create-business-title" onClose={() => setOpen(false)}>
        <div className="mb-2 flex items-center justify-between gap-3">
          <h2 id="create-business-title" className="text-xl font-semibold">Creează afacere</h2>
          <button type="button" aria-label="Închide" className="grid size-11 shrink-0 place-items-center" onClick={() => dialog.current?.close()}>
            <X size={19} aria-hidden="true" />
          </button>
        </div>
        <p className="mb-4 text-sm text-[var(--foreground-muted)]">
          Administratorul primește prin email un link valabil 24 de ore pentru a-și seta parola. Apoi poate continua configurarea afacerii.
        </p>

        <div className="grid gap-3 text-sm">
          <label className="grid gap-1">
            Nume afișat public
            <Input placeholder="Salon Bella" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <span className={styles.hint}>Denumirea legală și datele de facturare se completează separat în profil.</span>
          </label>
          <label className="grid gap-1">
            Adresă publică după bookeasy.ro/
            <Input placeholder="salon-bella" autoCapitalize="none" spellCheck={false} value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} />
          </label>
          <label className="grid gap-1">
            Categoria afacerii
            <select
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value as BusinessCategory })}
              className="input-field"
            >
              <BusinessCategoryOptions />
            </select>
          </label>
          <label className="grid gap-1">
            Emailul administratorului
            <Input type="email" placeholder="nume@exemplu.ro" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </label>
          {open && <PromoCodeField value={form.promoCode} onChange={promoCode => setForm({ ...form, promoCode })} />}
        </div>

        {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}

        <div className="mt-5 flex flex-col gap-2 sm:flex-row-reverse">
          <Button type="button" onClick={submit} disabled={saving}>
            {saving ? 'Se creează...' : 'Creează și trimite email'}
          </Button>
          <Button type="button" variant="secondary" onClick={() => dialog.current?.close()}>
            Anulează
          </Button>
        </div>
      </dialog>
    </>
  )
}
