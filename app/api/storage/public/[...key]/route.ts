import { NextRequest, NextResponse } from 'next/server'
import { getR2File } from '@/lib/r2-storage'

export async function GET(_req: NextRequest, { params }: { params: Promise<{ key: string[] }> }) {
  const { key: segments } = await params
  const key = segments.join('/')
  if (!key.startsWith('public/')) return NextResponse.json({ error: 'not found' }, { status: 404 })

  // The R2 tombstone keeps deleted files unavailable during a concurrent write.
  const object = await getR2File(key)
  if (!object) return NextResponse.json({ error: 'not found' }, { status: 404 })

  const headers = new Headers()
  object.writeHttpMetadata(headers)
  headers.set('ETag', object.httpEtag)
  // Every upload gets a new file name, so a stored file never changes. Browsers
  // keep it for 30 days instead of downloading every photo on each visit.
  headers.set('Cache-Control', 'public, max-age=2592000, immutable')
  headers.set('X-Content-Type-Options', 'nosniff')
  return new NextResponse(object.body, { headers })
}
