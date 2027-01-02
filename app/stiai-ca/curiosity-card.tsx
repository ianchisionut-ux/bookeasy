import Image from 'next/image'
import type { Curiosity } from '@/lib/curiosities'

// One curiosity, written answer-first: the claim in one line, then the detail.
export function CuriosityCard({ fact, index }: { fact: Curiosity; index: number }) {
  return (
    <article className="card overflow-hidden">
      {fact.image && (
        <Image src={fact.image.src} alt={fact.image.alt} width={fact.image.width} height={fact.image.height} className="aspect-[4/3] w-full object-cover" sizes="(min-width: 1024px) 380px, 100vw" />
      )}
      <div className="p-5 sm:p-6">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--brand-teal-dark)]">Curiozitatea {index + 1}</p>
        {fact.t === 'num' && <>
          <h3 className="mt-2 text-3xl font-bold tracking-tight text-[var(--brand-ink)]">{fact.big} <span className="text-xl font-semibold">{fact.label}</span></h3>
          <p className="mt-3 leading-relaxed text-[var(--brand-ink)]">{fact.text}</p>
        </>}
        {fact.t === 'head' && <>
          <h3 className="mt-2 text-2xl font-bold tracking-tight text-[var(--brand-ink)]">{fact.head}</h3>
          <p className="mt-3 leading-relaxed text-[var(--brand-ink)]">{fact.text}</p>
        </>}
        {fact.t === 'myth' && <>
          <h3 className="mt-2 text-lg font-semibold ui-muted"><span className="mr-2 rounded-full bg-[var(--brand-ink)] px-2.5 py-1 text-xs font-bold uppercase tracking-wider text-white">Mit</span><span className="line-through decoration-red-500 decoration-2">{fact.myth}</span></h3>
          <p className="mt-3 leading-relaxed text-[var(--brand-ink)]"><span className="mr-2 rounded-full bg-[var(--brand-teal-dark)] px-2.5 py-1 text-xs font-bold uppercase tracking-wider text-white">Adevărul</span>{fact.truth}</p>
        </>}
      </div>
    </article>
  )
}

export function curiosityHeadline(fact: Curiosity) {
  if (fact.t === 'num') return `${fact.big} ${fact.label}`
  if (fact.t === 'head') return fact.head
  return `Mit: ${fact.myth}`
}

export function curiosityText(fact: Curiosity) {
  if (fact.t === 'myth') return `Mit: ${fact.myth} Adevărul: ${fact.truth}`
  return `${curiosityHeadline(fact)}. ${fact.text}`
}
