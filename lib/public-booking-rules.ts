import { z } from 'zod'
import { prisma } from './prisma'

export function requiresPublicPractitioner(business: { category: string; teamSize: number }) {
  return business.teamSize > 1 && business.category !== 'FITNESS' && business.category !== 'EVENT_VENUE'
}

export const rescheduleSchema = z.object({ bookingId: z.string().min(1), token: z.string().uuid() })

// Both public availability and submission must validate the original booking
// before omitting it from conflict checks. Submission also checks it in the transaction.
export async function canReschedule(businessId: string, input: z.infer<typeof rescheduleSchema>) {
  const previous = await prisma.booking.findUnique({
    where: { id: input.bookingId },
    select: { businessId: true, status: true, startAt: true, confirmationRequestToken: true, confirmationRequestSent: true, customerConfirmed: true },
  })
  return previous !== null && previous.businessId === businessId &&
    previous.confirmationRequestToken === input.token && previous.confirmationRequestSent &&
    previous.customerConfirmed === null && ['PENDING', 'CONFIRMED'].includes(previous.status) &&
    previous.startAt > new Date()
}
