'use client'

import { useState } from 'react'
import { Eye, EyeOff, Trash2 } from 'lucide-react'
import styles from './business-list.module.css'
import { useRouter } from 'next/navigation'
import { fetchWithTimeout } from '@/lib/fetch-with-timeout'

export default function BusinessRowActions({
  businessId,
  businessName,
  publicListed,
}: {
  businessId: string
  businessName: string
  publicListed: boolean
}) {
  const [loading, setLoading] = useState(false)
  const router = useRouter()

  async function toggle() {
    setLoading(true)
    try {
      await fetchWithTimeout(`/api/superadmin/businesses/${businessId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ publicListed: !publicListed }),
      })
      router.refresh()
    } catch {
      alert('Conexiune eșuată. Încearcă din nou.')
    } finally {
      setLoading(false)
    }
  }

  async function remove() {
    const confirmation = prompt(`Această acțiune e ireversibilă. Scrie "${businessName}" pentru confirmare:`)
    if (confirmation !== businessName) return
    setLoading(true)
    try {
      const res = await fetchWithTimeout(`/api/superadmin/businesses/${businessId}`, { method: 'DELETE' })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        alert(data.error ?? 'Ștergerea a eșuat.')
        return
      }
      router.refresh()
    } catch {
      alert('Conexiune eșuată. Încearcă din nou.')
    } finally {
      setLoading(false)
    }
  }


  const visibilityLabel = publicListed ? 'Ascunde de pe pagina publică' : 'Afișează pe pagina publică'
  const VisibilityIcon = publicListed ? Eye : EyeOff

  return (
    <div className={styles.rowActions}>
      <button
        type="button"
        onClick={toggle}
        disabled={loading}
        className={styles.visibility}
        title={visibilityLabel}
        aria-label={`Vizibilitate publică pentru ${businessName}`}
        aria-pressed={publicListed}
      >
        <VisibilityIcon size={15} aria-hidden="true" />
        {publicListed ? 'Vizibilă' : 'Ascunsă'}
      </button>
      <button
        type="button"
        onClick={remove}
        disabled={loading}
        className={styles.remove}
        aria-label={`Șterge afacerea ${businessName}`}
        title="Șterge afacerea"
      >
        <Trash2 size={16} aria-hidden="true" />
      </button>
    </div>
  )
}
