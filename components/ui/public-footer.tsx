import Image from 'next/image'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { company, consumerAuthorities } from '@/lib/company'
import { CookiePreferencesButton } from '@/components/cookie-preferences-button'
import { IntegrationsMarquee } from '@/components/ui/integrations-marquee'
import BrandLogo from './brand-logo'

const focus = 'rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white'
const action = `inline-flex min-h-[var(--control-min-height,44px)] min-w-0 items-center text-left leading-snug [overflow-wrap:anywhere] hover:text-white hover:underline underline-offset-4 ${focus}`
const heading = 'text-xs font-bold uppercase tracking-[0.12em] text-[#58DEE0]'

function FooterLinks() {
  return <>
    <Link href="/contact" className={action}>Contact și suport</Link>
    <Link href="/stiai-ca" className={action}>Ghiduri de programare</Link>
    <Link href="/legal/termeni" className={action}>Termeni și condiții</Link>
    <Link href="/legal/confidentialitate" className={action}>Confidențialitate</Link>
    <Link href="/legal" className={action}>Informații legale</Link>
    <Link href="/dpa" className={action}>DPA - Art. 28 GDPR</Link>
    <Link href="/legal/cookies" className={action}>Politica de cookie-uri</Link>
  </>
}

export function PublicFooter({ cityNavigation }: { cityNavigation?: ReactNode } = {}) {
  return <>
    <IntegrationsMarquee />
    <footer className="ui-safe-inline border-t-2 border-[var(--brand-teal)] bg-[var(--brand-ink)] pb-[var(--safe-area-bottom)] text-xs text-white/85">
      <div className="mx-auto max-w-[var(--container-max)]">
        {cityNavigation && (
          <div className="[&>nav]:mb-0 [&>nav]:gap-x-3 max-sm:[&_h2]:sr-only">
            {cityNavigation}
          </div>
        )}
        <div className="grid items-start lg:grid-cols-[1fr_1.25fr_1fr] lg:gap-6 lg:py-6">
          <div className="min-w-0 py-2 lg:py-0">
            <div className="flex items-center justify-between gap-3 lg:justify-start">
              <Link href="/descopera" className={`inline-flex min-h-11 min-w-0 items-center ${focus}`}>
                <BrandLogo variant="dark" className="h-auto w-28 max-w-full lg:w-32" />
              </Link>
              <a href="https://play.google.com/store/apps/details?id=ro.bookeasy.app" className={`inline-flex min-h-11 min-w-0 items-center ${focus}`}>
                <Image src="/google-play-badge-ro.png" alt="Descarcă BookEasy de pe Google Play"
                  width={646} height={250} className="h-auto w-32 max-w-full lg:w-36" unoptimized />
              </a>
            </div>
            {!cityNavigation && <p className="mt-2 hidden max-w-xs text-sm leading-relaxed lg:block">Programări online pentru clienți și un calendar comun pentru echipa ta.</p>}
            <p className="mt-1 flex flex-wrap justify-between gap-x-2 leading-4 text-white/75 lg:mt-3 lg:flex-col lg:gap-1">
              <span>{company.legalName}</span>
              <span>CUI {company.cui} · {company.tradeRegistryNumber}</span>
            </p>
          </div>

          <nav aria-label="Documente legale" className="grid min-w-0 grid-cols-2 items-start gap-x-3 border-y border-white/15 lg:border-0 lg:text-sm">
            <details className="group col-start-1 col-end-3 row-start-1 lg:hidden">
              <summary className={`${action} w-[calc(50%_-_0.375rem)] cursor-pointer list-none gap-1 font-semibold text-[#58DEE0] [&::-webkit-details-marker]:hidden`}>
                Documente legale
                <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" className="size-4 shrink-0 group-open:rotate-180">
                  <path d="m3 6 5 5 5-5" />
                </svg>
              </summary>
              <div className="grid grid-cols-2 gap-x-3 border-t border-white/10">
                <FooterLinks />
                <a href="https://www.nextlevel-agency.ro" target="_blank" rel="noopener noreferrer" className={`${action} sm:hidden`}>Created by Nextlevel</a>
              </div>
            </details>
            <h2 className={`hidden lg:col-span-2 lg:block ${heading}`}>Legal</h2>
            <div className="hidden lg:contents"><FooterLinks /></div>
            <CookiePreferencesButton className={`${action} cursor-pointer max-lg:col-start-2 max-lg:row-start-1 max-lg:justify-self-end`} />
          </nav>

          <div className="min-w-0 py-2 lg:py-0">
            <h2 className={`sr-only lg:not-sr-only ${heading}`}>Drepturi consumatori</h2>
            <p className="my-3 hidden leading-relaxed text-white/75 lg:block">Consumatorii pot sesiza ANPC sau pot consulta procedura de soluționare alternativă a litigiilor (SAL).</p>
            <div className="flex items-center justify-center gap-3 lg:justify-start">
              <a href={consumerAuthorities.anpc} target="_blank" rel="nofollow noopener noreferrer"
                className={`${action} shrink-0 border border-white/30 px-3 font-semibold hover:border-white/60`}>ANPC</a>
              <a href={consumerAuthorities.sal} target="_blank" rel="nofollow noopener noreferrer"
                aria-label="Soluționarea Alternativă a Litigiilor prin ANPC"
                className={`flex min-h-11 min-w-0 items-center bg-white ${focus}`}>
                <Image src="/legal/anpc-sal-250x50.png" alt="Soluționarea Alternativă a Litigiilor"
                  width={250} height={50} className="h-auto w-[250px] max-w-full" unoptimized />
              </a>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-x-2 border-t border-white/15 text-white/75 lg:py-1">
          <p>© {new Date().getFullYear()} BookEasy</p>
          <a href={`mailto:${company.legalEmail}`} className={action}>{company.legalEmail}</a>
          <a href="https://www.nextlevel-agency.ro" target="_blank" rel="noopener noreferrer" className={`${action} max-sm:hidden`}>Created by Nextlevel</a>
        </div>
      </div>
    </footer>
  </>
}
