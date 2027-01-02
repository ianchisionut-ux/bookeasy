import { auth } from '@/lib/auth'
import { redirect } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { SidebarUserBlock } from '@/components/sidebar-user-block'
import { ResponsiveShell } from '@/components/responsive-shell'
import { helpUnreadCount } from '@/lib/help-chat'
import type { Metadata } from 'next'

export const metadata: Metadata = { robots: { index: false, follow: false } }

const NAV_ITEMS = [
  { href: '/superadmin', label: 'Prezentare generală', shortLabel: 'Acasă', icon: 'home', group: 'Administrare' },
  { href: '/superadmin/afaceri', label: 'Afaceri', icon: 'afaceri', group: 'Administrare' },
  { href: '/superadmin/cereri', label: 'Cereri de la afaceri', shortLabel: 'Cereri', icon: 'cereri', group: 'Administrare' },
  { href: '/superadmin/inscrieri', label: 'Înscrieri și statistici', icon: 'statistici', group: 'Promovare' },
  { href: '/superadmin/invitatii', label: 'Invitații afaceri', icon: 'invite', group: 'Promovare' },
  { href: '/superadmin/coduri-promotionale', label: 'Coduri promoționale', icon: 'servicii', group: 'Promovare' },
  { href: '/superadmin/email', label: 'Email', icon: 'email', group: 'Platformă' },
  { href: '/superadmin/tichete', label: 'Suport tehnic', icon: 'tichete', group: 'Platformă' },
  { href: '/superadmin/ghid-utilizare', label: 'Ghid de utilizare', icon: 'ghid', group: 'Platformă' },
  { href: '/superadmin/setari', label: 'Setări platformă', icon: 'setari', group: 'Platformă' },
]

export default async function SuperAdminLayout({ children }: { children: React.ReactNode }) {
  const session = await auth()
  if (!session || !(session as any).isSuperAdmin) {
    redirect('/dashboard')
  }

  const userEmail = (session as any)?.user?.email ?? 'admin'
  const [newRequestsCount, newTicketsCount, newEmailsCount] = await Promise.all([
    prisma.accessRequest.count({ where: { status: 'NEW' } }),
    helpUnreadCount(),
    prisma.platformEmail.count({ where: { folder: 'inbox', isRead: false } }).catch(() => 0),
  ])

  const navItems = NAV_ITEMS.map((item) => ({
    ...item,
    badge:
      item.href === '/superadmin/cereri'
        ? newRequestsCount
        : item.href === '/superadmin/tichete'
          ? newTicketsCount
          : item.href === '/superadmin/email'
            ? newEmailsCount
          : undefined,
  }))

  return (
    <ResponsiveShell logoHref="/superadmin" logoLabel="bookeasy.ro" profileName="Super Admin" navItems={navItems} accountContent={<SidebarUserBlock label={userEmail} />} enableLiveBadges notificationScope="superadmin">
      {children}
    </ResponsiveShell>
  )
}
