import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/business-auth'
import { rateLimit } from '@/lib/rate-limit'
import { deleteR2File, publicR2Url, putR2File } from '@/lib/r2-storage'
import { MAX_GALLERY_PHOTOS } from '@/lib/photo-limits'

// The settings page compresses photos in the browser before upload (WebP, max
// 1920–2400 px), so real uploads are a few hundred KB. This cap only stops
// uncompressed originals from filling storage.
const MAX_SIZE = 4 * 1024 * 1024
const EXTENSION: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp']

export async function POST(req: NextRequest) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })

  const businessId = (session as any).businessId
  if (!businessId) return NextResponse.json({ error: 'not found' }, { status: 404 })

  const { allowed } = await rateLimit(`photo-upload:${businessId}`, 30, 60 * 60 * 1000) // 30 poze/oră/business
  if (!allowed) {
    return NextResponse.json({ error: 'Ai încărcat prea multe poze recent. Așteaptă puțin.' }, { status: 429 })
  }

  const formData = await req.formData()
  const file = formData.get('file') as File | null
  const kind = formData.get('kind') as string // 'hero' | 'gallery'

  if (!file) return NextResponse.json({ error: 'Fișierul lipsește.' }, { status: 400 })
  if (!ALLOWED_TYPES.includes(file.type)) {
    return NextResponse.json({ error: 'Doar imagini JPG, PNG sau WebP.' }, { status: 400 })
  }
  if (file.size > MAX_SIZE) {
    return NextResponse.json({ error: 'Imaginea este prea mare (peste 4 MB după comprimare). Încearcă altă poză.' }, { status: 400 })
  }
  if (kind !== 'hero' && kind !== 'gallery') return NextResponse.json({ error: 'Tip de poză invalid.' }, { status: 400 })
  if (kind === 'gallery' && await prisma.businessPhoto.count({ where: { businessId } }) >= MAX_GALLERY_PHOTOS) {
    return NextResponse.json({ error: `Galeria are deja ${MAX_GALLERY_PHOTOS} poze, limita maximă. Șterge una ca să adaugi alta.` }, { status: 409 })
  }

  const ext = EXTENSION[file.type] ?? 'jpg'
  const filename = `public/businesses/${businessId}/${kind}-${Date.now()}.${ext}`

  try {
    await putR2File(filename, file)
    const url = publicR2Url(filename)

    if (kind === 'hero') {
      const previous = await prisma.business.findUnique({ where: { id: businessId }, select: { heroImageUrl: true } })
      await prisma.business.update({ where: { id: businessId }, data: { heroImageUrl: url, heroImagePosition: null } })
      // The replaced cover is no longer shown anywhere; free its storage.
      if (previous?.heroImageUrl && previous.heroImageUrl !== url) await deleteR2File(previous.heroImageUrl).catch((error) => console.error('Old cover not deleted:', error))
    } else {
      await prisma.businessPhoto.create({ data: { businessId, url } })
    }

    return NextResponse.json({ url })
  } catch (err: any) {
    console.error('Eroare la upload poză:', err)
    const detail = `Upload eșuat: ${err?.message ?? 'eroare necunoscută'}`
    return NextResponse.json({ error: detail }, { status: 500 })
  }
}
