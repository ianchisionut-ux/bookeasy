'use client'

import { LanguageSwitch } from '@/components/interface-language'
import Link from 'next/link'
import { useEffect, useRef } from 'react'
import { ArrowRight, Menu, Search, X } from 'lucide-react'

const links = [
  ['#domenii', 'Domenii'],
  ['#functionalitati', 'Funcții'],
  ['#platforma', 'Demo'],
  ['#planuri', 'Planuri'],
  ['#intrebari', 'Întrebări'],
]

export default function BusinessNavigation() {
  const menu = useRef<HTMLDetailsElement>(null)
  function closeMenu() {
    if (menu.current) menu.current.open = false
  }

  useEffect(() => {
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !menu.current?.contains(event.target)) closeMenu()
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [])

  return (
    <>
      <nav className="hidden items-center gap-1 lg:flex" aria-label="Navigare pentru afaceri">
        {links.map(([href, label]) => <a key={href} className="business-nav-link" href={href}>{label}</a>)}
      </nav>
      <div className="flex items-center gap-2">
        <LanguageSwitch />
        <Link href="/descopera" className="business-visitor-link" aria-label="Descoperă afaceri și rezervă online">
          <Search size={16} aria-hidden="true" />
          <span>Rezervă online</span>
        </Link>
        <Link href="/login" className="business-nav-link hidden sm:inline-flex">Intră în cont</Link>
        <div className="hidden sm:flex">
          <a href="#creare-cont" className="business-action business-action-navy">
            Creează cont <ArrowRight size={16} aria-hidden="true" />
          </a>
        </div>
        <details
          ref={menu}
          className="group lg:hidden"
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              closeMenu()
              menu.current?.querySelector('summary')?.focus()
            }
          }}
          onBlur={(event) => {
            if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) closeMenu()
          }}
        >
          <summary className="flex size-11 cursor-pointer list-none items-center justify-center rounded-lg hover:bg-[var(--surface-muted)]" aria-label="Meniu pentru afaceri">
            <Menu className="group-open:hidden" aria-hidden="true" />
            <X className="hidden group-open:block" aria-hidden="true" />
          </summary>
          <nav className="business-mobile-links" aria-label="Navigare pentru afaceri pe mobil">
            {links.map(([href, label]) => <a key={href} onClick={closeMenu} className="business-nav-link" href={href}>{label}</a>)}
            <a href="#creare-cont" onClick={closeMenu} className="business-nav-link sm:hidden">Creează cont</a>
            <Link href="/login" className="business-nav-link sm:hidden" onClick={closeMenu}>Intră în cont</Link>
          </nav>
        </details>
      </div>
    </>
  )
}
