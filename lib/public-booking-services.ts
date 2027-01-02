import { venueServiceId } from './venue-services'
import { isAccommodationCategory } from './business-categories'

type ServiceRow = { id: string; name: string; durationMin: number | null; price: unknown }
type ResourceRow = { id: string; name: string; basePrice: unknown }

// The offers a visitor can book, in the shape the booking form expects. Event
// venues book a room through its rental service. Stays are inquiries only.
// Shared by the business page panel and /[slug]/rezerva so both offer the same list.
export function publicBookingServices(business: {
  category: string
  showServicePrices: boolean
  services: ServiceRow[]
  resources: ResourceRow[]
}) {
  if (isAccommodationCategory(business.category)) return []
  const price = (value: unknown) => business.showServicePrices && value !== null && value !== undefined ? Number(value) : null
  if (business.category === 'EVENT_VENUE') {
    return business.resources.flatMap((resource) => {
      const service = business.services.find((item) => item.id === venueServiceId(resource.id))
      return service ? [{ id: service.id, resourceId: resource.id, name: resource.name, durationMin: 60, price: price(resource.basePrice) }] : []
    })
  }
  return business.services.map((service) => ({ id: service.id, resourceId: null, name: service.name, durationMin: service.durationMin, price: price(service.price) }))
}

export function firstQueryValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value
}
