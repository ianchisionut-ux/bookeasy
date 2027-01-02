'use client'

import { DragEvent, useEffect, useRef, useState } from 'react'
import IpayReview from './ipay-review'
import { useRouter } from 'next/navigation'
import { Card } from '@/components/ui/card'
import { Input, Pill } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { fetchWithTimeout } from '@/lib/fetch-with-timeout'

const LABEL: Record<string, string> = { GRATUIT: 'Gratuit', NEPLATIT: 'Neplătit', PLATIT: 'Plătit', RESTANT: 'Restant' }
const TONE: Record<string, 'success' | 'warning' | 'danger' | 'neutral'> = { GRATUIT: 'neutral', NEPLATIT: 'warning', PLATIT: 'success', RESTANT: 'danger' }

type Props = {
  campaignManaged?: boolean
  billingMode: 'PAID' | 'FREE' | 'CAMPAIGN'
  businessId: string; initialPlanName: string | null; initialStatus: string; initialNote: string | null
  initialAmount: number | null; initialSubtotal: number | null; initialVatRate: number
  initialDueAt: string | null; invoiceName: string | null; initialLegalName: string
  paymentState: string | null; paymentError: string | null; paidAt: string | null
  initialClientType: string; initialCif: string | null; initialRegCom: string | null
  initialAddress: string | null; initialCounty: string | null; initialCity: string | null
  initialPostalCode: string | null; initialEmail: string | null
  initialRepresentativeName: string | null; initialRepresentativeRole: string | null
}

export default function BillingSection(p: Props) {
  const router = useRouter(), inputRef = useRef<HTMLInputElement>(null)
  const [status, setStatus] = useState(p.initialStatus), [note, setNote] = useState(p.initialNote ?? '')
  const [subtotal, setSubtotal] = useState(p.initialSubtotal?.toString() ?? ''), [vatRate, setVatRate] = useState(String(p.initialVatRate)), [dueAt, setDueAt] = useState(p.initialDueAt?.slice(0, 10) ?? '')
  const [legalName, setLegalName] = useState(p.initialLegalName), [clientType, setClientType] = useState(p.initialClientType === 'PF' ? 'PF' : 'PJ')
  const [cif, setCif] = useState(p.initialCif ?? ''), [regCom, setRegCom] = useState(p.initialRegCom ?? ''), [address, setAddress] = useState(p.initialAddress ?? '')
  const [county, setCounty] = useState(p.initialCounty ?? ''), [city, setCity] = useState(p.initialCity ?? ''), [postalCode, setPostalCode] = useState(p.initialPostalCode ?? ''), [email, setEmail] = useState(p.initialEmail ?? '')
  const [representativeName, setRepresentativeName] = useState(p.initialRepresentativeName ?? ''), [representativeRole, setRepresentativeRole] = useState(p.initialRepresentativeRole ?? '')
  const [file, setFile] = useState<File | null>(null), [invoiceName, setInvoiceName] = useState(p.invoiceName), [dragging, setDragging] = useState(false)
  const [saving, setSaving] = useState(false), [message, setMessage] = useState('')
  const estimatedTotal = subtotal ? Number(subtotal) * (1 + Number(vatRate) / 100) : 0
  const verifying = Boolean(p.paymentState && !['DEPOSITED', 'DECLINED'].includes(p.paymentState))
  const canUpload = p.billingMode !== 'FREE' && !verifying && status !== 'PLATIT' && !(p.campaignManaged && !p.initialAmount)
  useEffect(() => { setNote(p.initialNote ?? '') }, [p.initialNote])

  async function persistSettings() {
    const res = await fetchWithTimeout(`/api/superadmin/businesses/${p.businessId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
      ...(p.billingMode === 'PAID' && !verifying ? {
        ...(status !== p.initialStatus ? { billingStatus: status } : {}),
        ...(subtotal !== (p.initialSubtotal?.toString() ?? '') ? { billingSubtotal: subtotal ? Number(subtotal) : null } : {}),
        ...(Number(vatRate) !== p.initialVatRate ? { billingVatRate: Number(vatRate) } : {}),
        ...(dueAt !== (p.initialDueAt?.slice(0, 10) ?? '') ? { billingDueAt: dueAt ? new Date(`${dueAt}T12:00:00Z`).toISOString() : null } : {}),
      } : {}),
      ...(note !== (p.initialNote ?? '') ? { billingNote: note || null } : {}),
      billingLegalName: legalName || null, billingClientType: clientType, billingCif: cif || null,
      billingRegCom: regCom || null, billingAddress: address || null, billingCounty: county || null,
      billingCity: city || null, billingPostalCode: postalCode || null, billingEmail: email || null,
      contractRepresentativeName: representativeName || null, contractRepresentativeRole: representativeRole || null,
    }) })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(typeof data.error === 'string' ? data.error : 'Datele nu au putut fi salvate.')
  }

  async function save() {
    if (file && !canUpload) { setMessage('Factura nu poate fi încărcată în starea curentă. Retrage fișierul sau verifică starea plății.'); return }
    setSaving(true); setMessage('')
    try {
      await persistSettings()
      if (file) {
        const form = new FormData(); form.set('file', file)
        const upload = await fetchWithTimeout(`/api/superadmin/businesses/${p.businessId}/invoice`, { method: 'POST', body: form }, 30_000)
        const data = await upload.json().catch(() => ({}))
        if (!upload.ok) throw new Error(data.error || 'Upload eșuat.')
        setInvoiceName(file.name); setFile(null)
      }
      setMessage('Datele de facturare au fost salvate.'); router.refresh()
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Salvarea a eșuat.') }
    finally { setSaving(false) }
  }

  async function generateInvoice() {
    setSaving(true); setMessage('')
    try {
      await persistSettings()
      const response = await fetchWithTimeout(`/api/superadmin/businesses/${p.businessId}/invoice/generate`, { method: 'POST' }, 30_000)
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || 'Factura nu a putut fi emisă.')
      setInvoiceName(`${String(data.reference).replace(/\s+/g, '_')}.pdf`)
      setMessage(`Factura ${data.reference} a fost emisă în Signal: ${Number(data.total).toFixed(2)} RON.`); router.refresh()
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Factura nu a putut fi emisă.') }
    finally { setSaving(false) }
  }

  async function removeInvoice() {
    if (!confirm('Elimini factura încărcată din Bookeasy? O factură fiscală emisă în Signal nu poate fi ștearsă.')) return
    setSaving(true); setMessage('')
    try {
      const res = await fetchWithTimeout(`/api/superadmin/businesses/${p.businessId}/invoice`, { method: 'DELETE' })
      const data = await res.json().catch(() => ({})); if (!res.ok) throw new Error(data.error || 'Ștergerea a eșuat.')
      setInvoiceName(null); setMessage('Factura încărcată a fost eliminată.'); router.refresh()
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Ștergerea a eșuat.') }
    finally { setSaving(false) }
  }

  function dropped(event: DragEvent) { event.preventDefault(); setDragging(false); if (event.dataTransfer.files[0]) setFile(event.dataTransfer.files[0]) }

  return <Card>
    <div className="flex items-center justify-between mb-1"><h2 className="font-medium">Abonament și factură</h2><Pill tone={TONE[status]}>{LABEL[status]}</Pill></div>
    <p className="text-sm text-gray-500 mb-4">Emiți factura separat și încarci documentul aici. Verifică dacă totalul și scadența coincid cu factura înainte de salvare.</p>
    {p.campaignManaged && <p className="mb-4 rounded-xl bg-[var(--accent-soft)] p-3 text-xs leading-relaxed">Tariful și scadența sunt gestionate automat. Înregistrează încasările în cardul campaniei de mai sus. Datele juridice și emiterea facturii rămân disponibile aici.</p>}
    {p.billingMode === 'FREE' && <p className="mb-4 rounded-xl bg-[var(--accent-soft)] p-3 text-xs leading-relaxed">Acest cont este gratuit. Pentru facturare, schimbă tipul contului în „Cu plată” folosind cardul de mai sus.</p>}
    {p.paymentState && <div className="mb-4 rounded-xl border border-gray-200 bg-gray-50 p-3 text-xs text-gray-600">
      <strong>BT iPay:</strong> {p.paymentState}{p.paidAt ? ` · achitată ${new Date(p.paidAt).toLocaleString('ro-RO')}` : ''}
      {p.paymentError && p.paymentState !== 'DEPOSITED' ? <span className="block mt-1 text-red-700">{p.paymentError}</span> : null}
      {verifying && p.paymentState !== 'REGISTERING' && <IpayReview businessId={p.businessId} />}
    </div>}
    <fieldset disabled={p.billingMode !== 'PAID' || verifying} className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4 disabled:opacity-75">
      <div><label className="text-sm text-gray-500 block mb-1.5">Plan</label><Input value={p.initialPlanName ?? ''} disabled /></div>
      <div><label className="text-sm text-gray-500 block mb-1.5">Status plată</label><select value={status} onChange={(e) => setStatus(e.target.value)} className="input-field w-full">{Object.entries(LABEL).filter(([value]) => value !== 'GRATUIT' || p.billingMode === 'FREE').map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
      <div><label className="text-sm text-gray-500 block mb-1.5">Valoare fără TVA (RON)</label><Input type="number" min="0.01" step="0.01" value={subtotal} onChange={(e) => setSubtotal(e.target.value)} /></div>
      <div><label className="text-sm text-gray-500 block mb-1.5">TVA</label><select value={vatRate} onChange={(e) => setVatRate(e.target.value)} className="input-field w-full">{[21, 19, 11, 9, 5, 0].map((value) => <option key={value} value={value}>{value}%</option>)}</select></div>
      <div><label className="text-sm text-gray-500 block mb-1.5">Scadență</label><Input type="date" value={dueAt} onChange={(e) => setDueAt(e.target.value)} /></div>
      <div><label className="text-sm text-gray-500 block mb-1.5">Total estimat</label><Input value={`${estimatedTotal.toFixed(2)} RON`} disabled /></div>
    </fieldset>
    <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-1">Date juridice și de facturare</p>
    <p className="mb-3 text-sm text-gray-500">Se folosesc pe factură și în contracte. Numele brandului afișat în marketplace se editează separat, sus.</p>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
      <div className="sm:col-span-2"><label className="text-sm text-gray-500 block mb-1.5">{clientType === 'PJ' ? 'Denumirea legală de pe factură' : 'Numele persoanei de pe factură'}</label><Input value={legalName} onChange={(e) => setLegalName(e.target.value)} /></div>
      <div><label className="text-sm text-gray-500 block mb-1.5">Tip client</label><select value={clientType} onChange={(e) => setClientType(e.target.value)} className="input-field w-full"><option value="PJ">Persoană juridică</option><option value="PF">Persoană fizică</option></select></div>
      <div><label className="text-sm text-gray-500 block mb-1.5">{clientType === 'PJ' ? 'CIF' : 'CNP (opțional)'}</label><Input value={cif} onChange={(e) => setCif(e.target.value)} /></div>
      {clientType === 'PJ' && <div><label className="text-sm text-gray-500 block mb-1.5">Nr. Registrul Comerțului</label><Input value={regCom} onChange={(e) => setRegCom(e.target.value)} /></div>}
      <div><label className="text-sm text-gray-500 block mb-1.5">E-mail facturare</label><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
      <div className="sm:col-span-2"><label className="text-sm text-gray-500 block mb-1.5">Adresă</label><Input value={address} onChange={(e) => setAddress(e.target.value)} /></div>
      <div><label className="text-sm text-gray-500 block mb-1.5">Județ</label><Input value={county} onChange={(e) => setCounty(e.target.value)} /></div>
      <div><label className="text-sm text-gray-500 block mb-1.5">Localitate</label><Input value={city} onChange={(e) => setCity(e.target.value)} /></div>
      <div><label className="text-sm text-gray-500 block mb-1.5">Cod poștal</label><Input value={postalCode} onChange={(e) => setPostalCode(e.target.value)} /></div>
      <div><label className="text-sm text-gray-500 block mb-1.5">Reprezentant pentru contracte</label><Input value={representativeName} onChange={(e) => setRepresentativeName(e.target.value)} /></div>
      <div><label className="text-sm text-gray-500 block mb-1.5">Funcția reprezentantului</label><Input value={representativeRole} onChange={(e) => setRepresentativeRole(e.target.value)} /></div>
    </div>
    <label className="text-sm text-gray-500 block mb-1.5">Notă internă (opțional)</label><Input placeholder="ex: abonament septembrie" value={note} onChange={(e) => setNote(e.target.value)} className="mb-3" />
    <fieldset className="mb-4 rounded-xl border border-gray-200 p-3" disabled={saving || !canUpload}>
      <legend className="px-1 text-sm font-medium">Încarcă factura emisă manual</legend>
      <p className="text-xs text-gray-500">PDF, JPG sau PNG · maximum 10 MB. Documentul devine disponibil proprietarului după salvare.</p>
      <input ref={inputRef} type="file" accept="application/pdf,image/jpeg,image/png" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      <button type="button" onClick={() => inputRef.current?.click()} onDragOver={(e) => { e.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={dropped} className={`mt-3 w-full rounded-xl border-2 border-dashed p-4 text-center text-sm ${dragging ? 'border-[var(--accent)] bg-[var(--accent-soft)]' : 'border-gray-200 bg-gray-50'}`}>{file ? file.name : 'Alege un PDF, JPG sau PNG'}</button>
      {invoiceName && <button type="button" onClick={removeInvoice} disabled={saving} className="mt-2 text-xs text-red-600">Elimină numai factura încărcată manual</button>}
    </fieldset>
    {file && <button type="button" className="mb-3 text-xs underline" disabled={saving} onClick={() => { setFile(null); if (inputRef.current) inputRef.current.value = '' }}>Retrage fișierul selectat</button>}
    <div className="flex flex-wrap items-center gap-3">
      <Button onClick={save} disabled={saving}>{saving ? 'Se salvează…' : file ? 'Salvează și încarcă factura' : 'Salvează datele'}</Button>
      {invoiceName && <a href={`/api/billing/invoice/${p.businessId}`} className="text-sm text-[var(--accent)] hover:underline">Descarcă {invoiceName}</a>}
    </div>
    {!invoiceName && !file && canUpload && <details className="mt-4">
      <summary className="cursor-pointer text-xs text-gray-500">Opțional · emitere prin Signal</summary>
      <Button variant="secondary" onClick={generateInvoice} disabled={saving}>Emite factura în Signal</Button>
    </details>}
    {message && <p className="mt-3 text-sm text-gray-600">{message}</p>}
  </Card>
}
