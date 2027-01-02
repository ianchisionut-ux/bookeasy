'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

export function ResendButton({id,provider}: {id:string;provider:boolean}) {
  const router = useRouter()
  const [busy,setBusy] = useState(false)
  const [notice,setNotice] = useState('')
  async function resend() {
    setBusy(true)
    try {
      const response = await fetch('/api/business/contracts/' + encodeURIComponent(id) + '/resend',{method:'POST'})
      const json = await response.json()
      setNotice(response.ok ? 'Solicitarea de retrimitere a fost acceptată.' : json.error)
    } catch { setNotice('Nu am putut confirma retrimiterea. Verifică mesajele primite.') }
    finally { setBusy(false); router.refresh() }
  }
  return <div className="print:hidden">
    <button type="button" className="btn-secondary px-4 py-2 text-sm" disabled={busy} onClick={resend}>
      {busy ? 'Trimitere…' : provider ? 'Retrimite ambelor părți' : 'Retrimite pe e-mailul meu'}
    </button>
    <p role="status" className="max-w-xs text-xs">{notice}</p>
  </div>
}
