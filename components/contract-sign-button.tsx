'use client'

import { useRef, useState, type PointerEvent } from 'react'
import { useRouter } from 'next/navigation'
import { MANDATE_DECLARATION, MAX_POINTS, MAX_STROKES, SIGNING_DECLARATION, type SignaturePoint } from '@/lib/contract-signing-text'

type Props = {
  type: 'SERVICES' | 'DPA'
  documentHash: string
  initialName: string
  signerRole: string
  providerBusinessId?: string
  contractId?: string
}

export function ContractSignButton({ type, documentHash, initialName, signerRole, providerBusinessId, contractId }: Props) {
  const router = useRouter()
  const modal = useRef<HTMLDialogElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const strokes = useRef<SignaturePoint[][]>([])
  const drawing = useRef<number | null>(null)
  const [confirmed, setConfirmed] = useState(false)
  const [mandate, setMandate] = useState(false)
  const [reference, setReference] = useState('')
  const [drawn, setDrawn] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [challenge, setChallenge] = useState('')
  const [code, setCode] = useState('')
  const [result, setResult] = useState<{id:string; sent?:boolean} | null>(null)
  const provider = Boolean(providerBusinessId && contractId)
  const frozen = saving || Boolean(challenge)
  const ready = drawn && confirmed && (!provider || (mandate && reference.trim().length >= 5))

  function point(event: PointerEvent<HTMLCanvasElement>): SignaturePoint {
    const element = canvas.current!
    const rect = element.getBoundingClientRect()
    return [
      Math.round(Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)) * element.width),
      Math.round(Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)) * element.height),
    ]
  }

  function start(event: PointerEvent<HTMLCanvasElement>) {
    if (frozen || drawing.current !== null || strokes.current.length >= MAX_STROKES) return
    event.preventDefault()
    const element = canvas.current!
    element.setPointerCapture(event.pointerId)
    const ctx = element.getContext('2d')!
    const first = point(event)
    strokes.current.push([first])
    ctx.beginPath()
    ctx.moveTo(...first)
    drawing.current = event.pointerId
  }

  function move(event: PointerEvent<HTMLCanvasElement>) {
    if (frozen || drawing.current !== event.pointerId) return
    event.preventDefault()
    if (strokes.current.reduce((n, line) => n + line.length, 0) >= MAX_POINTS) {
      setError('Ai atins limita desenului. Șterge și redesenează dacă semnătura este incompletă.')
      drawing.current = null
      return
    }
    const ctx = canvas.current!.getContext('2d')!
    const next = point(event)
    strokes.current[strokes.current.length - 1].push(next)
    ctx.lineWidth = 2.5
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = '#1d3440'
    ctx.lineTo(...next)
    ctx.stroke()
    setDrawn(true)
  }

  function clear() {
    const element = canvas.current
    element?.getContext('2d')?.clearRect(0, 0, element.width, element.height)
    drawing.current = null
    strokes.current = []
    setDrawn(false)
    setError('')
  }

  function openDialog() {
    clear()
    setConfirmed(false)
    setMandate(false)
    setReference('')
    setCode('')
    setChallenge('')
    modal.current?.showModal()
  }

  async function submit(action: 'request-code' | 'sign') {
    if (saving || !ready || (action === 'sign' && (!challenge || code.length !== 6))) return
    if (provider && /\d{13}/.test(reference.replace(/[^\d]/g,''))) {
      setError('Introdu o referință scurtă, fără CNP sau serii ale actelor de identitate.')
      return
    }
    setSaving(true)
    setError('')
    try {
      const url = provider
        ? `/api/superadmin/businesses/${providerBusinessId}/contracts/${contractId}/sign`
        : '/api/business/contracts'
      const response = await fetch(url, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action, type, documentHash, signerName:initialName.trim(), signerRole:signerRole.trim(),
          strokes:strokes.current.filter(line => line.length > 1), confirmed,
          ...(provider ? {mandateVerified:mandate, mandateReference:reference.trim()} : {}),
          ...(action === 'sign' ? {challengeId:challenge, code} : {}),
        }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(typeof data.error === 'string' ? data.error : 'Operațiunea nu a fost confirmată.')
      setCode('')
      if (action === 'request-code') {
        setChallenge(data.challengeId)
        return
      }
      setResult(data)
      modal.current?.close()
      router.refresh()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Verifică starea documentului și încearcă din nou.')
    } finally { setSaving(false) }
  }

  if (result) return <p role="status" className="text-sm">
    {provider ? (result.sent ? 'Document semnat. Mesajele au fost acceptate pentru trimitere.' : 'Document semnat. Verifică trimiterea și reîncearcă din exemplar.') : 'Document semnat. Urmează semnătura furnizorului.'}{' '}
    <a className="underline" href={'/contracte/' + result.id}>Deschide exemplarul</a>
  </p>

  return <>
    <button type="button" onClick={openDialog} className="btn-primary px-4 py-2 text-sm">{provider ? 'Contrasemnează' : 'Semnează'}</button>
    <dialog ref={modal} aria-label="Semnează documentul" onCancel={e => { if (saving) e.preventDefault() }}
      className="m-auto max-h-[92dvh] w-[calc(100%-1.5rem)] max-w-xl overflow-y-auto rounded-2xl bg-white p-4 text-left shadow-xl backdrop:bg-black/60 sm:p-6">
      <h2 className="text-lg font-bold">{type === 'SERVICES' ? 'Contract de servicii' : 'Acord de prelucrare a datelor'}</h2>
      <p className="mt-1 break-all font-mono text-xs text-gray-500">SHA-256 · {documentHash}</p>
      <p className="mt-3 text-sm">Semnezi ca <strong>{initialName}</strong> · {signerRole}</p>
      {!provider && <p className="mt-1 text-xs text-gray-600">Poți actualiza reprezentantul din Setări înainte de semnare.</p>}
      <fieldset disabled={frozen}>
        {provider && <div className="mt-4 rounded-lg border p-3">
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={mandate} onChange={e=>setMandate(e.target.checked)} />{MANDATE_DECLARATION}</label>
          <label className="mt-3 block text-sm">Referința verificării, fără CNP sau copie de act
            <input maxLength={160} value={reference} onChange={e=>setReference(e.target.value)}
              placeholder="Ex. extras ONRC din 02.01.2027" className="input-field mt-1 w-full" />
          </label>
        </div>}
        <p className="mt-4 text-sm font-medium">Semnează cu degetul sau mouse-ul</p>
        <canvas ref={canvas} width={600} height={220} onPointerDown={start} onPointerMove={move}
          onLostPointerCapture={()=>{ drawing.current=null }}
          className="mt-1 h-auto w-full touch-none rounded-xl border-2 border-dashed border-gray-300 bg-white" aria-label="Suprafață pentru desenarea semnăturii" />
        {!challenge && <button type="button" onClick={clear} className="mt-2 text-sm underline">Șterge și redesenează</button>}
        <label className="mt-4 flex items-start gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} className="mt-1" />{SIGNING_DECLARATION}</label>
      </fieldset>
      {challenge ? <div className="mt-4 rounded-lg border p-3">
        <label className="text-sm font-semibold">Codul primit pe e-mailul contului
          <input type="text" inputMode="numeric" autoComplete="one-time-code" value={code} maxLength={6} disabled={saving}
            onChange={e=>setCode(e.target.value.replace(/\D/g,''))} className="input-field mt-1 w-full tracking-widest" />
        </label>
        <p role="status" className="mt-1 text-xs text-gray-600">Codul este valabil 10 minute. Poți cere un cod nou după un minut. Numai ultimul cod este valid.</p>
        <div className="mt-3 flex flex-wrap gap-4 text-sm underline">
          <button type="button" disabled={saving} onClick={()=>submit('request-code')}>Retrimite codul</button>
          <button type="button" disabled={saving} onClick={()=>{setChallenge('');setCode('');setError('')}}>Editează semnătura</button>
        </div>
      </div> : <p className="mt-3 text-xs text-gray-600">Primești codul pe e-mailul contului. După contrasemnare, fiecare semnatar primește linkul protejat către exemplarul final.</p>}
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <button type="button" onClick={()=>modal.current?.close()} disabled={saving} className="btn-secondary px-4 py-2 text-sm">Renunță</button>
        <button type="button" onClick={()=>submit(challenge ? 'sign' : 'request-code')} disabled={saving || !ready || (!!challenge && code.length !== 6)}
          className="btn-primary px-4 py-2 text-sm disabled:opacity-50">{saving ? 'Se verifică…' : challenge ? 'Confirmă semnătura' : 'Trimite codul pe e-mail'}</button>
      </div>
    </dialog>
  </>
}
