import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { getDpaStates } from '@/lib/dpa-status'

const request = z.object({
  enabled: z.boolean(),
  confirmed: z.literal(true),
  expectedParty: z.string().max(512),
  expectedRevision: z.string().regex(/^[1-9]\d{0,18}$/).nullable(),
}).strict()
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status })

export async function POST(req: NextRequest, { params }: { params: Promise<{id:string}> }) {
  const session = await auth() as { isSuperAdmin?: boolean; userId?: string; isImpersonatingBusiness?: boolean } | null
  if (!session?.isSuperAdmin || !session.userId || session.isImpersonatingBusiness ||
      req.headers.get('origin') !== req.nextUrl.origin) return fail('Acces interzis.', 403)
  const parsed = request.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return fail('Verifică opțiunea și confirmarea.')
  const { enabled, expectedParty, expectedRevision } = parsed.data
  const { id } = await params
  const actor = session.userId
  return prisma.$transaction(async tx => {
    const user = await tx.user.findUnique({ where: { id: actor }, select: { role: true } })
    if (user?.role !== 'SUPER_ADMIN') return fail('Acces interzis.', 403)
    await tx.$queryRaw`SELECT id FROM "Business" WHERE id=${id} FOR UPDATE`
    const state = (await getDpaStates([id], tx)).get(id)
    if (!state) return fail('Afacerea nu există.', 404)
    if (state.allowed || state.party !== expectedParty || state.overrideRevision !== expectedRevision || state.overrideEnabled === enabled) {
      return fail('Starea acordului sau a excepției s-a schimbat. Reîncarcă pagina.', 409)
    }
    const [event] = await tx.$queryRaw<{revision: string}[]>`
      INSERT INTO "BookingOverrideEvent" ("businessId","actorId","party","enabled","recordedAt")
      VALUES (${id},${actor},${state.party},${enabled},clock_timestamp())
      RETURNING id::text AS revision`
    return NextResponse.json({ success: true, enabled, revision: event.revision })
  })
}
