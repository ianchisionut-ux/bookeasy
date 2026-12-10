import Link from 'next/link'
import Image from 'next/image'

export function PublicHeader() {
  return (
    <header className="client-public-header flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b border-[var(--border-soft)] bg-[var(--surface,#fff)]">
      <Link href="/descopera" className="flex min-h-[var(--control-min-height,44px)] min-w-0 items-center gap-2 rounded-[var(--radius-control,12px)]">
        <Image src="/logo-mark-square.png" alt="" width={34} height={34} className="shrink-0" />
        <span className="truncate text-sm font-semibold text-[var(--foreground,var(--brand-ink))] sm:text-base">bookeasy.ro</span>
      </Link>
      <nav aria-label="Navigare publică" className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-1 text-xs sm:gap-3 sm:text-sm">
        <Link
          href="/descopera"
          className="inline-flex min-h-[var(--control-min-height,44px)] items-center rounded-[var(--radius-control,12px)] px-2 font-medium whitespace-nowrap text-[var(--foreground-muted,#5d6d70)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--accent-hover)]"
        >
          Descoperă
        </Link>
        <Link href="/cont" className="btn-secondary min-h-[var(--control-min-height,44px)] whitespace-nowrap px-3 text-xs sm:px-4 sm:text-sm">
          Intră în cont
        </Link>
      </nav>
    </header>
  )
}
