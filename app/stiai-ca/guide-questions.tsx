'use client'

import { useInterfaceLanguage } from '@/lib/interface-language'
import { useState } from 'react'
import { Check, Copy } from 'lucide-react'

export function GuideQuestions({ questions }: { questions: string[] }) {
  const [selected, setSelected] = useState<string[]>([])
  const [status, setStatus] = useState<'idle' | 'copied' | 'manual'>('idle')
  const { t } = useInterfaceLanguage()
  const message = ['Bună ziua! Aș dori câteva detalii înainte de programare.', ...selected, 'Mulțumesc!'].map(t).join('\n')

  async function copy() {
    try {
      await navigator.clipboard.writeText(message)
      setStatus('copied')
    } catch { setStatus('manual') }
  }

  return (
    <fieldset className="min-w-0">
      <legend className="text-xl font-semibold">Ce vrei să întrebi?</legend>
      <p className="mt-2 text-sm ui-muted">Bifează întrebările și copiază mesajul. Tu alegi unde îl trimiți.</p>
      <div className="my-3 divide-y divide-[var(--border-soft)]">
        {questions.map(question => (
          <label key={question} className="flex min-h-12 cursor-pointer items-start gap-3 py-3 text-sm leading-6">
            <input type="checkbox" className="mt-1 size-4 shrink-0 accent-[var(--brand-teal-dark)]"
              checked={selected.includes(question)}
              onChange={() => {
                setSelected(items => items.includes(question) ? items.filter(item => item !== question) : [...items, question])
                setStatus('idle')
              }} />
            {question}
          </label>
        ))}
      </div>
      {selected.length > 0 && <p className="mb-3 select-all whitespace-pre-line rounded-xl bg-[var(--brand-teal-soft)] p-3 text-sm leading-6">{message}</p>}
      <button type="button" className="btn-primary inline-flex min-h-11 items-center gap-2 px-4 text-sm disabled:opacity-50" onClick={copy} disabled={!selected.length}>
        {status === 'copied' ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
        <span aria-live="polite">{status === 'copied' ? 'Mesaj copiat' : 'Copiază mesajul'}</span>
      </button>
      {status === 'manual' && <p role="status" className="mt-2 text-sm">Selectează textul de mai sus și alege Copiază.</p>}
    </fieldset>
  )
}
