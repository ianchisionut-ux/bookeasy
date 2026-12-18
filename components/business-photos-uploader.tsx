'use client'

import { useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { fetchWithTimeout } from '@/lib/fetch-with-timeout'
import { Card } from '@/components/ui/card'
import Image from 'next/image'
import { Move, RotateCcw } from 'lucide-react'
import { compressImage } from '@/lib/image-compress'
import { COVER_MAX_SIDE, GALLERY_MAX_SIDE, MAX_GALLERY_PHOTOS } from '@/lib/photo-limits'
import {
  DEFAULT_HERO_IMAGE_POSITION,
  MAX_HERO_IMAGE_ZOOM,
  heroImageStyle,
  normalizeHeroImagePosition,
  parseHeroImagePosition,
  type HeroImagePosition,
} from '@/lib/hero-image-position'

// Frames the cover photo is shown in: the public page banner and the Descoperă card.
const BANNER_ASPECT = '1152 / 340'
const CARD_ASPECT = '298 / 145'

function HeroPositionEditor({
  src,
  initial,
  onCancel,
  onSaved,
}: {
  src: string
  initial: HeroImagePosition
  onCancel: () => void
  onSaved: () => void
}) {
  const [position, setPosition] = useState<HeroImagePosition>(initial)
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const frameRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{ pointerX: number; pointerY: number; start: HeroImagePosition } | null>(null)

  // How many pixels of the (cover-scaled, zoomed) photo stick out of the frame on each axis.
  function overflow() {
    const frame = frameRef.current?.getBoundingClientRect()
    if (!frame || !natural) return { x: 0, y: 0 }
    const scale = Math.max(frame.width / natural.width, frame.height / natural.height) * position.zoom
    return { x: natural.width * scale - frame.width, y: natural.height * scale - frame.height }
  }

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    event.currentTarget.setPointerCapture(event.pointerId)
    dragRef.current = { pointerX: event.clientX, pointerY: event.clientY, start: position }
  }

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current
    if (!drag) return
    const extra = overflow()
    const dx = event.clientX - drag.pointerX
    const dy = event.clientY - drag.pointerY
    setPosition(normalizeHeroImagePosition({
      zoom: drag.start.zoom,
      x: extra.x > 0 ? drag.start.x - (dx / extra.x) * 100 : drag.start.x,
      y: extra.y > 0 ? drag.start.y - (dy / extra.y) * 100 : drag.start.y,
    }))
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    const step = event.shiftKey ? 10 : 2
    const moves: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }
    const move = moves[event.key]
    if (!move) return
    event.preventDefault()
    setPosition((current) => normalizeHeroImagePosition({ ...current, x: current.x + move[0], y: current.y + move[1] }))
  }

  async function save() {
    setSaving(true)
    setError('')
    try {
      const res = await fetchWithTimeout('/api/business/photos/hero', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(position),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        setError(data.error ?? 'Încadrarea nu a putut fi salvată.')
        return
      }
      onSaved()
    } catch {
      setError('Conexiune eșuată. Încearcă din nou.')
    } finally {
      setSaving(false)
    }
  }

  const style = heroImageStyle(position)

  return (
    <div>
      <p className="mb-2 text-sm text-gray-500">Trage poza ca să alegi ce se vede. Poți folosi și săgețile de la tastatură.</p>
      <div
        ref={frameRef}
        role="application"
        tabIndex={0}
        aria-label="Încadrare poză de copertă"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={() => { dragRef.current = null }}
        onPointerCancel={() => { dragRef.current = null }}
        onKeyDown={onKeyDown}
        className="relative w-full cursor-grab touch-none select-none overflow-hidden rounded-xl bg-gray-100 outline-none ring-[var(--accent)] focus-visible:ring-2 active:cursor-grabbing"
        style={{ aspectRatio: BANNER_ASPECT }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt="Copertă"
          draggable={false}
          onLoad={(event) => setNatural({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover"
          style={style}
        />
        <span className="pointer-events-none absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/55 px-2 py-1 text-[11px] font-medium text-white">
          <Move size={12} aria-hidden="true" /> Pagina ta publică
        </span>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-[1fr_180px] sm:items-end">
        <label className="block text-sm text-gray-500">
          Zoom
          <input
            type="range"
            min={1}
            max={MAX_HERO_IMAGE_ZOOM}
            step={0.05}
            value={position.zoom}
            onChange={(event) => setPosition((current) => normalizeHeroImagePosition({ ...current, zoom: Number(event.target.value) }))}
            className="mt-2 block w-full accent-[var(--accent)]"
          />
        </label>
        <div>
          <p className="mb-1 text-xs text-gray-500">Card în Descoperă</p>
          <div className="relative w-full overflow-hidden rounded-lg bg-gray-100" style={{ aspectRatio: CARD_ASPECT }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt="" className="absolute inset-0 h-full w-full object-cover" style={style} />
          </div>
        </div>
      </div>

      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" onClick={save} disabled={saving} className="btn-primary min-h-10 px-4 text-sm disabled:opacity-60">
          {saving ? 'Se salvează...' : 'Salvează încadrarea'}
        </button>
        <button type="button" onClick={onCancel} disabled={saving} className="min-h-10 rounded-lg border px-4 text-sm" style={{ borderColor: 'var(--border-soft)' }}>
          Anulează
        </button>
        <button type="button" onClick={() => setPosition(DEFAULT_HERO_IMAGE_POSITION)} disabled={saving} className="ml-auto inline-flex min-h-10 items-center gap-1.5 px-2 text-sm text-gray-500 hover:text-gray-800">
          <RotateCcw size={14} aria-hidden="true" /> Centrează
        </button>
      </div>
    </div>
  )
}

export default function BusinessPhotosUploader({
  heroImageUrl,
  heroImagePosition = null,
  gallery,
}: {
  heroImageUrl: string | null
  heroImagePosition?: string | null
  gallery: { id: string; url: string }[]
}) {
  const [repositioning, setRepositioning] = useState(false)
  const router = useRouter()
  const [dragging, setDragging] = useState<'hero' | 'gallery' | null>(null)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const heroInputRef = useRef<HTMLInputElement>(null)
  const galleryInputRef = useRef<HTMLInputElement>(null)

  const [progress, setProgress] = useState('')
  const galleryFull = gallery.length >= MAX_GALLERY_PHOTOS

  // Every photo is compressed in the browser first (WebP, max 1920–2400 px),
  // so a 10 MB phone photo is stored as a few hundred KB.
  async function upload(files: File[], kind: 'hero' | 'gallery') {
    const room = kind === 'hero' ? 1 : Math.max(0, MAX_GALLERY_PHOTOS - gallery.length)
    const selected = files.filter((file) => file.type.startsWith('image/')).slice(0, room)
    if (selected.length === 0) {
      setError(kind === 'gallery' && room === 0 ? `Galeria are deja ${MAX_GALLERY_PHOTOS} poze. Șterge una ca să adaugi alta.` : 'Alege o imagine JPG, PNG sau WebP.')
      return
    }
    setUploading(true)
    setError(files.length > selected.length && kind === 'gallery' ? `Am adăugat doar ${selected.length}: galeria are maximum ${MAX_GALLERY_PHOTOS} poze.` : '')
    try {
      for (const [index, file] of selected.entries()) {
        setProgress(selected.length > 1 ? `Se încarcă ${index + 1} din ${selected.length}...` : 'Se încarcă...')
        const compressed = await compressImage(file, kind === 'hero' ? COVER_MAX_SIDE : GALLERY_MAX_SIDE, file.name)
        const formData = new FormData()
        formData.append('file', compressed)
        formData.append('kind', kind)
        const res = await fetchWithTimeout('/api/business/photos', { method: 'POST', body: formData }, 60000)
        if (!res.ok) {
          const data = await res.json().catch(() => ({}))
          setError(data.error ?? 'Eroare la încărcare.')
          break
        }
      }
      router.refresh()
    } catch {
      setError('Conexiune eșuată sau upload prea lent. Verifică internetul și încearcă din nou.')
    } finally {
      setUploading(false)
      setProgress('')
    }
  }

  function handleDrop(e: React.DragEvent, kind: 'hero' | 'gallery') {
    e.preventDefault()
    setDragging(null)
    const files = Array.from(e.dataTransfer.files ?? [])
    if (files.length) upload(kind === 'hero' ? files.slice(0, 1) : files, kind)
  }

  async function removeHero() {
    if (!confirm('Ștergi poza de copertă?')) return
    try {
      await fetchWithTimeout('/api/business/photos/hero', { method: 'DELETE' })
      router.refresh()
    } catch {
      setError('Conexiune eșuată. Încearcă din nou.')
    }
  }

  async function removeGalleryPhoto(id: string) {
    if (!confirm('Ștergi această poză?')) return
    try {
      await fetchWithTimeout(`/api/business/photos/${id}`, { method: 'DELETE' })
      router.refresh()
    } catch {
      setError('Conexiune eșuată. Încearcă din nou.')
    }
  }

  return (
    <Card className="mb-0 min-w-0">
      <h2 className="font-medium mb-1">Poze profil</h2>
      <p className="text-sm text-gray-500 mb-4">
        Poza de copertă apare pe pagina ta publică. Poți adăuga și câteva poze suplimentare (galerie).
      </p>

      {error && <p className="text-sm text-red-600 mb-3">{error}</p>}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* ── Hero ── */}
        <div className={repositioning ? 'sm:col-span-2' : undefined}>
          <p className="text-sm text-gray-500 mb-2">Poză copertă</p>
          {heroImageUrl && repositioning ? (
            <HeroPositionEditor
              key={heroImageUrl}
              src={heroImageUrl}
              initial={parseHeroImagePosition(heroImagePosition)}
              onCancel={() => setRepositioning(false)}
              onSaved={() => { setRepositioning(false); router.refresh() }}
            />
          ) : heroImageUrl ? (
            <div>
              <div className="relative rounded-xl overflow-hidden aspect-video">
                <Image src={heroImageUrl} unoptimized={heroImageUrl.startsWith('/api/storage/public/')} alt="Copertă" fill className="object-cover" style={heroImageStyle(heroImagePosition)} quality={95} />
                <button
                  onClick={removeHero}
                  aria-label="Șterge poza de copertă"
                  className="absolute top-2 right-2 bg-white/90 rounded-full w-7 h-7 flex items-center justify-center text-xs shadow"
                >
                  ✕
                </button>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" onClick={() => setRepositioning(true)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 text-sm" style={{ borderColor: 'var(--border-soft)' }}>
                  <Move size={14} aria-hidden="true" /> Repoziționează
                </button>
                <button type="button" onClick={() => heroInputRef.current?.click()} disabled={uploading} className="inline-flex min-h-9 items-center rounded-lg border px-3 text-sm disabled:opacity-60" style={{ borderColor: 'var(--border-soft)' }}>
                  {uploading ? 'Se încarcă...' : 'Schimbă poza'}
                </button>
              </div>
            </div>
          ) : (
            <div
              onDragOver={(e) => {
                e.preventDefault()
                setDragging('hero')
              }}
              onDragLeave={() => setDragging(null)}
              onDrop={(e) => handleDrop(e, 'hero')}
              onClick={() => heroInputRef.current?.click()}
              className="aspect-video rounded-xl border-2 border-dashed flex items-center justify-center text-sm text-gray-400 cursor-pointer transition"
              style={{ borderColor: dragging === 'hero' ? 'var(--accent)' : 'var(--border-soft)' }}
            >
              {uploading ? progress || 'Se încarcă...' : 'Trage o poză aici sau apasă pentru a alege'}
            </div>
          )}
          <input
            ref={heroInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => { const files = Array.from(e.target.files ?? []); e.target.value = ''; if (files.length) upload(files.slice(0, 1), 'hero') }}
          />
        </div>

        {/* ── Galerie ── */}
        <div>
          <p className="text-sm text-gray-500 mb-2">Galerie ({gallery.length}/{MAX_GALLERY_PHOTOS})</p>
          {galleryFull ? (
            <div className="aspect-video rounded-xl border-2 border-dashed flex flex-col items-center justify-center gap-1 p-4 text-center text-sm text-gray-500" style={{ borderColor: 'var(--border-soft)' }}>
              <span className="font-medium text-gray-700">Galeria este plină</span>
              <span>Maximum {MAX_GALLERY_PHOTOS} poze. Șterge una ca să adaugi alta.</span>
            </div>
          ) : (
            <div
              onDragOver={(e) => {
                e.preventDefault()
                setDragging('gallery')
              }}
              onDragLeave={() => setDragging(null)}
              onDrop={(e) => handleDrop(e, 'gallery')}
              onClick={() => !uploading && galleryInputRef.current?.click()}
              className="aspect-video rounded-xl border-2 border-dashed flex flex-col items-center justify-center gap-1 text-sm text-gray-400 cursor-pointer transition"
              style={{ borderColor: dragging === 'gallery' ? 'var(--accent)' : 'var(--border-soft)' }}
            >
              <span>{uploading ? progress || 'Se încarcă...' : '+ Adaugă poze'}</span>
              {!uploading && <span className="text-xs">Poți alege mai multe odată · încă {MAX_GALLERY_PHOTOS - gallery.length}</span>}
            </div>
          )}
          <input
            ref={galleryInputRef}
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => { const files = Array.from(e.target.files ?? []); e.target.value = ''; if (files.length) upload(files, 'gallery') }}
          />
        </div>
      </div>

      {gallery.length > MAX_GALLERY_PHOTOS && (
        <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Ai {gallery.length} poze în galerie. Pe pagina publică apar doar cele mai noi {MAX_GALLERY_PHOTOS}. Șterge {gallery.length - MAX_GALLERY_PHOTOS} ca să poți adăuga altele.</p>
      )}
      {gallery.length > 0 && (
        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 mt-4">
          {gallery.map((photo) => (
            <div key={photo.id} className="relative rounded-lg overflow-hidden aspect-square">
              <Image src={photo.url} unoptimized={photo.url.startsWith('/api/storage/public/')} alt="" fill className="object-cover" quality={90} />
              <button
                onClick={() => removeGalleryPhoto(photo.id)}
                className="absolute top-1 right-1 bg-white/90 rounded-full w-5 h-5 flex items-center justify-center text-[10px] shadow"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}
