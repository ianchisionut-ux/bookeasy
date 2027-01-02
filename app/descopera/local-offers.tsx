import Link from 'next/link'
import { offerDetails, offerHref, type Offer } from '@/lib/marketplace-offers'

export function LocalOffers({ slug, offers }: { slug: string; offers: Offer[] }) {
  if (!offers.length) return <p className="mt-3 text-sm text-gray-600">Contactează afacerea pentru programări.</p>
  return (
    <ul className="mt-3 divide-y divide-gray-100 text-sm">
      {offers.slice(0, 4).map(offer => (
        <li key={offer.id}>
          <Link href={offerHref(slug, offer.id)} prefetch={false} className="flex min-h-11 items-center justify-between gap-2 py-2 hover:underline">
            <span translate="no" className="min-w-0 flex-1 break-words font-medium text-[var(--brand-teal-dark)]">{offer.name}</span>
            <span className="max-w-[45%] text-right text-xs text-gray-600">{offerDetails(offer)}</span>
          </Link>
        </li>
      ))}
      {offers.length > 4 && <li><Link href={'/' + encodeURIComponent(slug) + '/rezerva'} className="inline-flex min-h-11 items-center underline">Toate serviciile ({offers.length})</Link></li>}
    </ul>
  )
}
