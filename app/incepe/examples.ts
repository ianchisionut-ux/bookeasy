import { BUSINESS_CATEGORIES, isAccommodationCategory } from '@/lib/business-categories'

export type Category = typeof BUSINESS_CATEGORIES[number]
// Hairdressing and barbers share a BookEasy profile type but use different preview photos.
export type Example = Category | 'BARBER_SHOP'
export const categoryFor = (key: Example): Category => key === 'BARBER_SHOP' ? 'COAFURA_FRIZERIE' : key

export const featured = [
  'COAFURA_FRIZERIE', 'BARBER_SHOP', 'NAILS',
  'MASAJ', 'CLINICA', 'FITNESS',
  'GROOMING', 'COSMETICA', 'DETAILING_AUTO',
] as const satisfies readonly Example[]
export const otherCategories = BUSINESS_CATEGORIES.filter(category => !featured.some(key => categoryFor(key) === category))

type SampleService = [ro: string, en: string, minutes: number, price: number]
type Demo = { title: [ro: string, en: string]; name: string; services: SampleService[] }

// Fictional services stay in this preview. They are never published or sent with signup.
const stay = (ro: string, en: string): Demo => ({
  title: [ro, en], name: ro + ' Natura',
  services: [['Cazare pentru doi', 'Stay for two', 0, 280], ['Cazare cu mic dejun', 'Bed and breakfast', 0, 350], ['Pachet de familie', 'Family stay', 0, 450]],
})

export const examples: Record<Example, Demo> = {
  COAFURA_FRIZERIE: { title: ['Coafură', 'Hair salon'], name: 'Atelier Studio',
    services: [['Tuns și coafat', 'Cut and style', 60, 120], ['Coafat de zi', 'Blowout', 45, 85], ['Tratament hidratant', 'Hydrating treatment', 30, 75]] },
  BARBER_SHOP: { title: ['Frizerie', 'Barber'], name: 'Nord Barber',
    services: [['Tuns', 'Haircut', 30, 65], ['Tuns și barbă', 'Haircut and beard', 45, 90], ['Contur barbă', 'Beard trim', 15, 35]] },
  NAILS: { title: ['Unghii', 'Nails'], name: 'Iris Nails',
    services: [['Manichiură clasică', 'Classic manicure', 45, 70], ['Ojă semipermanentă', 'Gel polish', 60, 100], ['Construcție gel', 'Gel extensions', 90, 160]] },
  MASAJ: { title: ['Masaj & spa', 'Massage & spa'], name: 'Alba Spa',
    services: [['Masaj de relaxare', 'Relaxing massage', 60, 160], ['Masaj de spate', 'Back massage', 30, 90], ['Ritual spa', 'Spa ritual', 90, 240]] },
  CLINICA: { title: ['Clinică', 'Clinic'], name: 'Clinica Iris',
    services: [['Consultație', 'Consultation', 30, 180], ['Control', 'Follow-up', 20, 120], ['Evaluare inițială', 'Initial assessment', 45, 220]] },
  FITNESS: { title: ['Fitness', 'Fitness'], name: 'Studio Forma',
    services: [['Antrenament 1 la 1', 'Personal training', 60, 150], ['Antrenament în doi', 'Training for two', 60, 220], ['Grup mic', 'Small group', 45, 70]] },
  GROOMING: { title: ['Toaletaj animale', 'Pet grooming'], name: 'Pufi Studio',
    services: [['Spălat și periat', 'Wash and brush', 45, 90], ['Tuns complet', 'Full groom', 90, 160], ['Îngrijire lăbuțe', 'Paw care', 20, 40]] },
  COSMETICA: { title: ['Cosmetică', 'Beauty'], name: 'Luna Beauty',
    services: [['Curățare facială', 'Cleansing facial', 60, 140], ['Pensat', 'Brow shaping', 20, 40], ['Tratament facial', 'Facial treatment', 75, 190]] },
  DETAILING_AUTO: { title: ['Detailing auto', 'Car detailing'], name: 'Detail Studio',
    services: [['Curățare interior', 'Interior cleaning', 120, 280], ['Polish faruri', 'Headlight polish', 60, 120], ['Curățare tapițerie', 'Upholstery cleaning', 90, 200]] },
  SALON: { title: ['Salon', 'Salon'], name: 'Salon Iris',
    services: [['Coafat de zi', 'Blowout', 45, 90], ['Manichiură', 'Manicure', 45, 80], ['Machiaj de seară', 'Evening makeup', 60, 160]] },
  LASHES: { title: ['Gene', 'Lashes'], name: 'Luna Lash',
    services: [['Extensii clasice', 'Classic extensions', 90, 160], ['Întreținere', 'Refill', 60, 120], ['Laminare gene', 'Lash lift', 45, 130]] },
  MAKE_UP: { title: ['Machiaj', 'Makeup'], name: 'Atelier Make-up',
    services: [['Machiaj de zi', 'Day makeup', 45, 130], ['Machiaj de seară', 'Evening makeup', 60, 180], ['Probă de mireasă', 'Bridal trial', 90, 230]] },
  PSIHOLOGIE: { title: ['Psihologie', 'Psychology'], name: 'Cabinet Iris',
    services: [['Ședință individuală', 'Individual session', 50, 180], ['Ședință de cuplu', 'Couples session', 80, 260], ['Ședință online', 'Online session', 50, 180]] },
  KINETOTERAPIE: { title: ['Kinetoterapie', 'Physiotherapy'], name: 'Studio Mobil',
    services: [['Evaluare inițială', 'Initial assessment', 45, 130], ['Kinetoterapie', 'Physiotherapy', 50, 150], ['Recuperare sportivă', 'Sports rehabilitation', 60, 180]] },
  SPORT_BAZE: { title: ['Bază sportivă', 'Sports facility'], name: 'Arena Verde',
    services: [['Teren de tenis', 'Tennis court', 60, 80], ['Teren de fotbal', 'Football pitch', 60, 180], ['Teren de padel', 'Padel court', 90, 120]] },
  LOC_JOACA: { title: ['Loc de joacă', 'Play area'], name: 'Club de Joacă',
    services: [['Acces individual', 'Single entry', 60, 40], ['Pachet familie', 'Family pass', 90, 95], ['Petrecere privată', 'Private party', 180, 850]] },
  EVENT_VENUE: { title: ['Spațiu de evenimente', 'Event venue'], name: 'Casa Verde',
    services: [['Vizionare sală', 'Venue tour', 30, 0], ['Eveniment privat', 'Private event', 240, 1500], ['Întâlnire de echipă', 'Team event', 120, 500]] },
  VETERINAR: { title: ['Cabinet veterinar', 'Veterinary clinic'], name: 'Vet Studio',
    services: [['Consultație', 'Consultation', 30, 120], ['Control', 'Follow-up', 20, 80], ['Îngrijire de rutină', 'Routine care', 30, 95]] },
  SERVICE_AUTO: { title: ['Service auto', 'Auto repair'], name: 'Nord Auto',
    services: [['Diagnoză', 'Diagnostics', 30, 120], ['Schimb de ulei', 'Oil change', 45, 150], ['Revizie auto', 'Service', 90, 260]] },
  HOTEL: stay('Hotel', 'Hotel'),
  PENSIUNE: stay('Pensiune', 'Guesthouse'),
  CABANA: stay('Cabană', 'Cabin'),
  VILA: stay('Vilă', 'Villa'),
  APARTAMENT: stay('Apartament', 'Apartment'),
}

export function previewImage(key: Example) {
  return '/categories/' + (isAccommodationCategory(key) ? 'spa_wellness' : key.toLowerCase()) + '.webp'
}
