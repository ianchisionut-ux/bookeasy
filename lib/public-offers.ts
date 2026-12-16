import { venueServiceId } from './venue-services'

// Keep the directory, city pages and sitemap consistent with the booking form.
// Only service IDs are needed here. Never expose the relations on a client card.
export const publicOfferSelect = {
  services: { where: { active: true }, select: { id: true } },
  resources: { select: { id: true } },
} as const

type OfferSource<T extends { id: string }> = {
  category: string
  services: T[]
  resources: { id: string }[]
}

export function publicServices<T extends { id: string }>(business: OfferSource<T>): T[] {
  if (business.category !== 'EVENT_VENUE') return business.services
  const ids = new Set(business.resources.map(resource => venueServiceId(resource.id)))
  return business.services.filter(service => ids.has(service.id))
}

export function hasPublicOffer(business: OfferSource<{ id: string }>) {
  return publicServices(business).length > 0
}
