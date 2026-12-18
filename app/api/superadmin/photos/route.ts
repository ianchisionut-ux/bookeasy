import { NextRequest } from 'next/server'
import { privateJson } from '@/lib/private-json'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { deleteR2File, publicR2Url, putR2File, r2FileSize } from '@/lib/r2-storage'

// One-time clean-up of photos uploaded before compression existed. The
// superadmin's browser downloads each large photo, compresses it and sends it
// back here; this route swaps the stored file and frees the old one.
const MAX_SIZE = 4 * 1024 * 1024
const EXTENSION: Record<string, string> = { 'image/jpeg': 'jpg', 'image/webp': 'webp' }

async function superAdmin() {
  return Boolean(((await auth()) as { isSuperAdmin?: boolean } | null)?.isSuperAdmin)
}

export async function GET() {
  if (!(await superAdmin())) return privateJson({ error: 'unauthorized' }, { status: 403 })
  const [covers, gallery] = await Promise.all([
    prisma.business.findMany({ where: { heroImageUrl: { not: null } }, select: { id: true, name: true, heroImageUrl: true } }),
    prisma.businessPhoto.findMany({ select: { id: true, url: true, businessId: true, business: { select: { name: true } } } }),
  ])
  const items = [
    ...covers.map((business) => ({ kind: 'hero' as const, id: business.id, businessId: business.id, businessName: business.name, url: business.heroImageUrl! })),
    ...gallery.map((photo) => ({ kind: 'gallery' as const, id: photo.id, businessId: photo.businessId, businessName: photo.business.name, url: photo.url })),
  ]
  const photos = await Promise.all(items.map(async (item) => ({ ...item, size: await r2FileSize(item.url).catch(() => null) })))
  return privateJson({ photos }, { headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(req: NextRequest) {
  if (!(await superAdmin())) return privateJson({ error: 'unauthorized' }, { status: 403 })
  if (req.headers.get('origin') !== req.nextUrl.origin) return privateJson({ error: 'Cerere invalidă.' }, { status: 403 })

  const form = await req.formData().catch(() => null)
  const file = form?.get('file')
  const kind = form?.get('kind')
  const id = form?.get('id')
  const oldUrl = form?.get('oldUrl')
  if (!(file instanceof File) || (kind !== 'hero' && kind !== 'gallery') || typeof id !== 'string' || typeof oldUrl !== 'string') {
    return privateJson({ error: 'Date invalide.' }, { status: 400 })
  }
  if (!EXTENSION[file.type] || file.size > MAX_SIZE) return privateJson({ error: 'Fișier invalid.' }, { status: 400 })

  const businessId = kind === 'hero'
    ? (await prisma.business.findFirst({ where: { id, heroImageUrl: oldUrl }, select: { id: true } }))?.id
    : (await prisma.businessPhoto.findFirst({ where: { id, url: oldUrl }, select: { businessId: true } }))?.businessId
  // The photo was changed or deleted meanwhile: leave it alone.
  if (!businessId) return privateJson({ error: 'Poza s-a schimbat între timp.' }, { status: 409 })

  const key = `public/businesses/${businessId}/${kind}-${Date.now()}-c.${EXTENSION[file.type]}`
  await putR2File(key, file)
  const url = publicR2Url(key)
  const updated = kind === 'hero'
    ? await prisma.business.updateMany({ where: { id, heroImageUrl: oldUrl }, data: { heroImageUrl: url } })
    : await prisma.businessPhoto.updateMany({ where: { id, url: oldUrl }, data: { url } })
  if (updated.count !== 1) {
    await deleteR2File(url).catch(() => undefined)
    return privateJson({ error: 'Poza s-a schimbat între timp.' }, { status: 409 })
  }
  await deleteR2File(oldUrl).catch((error) => console.error('Old photo not deleted:', error))
  return privateJson({ url, size: file.size })
}
