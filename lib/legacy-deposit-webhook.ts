import { prisma } from '@/lib/prisma'

export class PaymentWebhookValidationError extends Error {
  constructor(message: string, public readonly status = 400) {
    super(message)
  }
}

function amountMinor(value: unknown) {
  // Prisma returns Decimal for both service price and depositAmount.
  // Keep the same strict decimal syntax after converting its value to text.
  if (typeof value !== 'string' && typeof value !== 'number'
    && (typeof value !== 'object' || value === null || typeof value.toString !== 'function')) return null
  const text = String(value)
  if (!/^\d{1,12}(?:\.\d{1,2})?$/.test(text)) return null
  const [whole, fraction = ''] = text.split('.')
  const minor = Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
  return Number.isSafeInteger(minor) ? minor : null
}

export function assertDepositPayment(
  service: { depositAmount: unknown; price: unknown },
  amount: unknown,
  currency: unknown,
) {
  const expected = amountMinor(service.depositAmount ?? service.price)
  if (!expected || amountMinor(amount) !== expected || String(currency).toUpperCase() !== 'RON') {
    throw new PaymentWebhookValidationError('Suma sau moneda plății nu corespunde avansului rezervării.')
  }
}
export async function queueManualDepositReview(
  bookingId: string,
  businessId: string,
  provider: 'Netopia' | 'EuPlatesc',
  amount: unknown,
  currency: unknown,
) {
  const reason = `${provider}: callback semnat cu ${String(amount).slice(0, 32)} ${String(currency).slice(0, 8)}; suma nu corespunde avansului actual. Verifică plata și istoricul înainte de confirmare.`
  await prisma.$transaction(async (tx) => {
    const marked = await tx.booking.updateMany({
      where: { id: bookingId, businessId, depositPaid: false, depositPaymentReviewReason: null },
      data: { depositPaymentReviewReason: reason },
    })
    if (marked.count !== 1) return
    await tx.supportTicket.create({
      data: {
        businessId,
        subject: `Verificare manuală avans ${provider} – rezervare ${bookingId}`,
        message: reason,
        adminUnread: true,
        businessUnread: false,
      },
    })
  })
}
