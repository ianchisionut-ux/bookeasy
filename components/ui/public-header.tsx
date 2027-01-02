import { LanguageSwitch } from '@/components/interface-language'
import Link from 'next/link'
import { UserRound } from 'lucide-react'
import BrandLogo from './brand-logo'

export function PublicHeader() {
  return (
    <header className="client-public-header border-b border-[var(--border-soft)] bg-white">
      <div className="mx-auto flex max-w-[var(--container-max)] items-center justify-between gap-2">
        <Link href="/descopera" className="flex min-h-11 shrink-0 items-center rounded-lg" aria-label="BookEasy — pagina principală">
          <BrandLogo className="h-9 w-auto sm:h-12" priority />
        </Link>
        <nav aria-label="Navigare publică" className="flex min-w-0 items-center justify-end gap-1 text-[13px] font-semibold sm:gap-4 sm:text-sm">
          <Link href="/descopera" className="inline-flex min-h-11 items-center rounded-lg px-2 text-[var(--foreground-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--accent)]">
            Descoperă
          </Link>
          <LanguageSwitch />
          <Link href="/cont" aria-label="Intră în cont" className="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-[var(--border-soft)] bg-white px-2 hover:border-[var(--accent)] hover:text-[var(--accent)] sm:px-4">
            <UserRound size={17} aria-hidden="true" />
            <span className="hidden min-[380px]:inline">Intră în cont</span>
          </Link>
        </nav>
      </div>
    </header>
  )
}
