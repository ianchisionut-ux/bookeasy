'use client'

import { LanguageSwitch } from '@/components/interface-language'
import { Fragment, useState, useEffect, useId, useRef } from 'react'
import Link from 'next/link'
import BrandLogo from '@/components/ui/brand-logo'
import styles from './responsive-shell.module.css'
import { usePathname } from 'next/navigation'
import { User, PanelLeftClose, PanelLeftOpen, Menu, X, ImageIcon } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import {
  Calendar,
  LayoutDashboard,
  MailPlus,
  MessagesSquare,
  ClipboardList,
  Users,
  Tag,
  Star,
  BarChart3,
  Settings,
  Stethoscope,
  ShieldCheck,
  Building2,
  Inbox,
  LifeBuoy,
  Mail,
  Dumbbell,
  BookOpen,
  CreditCard,
} from 'lucide-react'
import { SidebarClock } from './sidebar-clock'
import { CookiePreferencesButton } from './cookie-preferences-button'
import type { BusinessPlan } from '@/lib/business-plans'

const NAV_ICONS: Record<string, LucideIcon> = {
  home: LayoutDashboard,
  invite: MailPlus,
  calendar: Calendar,
  fitness: Dumbbell,
  cnas: ShieldCheck,
  mesaje: MessagesSquare,
  programari: ClipboardList,
  clienti: Users,
  servicii: Tag,
  recenzii: Star,
  statistici: BarChart3,
  setari: Settings,
  medici: Stethoscope,
  superadmin: ShieldCheck,
  overview: BarChart3,
  afaceri: Building2,
  cereri: Inbox,
  tichete: LifeBuoy,
  email: Mail,
  ghid: BookOpen,
  planuri: BarChart3,
  marketing: MessagesSquare,
  wallet: CreditCard,
  poze: ImageIcon,
}

export function ResponsiveShell({
  logoHref,
  logoLabel,
  profileName,
  publicLinks,
  navItems,
  currentPlan,
  accentColor,
  accountContent,
  children,
  enableLiveBadges = false,
  notificationScope = 'business',
}: {
  logoHref: string
  logoLabel: string
  profileName?: string // numele afacerii/profilului, afișat sus, deasupra ceasului
  publicLinks?: React.ReactNode
  navItems: { href: string; label: string; group?: string; shortLabel?: string; badge?: number; icon?: string; lockedTo?: BusinessPlan }[]
  currentPlan?: BusinessPlan
  accentColor?: string // culoarea aleasă de business în Setări — dacă lipsește, folosim culoarea implicită bookeasy
  accountContent: React.ReactNode // blocul de cont/ieșire — separat, ca să nu intre în carusel
  children: React.ReactNode
  enableLiveBadges?: boolean // interoghează periodic numărul de notificări, ca badge-urile să se actualizeze fără reîncărcare de pagină
  notificationScope?: 'business' | 'superadmin'
}) {
  const [nativeIos, setNativeIos] = useState(false)
  useEffect(() => {
    const cap = (window as Window & { Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string } }).Capacitor
    setNativeIos(Boolean(cap?.isNativePlatform?.() && cap?.getPlatform?.() === 'ios'))
  }, [])
  const [accountOpen, setAccountOpen] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const accountPanelId = useId()
  const morePanelId = useId()
  const drawer = useRef<HTMLDivElement>(null)
  const drawerOpener = useRef<HTMLButtonElement>(null)
  const pathname = usePathname()
  useEffect(() => {
    if (!accountOpen && !mobileMenuOpen) return
    const panel = drawer.current
    const opener = drawerOpener.current
    const desktop = window.matchMedia('(min-width: 1024px)')
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    function closeDrawers() {
      setAccountOpen(false)
      setMobileMenuOpen(false)
    }
    function onViewportChange(event: MediaQueryListEvent) {
      if (event.matches) closeDrawers()
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || (event.key !== 'Escape' && event.key !== 'Tab')) return
      // The support drawer is portaled above the account panel and handles its own keyboard events.
      const anotherDialog = Array.from(document.querySelectorAll('[aria-modal="true"]')).some(
        (dialog) => dialog !== panel && !panel?.contains(dialog) && dialog.getClientRects().length > 0,
      )
      if (anotherDialog) return

      if (event.key === 'Escape') {
        event.preventDefault()
        closeDrawers()
        return
      }
      if (!panel) return

      const focusable = Array.from(panel.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex]'))
        .filter((element) => element.tabIndex >= 0 && !element.matches(':disabled') && element.getClientRects().length > 0)
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (!first || !last) return
      if (!panel.contains(document.activeElement) || document.activeElement === (event.shiftKey ? first : last)) {
        event.preventDefault()
        const target = event.shiftKey ? last : first
        target.focus()
      }
    }
    panel?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true })
    window.addEventListener('keydown', onKeyDown)
    desktop.addEventListener('change', onViewportChange)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKeyDown)
      desktop.removeEventListener('change', onViewportChange)
      if (!desktop.matches && (document.activeElement === document.body || panel?.contains(document.activeElement))) {
        opener?.focus({ preventScroll: true })
      }
    }
  }, [accountOpen, mobileMenuOpen])
  const accent = accentColor || 'var(--brand-teal)'

  // pornim cu valorile venite din server (randare inițială corectă, fără flash), apoi
  // le suprascriem periodic — altfel notificările rămân "înghețate" până la un refresh manual
  const initialCounts = Object.fromEntries(navItems.map((i) => [i.href, i.badge])) as Record<string, number | undefined>
  const [liveBadges, setLiveBadges] = useState<Record<string, number | undefined>>(initialCounts)
  const [supportUnread,setSupportUnread] = useState(0)

  useEffect(() => {
    if (!enableLiveBadges) return
    let cancelled = false
    async function poll() {
      if (document.visibilityState !== 'visible') return
      try {
        const res = await fetch(notificationScope === 'business' ? '/api/business/notification-counts' : '/api/superadmin/help-chat/notifications')
        if (!res.ok) return
        const data = await res.json()
        if (cancelled) return
        setSupportUnread(data.supportUnread ?? 0)
        window.dispatchEvent(new CustomEvent('bookeasy-notification-counts',{detail:data}))
        setLiveBadges(previous => notificationScope === 'superadmin' ? {...previous,'/superadmin/tichete':data.supportUnread||undefined} : {
          '/dashboard/mesaje': data.needsOperatorCount > 0 ? data.needsOperatorCount : undefined,
          '/dashboard/programari': data.unseenConfirmationsCount > 0 ? data.unseenConfirmationsCount : undefined,
          '/dashboard/ghid-utilizare': data.guideUnread > 0 ? data.guideUnread : undefined,
        })
      } catch {
        // eșec silențios — reîncercăm la următorul interval
      }
    }
    poll()
    const timer = setInterval(poll, 30000)
    window.addEventListener('bookeasy-support-changed',poll)
    return () => {
      cancelled = true
      clearInterval(timer)
      window.removeEventListener('bookeasy-support-changed',poll)
    }
  }, [enableLiveBadges,notificationScope])

  const displayNavItems = enableLiveBadges
    ? navItems.map((item) => ({ ...item, badge: item.href in liveBadges ? liveBadges[item.href] : item.badge }))
    : navItems

  // când mai multe href-uri se potrivesc (ex: '/superadmin' e prefix pentru
  // '/superadmin/afaceri'), câștigă mereu cel mai specific (cel mai lung) — altfel
  // rămân "active" simultan un link general și unul specific, vizual confuz
  const activeHref = navItems
    .filter((item) => pathname === item.href || pathname?.startsWith(item.href + '/'))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href

  const dashboardMobileOrder = displayNavItems.some(item => item.href === '/dashboard/cazare')
    ? ['/dashboard/cazare', '/dashboard/servicii', '/dashboard/mesaje', '/dashboard/setari']
    : ['/dashboard/calendar', '/dashboard/programari', '/dashboard/clienti', '/dashboard/mesaje']
  const dashboardMobileItems = dashboardMobileOrder
    .map((href) => displayNavItems.find((item) => item.href === href))
    .filter((item): item is (typeof displayNavItems)[number] => Boolean(item))
  const primaryMobileItems = dashboardMobileItems.length > 0 ? dashboardMobileItems : displayNavItems.slice(0, 3)
  const otherMobileItems = displayNavItems.filter((item) => !primaryMobileItems.some((primary) => primary.href === item.href))

  return (
    <div className={`app-shell-theme ${styles.shell} ${nativeIos ? 'native-ios-shell' : ''} min-h-screen lg:grid motion-safe:transition-[grid-template-columns] ${sidebarCollapsed ? 'lg:grid-cols-[76px_minmax(0,1fr)]' : 'lg:grid-cols-[208px_minmax(0,1fr)]'}`}
      style={{ '--workspace-accent': accent } as React.CSSProperties}>
      {/* header mobil, doar sub lg */}
      <header className="app-shell-mobile-header sticky top-0 z-40 border-b border-[var(--border-soft)] bg-[var(--surface,#fff)] screen-only lg:hidden">
        <div className="flex min-h-[60px] items-center justify-between gap-3 px-[var(--layout-gutter,1rem)] py-2">
          <Link href={logoHref} prefetch={false} className="flex min-h-[var(--control-min-height,44px)] min-w-0 items-center gap-2 rounded-[var(--radius-control,12px)]">
            <BrandLogo variant="mark" alt="" className="h-8 w-auto shrink-0" />
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-xs font-semibold text-[var(--foreground-muted)]">{logoLabel}</span>
              {profileName && <span className="block truncate text-sm font-bold text-[var(--brand-ink)]" translate="no">{profileName}</span>}
            </span>
          </Link>
          {publicLinks && <div className="ml-auto shrink-0">{publicLinks}</div>}
          <button
            type="button"
            onClick={(event) => { drawerOpener.current = event.currentTarget; setAccountOpen(true) }}
            aria-label="Cont"
            aria-haspopup="dialog"
            aria-expanded={accountOpen}
            aria-controls={accountOpen ? accountPanelId : undefined}
            className={`${styles.accountButton} relative flex size-[var(--control-min-height,44px)] shrink-0 items-center justify-center rounded-full text-sm`}
          >
            <User size={18} aria-hidden="true" />
            {supportUnread>0&&notificationScope==='business'&&<span aria-label="Răspuns nou la suport" className="absolute right-0 top-0 h-2.5 w-2.5 rounded-full bg-red-600"/>}
          </button>
        </div>

      </header>

      <nav aria-label="Navigare principală" className={`mobile-bottom-nav lg:hidden screen-only ${dashboardMobileItems.length > 0 ? 'mobile-bottom-nav--five' : ''}`}>
        {primaryMobileItems.map((item) => {
          const Icon = item.icon ? NAV_ICONS[item.icon] : null
          return <Link key={item.href} href={item.href} prefetch={false} aria-current={item.href === activeHref ? 'page' : undefined} className={'mobile-bottom-nav-item' + (item.href === activeHref ? ' is-active' : '')}>
            <span className="relative">{Icon && <Icon size={21} aria-hidden="true" />}{!!item.badge && <span className="mobile-bottom-nav-badge">{item.badge > 99 ? '99+' : item.badge}</span>}</span>
            <span>{item.shortLabel ?? item.label}</span>
            {item.lockedTo && <span className="text-[9px] font-bold text-[var(--accent-hover)]">{item.lockedTo}</span>}
          </Link>
        })}
        <button type="button" onClick={(event) => { drawerOpener.current = event.currentTarget; setMobileMenuOpen(true) }} aria-label="Mai mult" aria-haspopup="dialog" aria-expanded={mobileMenuOpen} aria-controls={mobileMenuOpen ? morePanelId : undefined} className={'mobile-bottom-nav-item' + (otherMobileItems.some((item) => item.href === activeHref) ? ' is-active' : '')}>
          <Menu size={21} aria-hidden="true" /><span>Mai mult</span>
        </button>
      </nav>

      {mobileMenuOpen && <div className="lg:hidden fixed inset-0 z-50 screen-only">
        <button type="button" className="absolute inset-0 w-full bg-[var(--brand-ink)]/40" aria-label="Închide meniul" tabIndex={-1} onClick={() => setMobileMenuOpen(false)} />
        <div ref={drawer} id={morePanelId} role="dialog" aria-modal="true" aria-label="Mai mult" className="mobile-more-sheet absolute inset-x-0 bottom-0 overflow-y-auto overscroll-contain bg-[var(--surface,#fff)] px-[var(--layout-gutter,1rem)] pt-3">
          <div className="mb-3 flex items-center justify-between gap-2"><h2 className="text-lg font-semibold">Mai mult</h2><button type="button" onClick={() => setMobileMenuOpen(false)} aria-label="Închide meniul" className="grid size-[var(--control-min-height,44px)] shrink-0 place-items-center rounded-[var(--radius-control,12px)] hover:bg-[var(--surface-muted)]"><X size={20} aria-hidden="true" /></button></div>
          <div className="grid grid-cols-2 gap-2">
            {otherMobileItems.map((item, index) => {
              const Icon = item.icon ? NAV_ICONS[item.icon] : null
              return <Fragment key={item.href}>
                {item.group && item.group !== otherMobileItems[index - 1]?.group && <div className={styles.navGroup}>{item.group}</div>}
                <Link href={item.href} prefetch={false} onClick={() => setMobileMenuOpen(false)} aria-current={item.href === activeHref ? 'page' : undefined} className="flex min-h-[max(3rem,var(--control-min-height,44px))] min-w-0 flex-wrap items-center gap-2 rounded-[var(--radius-control,12px)] bg-[var(--surface-muted)] px-3 py-2 text-sm font-medium leading-snug aria-[current=page]:bg-[var(--accent-soft)] aria-[current=page]:text-[var(--accent-hover)]">
                {Icon && <Icon size={18} className="shrink-0" aria-hidden="true" />}<span className="min-w-0 flex-[1_1_3rem] break-words">{item.label}</span>{item.lockedTo && <span className="ml-auto rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--accent-hover)]">{item.lockedTo}</span>}{!!item.badge && <span className="ml-auto rounded-full bg-red-600 px-1.5 text-xs text-white">{item.badge}</span>}
                </Link>
              </Fragment>
            })}
            <CookiePreferencesButton onOpen={() => setMobileMenuOpen(false)} className="flex min-h-[max(3rem,var(--control-min-height,44px))] min-w-0 items-center rounded-[var(--radius-control,12px)] bg-[var(--surface-muted)] px-3 py-2 text-left text-sm font-medium leading-snug break-words" />
          </div>
        </div>
      </div>}

      {/* popover de cont, doar sub lg, doar cand e deschis */}
      {accountOpen && (
        <div className="fixed inset-0 z-50 flex justify-end screen-only lg:hidden">
          <div className="absolute inset-0 bg-[var(--brand-ink)]/40" onClick={() => setAccountOpen(false)} />
          <div ref={drawer} id={accountPanelId} role="dialog" aria-modal="true" aria-label="Cont" className="app-shell-account-sheet relative flex h-full w-64 max-w-[85vw] flex-col gap-1 overflow-y-auto overscroll-contain bg-[var(--surface,#fff)] px-[var(--layout-gutter,1rem)]">
            <div className="mb-4 flex items-center justify-between gap-2">
              <span className="font-semibold">Cont</span>
              <button type="button" onClick={() => setAccountOpen(false)} aria-label="Închide" className="grid size-[var(--control-min-height,44px)] shrink-0 place-items-center rounded-[var(--radius-control,12px)] hover:bg-[var(--surface-muted)]">
                <X size={20} aria-hidden="true" />
              </button>
            </div>
            <div>{accountContent}</div>
            <LanguageSwitch placement="account" />
          </div>
        </div>
      )}

      {/* sidebar fix, doar de la lg in sus */}
      <aside className={`app-shell-sidebar ${styles.sidebar} hidden lg:flex flex-col gap-1 p-3`} data-collapsed={sidebarCollapsed} data-admin={notificationScope === 'superadmin'}>
        <div className={`flex items-center justify-between gap-1 ${sidebarCollapsed ? 'flex-col' : 'pl-2'}`}>
          <Link href={logoHref} prefetch={false} aria-label={logoLabel} className="grid min-h-11 min-w-0 place-items-center rounded-lg">
            <BrandLogo variant={sidebarCollapsed ? 'mark' : undefined} className="h-9 w-auto" />
          </Link>
          <button type="button" onClick={() => setSidebarCollapsed(v => !v)} className="grid size-11 shrink-0 place-items-center rounded-lg text-[var(--foreground-muted)] hover:bg-[var(--surface-muted)]" aria-label={sidebarCollapsed ? 'Extinde meniul' : 'Restrânge meniul'} aria-expanded={!sidebarCollapsed}>{sidebarCollapsed ? <PanelLeftOpen size={18} aria-hidden="true" /> : <PanelLeftClose size={18} aria-hidden="true" />}</button>
        </div>
        <div className={`group/sidebar-controls ${styles.identity}`} data-collapsed={sidebarCollapsed}>
          {!sidebarCollapsed && <div className="min-w-0 flex-1">
            {profileName && <p className="truncate text-sm font-bold" title={profileName} translate="no">{profileName}</p>}
            <SidebarClock />
          </div>}
          {publicLinks}
        </div>
        <nav className="flex flex-col gap-1" aria-label="Navigare principală">
          {displayNavItems.map((item, index) => {
            const active = item.href === activeHref
            const Icon = item.icon ? NAV_ICONS[item.icon] : null
            return (
              <Fragment key={item.href}>
                {!sidebarCollapsed && item.group && item.group !== displayNavItems[index - 1]?.group && <div className={styles.navGroup}>{item.group}</div>}
                <Link
                href={item.href}
                prefetch={false}
                aria-current={active ? 'page' : undefined}
                aria-label={sidebarCollapsed ? item.label : undefined}
                title={sidebarCollapsed ? item.label : undefined}
                className={`${styles.sectionLink} flex min-h-11 min-w-0 items-center gap-2 px-2.5 py-2 text-sm leading-snug transition-colors`}
              >
                {Icon && <Icon size={17} className="shrink-0" aria-hidden="true" />}
                {!sidebarCollapsed && <span className="min-w-0 flex-1 break-words">{item.label}</span>}
                {item.lockedTo && !sidebarCollapsed && <span className="rounded-full bg-[var(--accent-soft)] px-1.5 py-0.5 text-[9px] font-bold text-[var(--accent-hover)]">{item.lockedTo}</span>}
                {!!item.badge && (
                  <span
                    className={`text-xs font-semibold bg-red-600 text-white rounded-full px-1.5 py-0.5 min-w-[18px] text-center ${sidebarCollapsed ? 'absolute -right-1 -top-1' : ''}`}
                  >
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
                </Link>
              </Fragment>
            )
          })}
        </nav>
        {!sidebarCollapsed && currentPlan && <Link href="/dashboard/planuri" className="mt-2 rounded-xl bg-[var(--accent-soft)] px-3 py-2.5 text-xs leading-5 text-[var(--brand-ink)] hover:brightness-95">
          <strong className="block">Planul tău · {currentPlan}</strong>
          <span>{currentPlan === 'PRO' ? 'Vezi ce include →' : 'Vezi opțiunile de upgrade →'}</span>
        </Link>}
        {!sidebarCollapsed && <div className="mt-auto">{accountContent}</div>}
        <div className={sidebarCollapsed ? 'mt-auto flex justify-center' : 'flex items-center justify-between gap-1'}>
          {!sidebarCollapsed && <CookiePreferencesButton className="min-h-11 min-w-0 rounded-lg pl-3 pr-1 text-left text-xs text-[var(--foreground-muted)] hover:underline" />}
          <LanguageSwitch placement="sidebar" />
        </div>
      </aside>

      <main className="app-shell-content min-w-0 pb-20 lg:pb-0">{children}</main>
    </div>
  )
}
