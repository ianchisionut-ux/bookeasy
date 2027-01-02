import { PUBLIC_CATEGORIES, canonicalCategory, type PublicCategory } from './business-categories'

// URL slugs and plain-language names for category pages
// (/descopera/<oras>/<categorie>) and the "Știai că?" hub (/stiai-ca/<categorie>).
// Slugs are public URLs: change one only together with a permanent redirect.
export const CATEGORY_SEO: Record<PublicCategory, { slug: string; plural: string; short: string }> = {
  SALON: { slug: 'saloane', plural: 'Saloane de înfrumusețare', short: 'saloane' },
  COAFURA_FRIZERIE: { slug: 'coafura-frizerie', plural: 'Coafură și frizerie', short: 'coafori și frizerii' },
  NAILS: { slug: 'unghii', plural: 'Saloane de unghii', short: 'saloane de unghii' },
  COSMETICA: { slug: 'cosmetica-gene', plural: 'Cabinete de cosmetică', short: 'cabinete de cosmetică' },
  LASHES: { slug: 'gene', plural: 'Extensii și laminare de gene', short: 'servicii pentru gene' },
  MAKE_UP: { slug: 'machiaj', plural: 'Machiaj profesional', short: 'servicii de machiaj' },
  EPILARE: { slug: 'epilare', plural: 'Epilare', short: 'saloane de epilare' },
  MASAJ: { slug: 'masaj-spa', plural: 'Masaj și spa', short: 'locuri pentru masaj și spa' },
  FITNESS: { slug: 'fitness', plural: 'Fitness și personal training', short: 'antrenori și săli de fitness' },
  NUTRITIE_WELLNESS: { slug: 'nutritie-wellness', plural: 'Nutriție și wellness', short: 'nutriționiști și servicii de wellness' },
  ESTETICA_REMODELARE: { slug: 'estetica-remodelare', plural: 'Estetică și remodelare corporală', short: 'saloane de remodelare' },
  TATUAJE_PIERCING: { slug: 'tatuaje-piercing', plural: 'Tatuaje și piercing', short: 'studiouri de tatuaje' },
  MEDICAL_ESTETIC: { slug: 'medical-estetic', plural: 'Servicii medical-estetice', short: 'clinici medical-estetice' },
  SPORT_BAZE: { slug: 'baze-sportive', plural: 'Terenuri și baze sportive', short: 'terenuri de sport' },
  CURSURI: { slug: 'cursuri', plural: 'Cursuri', short: 'cursuri' },
  LOC_JOACA: { slug: 'locuri-de-joaca', plural: 'Locuri de joacă', short: 'locuri de joacă' },
  ACCES_CLUB: { slug: 'acces-club', plural: 'Acces club', short: 'cluburi' },
  CLINICA: { slug: 'clinici-cabinete', plural: 'Clinici și cabinete medicale', short: 'clinici și cabinete' },
  PSIHOLOGIE: { slug: 'psihologie', plural: 'Psihologie și psihoterapie', short: 'psihologi' },
  KINETOTERAPIE: { slug: 'kinetoterapie', plural: 'Kinetoterapie și recuperare', short: 'kinetoterapeuți' },
  LOGOPEDIE: { slug: 'logopedie', plural: 'Logopedie', short: 'logopezi' },
  VETERINAR: { slug: 'veterinar', plural: 'Cabinete veterinare', short: 'cabinete veterinare' },
  GROOMING: { slug: 'pet-care', plural: 'Pet care și grooming', short: 'saloane de grooming' },
  AVOCATURA: { slug: 'avocatura', plural: 'Avocatură', short: 'avocați' },
  MEDITATII: { slug: 'meditatii', plural: 'Meditații', short: 'profesori de meditații' },
  LIMBI_STRAINE: { slug: 'limbi-straine', plural: 'Cursuri de limbi străine', short: 'cursuri de limbi străine' },
  SERVICE_AUTO: { slug: 'service-auto', plural: 'Service auto', short: 'service-uri auto' },
  DETAILING_AUTO: { slug: 'detailing-auto', plural: 'Detailing auto', short: 'ateliere de detailing' },
  CONSTRUCTII: { slug: 'constructii', plural: 'Construcții și renovări', short: 'echipe de construcții' },
  EVENT_VENUE: { slug: 'spatii-evenimente', plural: 'Săli și spații pentru evenimente', short: 'săli de evenimente' },
  HOTEL: { slug: 'hoteluri', plural: 'Hoteluri', short: 'hoteluri' },
  PENSIUNE: { slug: 'pensiuni', plural: 'Pensiuni', short: 'pensiuni' },
  CABANA: { slug: 'cabane', plural: 'Cabane', short: 'cabane' },
  VILA: { slug: 'vile', plural: 'Vile de vacanță', short: 'vile de vacanță' },
  APARTAMENT: { slug: 'apartamente', plural: 'Apartamente în regim hotelier', short: 'apartamente în regim hotelier' },
}

const BY_SLUG = new Map(PUBLIC_CATEGORIES.map((category) => [CATEGORY_SEO[category].slug, category]))

export function categoryFromSlug(slug: string): PublicCategory | null {
  return BY_SLUG.get(slug) ?? null
}

export function categorySlug(category: string): string | null {
  const canonical = canonicalCategory(category) as PublicCategory
  return CATEGORY_SEO[canonical]?.slug ?? null
}

export function cityCategoryPath(citySlug: string, category: string) {
  const slug = categorySlug(category)
  return slug ? `/descopera/${citySlug}/${slug}` : `/descopera/${citySlug}`
}

export function curiositiesPath(category?: string) {
  if (!category) return '/stiai-ca'
  const slug = categorySlug(category)
  return slug ? `/stiai-ca/${slug}` : '/stiai-ca'
}
