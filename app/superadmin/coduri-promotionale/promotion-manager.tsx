'use client'

import { useCallback, useEffect, useId, useRef, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, BarChart3 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { fetchWithTimeout } from '@/lib/fetch-with-timeout'
import { useInterfaceLanguage } from '@/lib/interface-language'
import { QRCodeSVG } from 'qrcode.react'

type Campaign = {
  id: string
  code: string
  name: string
  freeMonths: number
  freeUntilNotice: boolean
  regularMinor: number
  enrollmentOpen: boolean
  showOnSignup: boolean
  updatedAt: string
  startsAt: string | null
  endsAt: string | null
  deletedAt: string | null
  enrollments: number
}
type FunnelRow = { promoCode: string; utmCampaign: string; step: 'view' | 'start' | 'blocked' | 'submit' | 'rejected' | 'connection_error' | 'created'; count: number }
type CampaignTarget = { id: string; archived: boolean }
type EditTarget = CampaignTarget & Pick<Campaign, 'updatedAt' | 'startsAt' | 'endsAt'>

const funnelSteps = [
  ['view', 'Vizite'],
  ['start', 'Formulare începute'],
  ['submit', 'Formulare trimise'],
  ['created', 'Conturi create'],
] as const

function CampaignReportLink({ code }: { code: string }) {
  return (
    <Link
      href={`/superadmin/inscrieri?promo=${encodeURIComponent(code)}`}
      prefetch={false}
      aria-label={`Statistici pentru codul ${code}`}
      className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-[var(--accent)] hover:underline"
    >
      <BarChart3 size={15} aria-hidden />Statistici
    </Link>
  )
}

const blank = {
  name: '', code: '', freeMonths: 2, freeUntilNotice: true, regularMinor: 5500,
  enrollmentOpen: true, showOnSignup: false, startsAt: '', endsAt: '',
}

function localDate(iso: string | null) {
  if (!iso) return ''
  const date = new Date(iso)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

function saveDate(value: string, original?: string | null) {
  // datetime-local omits seconds and may be ambiguous when daylight saving ends.
  if (original && value === localDate(original)) return original
  return value ? new Date(value).toISOString() : null
}

function VisibilitySwitch({ enabled, disabled, code, hint, onChange }: {
  enabled: boolean
  disabled: boolean
  code?: string
  hint: string
  onChange: (enabled: boolean) => void
}) {
  const { english } = useInterfaceLanguage()
  const id = useId()
  return <div>
    <button type="button" role="switch" aria-checked={enabled} aria-describedby={id} disabled={disabled}
      className="flex min-h-11 items-center gap-2.5 rounded-md text-left text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-60"
      onClick={() => onChange(!enabled)}>
      <span className={`flex h-6 w-11 shrink-0 items-center rounded-full p-1 ${enabled ? 'bg-[var(--accent)]' : 'bg-slate-400'}`} aria-hidden>
        <span className={`size-4 rounded-full bg-white shadow-sm motion-safe:transition-transform ${enabled ? 'translate-x-5' : ''}`} />
      </span>
      <span>{english ? 'Show publicly at signup' : 'Afișează public la înscriere'}{code && <span className="sr-only" translate="no"> · {code}</span>}</span>
    </button>
    <p id={id} className="ui-muted text-xs leading-5">{hint}</p>
  </div>
}

export default function PromotionManager() {
  const router = useRouter()
  const { english } = useInterfaceLanguage()
  const [campaigns, setCampaigns] = useState<Campaign[]>([])
  const [loaded, setLoaded] = useState(false)
  const [form, setForm] = useState({ ...blank })
  const [editing, setEditing] = useState<EditTarget | null>(null)
  const [switchError, setSwitchError] = useState<{ id: string; message: string } | null>(null)
  const [conflict, setConflict] = useState<CampaignTarget | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [copied, setCopied] = useState<string | null>(null)
  const [funnel, setFunnel] = useState<FunnelRow[]>([])
  const defaultMinor = useRef(5500)
  const restoring = editing?.archived === true
  const currentCampaigns = campaigns.filter(campaign => !campaign.deletedAt)
  const archivedCampaigns = campaigns.filter(campaign => campaign.deletedAt)

  const refresh = useCallback(async () => {
    const response = await fetchWithTimeout('/api/superadmin/promotions')
    const data = await response.json()
    if (!response.ok) throw Error(data.error || 'Campaniile nu pot fi încărcate.')
    setCampaigns(data.campaigns)
    if (data.prices) defaultMinor.current = data.prices.standardMinor
    setFunnel(data.funnel ?? [])
    setLoaded(true)
  }, [])

  useEffect(() => {
    let active = true
    void refresh().then(() => {
      if (active) setForm(current => ({ ...current, regularMinor: defaultMinor.current }))
    }).catch(error => {
      if (active) setError(error.message)
    })
    return () => { active = false }
  }, [refresh])

  function startEditing(target: CampaignTarget, campaign?: Campaign) {
    const source = campaign ?? campaigns.find(c => c.id === target.id)
    if (!source || !!source.deletedAt !== target.archived) {
      setError(english ? 'Reload the page to see the latest campaign.' : 'Reîncarcă pagina pentru a vedea campania actualizată.')
      return
    }
    setEditing({ ...target, updatedAt: source.updatedAt, startsAt: source.startsAt, endsAt: source.endsAt })
    setForm(campaign
      ? { ...campaign, showOnSignup: !target.archived && campaign.showOnSignup, startsAt: localDate(campaign.startsAt), endsAt: localDate(campaign.endsAt) }
      : { ...form, showOnSignup: false, enrollmentOpen: false })
    setSwitchError(null)
    setError('')
    setNotice('')
    setConflict(null)
    document.getElementById('promotion-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  function resetForm() {
    setEditing(null)
    setForm({ ...blank, regularMinor: defaultMinor.current })
    setConflict(null)
    setError('')
  }

  async function save(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    setConflict(null)
    try {
      const body = {
        ...(editing ? { id: editing.id, restore: restoring, expectedUpdatedAt: editing.updatedAt } : {}),
        code: form.code,
        freeMonths: form.freeMonths,
        freeUntilNotice: form.freeUntilNotice,
        regularMinor: form.regularMinor,
        name: form.name,
        enrollmentOpen: form.enrollmentOpen,
        showOnSignup: form.showOnSignup,
        startsAt: saveDate(form.startsAt, editing?.startsAt),
        endsAt: saveDate(form.endsAt, editing?.endsAt),
      }
      const response = await fetchWithTimeout('/api/superadmin/promotions', {
        method: editing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = await response.json()
      if (!response.ok) {
        if (!editing && data.conflict?.archived) setConflict(data.conflict)
        throw Error(data.error || 'Campania nu a putut fi salvată.')
      }
      resetForm()
      setNotice(restoring ? 'Campania a fost restaurată cu același cod.' : 'Campania a fost salvată.')
      await refresh()
      router.refresh()
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Conexiune întreruptă. Reîncearcă.')
    } finally {
      setBusy(false)
    }
  }

  async function changeVisibility(campaign: Campaign, showOnSignup: boolean) {
    if (busy || editing?.id === campaign.id) return
    setBusy(true)
    setSwitchError(null)
    try {
      const response = await fetchWithTimeout('/api/superadmin/promotions', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: campaign.id, showOnSignup, expectedUpdatedAt: campaign.updatedAt }),
      })
      const data = await response.json()
      if (!response.ok || !data.updatedAt) throw Error(data.error)
      setCampaigns(current => current.map(c => c.id === campaign.id ? { ...c, showOnSignup, updatedAt: data.updatedAt } : c))
    } catch (error) {
      setSwitchError({ id: campaign.id, message: english
        ? 'Visibility could not be confirmed. Reload the page before trying again.'
        : (error instanceof Error && error.message) || 'Vizibilitatea nu a putut fi confirmată. Reîncarcă pagina.' })
    } finally {
      setBusy(false)
    }
  }

  async function remove(campaign: Campaign, permanent = false) {
    const message = permanent
      ? `Ștergi definitiv campania ${campaign.code}? Campania dispare din arhivă și nu mai poate fi restaurată. Ofertele deja acordate se păstrează. Dacă refolosești codul, linkurile și codurile QR existente vor deschide oferta nouă.`
      : `Arhivezi campania ${campaign.code}? Codul nu va mai accepta înscrieri noi până când îl restaurezi. Ofertele deja acordate se păstrează.`
    if (!window.confirm(message)) return
    setBusy(true)
    setError('')
    setNotice('')
    setConflict(null)
    try {
      const response = await fetchWithTimeout('/api/superadmin/promotions', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: campaign.id, permanent, expectedUpdatedAt: campaign.updatedAt }),
      })
      const data = await response.json()
      if (!response.ok) throw Error(data.error)
      if (editing?.id === campaign.id) resetForm()
      await refresh()
      router.refresh()
      setNotice(permanent ? `Campania a fost ștearsă definitiv. Poți refolosi codul ${campaign.code}.` : 'Campania a fost mutată în arhivă. O poți restaura oricând.')
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Operațiunea nu a reușit.')
    } finally {
      setBusy(false)
    }
  }

  const state = (c: Campaign) => !c.enrollmentOpen ? 'Oprită'
    : c.endsAt && new Date(c.endsAt) <= new Date() ? 'Expirată'
    : c.startsAt && new Date(c.startsAt) > new Date() ? 'Programată' : 'Activă'
  const date = (value: string | null) => value ? new Date(value).toLocaleString('ro-RO', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }) : 'Fără limită'
  const signupUrl = (code: string) => `https://bookeasy.ro/incepe?promo=${encodeURIComponent(code)}`

  async function copySignupLink(campaign: Campaign) {
    try {
      await navigator.clipboard.writeText(signupUrl(campaign.code))
      setCopied(campaign.id)
      window.setTimeout(() => setCopied(null), 2500)
    } catch {
      window.prompt('Copiază linkul de înscriere:', signupUrl(campaign.code))
    }
  }

  const totals = funnel.reduce<Record<FunnelRow['step'], number>>((counts, row) => {
    counts[row.step] += row.count
    return counts
  }, { view: 0, start: 0, blocked: 0, submit: 0, rejected: 0, connection_error: 0, created: 0 })

  return <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(300px,420px)_minmax(0,1fr)]">
    <form id="promotion-form" onSubmit={save} className="card space-y-4 p-5">
      <h2 className="text-lg font-semibold">{restoring ? 'Restaurează campania' : editing ? 'Editează campania' : 'Campanie nouă'}</h2>
      {restoring && <p className="rounded-xl bg-teal-50 p-3 text-sm text-teal-800">
        Verifică oferta și perioada. Bifează „Permite înscrieri” pentru a redeschide campania.
      </p>}
      <label className="block text-sm">Numele campaniei
        <input required minLength={2} maxLength={100} className="input-field mt-1 w-full" value={form.name} disabled={busy} onChange={e => setForm({ ...form, name: e.target.value })} />
      </label>
      <label className="block text-sm">Cod promoțional
        <input required minLength={3} maxLength={64} pattern="[A-Za-z0-9_\-]+" className="input-field mt-1 w-full uppercase" placeholder="Ex.: IARNA2026" value={form.code} disabled={busy} readOnly={restoring} onChange={e => {
          setForm({ ...form, code: e.target.value.toUpperCase() })
          if (conflict) { setConflict(null); setError('') }
        }} />
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" checked={form.freeUntilNotice} disabled={busy} onChange={e => setForm({ ...form, freeUntilNotice: e.target.checked })} />
        Gratuit, fără termen stabilit · fără trecere automată la plată
      </label>
      {!form.freeUntilNotice && <>
        <label className="block text-sm">Luni gratuite
          <input type="number" required min={1} max={24} step={1} className="input-field mt-1 w-full" value={form.freeMonths} disabled={busy} onChange={e => setForm({ ...form, freeMonths: Number(e.target.value) })} />
        </label>
        <label className="block text-sm">Tarif ulterior (lei/lună)
          <input type="number" min={0} max={100000} step="0.01" required className="input-field mt-1 w-full" value={form.regularMinor / 100} disabled={busy} onChange={e => setForm({ ...form, regularMinor: Math.round(Number(e.target.value) * 100) })} />
        </label>
      </>}
      <p className="text-xs text-gray-500">Modificările se aplică înscrierilor viitoare. Ofertele deja acceptate se păstrează. {editing && !restoring && 'Schimbarea codului invalidează linkurile care folosesc codul vechi.'}</p>
      {form.freeUntilNotice && <p className="rounded-xl bg-teal-50 p-3 text-xs text-teal-800">Activare și utilizare gratuite. O eventuală ofertă plătită se anunță cu minimum 30 de zile înainte și necesită acceptare expresă. Închiderea înscrierilor nu oprește gratuitatea deja acordată.</p>}
      <label className="block text-sm">Înscrieri începând cu <span className="text-gray-400">(opțional)</span>
        <input type="datetime-local" className="input-field mt-1 w-full" value={form.startsAt} disabled={busy} onChange={e => setForm({ ...form, startsAt: e.target.value })} />
      </label>
      <label className="block text-sm">Înscrieri până la <span className="text-gray-400">(opțional)</span>
        <input type="datetime-local" className="input-field mt-1 w-full" value={form.endsAt} disabled={busy} onChange={e => setForm({ ...form, endsAt: e.target.value })} />
      </label>
      <p className="text-xs text-gray-500">Datele sunt afișate în ora locală a dispozitivului. După data de final, codul nu mai poate fi folosit la înscrieri noi.</p>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={form.enrollmentOpen} disabled={busy} onChange={e => setForm({ ...form, enrollmentOpen: e.target.checked })} />
        Permite înscrieri cu acest cod
      </label>
      <div className="border-t border-[var(--border)] pt-1">
        <VisibilitySwitch enabled={form.showOnSignup} disabled={busy}
          onChange={showOnSignup => setForm({ ...form, showOnSignup })}
          hint={english
            ? 'Only active campaigns accept signups. Anyone can see a public code. Hidden codes can be entered manually or used via a link or QR code.'
            : 'Codul funcționează doar cât timp campania este activă. Dacă îl faci public, oricine îl poate vedea. Dacă îl ascunzi, îl poți distribui direct, prin link sau QR.'}
        />
      </div>
      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={busy} className="btn-primary">
          {busy ? 'Se salvează...' : restoring ? 'Restaurează campania' : editing ? 'Salvează modificările' : 'Creează codul'}
        </button>
        {editing && <button type="button" disabled={busy} className="btn-secondary" onClick={resetForm}>Anulează</button>}
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {conflict && <button type="button" disabled={busy} className="btn-secondary" onClick={() => startEditing(conflict)}>Continuă cu restaurarea</button>}
      {notice && <p role="status" className="text-sm text-green-700">{notice}</p>}
    </form>

    <section aria-label="Campanii existente" className="space-y-4">
      {!loaded && <p className="text-sm text-gray-500">Se încarcă...</p>}
      {loaded && !currentCampaigns.length && <p className="text-sm text-gray-500">Toate campaniile sunt în arhivă sau nu există încă promoții.</p>}
      {currentCampaigns.map(c => <article key={c.id} className="card p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 translate="no" className="break-words text-lg font-semibold">{c.name}</h2>
            <p translate="no" className="mt-1 break-all font-mono font-semibold text-teal-700">{c.code}</p>
            <p className="mt-3 text-sm">{c.freeUntilNotice ? 'Gratuit · fără termen stabilit' : `${c.freeMonths} ${c.freeMonths === 1 ? 'lună gratuită' : 'luni gratuite'}, apoi ${c.regularMinor / 100} lei/lună`}</p>
            <div className="flex flex-wrap items-center gap-x-3">
              <p className="ui-muted text-sm">{c.enrollments} {c.enrollments === 1 ? 'afacere înscrisă' : 'afaceri înscrise'}</p>
              <CampaignReportLink code={c.code} />
            </div>
            <dl className="my-3 space-y-1 text-xs text-gray-500">
              <div>Început înscrieri: {date(c.startsAt)}</div><div>Final înscrieri: {date(c.endsAt)}</div>
            </dl>
            <button type="button" disabled={busy} className="btn-secondary text-sm" onClick={() => startEditing({ id: c.id, archived: false }, c)}>Editează</button>
            <button type="button" disabled={busy} className="ml-4 text-sm text-red-700 underline" onClick={() => void remove(c)}>Arhivează</button>
          </div>
          <div className="flex shrink-0 flex-col items-center gap-2">
            <a href={signupUrl(c.code)} target="_blank" rel="noopener noreferrer" aria-label={`Deschide pagina de înrolare cu codul ${c.code}`} className="rounded-xl border border-gray-200 bg-white p-2">
              <QRCodeSVG value={signupUrl(c.code)} size={148} level="M" marginSize={2} title={`Înscriere cu codul ${c.code}`} />
            </a>
            <span className="text-xs text-gray-500">Scanează pentru înrolare</span>
            <button type="button" className="text-xs font-medium text-teal-700 underline" onClick={() => void copySignupLink(c)}>{copied === c.id ? 'Link copiat ✓' : 'Copiază linkul'}</button>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-start justify-between gap-x-3 border-t border-[var(--border)] pt-2">
          <VisibilitySwitch code={c.code} enabled={c.showOnSignup} disabled={busy || editing?.id === c.id}
            onChange={value => void changeVisibility(c, value)}
            hint={editing?.id === c.id
              ? (english ? 'Use the switch in the edit form.' : 'Modifică vizibilitatea în formularul de editare.')
              : c.showOnSignup
                ? (english ? 'Anyone can see the code while the campaign is active.' : 'Codul este vizibil tuturor doar cât timp campania este activă.')
                : (english ? 'Hidden from the public list. Share the code, link or QR code directly.' : 'Ascuns din lista publică. Poți distribui direct codul, linkul sau QR-ul.')}
          />
          <span className={`mt-2 inline-block rounded-full px-3 py-1 text-xs ${state(c) === 'Activă' ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-600'}`}>{state(c)}</span>
        </div>
        {switchError?.id === c.id && <p role="alert" className="mt-2 text-sm text-red-700">{switchError.message}</p>}
      </article>)}
      {archivedCampaigns.length > 0 && <details className="card p-5" open={!currentCampaigns.length || undefined}>
        <summary className="cursor-pointer font-semibold">Arhivă ({archivedCampaigns.length})</summary>
        <ul className="mt-3 divide-y">
          {archivedCampaigns.map(c => <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div>
              <p className="font-medium">{c.name} <span className="font-mono text-sm text-teal-700">{c.code}</span></p>
              <p className="text-xs text-gray-500">{c.enrollments} {c.enrollments === 1 ? 'afacere înscrisă' : 'afaceri înscrise'} · arhivată la {date(c.deletedAt)}</p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <CampaignReportLink code={c.code} />
              <button type="button" disabled={busy} className="btn-secondary min-h-11 text-sm" onClick={() => startEditing({ id: c.id, archived: true }, c)}>Restaurează {c.code}</button>
              <button type="button" disabled={busy} aria-label={`Șterge definitiv ${c.code}`} className="min-h-11 px-2 text-sm text-red-700 underline" onClick={() => void remove(c, true)}>Șterge definitiv</button>
            </div>
          </li>)}
        </ul>
      </details>}
      <p className="text-xs text-gray-500">Oprirea sau expirarea unui cod blochează doar înscrierile noi. Afacerile înscrise își păstrează gratuitatea acordată.</p>
    </section>

    <section className="card p-4 sm:p-5 xl:col-span-2" aria-labelledby="signup-summary">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 id="signup-summary" className="text-lg font-semibold">Înscrieri · ultimele 7 zile</h2>
        <Link href="/superadmin/inscrieri" prefetch={false} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[var(--accent)] hover:underline">
          Vezi raportul complet <ArrowRight size={16} aria-hidden />
        </Link>
      </div>
      {!loaded ? <p className="ui-muted text-sm">{error ? 'Statistici indisponibile.' : 'Se încarcă statisticile…'}</p> : !funnel.length ? (
        <p className="ui-muted text-sm">Nu există încă date de măsurare.</p>
      ) : (
        <>
          <dl className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {funnelSteps.map(([step, label]) => (
              <div key={step} className={`rounded-xl p-3 ${step === 'created' ? 'bg-[var(--accent-soft)]' : 'bg-[var(--surface-muted)]'}`}>
                <dt className="ui-muted text-xs">{label}</dt>
                <dd className="mt-1 text-xl font-bold tabular-nums">{totals[step].toLocaleString('ro-RO')}</dd>
              </div>
            ))}
          </dl>
          <p className="ui-muted mt-3 text-xs">Totaluri pentru toate sursele. O persoană poate genera mai multe vizite.</p>
        </>
      )}
    </section>
  </div>
}
