import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { DemoError, emptyDemo, type DemoState } from '@/lib/demo-account'
import { readDemo, updateDemo } from '@/lib/demo-store'
import { getClientIp, rateLimit } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

const COOKIE = 'bookeasy_demo_v1'
const LIFETIME_SECONDS = 30 * 24 * 60 * 60
const MAX_BYTES = 4096

function reply(body: { state: DemoState } | { error: string; state?: DemoState }, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })
}

function signature(payload: string) {
  const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET
  if (!secret) throw new Error('Demo signing unavailable')
  return createHmac('sha256', secret).update('bookeasy-demo-v1:' + payload).digest('hex')
}

function sessionId(req: NextRequest) {
  const cookie = req.cookies.get(COOKIE)?.value
  if (!cookie || !/^[a-f0-9]{64}\.\d{1,13}\.[a-f0-9]{64}$/.test(cookie)) return null
  const [id, expires, mac] = cookie.split('.')
  if (Number(expires) <= Date.now()) return null
  return timingSafeEqual(Buffer.from(mac), Buffer.from(signature(id + '.' + expires))) ? id : null
}

export async function GET(req: NextRequest) {
  try {
    const id = sessionId(req)
    if (id) return reply({ state: await readDemo(id) })

    // A visit issues only a demo cookie. No R2 object until a validated change.
    const payload = randomBytes(32).toString('hex') + '.' + (Date.now() + LIFETIME_SECONDS * 1000)
    const response = reply({ state: emptyDemo() })
    response.cookies.set(COOKIE, payload + '.' + signature(payload), {
      httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax',
      path: '/api/demo/cont', maxAge: LIFETIME_SECONDS,
    })
    return response
  } catch {
    return reply({ error: 'Contul demo nu poate fi deschis momentan. Încearcă din nou.' }, 503)
  }
}

// Enforce the byte limit before JSON parsing, including requests without Content-Length.
async function readCommand(req: NextRequest) {
  if (Number(req.headers.get('content-length')) > MAX_BYTES) return 'too-large'
  const reader = req.body?.getReader()
  if (!reader) return null
  const bytes = new Uint8Array(MAX_BYTES)
  let length = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      if (length + value.byteLength > MAX_BYTES) return 'too-large'
      bytes.set(value, length)
      length += value.byteLength
    }
    const body = JSON.parse(new TextDecoder().decode(bytes.subarray(0, length)))
    if (!Number.isSafeInteger(body?.revision) || body.revision < 0 || !('action' in body)) return null
    return { revision: body.revision as number, action: body.action as unknown }
  } catch {
    return null
  } finally {
    reader.releaseLock()
  }
}

export async function POST(req: NextRequest) {
  if (req.headers.get('origin') !== req.nextUrl.origin) return reply({ error: 'Cerere nepermisă.' }, 403)
  try {
    const id = sessionId(req)
    if (!id) return reply({ error: 'Sesiunea demo lipsește sau a expirat. Reîncarcă pagina.' }, 401)
    if (req.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      return reply({ error: 'Format de date neacceptat.' }, 415)
    }
    const command = await readCommand(req)
    if (command === 'too-large') return reply({ error: 'Cererea este prea mare.' }, 413)
    if (!command) return reply({ error: 'Cerere demo invalidă.' }, 400)
    if (!(await rateLimit('demo-write:' + getClientIp(req), 60, 60_000)).allowed) {
      return reply({ error: 'Prea multe modificări. Încearcă din nou într-un minut.' }, 429)
    }
    const { state, conflict } = await updateDemo(id, command.revision, command.action)
    if (conflict) return reply({ error: 'Contul demo a fost actualizat între timp. Verifică datele și încearcă din nou.', state }, 409)
    return reply({ state })
  } catch (error) {
    if (error instanceof DemoError) return reply({ error: error.message }, 400)
    return reply({ error: 'Modificarea nu a putut fi salvată. Încearcă din nou.' }, 503)
  }
}
