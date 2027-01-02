import type { Metadata } from 'next'
import Link from 'next/link'
import { Building2, Cookie, FileCheck2, FileText, LockKeyhole, Scale } from 'lucide-react'
import { PublicHeader } from '@/components/ui/public-header'
import { company, consumerAuthorities } from '@/lib/company'

export const metadata: Metadata = {
  title: 'Informatii legale | BookEasy',
  description: 'Datele operatorului si documentele juridice aplicabile platformei BookEasy.',
}

const documents = [
  { href: '/legal/termeni', icon: FileText, title: 'Termeni și condiții', description: 'Condițiile de utilizare a platformei BookEasy și regulile abonamentelor SaaS.' },
  { href: '/legal/confidentialitate', icon: LockKeyhole, title: 'Politică de confidențialitate', description: 'Cum prelucrăm și protejăm datele, conform GDPR.' },
  { href: '/legal/cookies', icon: Cookie, title: 'Politică de cookie-uri', description: 'Cookie-uri, stocare locală și gestionarea preferințelor.' },
  { href: '/dpa', icon: FileCheck2, title: 'DPA - Acord de prelucrare a datelor', description: 'Acordul conform Art. 28 GDPR, inclusiv versiunea PDF descărcabilă.' },
]

export default function LegalHubPage() {
  return (
    <div className="min-h-dvh bg-[var(--surface-muted)]">
      <PublicHeader />
      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-12">
        <div className="mb-7">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--brand-teal-dark)]">Legal</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-[var(--brand-ink)] sm:text-4xl">Informații legale</h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed ui-muted sm:text-base">Datele de identificare ale operatorului BookEasy și documentele care reglementează utilizarea platformei.</p>
        </div>
        <section className="overflow-hidden rounded-[20px] border border-[var(--border-soft)] bg-white shadow-[var(--shadow-card)]">
          <div className="flex items-center gap-3 border-b border-[var(--border-soft)] bg-[var(--brand-teal-soft)] px-5 py-4 sm:px-7">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--brand-ink)] text-white"><Building2 size={19} /></span>
            <div><h2 className="font-semibold">Date de identificare</h2><p className="text-xs ui-muted">Operatorul platformei BookEasy</p></div>
          </div>
          <dl className="grid gap-0 px-5 py-2 text-sm sm:px-7">
            {[
              ['Denumire', company.legalName], ['CUI', company.cui], ['Nr. Registrul Comerțului', company.tradeRegistryNumber],
              ['Sediu social', company.registeredAddress], ['Activitate principală', `${company.mainActivity} (CAEN ${company.caen})`],
              ['Contact legal și GDPR', company.legalEmail], ['Telefon de contact', company.supportPhone],
            ].map(([label, value]) => (
              <div key={label} className="grid gap-1 border-b border-[var(--border-soft)] py-3 last:border-0 sm:grid-cols-[190px_1fr]">
                <dt className="text-xs font-bold uppercase tracking-[0.06em] ui-muted">{label}</dt><dd className="min-w-0 break-words font-medium text-[var(--brand-ink)]">{value}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section className="mt-10">
          <h2 className="text-xl font-semibold">Documente legale</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {documents.map(({ href, icon: Icon, title, description }) => (
              <Link key={href} href={href} className="group rounded-[20px] border border-[var(--border-soft)] bg-white p-5 shadow-[var(--shadow-card)] transition hover:-translate-y-0.5 hover:border-[var(--brand-teal)] hover:shadow-[var(--shadow-card-hover)]">
                <span className="grid h-11 w-11 place-items-center rounded-xl bg-[var(--brand-teal-soft)] text-[var(--brand-teal-dark)]"><Icon size={20} /></span>
                <h3 className="mt-4 font-semibold text-[var(--brand-ink)] group-hover:text-[var(--brand-teal-dark)]">{title}</h3><p className="mt-1.5 text-sm leading-relaxed ui-muted">{description}</p>
              </Link>
            ))}
          </div>
        </section>
        <section className="mt-10 rounded-[20px] bg-[var(--brand-ink)] p-6 text-white sm:p-8">
          <div className="flex items-start gap-3"><Scale className="mt-0.5 shrink-0 text-[var(--brand-teal)]" size={22} /><div><h2 className="text-lg font-semibold">Drepturile consumatorilor</h2><p className="mt-2 text-sm leading-relaxed text-white/80">Pentru o reclamație legată de platformă, poți contacta BookEasy. Pentru serviciul rezervat, contactează afacerea care îl prestează. Consumatorii pot sesiza ANPC sau pot consulta platforma SAL, când procedura se aplică.</p><div className="mt-4 flex flex-wrap gap-3"><a href={consumerAuthorities.anpc} target="_blank" rel="nofollow noopener noreferrer" className="inline-flex min-h-11 items-center rounded-lg bg-white px-4 py-2 text-sm font-semibold text-[var(--brand-ink)]">ANPC</a><a href={consumerAuthorities.sal} target="_blank" rel="nofollow noopener noreferrer" className="inline-flex min-h-11 items-center rounded-lg border border-white/40 px-4 py-2 text-sm font-semibold">Platforma SAL</a></div></div></div>
        </section>
      </main>
    </div>
  )
}
