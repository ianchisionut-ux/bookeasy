'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Card } from '@/components/ui/card'
import { compressImage } from '@/lib/image-compress'
import { COMPRESS_SKIP_BYTES, COVER_MAX_SIDE, GALLERY_MAX_SIDE, MAX_GALLERY_PHOTOS } from '@/lib/photo-limits'

type Photo = { kind: 'hero' | 'gallery'; id: string; businessId: string; businessName: string; url: string; size: number | null }

const mb = (bytes: number) => (bytes / 1048576).toLocaleString('ro-RO', { maximumFractionDigits: 1 }) + ' MB'

export default function PhotoOptimizer() {
  const [photos, setPhotos] = useState<Photo[] | null>(null)
  const [error, setError] = useState('')
  const [running, setRunning] = useState(false)
  const [status, setStatus] = useState('')
  const [saved, setSaved] = useState(0)

  const load = useCallback(async () => {
    setError('')
    const res = await fetch('/api/superadmin/photos', { cache: 'no-store' })
    if (!res.ok) { setError('Lista de poze nu s-a putut încărca.'); return }
    setPhotos((await res.json()).photos)
  }, [])
  useEffect(() => { void load() }, [load])

  const large = useMemo(() => (photos ?? []).filter((photo) => (photo.size ?? 0) > COMPRESS_SKIP_BYTES), [photos])
  const total = useMemo(() => (photos ?? []).reduce((sum, photo) => sum + (photo.size ?? 0), 0), [photos])
  const perBusiness = useMemo(() => {
    const map = new Map<string, { name: string; count: number; bytes: number }>()
    for (const photo of photos ?? []) {
      const entry = map.get(photo.businessId) ?? { name: photo.businessName, count: 0, bytes: 0 }
      if (photo.kind === 'gallery') entry.count += 1
      entry.bytes += photo.size ?? 0
      map.set(photo.businessId, entry)
    }
    return [...map.values()].sort((a, b) => b.bytes - a.bytes)
  }, [photos])

  // Runs in this browser: download, compress, send back. One photo at a time
  // so a closed tab leaves every photo either untouched or fully replaced.
  async function optimizeAll() {
    setRunning(true)
    setError('')
    let freed = 0
    let failed = 0
    for (const [index, photo] of large.entries()) {
      setStatus(`Se comprimă ${index + 1} din ${large.length}: ${photo.businessName}`)
      try {
        const source = await fetch(photo.url, { cache: 'no-store' })
        if (!source.ok) throw new Error('download')
        const blob = await source.blob()
        const compressed = await compressImage(blob, photo.kind === 'hero' ? COVER_MAX_SIDE : GALLERY_MAX_SIDE, photo.kind)
        if (compressed.size >= blob.size * 0.9 || !['image/webp', 'image/jpeg'].includes(compressed.type)) continue
        const form = new FormData()
        form.append('file', compressed)
        form.append('kind', photo.kind)
        form.append('id', photo.id)
        form.append('oldUrl', photo.url)
        const res = await fetch('/api/superadmin/photos', { method: 'POST', body: form })
        if (!res.ok) throw new Error('upload')
        freed += blob.size - compressed.size
        setSaved(freed)
      } catch {
        failed += 1
      }
    }
    setStatus(failed ? `Gata. ${failed} poze nu s-au putut comprima; încearcă din nou pentru ele.` : 'Gata. Toate pozele mari au fost comprimate.')
    setRunning(false)
    await load()
  }

  if (error) return <Card><p role="alert" className="text-sm text-red-600">{error}</p></Card>
  if (!photos) return <Card><p role="status" className="text-sm text-gray-500">Se încarcă pozele...</p></Card>

  return (
    <div className="space-y-5">
      <Card>
        <div className="grid gap-4 sm:grid-cols-3">
          <div><p className="text-xs text-gray-500">Poze în total</p><p className="text-2xl font-semibold">{photos.length}</p></div>
          <div><p className="text-xs text-gray-500">Spațiu ocupat</p><p className="text-2xl font-semibold">{mb(total)}</p></div>
          <div><p className="text-xs text-gray-500">Poze mari (peste {Math.round(COMPRESS_SKIP_BYTES / 1024)} KB)</p><p className="text-2xl font-semibold">{large.length}</p></div>
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button type="button" onClick={optimizeAll} disabled={running || large.length === 0} className="btn-primary min-h-11 px-5 disabled:opacity-60">
            {running ? 'Se comprimă...' : large.length ? `Comprimă ${large.length} poze` : 'Toate pozele sunt deja comprimate'}
          </button>
          {(running || status) && <p role="status" className="text-sm text-gray-600">{status}{saved > 0 ? ` · eliberat ${mb(saved)}` : ''}</p>}
        </div>
        <p className="mt-3 text-xs text-gray-500">Lasă pagina deschisă până se termină. Pozele se salvează ca WebP, maximum {GALLERY_MAX_SIDE} px ({COVER_MAX_SIDE} px pentru copertă); originalul se șterge după ce noua variantă e salvată.</p>
      </Card>

      <Card>
        <h2 className="mb-3 font-medium">Pe afaceri</h2>
        <div className="divide-y divide-[var(--border-soft)]">
          {perBusiness.map((business) => (
            <div key={business.name} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <span translate="no" className="min-w-0 truncate font-medium">{business.name}</span>
              <span className="shrink-0 text-gray-500">
                {business.count} în galerie{business.count > MAX_GALLERY_PHOTOS ? ` (peste limita de ${MAX_GALLERY_PHOTOS})` : ''} · {mb(business.bytes)}
              </span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  )
}
