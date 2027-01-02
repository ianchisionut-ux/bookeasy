import Link from 'next/link'
import BrandLogo from './brand-logo'
import Image from 'next/image'
import type { ReactNode } from 'react'
import { company, consumerAuthorities } from '@/lib/company'
import { CookiePreferencesButton } from '@/components/cookie-preferences-button'
import { IntegrationsMarquee } from '@/components/ui/integrations-marquee'

const footerFocus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white'
const footerNavLink = `flex min-h-[var(--control-min-height,44px)] min-w-0 items-center rounded-[var(--radius-control,12px)] py-2 text-left leading-snug [overflow-wrap:anywhere] transition-colors hover:text-white ${footerFocus}`

export function PublicFooter({ cityNavigation }: { cityNavigation?: ReactNode } = {}) {
  const compact = Boolean(cityNavigation)
  const disputeLink = (
    <a
      href={consumerAuthorities.sal}
      target="_blank"
      rel="nofollow noopener noreferrer"
      aria-label="Soluționarea Alternativă a Litigiilor prin ANPC"
      className={`block max-w-full rounded-xl bg-[var(--surface,#fff)] shadow-sm ${footerFocus}`}
    >
      <Image
        src="/legal/anpc-sal-250x50.png"
        alt="Soluționarea Alternativă a Litigiilor"
        width={250}
        height={50}
        className="h-auto w-[250px] max-w-full"
        unoptimized
      />
    </a>
  )

  return <>
    <IntegrationsMarquee />
    <footer className={`border-t-2 border-[var(--brand-teal)] bg-[var(--brand-ink)] pl-[calc(var(--layout-gutter,1rem)_+_env(safe-area-inset-left,0px))] pr-[calc(var(--layout-gutter,1rem)_+_env(safe-area-inset-right,0px))] text-white ${compact ? 'py-6' : 'py-8 sm:pt-12'}`}>
      {cityNavigation}
      <div className={`mx-auto grid max-w-[var(--container-max)] border-b border-white/10 ${compact ? 'gap-3 pb-3 sm:grid-cols-2 lg:grid-cols-[1.2fr_1fr_1fr]' : 'gap-5 pb-5 md:grid-cols-[1.2fr_1fr_1fr]'}`}>
        <div className="min-w-0">
          <Link href="/descopera" className={`mb-3 inline-flex rounded-md ${footerFocus}`}><BrandLogo variant="dark" className="h-12 w-auto" /></Link>
          {!compact && <p className="max-w-xs text-sm leading-relaxed text-white/75">Programări online pentru clienți și un calendar comun pentru echipa ta.</p>}
          <a
            href="https://play.google.com/store/apps/details?id=ro.bookeasy.app"
            className={`flex w-fit max-w-full rounded-md ${footerFocus} ${compact ? '' : 'mt-3'}`}
          >
            <Image
              src="/google-play-badge-ro.png"
              alt="Descarcă BookEasy de pe Google Play"
              width={646}
              height={250}
              className={`h-auto max-w-full ${compact ? 'w-36' : 'w-40'}`}
              unoptimized
            />
          </a>
          <p className="mt-2 break-words text-xs leading-relaxed text-white/70">{company.legalName} · CUI {company.cui}<br />{company.tradeRegistryNumber}</p>
        </div>
        <div className="min-w-0">
          <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-[#58DEE0]">Legal</h2>
          <nav className={`mt-1 grid grid-cols-2 gap-x-3 text-sm text-white/85 ${compact ? 'lg:grid-cols-1' : 'md:grid-cols-1'}`} aria-label="Documente legale">
            <Link href="/stiai-ca" className={footerNavLink}>Ghiduri de programare</Link>
            <Link href="/contact" className={footerNavLink}>Contact și suport</Link>
            <Link href="/legal/termeni" className={footerNavLink}>Termeni și condiții</Link>
            <Link href="/legal/confidentialitate" className={footerNavLink}>Confidențialitate</Link>
            <Link href="/legal/cookies" className={footerNavLink}>Politica de cookie-uri</Link>
            <CookiePreferencesButton className={footerNavLink} />
            <Link href="/dpa" className={footerNavLink}>DPA - Art. 28 GDPR</Link>
            <Link href="/legal" className={footerNavLink}>Informații legale</Link>
          </nav>
        </div>
        <div className={compact ? 'sm:col-span-2 lg:col-span-1' : undefined}>
          <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-[#58DEE0]">Drepturi consumatori</h2>
          <p className="mt-2 text-xs leading-relaxed text-white/75">Consumatorii pot sesiza ANPC sau pot consulta procedura de soluționare alternativă a litigiilor (SAL).</p>
          <div className={`mt-2 flex flex-wrap gap-2 text-xs ${compact ? 'items-center' : ''}`}>
            <a href={consumerAuthorities.anpc} target="_blank" rel="nofollow noopener noreferrer" className={`inline-flex min-h-[var(--control-min-height,44px)] items-center rounded-[var(--radius-control,12px)] border border-white/30 px-3 text-white/90 hover:border-white/60 hover:text-white ${footerFocus}`}>ANPC</a>
            {compact && disputeLink}
          </div>
        </div>
      </div>
      {!compact && (
        <div className="mx-auto mt-4 flex max-w-[var(--container-max)] flex-wrap items-center justify-center gap-3">
          {disputeLink}
        </div>
      )}
      <div className={`mx-auto flex max-w-[var(--container-max)] flex-col items-center justify-between gap-2 text-center text-xs text-white/70 sm:flex-row sm:text-left ${compact ? 'mt-3' : 'mt-4'}`}>
        <p className="min-w-0 break-words">
          © {new Date().getFullYear()} BookEasy · {!compact && <>{company.legalName} · CUI {company.cui} · </>}
          <a
            href="https://www.nextlevel-agency.ro"
            target="_blank"
            rel="noopener noreferrer"
            className={`inline-flex min-h-[var(--control-min-height,44px)] items-center rounded-[var(--radius-control,12px)] transition-colors hover:text-white ${footerFocus}`}
          >
            Created by Nextlevel
          </a>
        </p>
        <nav aria-label="Informații juridice" className="flex min-w-0 flex-wrap items-center justify-center gap-x-4">
          <a href={`mailto:${company.legalEmail}`} className={footerNavLink}>{company.legalEmail}</a>
          {!compact && <Link href="/legal" className={footerNavLink}>Documente legale</Link>}
        </nav>
      </div>
    </footer>
  </>
}
