import type { Metadata } from 'next'
import { bookingTerminology, CATEGORY_LABEL, isAccommodationCategory, type BusinessCategory } from './business-categories'
import { withoutDiacritics } from './public-marketplace'

export const SITE_URL = 'https://bookeasy.ro'
export const SITE_DESCRIPTION = 'Programari online si rezervari la saloane, clinici si baze sportive. Descopera cazari in Romania si cere disponibilitatea direct la proprietate.'
const SOCIAL_IMAGE_URL = `${SITE_URL}/bookeasy-social.png`

export function publicMetadata(title: string, description: string, path: string, socialImage?: { url: string; width: number; height: number; alt: string }): Metadata {
  const url = `${SITE_URL}${path}`
  const seoTitle = withoutDiacritics(title)
  const seoDescription = withoutDiacritics(description)
  const image = socialImage ?? { url: SOCIAL_IMAGE_URL, width: 1200, height: 630, alt: 'BookEasy - descopera servicii locale si programeaza-te online' }
  return {
    title: seoTitle, description: seoDescription,
    alternates: { canonical: url },
    openGraph: { title: seoTitle, description: seoDescription, url, siteName: 'BookEasy', type: 'website', locale: 'ro_RO', images: [image] },
    twitter: { card: 'summary_large_image', title: seoTitle, description: seoDescription, images: [image.url] },
  }
}

const localServiceNames: Partial<Record<BusinessCategory, string>> = {
  SALON: 'saloane de infrumusetare',
  COAFURA_FRIZERIE: 'saloane de coafura si frizerii',
  BARBER_SHOP: 'frizerii si barber shop-uri',
  NAILS: 'saloane de manichiura si pedichiura',
  COSMETICA: 'servicii de cosmetica si ingrijire a tenului',
  LASHES: 'extensii si laminare de gene',
  MAKE_UP: 'machiaj profesional',
  FITNESS: 'antrenamente de fitness',
  MEDICAL: 'cabinete medicale',
  CLINICA: 'clinici medicale',
  GROOMING: 'servicii de ingrijire si cosmetica pentru animale',
  CONSTRUCTII: 'servicii de constructii si renovari',
  SPORT_BAZE: 'terenuri si baze sportive',
  EVENT_VENUE: 'sali si spatii pentru evenimente',
  LOC_JOACA: 'locuri de joaca',
  HOTEL: 'hoteluri',
  PENSIUNE: 'pensiuni',
  CABANA: 'cabane',
  VILA: 'vile de vacanta',
  APARTAMENT: 'apartamente in regim hotelier',
}

function localServiceName(category: BusinessCategory) {
  return localServiceNames[category] ?? withoutDiacritics(CATEGORY_LABEL[category])
    .toLocaleLowerCase('ro-RO').replace(/ & | \/ /g, ' si ')
}

export function onlineBookingAction(category: BusinessCategory) {
  if (isAccommodationCategory(category)) return 'Cere disponibilitatea'
  const { singular } = bookingTerminology(category)
  if (singular === 'rezervare') return 'Rezerva online'
  if (singular === 'înscriere') return 'Inscrie-te online'
  if (singular === 'ședință') return 'Rezerva o sedinta'
  return 'Programeaza-te online'
}

export function citySeo(city: string, categories: BusinessCategory[]) {
  const distinctCategories = [...new Set(categories)]
  const stays = distinctCategories.filter(isAccommodationCategory)
  if (stays.length) {
    const mixed = stays.length < distinctCategories.length
    const names = new Intl.ListFormat('ro').format(stays.map(localServiceName))
    return {
      heading: mixed ? `Programari online si cazare in ${city}` : `Cazare in ${city}`,
      description: mixed
        ? `Descopera servicii locale si cazare in ${city}. Fa programari online pentru servicii sau cere disponibilitatea pentru cazare direct la proprietate.`
        : `Descopera ${names} in ${city}. Alege perioada si numarul de persoane, apoi cere disponibilitatea direct la proprietate.`,
    }
  }
  const hasReservations = distinctCategories.some((category) => bookingTerminology(category).singular === 'rezervare')
  const hasAppointments = distinctCategories.some((category) => bookingTerminology(category).singular !== 'rezervare')
  const term = hasReservations && !hasAppointments ? 'Rezervari online' : 'Programari online'
  const heading = `${term} in ${city}`
  const names = [...new Set(distinctCategories.map(localServiceName))].slice(0, 3)
  const services = withoutDiacritics(new Intl.ListFormat('ro').format(names))
  const action = hasReservations && !hasAppointments ? 'rezerva online' : 'fa rezervari online'
  return {
    heading,
    description: `Descopera ${services} in ${city}. Verifica orele disponibile si ${action} pe BookEasy.`,
  }
}

export function businessMetadata(business: {
  name: string
  slug: string
  category: BusinessCategory
  city: string | null
  heroImageUrl: string | null
  publicListed: boolean
  accountActive: boolean
}, booking = false, hasOffer = true): Metadata {
  const name = withoutDiacritics(business.name.trim())
  const city = withoutDiacritics(business.city?.trim() ?? '')
  const location = city ? ` in ${city}` : ''
  const bookingType = withoutDiacritics(bookingTerminology(business.category).heading)
  const bookingAction = onlineBookingAction(business.category)
  const accommodation = isAccommodationCategory(business.category)
  const title = accommodation
    ? booking ? `Cere disponibilitatea la ${name} | BookEasy` : `${name} | Cazare${location} | BookEasy`
    : !hasOffer ? `${name}${location} | BookEasy`
    : booking ? `${bookingAction} la ${name} | BookEasy` : `${name} | ${bookingType} online${location}`
  const description = accommodation
    ? `Cazare la ${name}${location}. Alege data sosirii, data plecarii si numarul de persoane. Confirma direct cu gazda disponibilitatea si pretul sejurului.`
    : !hasOffer
    ? `${name}${location}. Vezi profilul afacerii pe BookEasy. Rezervarile online sunt momentan indisponibile.`
    : booking
    ? `${bookingAction} la ${name}${location}. Alege serviciul, data si ora disponibile pe BookEasy.`
    : `${name}${location}. Vezi oferta pentru ${localServiceName(business.category)}, programul si recenziile. ${bookingAction} pe BookEasy.`
  const path = `/${encodeURIComponent(business.slug)}${booking ? '/rezerva' : ''}`
  const metadata = publicMetadata(title, description, path)
  if (!business.publicListed || !business.accountActive) return { ...metadata, robots: { index: false, follow: false } }
  if (booking && !hasOffer) return { ...metadata, robots: { index: false, follow: true } }
  if (business.heroImageUrl) {
    const imageUrl = business.heroImageUrl.startsWith('http') ? business.heroImageUrl : `${SITE_URL}${business.heroImageUrl}`
    metadata.openGraph = { ...metadata.openGraph, images: [{ url: imageUrl, alt: name }] }
    metadata.twitter = { ...metadata.twitter, images: [imageUrl] }
  }
  return metadata
}

export function jsonLd(value: unknown) {
  return JSON.stringify(value).replace(/</g, '\\u003c')
}
