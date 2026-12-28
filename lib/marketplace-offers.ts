export type Offer = { id: string; name: string; durationMin: number | null; price: number | null }

function plain(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

// Match all the words against one service and its listing. Never combine
// two unrelated services to satisfy a search for a particular treatment.
export function matchOffers(terms: string[], fields: (string | null)[], offers: Offer[]) {
  const listing = plain(fields.filter(Boolean).join(' '))
  const missing = terms.filter(word => !listing.includes(word))
  if (!missing.length) return offers
  const matches = offers.filter(offer => {
    const name = plain(offer.name)
    return missing.every(word => name.includes(word))
  })
  return matches.length ? matches : null
}

export function searchTerms(query: string) {
  return plain(query).split(/\s+/).filter(Boolean)
}

export function offerHref(slug: string, id: string) {
  return '/' + encodeURIComponent(slug) + '/rezerva?serviciu=' + encodeURIComponent(id)
}

export function offerDetails(offer: Offer) {
  return [
    offer.durationMin && offer.durationMin > 0 ? offer.durationMin + ' min' : null,
    offer.price && offer.price > 0 ? offer.price.toLocaleString('ro-RO') + ' lei' : null,
  ].filter(Boolean).join(' · ')
}

export function showDiscoveryAd(filters: {
  city: string; group: string; category: string; when: string; query: string; favoritesOnly: boolean
}, section: string, bookable: number) {
  return filters.city === 'ALL' && filters.group === 'ALL' && filters.category === 'ALL'
    && filters.when === 'ANY' && !filters.query.trim() && !filters.favoritesOnly
    && section !== 'health' && section !== 'other' && bookable >= 3
}
