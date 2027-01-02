export const APPOINTMENT_CATEGORIES = [
  'SALON', 'COAFURA_FRIZERIE', 'NAILS', 'LASHES', 'MAKE_UP', 'COSMETICA',
  'EPILARE', 'MASAJ', 'FITNESS', 'NUTRITIE_WELLNESS',
  'ESTETICA_REMODELARE', 'TATUAJE_PIERCING', 'MEDICAL_ESTETIC', 'SPORT_BAZE',
  'CURSURI', 'LOC_JOACA', 'ACCES_CLUB', 'CLINICA',
  'PSIHOLOGIE', 'KINETOTERAPIE', 'LOGOPEDIE', 'VETERINAR', 'GROOMING',
  'AVOCATURA', 'MEDITATII', 'LIMBI_STRAINE', 'SERVICE_AUTO', 'DETAILING_AUTO', 'CONSTRUCTII',
] as const
export const ACCOMMODATION_CATEGORIES = ['HOTEL', 'PENSIUNE', 'CABANA', 'VILA', 'APARTAMENT'] as const
export function isAccommodationCategory(category: string | null | undefined): boolean {
  return ACCOMMODATION_CATEGORIES.some(value => value === category)
}

// Preserve links, guides, bookings and settings for historical categories.
// Only the short commercial catalogue below can be selected by a new business.
export const PUBLIC_CATEGORIES = [...APPOINTMENT_CATEGORIES, 'EVENT_VENUE', ...ACCOMMODATION_CATEGORIES] as const
export const BUSINESS_CATEGORIES = [
  'SALON', 'COAFURA_FRIZERIE', 'NAILS', 'LASHES', 'MAKE_UP', 'COSMETICA', 'MASAJ',
  'CLINICA', 'PSIHOLOGIE', 'KINETOTERAPIE',
  'FITNESS', 'SPORT_BAZE', 'LOC_JOACA', 'EVENT_VENUE',
  'VETERINAR', 'GROOMING', 'SERVICE_AUTO', 'DETAILING_AUTO',
  ...ACCOMMODATION_CATEGORIES,
] as const satisfies readonly PublicCategory[]

const LEGACY_CATEGORY_CANONICAL = {
  STUDIO_BEAUTY: 'SALON',
  BARBER_SHOP: 'COAFURA_FRIZERIE',
  SPA_WELLNESS: 'MASAJ',
  MEDICAL: 'CLINICA',
} as const satisfies Record<string, typeof PUBLIC_CATEGORIES[number]>
const LEGACY_PUBLIC_CATEGORIES = Object.keys(LEGACY_CATEGORY_CANONICAL) as Array<keyof typeof LEGACY_CATEGORY_CANONICAL>
export const PUBLIC_CATEGORY_DATABASE_VALUES = [...PUBLIC_CATEGORIES, ...LEGACY_PUBLIC_CATEGORIES] as const

// Read historical records for categories not currently offered.
export type BusinessCategory = typeof PUBLIC_CATEGORY_DATABASE_VALUES[number] | 'MUZICA'
export type PublicCategory = typeof PUBLIC_CATEGORIES[number]
export type PublicCategoryDatabaseValue = typeof PUBLIC_CATEGORY_DATABASE_VALUES[number]

export function canonicalCategory(category: string): string {
  return LEGACY_CATEGORY_CANONICAL[category as keyof typeof LEGACY_CATEGORY_CANONICAL] ?? category
}

export function categoryDatabaseValues(category: PublicCategory): PublicCategoryDatabaseValue[] {
  return PUBLIC_CATEGORY_DATABASE_VALUES.filter(value => canonicalCategory(value) === category)
}

export function isPublicCategory(category: string): category is PublicCategoryDatabaseValue {
  return PUBLIC_CATEGORY_DATABASE_VALUES.some(value => value === category)
}

export const PUBLIC_CATEGORY_GROUPS = [
  { id: 'beauty', label: 'Beauty', categories: ['SALON', 'COAFURA_FRIZERIE', 'NAILS', 'LASHES', 'MAKE_UP', 'COSMETICA', 'EPILARE', 'ESTETICA_REMODELARE', 'TATUAJE_PIERCING', 'MASAJ', 'NUTRITIE_WELLNESS'] },
  { id: 'health', label: 'Sănătate & recuperare', categories: ['CLINICA', 'MEDICAL_ESTETIC', 'PSIHOLOGIE', 'KINETOTERAPIE', 'LOGOPEDIE'] },
  { id: 'sport', label: 'Sport și evenimente', categories: ['FITNESS', 'SPORT_BAZE', 'ACCES_CLUB', 'LOC_JOACA', 'EVENT_VENUE'] },
  { id: 'accommodation', label: 'Cazare', categories: ACCOMMODATION_CATEGORIES },
  { id: 'education', label: 'Educație & lecții', categories: ['CURSURI', 'MEDITATII', 'LIMBI_STRAINE'] },
  { id: 'auto', label: 'Auto', categories: ['SERVICE_AUTO', 'DETAILING_AUTO'] },
  { id: 'services', label: 'Animale de companie', categories: ['VETERINAR', 'GROOMING'] },
  { id: 'legacy', label: 'Alte servicii', categories: ['AVOCATURA', 'CONSTRUCTII'] },
] as const satisfies ReadonlyArray<{ id: string; label: string; categories: readonly PublicCategory[] }>

export const SIGNUP_CATEGORY_GROUPS = PUBLIC_CATEGORY_GROUPS.map(group => ({
  ...group,
  categories: BUSINESS_CATEGORIES.filter(value => group.categories.some(category => category === value)),
})).filter(group => group.categories.length > 0)

export const CATEGORY_LABEL: Record<BusinessCategory, string> = {
  SALON: 'Salon',
  COAFURA_FRIZERIE: 'Coafură & frizerie',
  BARBER_SHOP: 'Coafură & frizerie',
  COSMETICA: 'Cosmetică',
  NAILS: 'Unghii',
  LASHES: 'Gene',
  MAKE_UP: 'Machiaj',
  EPILARE: 'Epilare',
  MASAJ: 'Masaj & spa',
  SPA_WELLNESS: 'Masaj & spa',
  FITNESS: 'Fitness & personal training',
  NUTRITIE_WELLNESS: 'Nutriție & wellness',
  ESTETICA_REMODELARE: 'Estetică & remodelare',
  TATUAJE_PIERCING: 'Tatuaje & piercing',
  MEDICAL_ESTETIC: 'Servicii medical-estetice',
  SPORT_BAZE: 'Sport / Baze sportive',
  MEDICAL: 'Clinică / cabinet medical',
  CURSURI: 'Cursuri',
  LOC_JOACA: 'Loc de joacă',
  ACCES_CLUB: 'Acces club',
  STUDIO_BEAUTY: 'Salon',
  CLINICA: 'Clinică / cabinet medical',
  EVENT_VENUE: 'Spații evenimente',
  HOTEL: 'Hotel',
  PENSIUNE: 'Pensiune',
  CABANA: 'Cabană',
  VILA: 'Vilă',
  APARTAMENT: 'Apartament în regim hotelier',
  PSIHOLOGIE: 'Psihologie & psihoterapie',
  KINETOTERAPIE: 'Kinetoterapie & recuperare',
  LOGOPEDIE: 'Logopedie',
  VETERINAR: 'Cabinete veterinare',
  GROOMING: 'Toaletaj canin și felin',
  AVOCATURA: 'Avocatură',
  MEDITATII: 'Meditații',
  LIMBI_STRAINE: 'Limbi străine',
  MUZICA: 'Lecții de muzică',
  CONSTRUCTII: 'Construcții',
  SERVICE_AUTO: 'Service auto',
  DETAILING_AUTO: 'Detailing auto',
}

export function isAppointmentCategory(category: string | null | undefined): boolean {
  return category != null && isPublicCategory(category) && !isAccommodationCategory(category) && canonicalCategory(category) !== 'EVENT_VENUE'
}

export function bookingTerminology(category: string | null | undefined): { singular: string; plural: string; heading: string } {
  if (isAccommodationCategory(category)) return { singular: 'cerere de cazare', plural: 'cereri de cazare', heading: 'Cereri de cazare' }
  if (category === 'FITNESS') return { singular: 'ședință', plural: 'ședințe', heading: 'Ședințe' }
  if (category === 'CURSURI') return { singular: 'înscriere', plural: 'înscrieri', heading: 'Înscrieri' }
  if (category === 'SPORT_BAZE' || category === 'LOC_JOACA' || category === 'ACCES_CLUB' || category === 'EVENT_VENUE') {
    return { singular: 'rezervare', plural: 'rezervări', heading: 'Rezervări' }
  }
  return { singular: 'programare', plural: 'programări', heading: 'Programări' }
}

export function isPatientCategory(category: string | null | undefined): boolean {
  return category === 'CLINICA' || category === 'MEDICAL' || category === 'MEDICAL_ESTETIC' || category === 'PSIHOLOGIE' || category === 'KINETOTERAPIE' || category === 'LOGOPEDIE'
}

export function isDoctorCategory(category: string | null | undefined): boolean {
  return category === 'CLINICA' || category === 'MEDICAL'
}

export function practitionerLabel(category: string | null | undefined): { singular: string; plural: string; definite: string } {
  if (isDoctorCategory(category)) return { singular: 'medic', plural: 'Medici', definite: 'medicul' }
  if (category === 'PSIHOLOGIE') return { singular: 'psiholog', plural: 'Psihologi', definite: 'psihologul' }
  if (category === 'KINETOTERAPIE') return { singular: 'kinetoterapeut', plural: 'Kinetoterapeuți', definite: 'kinetoterapeutul' }
  if (category === 'LOGOPEDIE') return { singular: 'logoped', plural: 'Logopezi', definite: 'logopedul' }
  if (category === 'VETERINAR') return { singular: 'medic veterinar', plural: 'Medici veterinari', definite: 'medicul veterinar' }
  if (category === 'AVOCATURA') return { singular: 'avocat', plural: 'Avocați', definite: 'avocatul' }
  if (category === 'MEDITATII' || category === 'LIMBI_STRAINE' || category === 'MUZICA') return { singular: 'profesor', plural: 'Profesori', definite: 'profesorul' }
  if (category === 'FITNESS' || category === 'SPORT_BAZE') return { singular: 'antrenor', plural: 'Antrenori', definite: 'antrenorul' }
  if (category === 'CURSURI') return { singular: 'instructor', plural: 'Instructori', definite: 'instructorul' }
  return { singular: 'specialist', plural: 'Specialiști', definite: 'specialistul' }
}

export function allPractitionersLabel(category: string | null | undefined): string {
  if (category === 'PSIHOLOGIE') return 'Toți psihologii'
  if (category === 'KINETOTERAPIE') return 'Toți kinetoterapeuții'
  if (category === 'LOGOPEDIE') return 'Toți logopezii'
  if (category === 'VETERINAR') return 'Toți medicii veterinari'
  if (category === 'AVOCATURA') return 'Toți avocații'
  if (category === 'MEDITATII' || category === 'LIMBI_STRAINE' || category === 'MUZICA') return 'Toți profesorii'
  if (isDoctorCategory(category)) return 'Toți medicii'
  if (category === 'FITNESS' || category === 'SPORT_BAZE') return 'Toți antrenorii'
  if (category === 'CURSURI') return 'Toți instructorii'
  return 'Toți specialiștii'
}

export function offerLabel(category: string | null | undefined): { singular: string; plural: string; heading: string } {
  if (category === 'EVENT_VENUE') return { singular: 'sală', plural: 'săli', heading: 'Săli' }
  if (isAccommodationCategory(category)) return { singular: 'cameră', plural: 'camere', heading: 'Camere' }
  if (category === 'FITNESS') return { singular: 'ședință', plural: 'ședințe', heading: 'Ședințe' }
  if (category === 'SPORT_BAZE') return { singular: 'activitate', plural: 'activități', heading: 'Activități' }
  if (category === 'CURSURI') return { singular: 'curs', plural: 'cursuri', heading: 'Cursuri' }
  if (category === 'LOC_JOACA') return { singular: 'sesiune', plural: 'sesiuni', heading: 'Sesiuni' }
  if (category === 'ACCES_CLUB') return { singular: 'tip de acces', plural: 'tipuri de acces', heading: 'Tipuri de acces' }
  return { singular: 'serviciu', plural: 'servicii', heading: 'Servicii' }
}
