import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { createPasswordToken, sendPasswordResetEmail, withEmailTimeout } from '@/lib/password-tokens'
import { rateLimit, getClientIp } from '@/lib/rate-limit'
import { z } from 'zod'

const schema = z.object({ email: z.string().trim().toLowerCase().email().max(254), accountType: z.enum(['customer', 'business']).optional() })

export async function POST(req: NextRequest) {
  const ip = getClientIp(req)
  const ipCheck = await rateLimit(`forgot-pw-ip:${ip}`, 5, 15 * 60 * 1000) // 5/15min/IP
  if (!ipCheck.allowed) {
    return NextResponse.json({ error: 'Prea multe încercări. Așteaptă câteva minute.' }, { status: 429 })
  }

  const body = await req.json().catch(() => null)
  const parsed = schema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Email invalid.' }, { status: 400 })
  // A configuration failure applies to every request, so reporting it cannot reveal whether an account exists.
  if (!process.env.RESEND_API_KEY) return NextResponse.json({ error: 'Serviciul de email nu este disponibil. Încearcă mai târziu.' }, { status: 503 })

  // limitare și pe email — ca cineva să nu poată bombarda inbox-ul unei singure victime
  const emailCheck = await rateLimit(`forgot-pw-email:${parsed.data.email.toLowerCase()}`, 3, 60 * 60 * 1000) // 3/oră/email
  if (!emailCheck.allowed) {
    return NextResponse.json({ success: true }) // răspuns normal, nu confirmăm limita — nu vrem să dezvăluim nimic
  }

  const { email, accountType } = parsed.data
  const accountKinds = accountType
    ? [accountType === 'customer' ? 'CUSTOMER' : 'BUSINESS']
    : ['CUSTOMER', 'BUSINESS']
  const users = await prisma.user.findMany({
    where: { email, accountKind: { in: accountKinds } },
    select: { id: true, email: true, accountKind: true },
  })

  await Promise.all(users.map(async user => {
    const delivered = await withEmailTimeout((async () => {
      const token = await createPasswordToken(user.id)
      await sendPasswordResetEmail(user.email, token, user.accountKind === 'CUSTOMER' ? 'customer' : 'business')
    })())
    if (delivered === null) console.error('[password-reset] Email delivery failed or timed out')
  }))

  return NextResponse.json({ success: true })
}
