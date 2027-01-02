import Link from 'next/link'
import BrandLogo from '@/components/ui/brand-logo'
import { company } from '@/lib/company'
import { PublicFooter } from '@/components/ui/public-footer'
import { publicMetadata } from '@/lib/seo'
import { ArrowLeft, Mail, Phone } from 'lucide-react'

export const metadata = publicMetadata(
  'Contact si suport | BookEasy',
  'Contacteaza echipa BookEasy pentru ajutor cu platforma, contul sau programarile tale.',
  '/contact',
)

export default function ContactPage() {
  return <div className="flex min-h-dvh flex-col bg-[var(--surface-muted)] text-[var(--brand-ink)]">
    <main className="flex-1 px-4 py-4 sm:px-8 sm:py-10">
      <div className="mx-auto max-w-4xl">
        <Link href="/" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[var(--accent)] hover:underline"><ArrowLeft size={16} aria-hidden="true" />Înapoi la BookEasy</Link>
        <div className="mt-4 rounded-[20px] border border-[var(--border-soft)] bg-white p-5 shadow-[var(--shadow-card)] sm:p-10">
          <BrandLogo className="h-11 w-auto sm:h-14" priority />
          <p className="mt-7 text-xs font-bold uppercase tracking-[0.16em] text-[var(--accent)]">Suntem aici să te ajutăm</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Contact și suport BookEasy</h1>
          <p className="mt-4 max-w-2xl text-sm leading-7 ui-muted">Pentru întrebări despre cont, funcționarea platformei sau o programare făcută prin BookEasy, contactează echipa noastră. Dacă întrebarea privește un serviciu oferit de o afacere, poți contacta și afacerea direct din pagina ei publică.</p>
          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            <a href={`mailto:${company.legalEmail}`} className="rounded-xl border border-[var(--border-soft)] bg-[var(--surface-muted)] p-4 transition-colors hover:border-[var(--brand-teal)] hover:bg-[var(--brand-teal-soft)] sm:p-5"><Mail size={22} className="text-[var(--accent)]" aria-hidden="true" /><h2 className="mt-3 font-semibold">Scrie-ne un email</h2><p className="mt-1 break-all text-sm text-[var(--accent)]">{company.legalEmail}</p></a>
            <a href={`tel:${company.supportPhone}`} className="rounded-xl border border-[var(--border-soft)] bg-[var(--surface-muted)] p-4 transition-colors hover:border-[var(--brand-teal)] hover:bg-[var(--brand-teal-soft)] sm:p-5"><Phone size={22} className="text-[var(--accent)]" aria-hidden="true" /><h2 className="mt-3 font-semibold">Sună echipa BookEasy</h2><p className="mt-1 text-sm text-[var(--accent)]">{company.supportPhone}</p></a>
          </div>
          <section id="raporteaza-continut" className="mt-8 border-t border-[var(--border-soft)] pt-5" aria-labelledby="raporteaza-continut-titlu">
            <h2 id="raporteaza-continut-titlu" className="font-semibold">Raportează conținut ilegal</h2>
            <p className="mt-2 text-sm leading-6 ui-muted">Trimite adresa exactă a paginii, explică de ce consideri conținutul ilegal și include datele de contact pentru răspuns, în măsura cerută de lege. Confirmă că informațiile trimise sunt, cu bună-credință, exacte și complete. Trimite doar datele necesare sesizării.</p>
            <a className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-[var(--accent)] underline" href={`mailto:${company.legalEmail}?subject=Raportare%20continut%20BookEasy`}>Trimite sesizarea</a>
          </section>
          <p className="mt-8 border-t border-[var(--border-soft)] pt-5 text-xs leading-6 ui-muted">Operatorul platformei este {company.legalName} · CUI {company.cui} · {company.registeredAddress}.</p>
        </div>
      </div>
    </main>
    <PublicFooter />
  </div>
}
