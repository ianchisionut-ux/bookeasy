import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import bcrypt from 'bcryptjs'
import { z } from 'zod'

const schema = z.object({
  token: z.string().regex(/^[a-f0-9]{64}$/),
  newPassword: z.string()
    .min(8, 'Parola trebuie să aibă minim 8 caractere.')
    .max(72, 'Parola este prea lungă.')
    .refine(value => Buffer.byteLength(value, 'utf8') <= 72, 'Parola este prea lungă.'),
})

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null)
  const parsed = schema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten().fieldErrors.newPassword?.[0] ?? 'Date invalide.' }, { status: 400 })
  }

  const record = await prisma.passwordResetToken.findUnique({ where: { token: parsed.data.token } })
  if (!record || record.usedAt || record.expiresAt < new Date()) {
    return NextResponse.json({ error: 'Linkul a expirat sau a fost deja folosit. Cere unul nou.' }, { status: 400 })
  }

  const hashed = await bcrypt.hash(parsed.data.newPassword, 10)
  const now = new Date()
  const consumed = await prisma.$transaction(async tx => {
    const claim = await tx.passwordResetToken.updateMany({
      where: { id: record.id, usedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now },
    })
    if (!claim.count) return false
    await tx.user.update({ where: { id: record.userId }, data: { password: hashed, emailVerifiedAt: now } })
    return true
  })
  if (!consumed) {
    return NextResponse.json({ error: 'Linkul a expirat sau a fost deja folosit. Cere unul nou.' }, { status: 400 })
  }

  return NextResponse.json({ success: true })
}
