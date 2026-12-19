import { publicReviewName } from '@/lib/review-privacy'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { redirect } from 'next/navigation'
import ReviewsManager from './reviews-manager'
import GoogleReviewLink from './google-review-link'
import { googleReviewUrl } from '@/lib/google-place-links'

export default async function RecenziiPage() {
  const session = await auth()
  const businessId = (session as any)?.businessId
  if (!businessId) redirect('/login')

  const business = await prisma.business.findUnique({
    where: { id: businessId },
    select: {
      name: true,
      googlePlaceId: true,
      rating: true,
      reviewCount: true,
      reviews: { orderBy: { createdAt: 'desc' } },
      channels: {
        where: { type: 'GOOGLE_BUSINESS', status: 'ACTIVE', enabledByOwner: true },
        select: { id: true },
        take: 1,
      },
    },
  })
  const reviews = business?.reviews ?? []

  const canEdit = Boolean((session as any)?.isSuperAdmin || (session as any)?.role === 'OWNER')
  return (
    <ReviewsManager
      googleReviewSlot={<GoogleReviewLink initialUrl={googleReviewUrl(business?.googlePlaceId)} canEdit={canEdit} businessName={business?.name ?? ''} />}
      rating={business?.rating ? Number(business.rating) : null}
      reviewCount={business?.reviewCount ?? 0}
      googleConnected={Boolean(business?.channels.length)}
      reviews={reviews.map((r) => ({
        id: r.id,
        authorName: r.source === 'bookeasy' ? publicReviewName(r.authorName) : r.authorName,
        rating: r.rating,
        comment: r.comment,
        reply: r.reply,
        createdAt: r.createdAt.toISOString(),
        verified: r.verifiedByGoogle,
        source: r.source,
      }))}
    />
  )
}
