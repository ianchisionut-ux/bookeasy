import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { signupChecksum, type SignupReceipt } from '@/lib/signup-acceptance'
import { notFound, redirect } from 'next/navigation'
import Receipt from './receipt'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Confirmarea înscrierii | BookEasy', robots: { index: false, follow: false } }

export default async function AcceptedOfferPage() {
  const session = await auth() as { role?: string; userId?: string; businessId?: string; isSuperAdmin?: boolean } | null
  if (!session) redirect('/login')
  if (session.role !== 'OWNER' || session.isSuperAdmin || !session.businessId || !session.userId) notFound()
  // Recheck the owner's membership against the database, not just the session.
  const [record] = await prisma.$queryRaw<SignupReceipt[]>`
    SELECT proof.* FROM "SignupAcceptance" proof
    JOIN "User" owner ON owner."id" = proof."ownerId" AND owner."businessId" = proof."businessId"
    WHERE proof."businessId" = ${session.businessId} AND owner."id" = ${session.userId}
      AND owner."role" = 'OWNER' AND owner."accountKind" = 'BUSINESS'
    LIMIT 1`
  if (!record) return <Receipt data={null} />
  if (signupChecksum(record) !== record.checksum) return <Receipt data={null} invalid />
  const { businessId, businessName, ownerEmail, acceptedAt, offer, termsText, statement, checksum, source } = record
  return <Receipt data={{ businessId, businessName, ownerEmail, acceptedAt: acceptedAt.toISOString(), offer, termsText, statement, checksum, source }} />
}
