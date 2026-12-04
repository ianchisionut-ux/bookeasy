'use client'

import { useState } from 'react'
import { Check, Share2 } from 'lucide-react'

export default function ShareBookingLink({ businessName, url }: { businessName: string; url: string }) {
  const [message, setMessage] = useState('')

  async function share() {
    setMessage('')
    try {
      if (navigator.share) {
        await navigator.share({ title: `Programare la ${businessName}`, text: `Rezerva online la ${businessName} pe BookEasy.`, url })
        return
      }
      await navigator.clipboard.writeText(url)
      setMessage('Link copiat')
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
      setMessage('Nu am putut copia linkul')
    }
  }

  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" onClick={share} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-white/25 bg-white/10 px-4 py-2.5 text-sm font-medium text-white backdrop-blur transition hover:bg-white/20">
        {message === 'Link copiat' ? <Check size={15} aria-hidden="true" /> : <Share2 size={15} aria-hidden="true" />}
        Distribuie linkul
      </button>
      <span role="status" aria-live="polite" className="text-xs text-white">{message}</span>
    </span>
  )
}
