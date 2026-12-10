import Link from 'next/link'
import { PublicFooter } from '@/components/ui/public-footer'
import { PublicHeader } from '@/components/ui/public-header'
import { PUBLIC_CITY_DIRECTORY_PATH, publicCityPath } from '@/lib/public-marketplace'
import { publicMetadata } from '@/lib/seo'
import { listedMarketplaceCities } from '../listed-cities'

export const dynamic = 'force-dynamic'

const heading = 'Orase cu programari online'
const description = 'Descopera afaceri locale si rezerva online in orasele unde exista profiluri publice active pe BookEasy.'

export async function generateMetadata() {
  const metadata = publicMetadata(`${heading} | BookEasy`, description, PUBLIC_CITY_DIRECTORY_PATH)
  return (await listedMarketplaceCities()).length > 0 ? metadata : { ...metadata, robots: { index: false, follow: true } }
}

export default async function RomanianCitiesPage() {
  const availableCities = await listedMarketplaceCities()
  const cityGroups = new Map<string, typeof availableCities>()
  for (const city of availableCities) {
    const letter = city.name.charAt(0).toUpperCase()
    const group = cityGroups.get(letter)
    if (group) group.push(city)
    else cityGroups.set(letter, [city])
  }

  return (
    <div className="themed-static-bg min-h-screen">
      <PublicHeader />
      <main className="ui-safe-inline ui-stack mx-auto max-w-6xl pb-12 pt-8 sm:pt-12">
        <h1 className="ui-page-title">{heading}</h1>
        <p className="ui-body ui-muted max-w-2xl">{description}</p>
        <section id="disponibile" className="ui-stack mt-3 scroll-mt-6" aria-labelledby="available-cities-title">
          <h2 id="available-cities-title" className="ui-section-title">Alege orasul</h2>
          {availableCities.length === 0 && <div className="ui-feedback" data-tone="info">
            <p>Momentan nu sunt afaceri publicate.</p>
            <Link href="/descopera" className="ui-touch-target inline-flex items-center font-semibold underline">Inapoi la descoperire</Link>
          </div>}
          {cityGroups.size > 1 && <nav className="ui-cluster" aria-label="Orase dupa initiala">
            {[...cityGroups.keys()].map((letter) => (
              <a key={letter} href={`#orase-${letter}`} className="flex size-11 items-center justify-center rounded-xl border border-[var(--border-soft)] bg-white text-sm font-semibold hover:underline">{letter}</a>
            ))}
          </nav>}
          {[...cityGroups].map(([letter, group]) => (
            <section key={letter} id={`orase-${letter}`} aria-labelledby={`litera-${letter}`} className="scroll-mt-6">
              <h3 id={`litera-${letter}`} className="ui-section-title mb-2">{letter}</h3>
              <ul className="ui-grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-4">
                {group.map((city) => (
                  <li key={city.slug}>
                    <Link href={publicCityPath(city.slug)} prefetch={false} className="ui-list-item ui-touch-target flex h-full items-center text-sm font-semibold text-[var(--accent-hover)] hover:underline">{city.name}</Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </section>
      </main>
      <PublicFooter />
    </div>
  )
}
