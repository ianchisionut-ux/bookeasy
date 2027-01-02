'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Heart, LayoutGrid, MapPin, Search, UserRound } from 'lucide-react'
import styles from './responsive-shell.module.css'

const excluded = ['/dashboard', '/superadmin', '/onboarding', '/login', '/signup', '/incepe', '/invitatie-afacere', '/forgot-password', '/reset-password', '/inregistrare', '/api', '/demo', '/plata-confirmata', '/plata-anulata', '/cont-suspendat']

export default function ClientBottomNav() {
  const pathname = usePathname()
  if (pathname === '/fitness' || pathname.startsWith('/fitness/') || excluded.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) return null

  const home = pathname === '/descopera' ? '/descopera' : '/'
  const items = [
    { href: home, label: 'Acasă', icon: LayoutGrid, active: pathname === home },
    { href: home + '#cauta', label: 'Caută', icon: Search, active: false },
    { href: home + '#favorite', label: 'Favorite', icon: Heart, active: false },
    { href: '/harta', label: 'Hartă', icon: MapPin, active: pathname === '/harta' },
    { href: '/cont', label: 'Profil', icon: UserRound, active: pathname === '/cont' || pathname.startsWith('/cont/') },
  ]

  return (
    <>
      <div aria-hidden="true" className="screen-only client-bottom-nav-spacer md:hidden" />
      <nav className={`${styles.customerNav} client-bottom-nav screen-only fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-[var(--border-soft)] bg-[var(--surface,#fff)] pb-[env(safe-area-inset-bottom,0px)] pl-[env(safe-area-inset-left,0px)] pr-[env(safe-area-inset-right,0px)] md:hidden`} aria-label="Navigare aplicație client">
        {items.map(({ href, label, icon: Icon, active }) => (
          <Link
            key={label}
            href={href}
            onClick={() => window.dispatchEvent(new CustomEvent('bookeasy-client-nav', { detail: href }))}
            aria-current={active ? 'page' : undefined}
            className="mx-0.5 my-1 flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 px-1 text-center text-xs font-medium leading-tight transition-colors hover:bg-[var(--surface-muted)] focus-visible:-outline-offset-2"
          >
            <Icon size={21} aria-hidden="true" className="shrink-0" />
            <span className="max-w-full break-words">{label}</span>
          </Link>
        ))}
      </nav>
    </>
  )
}
