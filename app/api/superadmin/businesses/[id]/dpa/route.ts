import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { dpaParty } from '@/lib/dpa-status'

const schema = z.object({
  action: z.enum(['APPROVED','REVOKED']),
  reference: z.string().trim().min(4).max(150).refine(v => !/[\u0000-\u001f]/.test(v) && !/\d{13}/.test(v.replace(/\D/g, ''))),
  signedOn: z.string().date().optional(),
  expectedParty: z.string().min(1).max(210),
  confirmed: z.literal(true),
}).strict()
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status })

export async function POST(req: NextRequest, { params }: { params: Promise<{id:string}> }) {
  const session = await auth() as { isSuperAdmin?: boolean; userId?: string; isImpersonatingBusiness?: boolean } | null
  if (!session?.isSuperAdmin || !session.userId || session.isImpersonatingBusiness || req.headers.get('origin') !== req.nextUrl.origin) return fail('Acces interzis.',403)
  const { id } = await params
  const parsed = schema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return fail('Verifică referința, data și declarația.')
  const { action, reference, signedOn, expectedParty } = parsed.data
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone:'Europe/Bucharest', year:'numeric', month:'2-digit', day:'2-digit' }).format(new Date())
  if (action === 'APPROVED' && (!signedOn || signedOn > today || signedOn < '2000-01-01')) return fail('Introdu data reală a semnării, cel târziu astăzi.')
  const actor = session.userId
  return prisma.$transaction(async tx => {
    const [party] = await tx.$queryRaw<{billingLegalName: string | null; billingCif: string | null; billingClientType: string}[]>`
      SELECT "billingLegalName","billingCif","billingClientType" FROM "Business" WHERE id=${id} FOR UPDATE`
    if (!party || dpaParty(party) !== expectedParty) return fail('Verifică datele juridice salvate și reîncarcă pagina.',409)
    const [last] = await tx.$queryRaw<{decision:string;party:string}[]>`
      SELECT decision, party FROM "DpaReview" WHERE "businessId"=${id} ORDER BY "recordedAt" DESC, id DESC LIMIT 1`
    if ((last?.decision === 'APPROVED' && last.party === expectedParty) === (action === 'APPROVED')) return fail('Starea s-a schimbat. Reîncarcă pagina.',409)
    await tx.$executeRaw`INSERT INTO "DpaReview" ("id","businessId","actorId","decision","party","reference","signedOn","recordedAt")
      VALUES (${randomUUID()},${id},${actor},${action},${expectedParty},${reference},${action === 'APPROVED' ? signedOn : null}::date,clock_timestamp())`
    return NextResponse.json({ success: true })
  })
}
