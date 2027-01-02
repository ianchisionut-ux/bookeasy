import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/business-auth'
import { prisma } from '@/lib/prisma'
import { dpaStatus } from '@/lib/dpa-status'
import { HOSTING_NOTICE, HOSTING_NOTICE_VERSION } from '@/lib/dpa-hosting-notice'

const schema = z.object({
  contractId: z.string().min(1).max(128), read: z.literal(true), version: z.literal(HOSTING_NOTICE_VERSION),
}).strict()
const fail = (error: string, status: number) => NextResponse.json({ error }, { status })

export async function POST(req: NextRequest) {
  const session = await auth() as { userId?: string; businessId?: string; role?: string; isSuperAdmin?: boolean; isImpersonatingBusiness?: boolean } | null
  if (!session?.userId || !session.businessId || session.role !== 'OWNER' || session.isSuperAdmin ||
      session.isImpersonatingBusiness || req.headers.get('origin') !== req.nextUrl.origin) return fail('Acces interzis.', 403)
  const { userId, businessId } = session
  const input = schema.safeParse(await req.json().catch(() => null))
  if (!input.success) return fail('Verifică versiunea informării.', 400)
  const { contractId } = input.data
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "Business" WHERE id=${businessId} FOR UPDATE`
    const actor = await tx.user.findUnique({ where: { id: userId }, select: { role: true, businessId: true } })
    if (actor?.role !== 'OWNER' || actor.businessId !== businessId) return fail('Acces interzis.', 403)
    const state = await dpaStatus(businessId, tx)
    if (!state?.outdated || state.signedId !== contractId) return fail('Acordul s-a schimbat. Reîncarcă pagina.', 409)
    await tx.$executeRaw`INSERT INTO "DpaHostingNotice" ("contractId","actorId","notice","readAt")
      VALUES (${contractId}, ${userId}, ${HOSTING_NOTICE}, clock_timestamp())
      ON CONFLICT ("contractId") DO NOTHING`
    return NextResponse.json({ success: true })
  })
}
