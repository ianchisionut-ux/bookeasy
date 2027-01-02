'use client'

import Link from 'next/link'
import { useState } from 'react'
import { ArrowRight, ListFilter } from 'lucide-react'
import { offerDetails, offerHref, type Offer } from '@/lib/marketplace-offers'

type Listing = { slug: string; name: string; city: string | null; offers: Offer[] }

export function OfferComparison({ listings }: { listings: Listing[] }) {
  const [sort, setSort] = useState<'durationMin' | 'price'>('durationMin')
  const [limit, setLimit] = useState('')
  const [open, setOpen] = useState(false)
  const count = listings.reduce((sum, item) => sum + item.offers.length, 0)
  if (count < 2) return null
  const rows = open ? listings.flatMap(({ slug, name, city, offers }) =>
    offers.map(offer => ({ slug, name, city, offer }))
  ).filter(({ offer }) => !limit || (offer.durationMin && offer.durationMin <= Number(limit)))
    .sort((a, b) => ((a.offer[sort] || Infinity) - (b.offer[sort] || Infinity))
      || a.offer.name.localeCompare(b.offer.name, 'ro') || a.name.localeCompare(b.name, 'ro')) : []

  return (
    <details className="mb-5 rounded-2xl border border-[var(--border-soft)] bg-white px-4" onToggle={event => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer py-3 text-sm font-semibold text-[var(--brand-teal-dark)]">
        <ListFilter className="mx-1 inline" size={17} aria-hidden="true" /> Compară servicii ({count})
      </summary>
      {open && <>
        <div className="flex flex-wrap gap-2 pb-2 text-sm">
          <select aria-label="Ordonează servicii" className="min-h-11 max-w-full rounded-xl border px-3" value={sort} onChange={event => setSort(event.target.value === 'price' ? 'price' : 'durationMin')}>
            <option value="durationMin">Durată crescătoare</option>
            <option value="price">Preț crescător</option>
          </select>
          <select aria-label="Timp disponibil" className="min-h-11 max-w-full rounded-xl border px-3" value={limit} onChange={event => setLimit(event.target.value)}>
            <option value="">Orice durată</option>
            {[30, 45, 60, 90, 120].map(n => <option key={n} value={n}>Până la {n} min</option>)}
          </select>
        </div>
        <p className="mb-3 text-xs leading-5 text-gray-600">Alege un serviciu pentru a verifica orele libere. Dacă lipsește prețul, cere oferta direct de la afacere.</p>
        <ul className="max-h-96 overflow-y-auto">
          {rows.map(({ slug, name, city, offer }) => (
            <li key={slug + '/' + offer.id} className="border-t border-gray-100">
              <Link href={offerHref(slug, offer.id)} prefetch={false} className="flex min-h-12 items-center gap-2 py-3 text-sm hover:bg-[var(--brand-teal-soft)]">
                <span className="min-w-0 flex-1 break-words"><strong translate="no">{offer.name}</strong><span className="block text-xs text-gray-600">{name}{city && ' · ' + city}</span></span>
                <span className="max-w-[40%] text-right font-semibold text-[var(--brand-teal-dark)]">{offerDetails(offer)}</span>
                <ArrowRight size={16} aria-hidden="true" className="shrink-0" />
              </Link>
            </li>
          ))}
        </ul>
        {!rows.length && <p className="pb-4 text-sm" role="status">Niciun serviciu cu durata selectată. Alege un interval mai lung.</p>}
      </>}
    </details>
  )
}
