'use client'

import {formatPlanPrice,type PlanPrices} from '@/lib/plan-pricing-display'
import { useEffect, useRef, useState } from 'react'
import { fetchWithTimeout } from '@/lib/fetch-with-timeout'
import {
  INVITATION_HEADER_MAX_BYTES,
  INVITATION_HEADER_MAX_HEIGHT,
  INVITATION_HEADER_MAX_WIDTH,
  INVITATION_HEADER_MIN_HEIGHT,
  INVITATION_HEADER_MIN_WIDTH,
} from '@/lib/invitation-header-image'

type Invite = {
  id: string
  email: string
  name: string
  offeredPlan: 'FREE' | 'STANDARD' | 'PRO' | 'CAMPAIGN'
  promoCode: string | null
  headerImageUrl: string | null
  emailSubject?: string | null
  emailTitle?: string | null
  emailMessage?: string | null
  expiresAt: string
  sentAt: string | null
  acceptedAt: string | null
  revokedAt: string | null
  lastError: string | null
}
type Promotion = { code: string; name: string; freeMonths: number; freeUntilNotice: boolean }
type EmailCopy = { emailSubject: string; emailTitle: string; emailMessage: string }
type InviteDetails = { email: string; name: string; offeredPlan: Invite['offeredPlan']; promoCode?: string; headerImageUrl?: string }
type Edit = { invite: Invite; copy: EmailCopy }
type Preview = { subject: string; text: string; html: string }
type Action =
  | ({ action: 'invite' } & InviteDetails & EmailCopy)
  | ({ action: 'resend'; id: string } & EmailCopy)
  | { action: 'revoke' | 'delete' | 'restore'; id: string }

const defaultCopy: EmailCopy = { emailSubject: '', emailTitle: '', emailMessage: '' }
const defaultHeader = '/email/bookeasy-invitation-header-wide.jpg'
const acceptedHeaderTypes = ['image/jpeg', 'image/png', 'image/webp']

function previewWithoutLinks(html: string) {
  const document = new DOMParser().parseFromString(html, 'text/html')
  document.querySelectorAll('a[href], area[href]').forEach(link => link.removeAttribute('href'))
  return '<!doctype html>' + document.documentElement.outerHTML
}

async function normalizeInvitationHeader(file: File) {
  if (!acceptedHeaderTypes.includes(file.type) || file.size === 0 || file.size > INVITATION_HEADER_MAX_BYTES) {
    throw new Error('Alege o imagine JPG, PNG sau WebP de maximum 3 MB.')
  }

  const source = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = source
    await image.decode().catch(() => { throw new Error('Imaginea nu a putut fi procesată.') })
    const { naturalWidth: width, naturalHeight: height } = image
    if (width < INVITATION_HEADER_MIN_WIDTH || height < INVITATION_HEADER_MIN_HEIGHT) {
      throw new Error('Imaginea trebuie să aibă cel puțin 600 × 200 px.')
    }
    if (width * height > 12_000_000) throw new Error('Imaginea trebuie să aibă maximum 12 megapixeli.')

    const ratio = Math.min(1, INVITATION_HEADER_MAX_WIDTH / width, INVITATION_HEADER_MAX_HEIGHT / height)
    const scaledWidth = Math.max(1, Math.round(width * ratio))
    const scaledHeight = Math.max(1, Math.round(height * ratio))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(INVITATION_HEADER_MIN_WIDTH, scaledWidth)
    canvas.height = Math.max(INVITATION_HEADER_MIN_HEIGHT, scaledHeight)
    const context = canvas.getContext('2d', { alpha: false })
    if (!context) throw new Error('Imaginea nu a putut fi procesată.')
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, (canvas.width - scaledWidth) / 2, (canvas.height - scaledHeight) / 2, scaledWidth, scaledHeight)

    const jpeg = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.85))
    if (!jpeg || jpeg.type !== 'image/jpeg' || jpeg.size > INVITATION_HEADER_MAX_BYTES) {
      throw new Error('Imaginea nu a putut fi procesată în limita de 3 MB.')
    }
    return jpeg
  } finally {
    URL.revokeObjectURL(source)
  }
}

export default function InvitationManager() {
  const [items, setItems] = useState<Invite[]>([])
  const [promotions, setPromotions] = useState<Promotion[]>([])
  const [prices,setPrices]=useState<PlanPrices|null>(null)
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [promoCode, setPromoCode] = useState('')
  const [offeredPlan, setOfferedPlan] = useState<Invite['offeredPlan']>('STANDARD')
  const [headerImageUrl, setHeaderImageUrl] = useState('')
  const [newCopy, setNewCopy] = useState<EmailCopy>(defaultCopy)
  const [edit, setEdit] = useState<Edit | null>(null)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [previewing, setPreviewing] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [deletedId, setDeletedId] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  const subjectInput = useRef<HTMLInputElement>(null)

  const editingId = edit?.invite.id
  const copy = edit?.copy ?? newCopy
  const plan = edit?.invite.offeredPlan ?? offeredPlan
  const campaignCode = edit ? edit.invite.promoCode ?? '' : promoCode
  const header = edit ? edit.invite.headerImageUrl ?? '' : headerImageUrl
  const details: InviteDetails = {
    email: edit?.invite.email ?? email,
    name: edit?.invite.name ?? name,
    offeredPlan: plan,
    promoCode: plan === 'CAMPAIGN' ? campaignCode || undefined : undefined,
    headerImageUrl: header || undefined,
  }
  const locked = busy || uploading || previewing

  async function load() {
    const response = await fetchWithTimeout('/api/superadmin/invitations')
    const data = await response.json()
    if (!response.ok) throw Error(data.error)
    setItems(data.invitations)
    setPromotions(data.promotions)
    setPrices(data.prices)
    setLoaded(true)
  }

  useEffect(() => { void load().catch(() => setError('Invitațiile nu pot fi încărcate.')) }, [])
  useEffect(() => {
    if (editingId) subjectInput.current?.focus()
  }, [editingId])

  function updateCopy(key: keyof EmailCopy, value: string) {
    const updated = { ...copy, [key]: value }
    if (edit) setEdit({ ...edit, copy: updated })
    else setNewCopy(updated)
  }

  function openEditor(invite: Invite) {
    setError('')
    setNotice('')
    setPreview(null)
    setEdit({
      invite,
      copy: {
        emailSubject: invite.emailSubject ?? '',
        emailTitle: invite.emailTitle ?? '',
        emailMessage: invite.emailMessage ?? '',
      },
    })
  }

  function closeEditor() {
    setEdit(null)
    setPreview(null)
    setError('')
  }

  async function showPreview() {
    setPreviewing(true)
    setPreview(null)
    setError('')
    try {
      const response = await fetchWithTimeout('/api/superadmin/invitations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'preview', ...details, ...copy, email: details.email.trim() || undefined }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Previzualizarea nu a putut fi generată.')
      setPreview({ subject: data.subject, text: data.text, html: previewWithoutLinks(data.html) })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Previzualizarea nu a putut fi generată.')
    } finally {
      setPreviewing(false)
    }
  }

  async function uploadHeader(file: File) {
    setUploading(true)
    setError('')
    try {
      const form = new FormData()
      const jpeg = await normalizeInvitationHeader(file)
      form.set('image', jpeg, 'antet-invitatie.jpg')
      const response = await fetchWithTimeout('/api/superadmin/invitations/header', { method: 'POST', body: form })
      const data = await response.json()
      if (!response.ok) throw Error(data.error)
      setHeaderImageUrl(data.url)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Imaginea nu a putut fi încărcată.')
    } finally {
      setUploading(false)
    }
  }

  async function act(body: Action) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const response = await fetchWithTimeout('/api/superadmin/invitations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = await response.json()
      if (!response.ok) {
        await load().catch(() => {})
        throw Error(data.error)
      }
      if (body.action === 'delete') {
        setDeletedId(body.id)
        if (body.id === editingId) closeEditor()
      }
      if (body.action === 'restore') setDeletedId(null)
      setNotice(body.action === 'delete' ? 'Invitația a fost eliminată, iar linkul invalidat. Contul afacerii rămâne neschimbat.' : body.action === 'restore' ? 'Invitația a fost restaurată. Retrimite-o pentru un link nou.' : body.action === 'revoke'
        ? 'Linkul invitației a fost revocat.'
        : body.action === 'invite' && body.offeredPlan === 'CAMPAIGN' && body.promoCode
          ? `Invitația cu codul ${body.promoCode} a fost trimisă. Oferta se aplică după acceptarea condițiilor de către destinatar.`
          : body.action === 'invite' ? `Invitația pentru planul ${body.offeredPlan} a fost trimisă prin email.` : 'Invitația a fost retrimisă prin email.')
      await load().catch(() => setError('Lista invitațiilor nu a putut fi actualizată. Reîncarcă pagina.'))
      return true
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Conexiune întreruptă.')
      return false
    } finally {
      setBusy(false)
    }
  }

  return <div className="space-y-6">
    <form id="invitation-editor" className="card grid gap-4 p-5 sm:grid-cols-2" onChange={() => setPreview(null)} onSubmit={async event => {
      event.preventDefault()
      if (locked) return
      if (editingId) {
        if (await act({ action: 'resend', id: editingId, ...copy })) {
          setEdit(null)
          setPreview(null)
        }
      } else if (await act({ action: 'invite', ...details, ...copy })) {
        setEmail('')
        setName('')
        setPromoCode('')
        setOfferedPlan('STANDARD')
        setHeaderImageUrl('')
        setNewCopy(defaultCopy)
        setPreview(null)
      }
    }}>
      {edit && <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2">
        <h2 className="text-lg font-semibold">Editează invitația pentru {edit.invite.name || edit.invite.email}</h2>
        <button type="button" className="btn-secondary text-sm" disabled={locked} onClick={closeEditor}>Anulează editarea</button>
      </div>}
      <label className="text-sm">Emailul proprietarului
        <input type="email" required maxLength={254} autoComplete="email" className="input-field mt-1 w-full" value={details.email} onChange={event => setEmail(event.target.value)} disabled={locked || !!edit} />
      </label>
      <label className="text-sm">Numele afacerii (opțional)
        <input className="input-field mt-1 w-full" maxLength={100} value={details.name} onChange={event => setName(event.target.value)} disabled={locked || !!edit} />
      </label>
      <label className="text-sm">Planul oferit prin invitație
        <select className="input-field mt-1 w-full" value={plan} onChange={event => { setOfferedPlan(event.target.value as Invite['offeredPlan']); setPromoCode('') }} disabled={locked || !!edit}>
          <option value="FREE">FREE · fără abonament</option>
          <option value="STANDARD">STANDARD · {prices?formatPlanPrice(prices.standardMinor):'Se încarcă...'}</option>
          <option value="PRO">PRO · {prices?formatPlanPrice(prices.proMinor):'Se încarcă...'}</option>
          <option value="CAMPAIGN">CAMPANIE · acces PRO</option>
        </select>
      </label>
      {plan === 'CAMPAIGN' && <label className="text-sm">Codul campaniei
        <select className="input-field mt-1 w-full" value={campaignCode} onChange={event => setPromoCode(event.target.value)} disabled={locked || !!edit}>
          <option value="">Fără cod promoțional</option>
          {campaignCode && !promotions.some(promotion => promotion.code === campaignCode) && <option value={campaignCode}>{campaignCode}</option>}
          {promotions.map(promotion => <option key={promotion.code} value={promotion.code}>{promotion.code} · {promotion.name} · {promotion.freeUntilNotice ? 'Gratuit, fără termen stabilit' : `${promotion.freeMonths} ${promotion.freeMonths === 1 ? 'lună gratuită' : 'luni gratuite'}`}</option>)}
        </select>
      </label>}
      <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:col-span-2 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <h2 className="font-semibold text-slate-800">Mesajul invitației BookEasy</h2>
          <p className="mt-1 text-sm text-slate-600">Câmpurile goale folosesc textul standard BookEasy. Poți folosi <code>{'{afacere}'}</code> pentru a insera numele firmei. Oferta și linkul de înscriere se adaugă automat.</p>
        </div>
        <label className="text-sm">Subiectul emailului
          <input ref={subjectInput} className="input-field mt-1 w-full" maxLength={160} placeholder="Invitație BookEasy pentru afacerea ta" value={copy.emailSubject} onChange={event => updateCopy('emailSubject', event.target.value)} disabled={locked} />
        </label>
        <label className="text-sm">Titlul din email
          <input className="input-field mt-1 w-full" maxLength={120} placeholder="Invitație BookEasy" value={copy.emailTitle} onChange={event => updateCopy('emailTitle', event.target.value)} disabled={locked} />
        </label>
        <label className="text-sm sm:col-span-2">Mesajul pentru afacere
          <textarea className="input-field mt-1 w-full resize-y" rows={5} maxLength={3500} placeholder="Ex. Bună! Te invit să descoperi cum poți primi programări online pentru afacerea ta prin BookEasy." value={copy.emailMessage} onChange={event => updateCopy('emailMessage', event.target.value)} disabled={locked} />
        </label>
      </div>
      <div className="sm:col-span-2 grid gap-4 rounded-2xl border border-teal-100 bg-teal-50/40 p-4 lg:grid-cols-[minmax(0,1fr)_minmax(240px,380px)]">
        <div>
          <h2 className="font-semibold text-slate-800">Antetul invitației</h2>
          <p className="mt-1 text-sm text-slate-600">Antetul general BookEasy include logo-ul oficial și o prezentare a calendarului, mesajelor și statisticilor. Poți folosi și o imagine proprie pentru afacerea invitată.</p>
          {!edit && <div className="mt-4 flex flex-wrap items-center gap-3">
            <button type="button" className="btn-secondary text-sm" disabled={locked || !headerImageUrl} onClick={() => { setHeaderImageUrl(''); setPreview(null) }}>Folosește antetul BookEasy</button>
            <label className="btn-secondary cursor-pointer text-sm">{uploading ? 'Se încarcă...' : 'Încarcă alt antet'}
              <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={locked} onChange={event => { const file = event.target.files?.[0]; if (file) void uploadHeader(file); event.target.value = '' }} />
            </label>
          </div>}
          {!edit && <p className="mt-2 text-xs text-slate-500">JPG, PNG sau WebP · maximum 3 MB · minimum 600 × 200 px. Antetul ales rămâne și la retrimitere.</p>}
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={header || defaultHeader} alt="Previzualizare antet invitație BookEasy" className="w-full rounded-xl border border-teal-100 bg-white object-contain" />
      </div>
      <details className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-700 sm:col-span-2">
        <summary className="cursor-pointer font-semibold text-slate-800">Recomandări pentru livrarea emailului</summary>
        <p className="mt-2">Trimite invitația firmelor care au cerut-o sau au acceptat să o primească. În primele rânduri, amintește pe scurt contextul discuției.</p>
        <p className="mt-2">BookEasy trimite de la contact@bookeasy.ro. Pentru o verificare de livrare, folosește o adresă proprie și consultă „Afișează originalul” în Gmail pentru SPF, DKIM și DMARC. <a className="font-medium text-teal-800 underline" href="https://support.google.com/mail/answer/81126" target="_blank" rel="noopener noreferrer">Ghidul Gmail pentru expeditori</a></p>
      </details>
      <div className="grid gap-2 sm:col-span-2 sm:grid-cols-2">
        <button type="button" className="btn-secondary min-h-11" disabled={locked} onClick={() => void showPreview()}>{previewing ? 'Se generează previzualizarea...' : 'Previzualizează emailul'}</button>
        <button type="submit" className="btn-primary min-h-11" disabled={locked}>{busy ? 'Se procesează...' : edit ? 'Retrimite invitația' : 'Trimite invitația BookEasy'}</button>
      </div>
      <p className="text-xs text-gray-500 sm:col-span-2">Linkul de înscriere este valabil 24 de ore. Dacă ai ales o campanie, destinatarul acceptă condițiile ofertei înainte de activare.</p>
    </form>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {notice && <p role="status" className="text-sm text-green-700">{notice} {deletedId && <button type="button" disabled={locked} className="ml-2 underline" onClick={()=>void act({action:'restore',id:deletedId})}>Anulează ștergerea</button>}</p>}
    {preview && <section className="card space-y-3 p-5" aria-label="Previzualizarea invitației">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-semibold">Previzualizarea emailului</h2>
          <p className="mt-1 break-words text-sm text-slate-600">{preview.subject}</p>
        </div>
        <button type="button" className="text-sm font-medium text-teal-800 underline" onClick={() => setPreview(null)}>Închide previzualizarea</button>
      </div>
      <iframe title="Conținutul invitației BookEasy" sandbox="" referrerPolicy="no-referrer" srcDoc={preview.html} className="h-[min(70dvh,42rem)] min-h-72 w-full rounded-xl border border-slate-200 bg-white" />
      <details className="text-sm text-slate-700">
        <summary className="cursor-pointer font-medium">Versiunea text</summary>
        <p className="mt-2 whitespace-pre-wrap break-words">{preview.text}</p>
      </details>
    </section>}
    <div className="grid gap-4 lg:grid-cols-2">{items.map(invite => <article key={invite.id} className="card p-5">
      <h2 className="font-semibold">{invite.name || invite.email}</h2>
      <p className="text-sm text-gray-500">{invite.email}</p>
      <p className="mt-2 text-sm font-medium text-teal-700">Plan oferit: {invite.offeredPlan}{invite.promoCode ? ` · cod ${invite.promoCode}` : ''}</p>
      <p className="mt-1 text-xs text-gray-500">Antet: {invite.headerImageUrl ? 'personalizat' : 'BookEasy'}</p>
      <p className="mt-2 text-sm">{invite.acceptedAt ? 'Înrolare acceptată' : invite.revokedAt ? 'Invitație revocată' : new Date(invite.expiresAt) < new Date() ? 'Invitație expirată' : invite.sentAt ? 'Invitație trimisă' : 'Trimitere neconfirmată'}</p>
      <p className="mt-1 text-xs text-gray-500">Valabilă până la {new Date(invite.expiresAt).toLocaleString('ro-RO', { timeZone: 'Europe/Bucharest' })}</p>
      {invite.lastError && <p className="mt-2 text-sm text-red-700">{invite.lastError}</p>}
      <div className="mt-4 flex flex-wrap gap-3">
        <button className="text-sm text-red-700 underline" type="button" disabled={locked} onClick={() => {if(window.confirm('Ștergi invitația pentru '+invite.email+'? Linkul va fi invalidat. Un cont deja creat nu va fi șters.'))void act({action:'delete',id:invite.id})}}>Șterge invitația</button>
        <button className="btn-secondary text-sm" type="button" aria-controls="invitation-editor" disabled={locked || !!edit} onClick={() => openEditor(invite)}>{editingId === invite.id ? 'Invitație în editare' : 'Editează și retrimite'}</button>
        {!invite.acceptedAt && !invite.revokedAt && <button className="text-sm text-red-700 underline" type="button" disabled={locked} onClick={() => void act({ action: 'revoke', id: invite.id })}>Revocă linkul</button>}
      </div>
    </article>)}</div>
    {!loaded && !error && <p className="text-sm text-gray-500">Se încarcă invitațiile...</p>}
    {loaded && !items.length && <p className="text-sm text-gray-500">Nu ai trimis încă invitații.</p>}
  </div>
}
