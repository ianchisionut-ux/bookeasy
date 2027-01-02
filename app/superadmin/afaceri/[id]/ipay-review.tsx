'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { fetchWithTimeout } from '@/lib/fetch-with-timeout'

type Attempt = { orderNumber: string; needsOrderId: boolean; canRelease: boolean }

export default function IpayReview({ businessId }: { businessId: string }) {
  const router = useRouter()
  const [attempt, setAttempt] = useState<Attempt | null>(null)
  const [orderId, setOrderId] = useState('')
  const [typedOrder, setTypedOrder] = useState('')
  const [bankReference, setBankReference] = useState('')
  const [confirmedAbsent, setConfirmedAbsent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  async function review(action: 'load' | 'check' | 'release') {
    setBusy(true)
    setMessage('')
    try {
      const request: RequestInit = action === 'load' ? { cache: 'no-store' } : {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action, orderNumber: attempt?.orderNumber,
          ...(action === 'check' ? { orderId: orderId.trim() } : { typedOrder, bankReference, confirmedAbsent }),
        }),
      }
      const response = await fetchWithTimeout(`/api/superadmin/businesses/${businessId}/ipay`, request, 40000)
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Verificarea a eșuat.')
      if (action === 'load') {
        setAttempt(data)
        setOrderId(''); setTypedOrder(''); setBankReference(''); setConfirmedAbsent(false)
      } else {
        setAttempt(null)
        setMessage(data.message)
        router.refresh()
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Verificarea nu s-a putut finaliza.')
    } finally { setBusy(false) }
  }
  return <fieldset disabled={busy} className="mt-3 space-y-3">
    <button className="btn-secondary" type="button" onClick={() => void review('load')}>
      {busy ? 'Se verifică…' : attempt ? 'Reîncarcă starea' : 'Detalii și verificare BT'}
    </button>
    {attempt && <>
      <p>Comandă BookEasy <strong className="select-all break-all">{attempt.orderNumber}</strong></p>
      {attempt.needsOrderId && <label className="block">ID tranzacție din portalul BT (UUID)
        <input className="input-field mt-1" autoComplete="off" value={orderId} maxLength={36} onChange={e => setOrderId(e.target.value)} />
      </label>}
      <button type="button" className="btn-primary" disabled={attempt.needsOrderId && !orderId.trim()} onClick={() => void review('check')}>Verifică starea la bancă</button>
      {attempt.needsOrderId && !attempt.canRelease && <p>O încercare fără ID poate fi deblocată după cel puțin 30 de minute, doar cu confirmarea băncii.</p>}
      {attempt.canRelease && !orderId && <details className="rounded-lg border border-amber-300 bg-white p-3">
        <summary className="cursor-pointer font-medium">BT confirmă că tranzacția nu există</summary>
        <p className="my-2">Deblocarea permite o nouă plată. Un răspuns întârziat sau lipsa unui rezultat în portal nu sunt suficiente.</p>
        <label className="block">Rescrie numărul comenzii BookEasy
          <input className="input-field mt-1" autoComplete="off" value={typedOrder} onChange={e => setTypedOrder(e.target.value)} />
        </label>
        <label className="my-2 block">Referința confirmării BT (fără date de card)
          <input className="input-field mt-1" autoComplete="off" maxLength={80} value={bankReference} onChange={e => setBankReference(e.target.value)} />
        </label>
        <label className="flex items-start gap-2"><input type="checkbox" checked={confirmedAbsent} onChange={e => setConfirmedAbsent(e.target.checked)} />
          Am primit confirmarea explicită de la BT că nu există o tranzacție pentru această comandă.
        </label>
        <button type="button" className="btn-secondary mt-3" disabled={!confirmedAbsent || typedOrder !== attempt.orderNumber || bankReference.trim().length < 5} onClick={() => void review('release')}>Permite o nouă încercare</button>
      </details>}
    </>}
    <p role="status">{message}</p>
  </fieldset>
}
