'use client'

import { useEffect, useRef, useState } from 'react'
import { Input, Textarea } from '@/components/ui/input'
import { contactChanged, contactLines, prospectStatuses } from './prospecting-data'
import type { ProspectLead, ProspectStatus } from './prospecting-data'

export type LeadFields = Pick<ProspectLead, 'name' | 'facebookUrl' | 'website' | 'phones' | 'emails' | 'contactsEdited' | 'cityQuery' | 'confirmedCity' | 'categoryQuery' | 'status' | 'note'>
type Draft = Omit<LeadFields, 'phones' | 'emails' | 'contactsEdited' | 'facebookUrl'> & {
  facebookUrl: string
  phones: string
  emails: string
}

function initialDraft(lead: ProspectLead | null): Draft {
  return {
    name: lead?.name ?? '',
    facebookUrl: lead?.facebookUrl ?? '',
    website: lead?.website ?? '',
    phones: lead?.phones.join('\n') ?? '',
    emails: lead?.emails.join('\n') ?? '',
    cityQuery: lead?.cityQuery ?? '',
    confirmedCity: lead?.confirmedCity ?? '',
    categoryQuery: lead?.categoryQuery ?? '',
    status: lead?.status ?? 'de-verificat',
    note: lead?.note ?? '',
  }
}

export default function ProspectLeadEditor({ lead, busy, error, onClose, onSave }: {
  lead: ProspectLead | null
  busy: boolean
  error: string
  onClose: () => void
  onSave: (fields: LeadFields) => Promise<void>
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [draft, setDraft] = useState(() => initialDraft(lead))
  const [validationError, setValidationError] = useState('')

  useEffect(() => {
    const element = dialog.current
    if (!element || element.open) return
    const trigger = document.activeElement
    element.showModal()
    return () => {
      if (element.open) element.close()
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true })
    }
  }, [])

  function update<Key extends keyof Draft>(key: Key, value: Draft[Key]) {
    setDraft(current => ({ ...current, [key]: value }))
    setValidationError('')
  }

  function submit() {
    const phones = contactLines(draft.phones)
    const emails = contactLines(draft.emails)
    if (!draft.name.trim()) {
      setValidationError('Completează numele firmei.')
      return
    }
    if (phones.length > 10 || emails.length > 10) {
      setValidationError('Poți salva cel mult 10 telefoane și 10 adrese de e-mail per firmă.')
      return
    }
    void onSave({
      ...draft,
      name: draft.name.trim(),
      facebookUrl: draft.facebookUrl.trim() || null,
      phones,
      emails,
      contactsEdited: {
        phones: !!lead?.contactsEdited.phones || contactChanged(lead?.phones ?? [], phones),
        emails: !!lead?.contactsEdited.emails || contactChanged(lead?.emails ?? [], emails),
      },
    })
  }

  const textFields = [
    { key: 'name', label: 'Numele firmei', max: 200, required: true },
    { key: 'facebookUrl', label: 'Link Facebook', max: 4096 },
    { key: 'website', label: 'Site web', max: 2048 },
    { key: 'cityQuery', label: 'Localitatea căutată', max: 120 },
    { key: 'confirmedCity', label: 'Localitatea confirmată', max: 120 },
    { key: 'categoryQuery', label: 'Categoria căutată', max: 120 },
  ] as const

  return (
    <dialog
      ref={dialog}
      aria-labelledby="prospect-editor-title"
      className="ui-dialog"
      onCancel={event => {
        event.preventDefault()
        if (!busy) onClose()
      }}
    >
      <h2 id="prospect-editor-title" className="ui-section-title">{lead ? 'Editează fișa firmei' : 'Adaugă o firmă'}</h2>
      <form className="ui-form-grid mt-4" onSubmit={event => {
        event.preventDefault()
        if (!busy) submit()
      }}>
        {textFields.map(({ key, label, max, ...field }) => (
          <label key={key} className="ui-form-field ui-form-label">{label}
            <Input value={draft[key]} onChange={event => update(key, event.target.value)} maxLength={max} disabled={busy} {...field} />
          </label>
        ))}
        <label className="ui-form-field ui-form-label">Telefoane
          <Textarea rows={2} className="resize-y" value={draft.phones} onChange={event => update('phones', event.target.value)} disabled={busy} />
          <span className="ui-form-hint font-normal">Un număr pe rând, maximum 10.</span>
        </label>
        <label className="ui-form-field ui-form-label">E-mailuri
          <Textarea rows={2} className="resize-y" value={draft.emails} onChange={event => update('emails', event.target.value)} disabled={busy} />
          <span className="ui-form-hint font-normal">O adresă pe rând, maximum 10.</span>
        </label>
        <label className="ui-form-field ui-form-label">Stare
          <select className="input-field w-full" value={draft.status} onChange={event => update('status', event.target.value as ProspectStatus)} disabled={busy}>
            {Object.entries(prospectStatuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="ui-form-field ui-form-label sm:col-span-2">Notițe
          <Textarea rows={3} className="resize-y" value={draft.note} maxLength={4000} onChange={event => update('note', event.target.value)} disabled={busy} />
        </label>
        {(validationError || error) && <p role="alert" className="ui-feedback sm:col-span-2" data-tone="error">{validationError || error}</p>}
        <div className="ui-dialog-actions sm:col-span-2">
          <button type="button" className="btn-secondary min-h-11" disabled={busy} onClick={onClose}>Renunță</button>
          <button type="submit" className="btn-primary min-h-11" disabled={busy}>{busy ? 'Se salvează...' : 'Salvează firma'}</button>
        </div>
      </form>
    </dialog>
  )
}
