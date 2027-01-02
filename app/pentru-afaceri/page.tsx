import Image from 'next/image'
import { getPlanPrices } from '@/lib/plan-pricing'
import Link from 'next/link'
import BrandLogo from '@/components/ui/brand-logo'
import { BusinessInteractiveDemo, SignupForm } from './business-lazy-panels'
import { CATEGORY_LABEL, SIGNUP_CATEGORY_GROUPS } from '@/lib/business-categories'
import AssistedAccess from './assisted-access'
import { PublicFooter } from '@/components/ui/public-footer'
import { jsonLd, publicMetadata, SITE_URL } from '@/lib/seo'
import StandardOffer from './standard-offer'
import BusinessNavigation from './business-navigation'
import './business-page.css'
import {
  ArrowRight,
  BellRing,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  Clock3,
  MessageCircle,
  ShieldCheck,
  Users,
} from 'lucide-react'

export const dynamic = 'force-dynamic'

export const metadata = publicMetadata(
  'Automatizare programari si rezervari online | BookEasy',
  'Clientii se programeaza singuri din linkul tau. Gestionezi programari la servicii, rezervari pentru evenimente sau cereri de disponibilitate pentru cazare.',
  '/pentru-afaceri',
  { url: `${SITE_URL}/bookeasy-business-social.png`, width: 1200, height: 630, alt: 'BookEasy - automatizare programări' },
)

const capabilities = [
  {
    icon: CalendarDays,
    title: 'Programări dintr-un link',
    description: 'Pui linkul de rezervare pe Instagram, pe Facebook sau pe site. Clienții aleg un serviciu și o oră liberă chiar și după închidere.',
  },
  {
    icon: Users,
    title: 'Clienți și echipă',
    description: 'Vezi istoricul fiecărui client și stabilești cine oferă fiecare serviciu.',
  },
  {
    icon: BellRing,
    title: 'Mai puține vizite uitate',
    description: 'Ca să reduci neprezentările, poți trimite automat un SMS de reamintire clienților care și-au dat acordul. Le poți cere și să reconfirme vizita.',
  },
  {
    icon: MessageCircle,
    title: 'Mesaje într-un singur loc',
    description: 'Urmărești conversațiile de pe Facebook și Instagram și poți prelua discuția de la asistentul automat.',
  },
  {
    icon: Clock3,
    title: 'Disponibilitate actualizată',
    description: 'Stabilești orele de lucru, pauzele și durata serviciilor pentru fiecare membru al echipei.',
  },
  {
    icon: ShieldCheck,
    title: 'Integrări și statistici',
    description: 'Conectezi Google Calendar, urmărești gradul de ocupare și citești recenziile clienților.',
  },
]

const plans = [
  {
    name: 'FREE',
    eyebrow: 'Acces aprobat',
    price: '0',
    suffix: 'lei / lună',
    description: 'O variantă simplă pentru afacerile cărora le acordăm acces gratuit.',
    features: [
      'Pagină publică de prezentare și rezervare',
      'Servicii și program de lucru',
      'Calendar și evidența programărilor',
      'Administrarea clienților',
    ],
    note: 'Accesul gratuit este acordat manual, după evaluarea cererii.',
    action: 'Solicită planul Free',
    href: '#planuri-asistenta',
    featured: false,
  },
  {
    name: 'STANDARD',
    eyebrow: 'Disponibil acum',
    price: '',
    suffix: 'lei / lună',
    description: 'Pentru afaceri care vor să gestioneze programările și comunicarea într-un singur loc.',
    features: [
      'Tot ce include Free',
      'Echipă, servicii și resurse',
      'Confirmări și reamintiri automate',
      'Mesaje din canalele conectate',
      'Statistici și recenzii',
      'Conectare Google Calendar',
    ],
    note: 'Fără debitare automată. Lunile gratuite, dacă există, sunt cele din oferta validată cu cod promoțional.',
    action: 'Creează contul afacerii',
    href: '#creare-cont',
    featured: true,
  },
  {
    name: 'PRO',
    eyebrow: 'Configurare asistată',
    price: 'La cerere',
    suffix: '',
    description: 'Pentru fluxuri avansate și integrări adaptate modului în care lucrează afacerea.',
    features: [
      'Tot ce include Standard',
      'Fluxuri și automatizări personalizate',
      'Integrări speciale, configurate la cerere',
      'Funcții dedicate categoriei de afacere',
      'Asistență la configurarea fluxurilor',
    ],
    note: 'Fără cod promoțional, înscrierea începe pe Standard. Un cod valid poate oferi acces la funcțiile PRO pe durata campaniei. Integrările speciale se configurează separat.',
    action: 'Discută cu noi',
    href: '#planuri-asistenta',
    featured: false,
  },
] as const

const commonQuestions = [
  {
    question: 'Ce este BookEasy pentru afaceri?',
    answer: 'BookEasy este o platformă de programări online pentru afaceri locale. Îți configurezi serviciile și programul, primești solicitările de rezervare în calendar și urmărești programările din panoul afacerii.',
  },
  {
    question: 'Cum funcționează programările online într-un salon?',
    answer: 'Dacă ai un salon în Zalău, de exemplu, adaugi serviciul „Manichiură”, setezi durata și programul de lucru, apoi pui linkul de rezervare în profilul de Instagram. O clientă alege o oră liberă și completează datele de contact. Vezi programarea în calendar, chiar dacă lucrezi cu altă clientă.',
  },
  {
    question: 'Pot gestiona programul mai multor persoane?',
    answer: 'Da, planurile care includ echipă permit configurarea membrilor, serviciilor și disponibilității pentru fiecare persoană. Calendarul arată programările în funcție de programul stabilit.',
  },
  {
    question: 'Pot începe fără card?',
    answer: 'Da. Înscrierea Standard nu presupune debitare automată. Condițiile de plată sunt prezentate la activarea afacerii.',
  },
  {
    question: 'Pot primi luni gratuite?',
    answer: 'Da, dacă ai un cod promoțional valid. Durata, tariful ulterior și condițiile exacte apar în formular înainte să creezi contul.',
  },
  {
    question: 'Pot conecta mesageria și calendarul?',
    answer: 'Da, dacă integrarea este disponibilă pentru afacerea ta. Conectarea canalelor Meta și a Google Calendar necesită conturile și aprobările furnizorilor respectivi. Notificările prin canale externe funcționează după configurarea acestora.',
  },
] as const

export default async function ForBusinessesPage() {
  const prices = await getPlanPrices()
  const pricedPlans = plans.map((plan) => {
    if (plan.name === 'STANDARD') return { ...plan, price: String(prices.standardMinor / 100) }
    if (plan.name === 'PRO' && prices.proMinor !== null) {
      return { ...plan, price: String(prices.proMinor / 100), suffix: 'lei / lună' }
    }
    return plan
  })
  const softwareSchema = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'BookEasy',
    url: `${SITE_URL}/pentru-afaceri`,
    image: `${SITE_URL}/bookeasy-business-social.png`,
    description: 'Automatizare programari online pentru afaceri locale. Clientii aleg serviciul si ora, iar echipa gestioneaza rezervarile, confirmarile si mementourile din BookEasy.',
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Web',
    offers: [
      { '@type': 'Offer', name: 'Free', price: 0, priceCurrency: 'RON', url: `${SITE_URL}/pentru-afaceri#planuri` },
      { '@type': 'Offer', name: 'Standard', price: prices.standardMinor / 100, priceCurrency: 'RON', url: `${SITE_URL}/pentru-afaceri#planuri` },
    ],
  }
  return (
    <main className="business-page min-h-screen bg-white text-[var(--brand-ink)]">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(softwareSchema) }} />
      <header className="business-header sticky top-0 z-30 border-b border-[var(--border-soft)] bg-white/95 backdrop-blur">
        <div className="business-container flex min-h-16 items-center justify-between gap-2 sm:min-h-[76px]">
          <Link href="/" className="flex min-h-11 items-center" aria-label="BookEasy">
            <BrandLogo className="h-8 w-auto sm:h-10" priority />
          </Link>
          <BusinessNavigation />
        </div>
      </header>

      <section className="business-hero relative overflow-hidden">
        <div className="business-container">
          <div className="business-hero-copy">
            <p className="business-eyebrow">Pentru profesioniști</p>
            <h1 className="mt-4 font-bold tracking-[-.045em]">
              Automatizare <span className="block text-[var(--accent)]">programări</span>
            </h1>
            <p className="mt-5 max-w-lg text-base leading-relaxed text-[var(--foreground-muted)] sm:text-lg">
              Clienții aleg o oră liberă din linkul tău. Programarea intră în calendar, iar BookEasy le poate trimite un SMS de reamintire.
            </p>
            <div className="business-hero-actions mt-7 flex flex-wrap gap-3">
              <a href="#creare-cont" className="business-action business-action-aqua">
                Creează cont <ArrowRight size={17} aria-hidden="true" />
              </a>
              <a href="#platforma" className="business-action business-action-outline">
                Vezi demo <ChevronRight size={17} aria-hidden="true" />
              </a>
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-[var(--foreground-muted)]">
              <span className="inline-flex items-center gap-1.5"><Check size={16} className="text-[var(--accent)]" aria-hidden="true" /> Fără card la înscriere</span>
              <StandardOffer standardMinor={prices.standardMinor} />
            </div>
          </div>
        </div>
        <div className="business-hero-art" aria-hidden="true">
          <Image src="/brand/hero-art.webp" width={720} height={756} alt="" priority unoptimized />
        </div>
      </section>

      <section id="domenii" className="scroll-mt-24 border-y border-[var(--border-soft)]" aria-label="Domenii de activitate">
        <div className="business-container py-5">
          <div className="business-sectors">
            {SIGNUP_CATEGORY_GROUPS.map(group => (
              <details key={group.id} name="bookeasy-sector" className="group">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold hover:text-[var(--accent)]">
                  {group.label}<ChevronDown size={16} aria-hidden="true" className="shrink-0 text-[var(--accent)] group-open:rotate-180" />
                </summary>
                <div className="business-sector-info">
                  <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm font-medium">
                    {group.categories.map(category => <li key={category}>{CATEGORY_LABEL[category]}</li>)}
                  </ul>
                  {group.id === 'accommodation' && <p className="mt-3 text-sm text-[var(--foreground-muted)]">Oaspeții îți trimit perioada și numărul de persoane pe telefon. Tu verifici disponibilitatea și confirmi sejurul.</p>}
                </div>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section id="functionalitati" className="business-section scroll-mt-24 border-b border-[var(--border-soft)] bg-[var(--surface-muted)]">
        <div className="business-container grid items-center gap-9 lg:grid-cols-[.8fr_1.2fr] lg:gap-14">
          <div className="business-studio relative isolate order-last flex items-end overflow-hidden rounded-[20px] p-4 sm:p-6 lg:order-first" role="group" aria-label="Exemplu de calendar BookEasy">
            <Image src="/videos/hero/poster.webp" alt="" fill sizes="(max-width: 760px) 90vw, 480px" className="-z-10 object-cover" />
            <div className="relative w-full max-w-sm rounded-xl bg-white p-4 shadow-lg sm:p-5">
              <div className="mb-1 flex items-center justify-between gap-2">
                <strong className="text-base">Exemplu de program la salon</strong>
                <CalendarDays size={20} className="text-[var(--accent)]" aria-hidden="true" />
              </div>
              {[
                ['09:00', 'Tuns și coafat'],
                ['11:30', 'Manichiură semipermanentă'],
                ['15:00', 'Vopsit și coafat'],
              ].map(([time, title]) => (
                <div key={time} className="flex items-center gap-3 border-b border-[var(--border-soft)] py-2.5 text-xs font-medium last:border-0 last:pb-0 sm:text-sm">
                  <span className="border-r-2 border-[var(--brand-teal)] pr-3 font-bold tabular-nums">{time}</span>
                  <span>{title}</span>
                  <Check size={16} className="ml-auto shrink-0 text-[var(--accent)]" aria-hidden="true" />
                </div>
              ))}
            </div>
          </div>
          <div>
            <p className="business-eyebrow">Funcționalități</p>
            <h2 className="business-title">Cum preia BookEasy programările</h2>
            <div className="mt-8 grid gap-6 sm:grid-cols-2 sm:gap-8">
              {capabilities.map(({ icon: Icon, title, description }) => (
                <article key={title} className="flex items-start gap-3 sm:block">
                  <span className="grid size-10 shrink-0 place-items-center rounded-lg border border-[var(--border-soft)] bg-white text-[var(--accent)] sm:mb-3"><Icon size={20} aria-hidden="true" /></span>
                  <div>
                    <h3 className="text-base font-bold tracking-tight">{title}</h3>
                    <p className="mt-1.5 text-sm leading-6 text-[var(--foreground-muted)]">{description}</p>
                  </div>
                </article>
              ))}
            </div>
            <p className="mt-6 text-xs leading-5 text-[var(--foreground-muted)]">Integrările disponibile depind de plan și de categoria afacerii. Configurarea necesită conectarea conturilor proprii.</p>
          </div>
        </div>
      </section>

      <section id="platforma" className="business-section scroll-mt-24">
        <div className="business-container">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="business-eyebrow">Demonstrație interactivă</p>
              <h2 className="business-title">Încearcă platforma</h2>
              <p className="mt-3 max-w-2xl text-sm leading-6 text-[var(--foreground-muted)] sm:text-base">Adaugă o programare sau schimbă o confirmare în calendarul demonstrativ. Datele sunt fictive, iar mesajele rămân în acest demo.</p>
            </div>
            <a href="#planuri" className="business-text-link text-sm">Compară planurile <ArrowRight size={16} aria-hidden="true" /></a>
          </div>
          <BusinessInteractiveDemo standardMinor={prices.standardMinor} proMinor={prices.proMinor} />
        </div>
      </section>

      <section id="planuri" className="business-section scroll-mt-24 border-y border-[var(--border-soft)] bg-[var(--surface-muted)]">
        <div className="business-container">
          <div className="mx-auto max-w-2xl text-center">
            <p className="business-eyebrow">Planuri BookEasy</p>
            <h2 className="business-title">Alege planul potrivit</h2>
            <p className="mt-4 text-sm leading-6 text-[var(--foreground-muted)] sm:text-base">Începi cu Standard la înscriere. Pentru Free sau o configurare Pro, echipa noastră te ajută să alegi opțiunile potrivite.</p>
          </div>
          <div className="mt-9 grid items-stretch gap-5 lg:grid-cols-3">
            {pricedPlans.map((plan) => (
              <article key={plan.name} className={`business-plan ${plan.featured ? 'business-plan-featured' : ''}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold tracking-[.13em]">{plan.name}</h3>
                  <span className="rounded-full bg-[var(--brand-teal-soft)] px-3 py-1 text-xs font-semibold text-[var(--accent)]">{plan.eyebrow}</span>
                </div>
                <div className="mt-5 flex flex-wrap items-baseline gap-2 lg:min-h-12">
                  <strong className={`font-bold tracking-[-.04em] ${plan.price === 'La cerere' ? 'text-4xl' : 'text-5xl'}`}>{plan.price}</strong>
                  {plan.suffix && <span className="text-sm font-medium">{plan.suffix}</span>}
                </div>
                <p className="mt-4 text-sm leading-6 lg:min-h-[4.5rem]">{plan.description}</p>
                <ul className="mt-5 flex-1 space-y-3 border-t border-[var(--border-soft)] pt-5">
                  {plan.features.map((feature) => (
                    <li key={feature} className="flex gap-2.5 text-sm leading-6"><Check size={17} className="mt-1 shrink-0" aria-hidden="true" /><span>{feature}</span></li>
                  ))}
                </ul>
                <p className="mt-6 text-xs leading-5">{plan.note}</p>
                <a href={plan.href} className={`business-action mt-5 ${plan.featured ? 'business-action-aqua' : 'business-action-outline'}`}>
                  {plan.action} <ArrowRight size={16} aria-hidden="true" />
                </a>
              </article>
            ))}
          </div>
          <p className="mx-auto mt-7 max-w-3xl text-center text-xs leading-6 text-[var(--foreground-muted)]">Prețul Standard este total în RON. SMS, WhatsApp, procesatorii de plată și alte servicii externe pot avea costuri proprii. Limitele și funcțiile fiecărui cont sunt confirmate la activare.</p>
          <AssistedAccess />
        </div>
      </section>

      <section id="intrebari" className="business-section scroll-mt-24">
        <div className="business-container grid gap-6 lg:grid-cols-[.75fr_1.25fr] lg:gap-10">
          <div>
            <p className="business-eyebrow">Răspunsuri rapide</p>
            <h2 className="business-title">Întrebări frecvente</h2>
          </div>
          <div className="divide-y divide-[var(--border-soft)] border-y border-[var(--border-soft)]">
            {commonQuestions.map(({ question, answer }) => (
              <details key={question} className="group">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-5 text-[15px] font-semibold">
                  {question}<ChevronDown size={18} className="shrink-0 text-[var(--accent)] group-open:rotate-180" aria-hidden="true" />
                </summary>
                <p className="pb-5 text-sm leading-7 text-[var(--foreground-muted)]">{answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <div id="cere-acces" className="scroll-mt-24" aria-hidden="true" />
      <section id="creare-cont" aria-labelledby="inscriere-afacere" className="business-section scroll-mt-24 bg-[var(--brand-ink)] text-white">
        <div className="business-container grid items-start gap-6 lg:grid-cols-[.8fr_1.2fr] lg:gap-12">
          <div className="lg:pt-7">
            <h2 id="inscriere-afacere" className="business-title text-white">Creare cont</h2>
            <ol className="mt-5 max-w-md list-decimal space-y-3 pl-5 text-base leading-7 text-white/90 marker:font-bold marker:text-[#7cebee]">
              <li className="pl-1">Creează contul cu adresa de email și o parolă.</li>
              <li className="pl-1">Alege domeniul și completează profilul afacerii.</li>
              <li className="pl-1">Copiază linkul din calendar și trimite-l clienților.</li>
            </ol>
            <Link href="/login" className="mt-3 inline-flex min-h-11 items-center gap-2 text-sm font-bold text-[#7cebee] hover:text-white">Ai deja cont? Intră în cont <ArrowRight size={16} aria-hidden="true" /></Link>
          </div>
          <div className="min-w-0 rounded-[20px] bg-white p-4 text-[var(--brand-ink)] sm:p-7">
            <SignupForm prices={prices} embedded launchOpen />
          </div>
        </div>
      </section>
      <PublicFooter />
    </main>
  )
}
