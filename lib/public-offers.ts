import { venueServiceId } from './venue-services'
import { isAccommodationCategory } from './business-categories'

// Keep the directory, city pages and sitemap consistent with the booking form.
// Only service IDs are needed here. Never expose the relations on a client card.
export const publicOfferSelect = {
  services: { where: { active: true }, select: { id: true } },
  resources: { select: { id: true } },
} as const

// Keep raw price columns on the server. Pass only publicBookingServices to clients.
export const marketplaceOfferSelect = {
  showServicePrices: true,
  services: {
    ...publicOfferSelect.services,
    select: { id: true, name: true, price: true, durationMin: true },
    orderBy: { name: 'asc' },
  },
  resources: { select: { id: true, name: true, basePrice: true }, orderBy: { name: 'asc' } },
} as const

type OfferSource<T extends { id: string }> = {
  category: string
  services: T[]
  resources: { id: string }[]
}

export function publicServices<T extends { id: string }>(business: OfferSource<T>): T[] {
  if (isAccommodationCategory(business.category)) return []
  if (business.category !== 'EVENT_VENUE') return business.services
  const ids = new Set(business.resources.map(resource => venueServiceId(resource.id)))
  return business.services.filter(service => ids.has(service.id))
}

export function hasPublicOffer(business: OfferSource<{ id: string }>) {
  // Accommodation has a public inquiry page even without hourly services.
  return isAccommodationCategory(business.category) || publicServices(business).length > 0
}
