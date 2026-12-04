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
      <main className="mx-auto max-w-6xl px-4 pb-12 pt-8 sm:px-6 sm:pt-12">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{heading}</h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-gray-600 sm:text-base">{description}</p>
        <section id="disponibile" className="mt-8 scroll-mt-6" aria-labelledby="available-cities-title">
          <h2 id="available-cities-title" className="text-xl font-semibold">Alege orasul</h2>
          {availableCities.length === 0 && <p className="mt-3 text-sm text-gray-600">Momentan nu sunt afaceri publicate. <Link href="/descopera" className="font-semibold text-[var(--brand-teal-dark)] hover:underline">Inapoi la descoperire</Link></p>}
          {cityGroups.size > 1 && <nav className="mt-3 flex flex-wrap gap-1.5" aria-label="Orase dupa initiala">
            {[...cityGroups.keys()].map((letter) => (
              <a key={letter} href={`#orase-${letter}`} className="flex size-11 items-center justify-center rounded-xl border border-[var(--border-soft)] bg-white text-sm font-semibold hover:underline">{letter}</a>
            ))}
          </nav>}
          {[...cityGroups].map(([letter, group]) => (
            <section key={letter} id={`orase-${letter}`} aria-labelledby={`litera-${letter}`} className="mt-6 scroll-mt-6">
              <h3 id={`litera-${letter}`} className="font-semibold">{letter}</h3>
              <ul className="mt-1 grid grid-cols-2 gap-x-3 sm:grid-cols-3 lg:grid-cols-4">
                {group.map((city) => (
                  <li key={city.slug}>
                    <Link href={publicCityPath(city.slug)} prefetch={false} className="flex min-h-11 items-center break-words text-sm font-semibold text-[var(--brand-teal-dark)] hover:underline">{city.name}</Link>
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
