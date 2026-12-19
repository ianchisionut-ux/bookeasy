// Public Google links built from a business's Google Place ID.
const PLACE_ID = /^[A-Za-z0-9_-]{10,200}$/

export function validPlaceId(placeId: string | null | undefined): string | null {
  const value = placeId?.trim() ?? ''
  return PLACE_ID.test(value) ? value : null
}

// Opens Google's "write a review" box for the place directly.
export function googleReviewUrl(placeId: string | null | undefined): string | null {
  const id = validPlaceId(placeId)
  return id ? `https://search.google.com/local/writereview?placeid=${encodeURIComponent(id)}` : null
}

export function googleMapsPlaceUrl(placeId: string | null | undefined): string | null {
  const id = validPlaceId(placeId)
  return id ? `https://www.google.com/maps/place/?q=place_id:${encodeURIComponent(id)}` : null
}
