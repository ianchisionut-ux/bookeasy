import { NextRequest, NextResponse } from 'next/server'
import { adminAction } from '@/lib/admin-action'
import { extensionZipBase64 } from '@/lib/prospectare-extension-archive'

export async function GET(req: NextRequest) {
  const denied = await adminAction(req)
  if (denied) return denied

  const archive = Uint8Array.from(atob(extensionZipBase64), character => character.charCodeAt(0))
  return new NextResponse(archive, {
    headers: {
      'Cache-Control': 'private, no-store',
      'Content-Disposition': 'attachment; filename="BookEasy_Prospectare.zip"',
      'Content-Type': 'application/zip',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
