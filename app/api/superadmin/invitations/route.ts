import { getPlanPrices } from '@/lib/plan-pricing'
import { LaunchSignupError } from '@/lib/launch-campaign'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { adminAction } from '@/lib/admin-action'
import {
  InvitationError, listInvitations, previewBusinessInvitation, sendBusinessInvitation,
} from '@/lib/business-invitations'
import type { InvitationPlan } from '@/lib/business-invitations'
import { listPromotions, promotionIsOpen } from '@/lib/promotion-campaigns'
import { prisma } from '@/lib/prisma'

const singleLine = /^[^\u0000-\u001f\u007f-\u009f\u2028\u2029]*$/u
const plainText = /^[^\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]*$/u
const privateInvitationLink = /\/invitatie-afacere\/[a-f0-9]{64}/i

const invitationCopy = {
  emailSubject: z.string().max(160).regex(singleLine).refine(value => !privateInvitationLink.test(value)).optional(),
  emailTitle: z.string().max(120).regex(singleLine).refine(value => !privateInvitationLink.test(value)).optional(),
  emailMessage: z.string().max(3500).regex(plainText).refine(value => !privateInvitationLink.test(value)).optional(),
}
const emailAddress = z.string().trim().toLowerCase().email().max(254)
const invitationDetails = {
  name: z.string().regex(singleLine).trim().max(100).refine(value => !privateInvitationLink.test(value)).optional(),
  offeredPlan: z.enum(['FREE', 'STANDARD', 'PRO', 'CAMPAIGN']).default('STANDARD'),
  promoCode: z.string().trim().max(64).optional(),
  headerImageUrl: z.string().max(255).optional(),
  ...invitationCopy,
}
const invitationAction = z.discriminatedUnion('action', [
  z.object({ action: z.literal('invite'), email: emailAddress, ...invitationDetails }),
  z.object({ action: z.literal('preview'), email: emailAddress.optional(), ...invitationDetails }),
  z.object({ action: z.literal('resend'), id: z.string().uuid(), ...invitationCopy }),
  z.object({ action: z.literal('revoke'), id: z.string().uuid() }),
  z.object({ action: z.literal('delete'), id: z.string().uuid() }),
  z.object({ action: z.literal('restore'), id: z.string().uuid() }),
])

export async function GET(req: NextRequest) {
  const denied = await adminAction(req)
  if (denied) return denied
  const [invitations, promotions, prices] = await Promise.all([listInvitations(), listPromotions(), getPlanPrices()])
  return NextResponse.json({
    invitations,
    prices,
    promotions: promotions.filter(promotion => promotionIsOpen(promotion))
      .map(({ code, name, freeMonths, freeUntilNotice }) => ({ code, name, freeMonths, freeUntilNotice })),
  }, { headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(req: NextRequest) {
  const denied = await adminAction(req, true)
  if (denied) return denied

  const parsed = invitationAction.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({
      error: 'Verifică adresa, oferta și textul invitației. Subiectul și titlul trebuie să încapă pe un singur rând, iar linkul privat de înscriere este adăugat automat.',
    }, { status: 400 })
  }

  const d = parsed.data
  try {
    switch (d.action) {
      case 'preview': {
        const content = await previewBusinessInvitation(d.email, d.name, d.promoCode, d.offeredPlan, d.headerImageUrl, d)
        return NextResponse.json(content, { headers: { 'Cache-Control': 'no-store' } })
      }
      case 'invite':
        await sendBusinessInvitation(d.email, d.name, d.promoCode, d.offeredPlan, d.headerImageUrl, d)
        break
      case 'resend': {
        const [invite] = await prisma.$queryRaw<{
          email: string; name: string; offeredPlan: InvitationPlan; promoCode: string | null; headerImageUrl: string | null
        }[]>`SELECT "email","name","offeredPlan","promoCode","headerImageUrl" FROM "BusinessInvitation"
          WHERE "id"=${d.id} AND "deletedAt" IS NULL`
        if (!invite) throw new InvitationError('Invitația nu există.', 404)
        await sendBusinessInvitation(invite.email, invite.name, invite.promoCode ?? undefined,
          invite.offeredPlan, invite.headerImageUrl ?? undefined, d)
        break
      }
      case 'delete': {
        const count = await prisma.$executeRaw`UPDATE "BusinessInvitation"
          SET "deletedAt"=clock_timestamp(),"revokedAt"=COALESCE("revokedAt",clock_timestamp()) WHERE "id"=${d.id} AND "deletedAt" IS NULL`
        if (!count) throw new InvitationError('Invitația nu există.', 404)
        break
      }
      case 'restore':
        await prisma.$executeRaw`UPDATE "BusinessInvitation" SET "deletedAt"=NULL WHERE "id"=${d.id}`
        break
      case 'revoke':
        await prisma.$executeRaw`UPDATE "BusinessInvitation"
          SET "revokedAt"=clock_timestamp() WHERE "id"=${d.id} AND "acceptedAt" IS NULL`
        break
    }
    return NextResponse.json({ success: true })
  } catch (error) {
    if (error instanceof InvitationError || error instanceof LaunchSignupError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    return NextResponse.json({ error: 'Operațiunea nu a putut fi finalizată. Reîncearcă mai târziu.' }, { status: 503 })
  }
}
