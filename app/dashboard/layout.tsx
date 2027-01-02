import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { redirect } from 'next/navigation'
import { dpaStatus } from '@/lib/dpa-status'
import { SidebarUserBlock } from '@/components/sidebar-user-block'
import { SupportUnreadBanner } from '@/components/support-unread-banner'
import { ResponsiveShell } from '@/components/responsive-shell'
import { BusinessPublicLinksButton } from '@/components/business-public-links-button'
import { canPreviewBusiness } from '@/lib/business-preview'
import { ExitBusinessAccessButton } from '@/components/exit-business-access-button'
import { bookingTerminology, isAccommodationCategory, isPatientCategory, practitionerLabel } from '@/lib/business-categories'
import { canManageRooms, type RoomSession } from '@/lib/room-catalog'
import { refreshLaunchIfDue } from '@/lib/launch-campaign'
import Link from 'next/link'
import { unreadGuideCount } from '@/lib/usage-guide'
import { helpUnreadCount } from '@/lib/help-chat'
import { effectiveBusinessPlan, hasBusinessPlan, type BusinessPlan } from '@/lib/business-plans'
import { isWalletEligibleCategory } from '@/lib/wallet-eligibility'
import { walletAvailable } from '@/lib/google-wallet'
import type { Metadata } from 'next'

export const metadata: Metadata = { robots: { index: false, follow: false } }

// layout-ul se randează mereu din nou, la fiecare cerere — fără nicio cache, ca
// setări cum e culoarea businessului să apară imediat, nu doar la un moment ulterior
export const dynamic = 'force-dynamic'
export const revalidate = 0

const NAV_ITEMS = [
  { href: '/dashboard/calendar', label: 'Calendar', icon: 'calendar' },
  { href: '/dashboard/mesaje', label: 'Mesaje', icon: 'mesaje' },
  { href: '/dashboard/programari', label: 'Programări', icon: 'programari' },
  { href: '/dashboard/clienti', label: 'Clienți', icon: 'clienti' },
  { href: '/dashboard/recenzii', label: 'Recenzii', icon: 'recenzii' },
  { href: '/dashboard/statistici', label: 'Statistici', icon: 'statistici' },
  { href: '/dashboard/setari', label: 'Setări', icon: 'setari' },
  { href: '/dashboard/ghid-utilizare', label: 'Ghid de utilizare', icon: 'ghid' },
  { href: '/dashboard/planuri', label: 'Planuri și upgrade', icon: 'planuri' },
]

const REQUIRED_PLAN: Record<string, BusinessPlan> = {
  '/dashboard/mesaje': 'STANDARD',
  '/dashboard/recenzii': 'STANDARD',
  '/dashboard/statistici': 'STANDARD',
  '/dashboard/medici': 'STANDARD',
  '/dashboard/fitness': 'STANDARD',
}

const CLINIC_NAV_LABEL_OVERRIDES: Record<string, string> = {
  '/dashboard/clienti': 'Pacienți',
}

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await auth()
  if (!session) redirect('/login')

  const isSuperAdmin = (session as any)?.isSuperAdmin
  const businessId = (session as any)?.businessId
  const userEmail = (session as any)?.user?.email ?? ''
  const isImpersonatingBusiness = Boolean((session as any)?.isImpersonatingBusiness)

  if (isSuperAdmin && !businessId) {
    redirect('/superadmin')
  }

  let brandColor: string | null = null
  let businessName: string | null = null
  let publicLinks: React.ReactNode = null
  let category: string | null = null
  let teamSize = 1
  let needsOperatorCount = 0
  let unseenConfirmationsCount = 0
  let billingAlert: { status: string; dueAt: Date | null; amount: number | null; hasInvoice: boolean } | null = null
  let currentPlan: BusinessPlan = 'FREE'
  if (businessId) {
    await refreshLaunchIfDue(businessId)
    const business = await prisma.business.findUnique({
      where: { id: businessId },
      select: {
        id: true, name: true, slug: true, publicListed: true, accountActive: true, onboardingDone: true, onboardingStep: true,
        brandColor: true, category: true, teamSize: true, billingStatus: true, planName: true,
        launchEnrollment: { select: { cancelledAt: true } },
        billingDueAt: true, billingAmount: true, billingInvoiceUrl: true,
        _count: {
          select: {
            conversations: { where: { needsOperator: true } },
            bookings: { where: { confirmationSeenByAdmin: false } },
          },
        },
      },
    })
    if (business && !business.accountActive && !isSuperAdmin) {
      redirect('/cont-suspendat')
    }
    if (business && !business.onboardingDone && !isSuperAdmin) {
      redirect(`/onboarding/step-${business.onboardingStep}`)
    }
    brandColor = business?.brandColor ?? null
    businessName = business?.name ?? null
    if (business && canPreviewBusiness(business.id, session)) {
      publicLinks = <BusinessPublicLinksButton
        key={business.slug}
        slug={business.slug}
        category={business.category}
        publicListed={business.publicListed}
        accountActive={business.accountActive}
        onboardingDone={business.onboardingDone}
        onboardingStep={business.onboardingStep}
      />
    }
    category = business?.category ?? null
    teamSize = business?.teamSize ?? 1
    if (business) currentPlan = effectiveBusinessPlan(business, isSuperAdmin)
    needsOperatorCount = business?._count.conversations ?? 0
    unseenConfirmationsCount = business?._count.bookings ?? 0
    if (business && ['NEPLATIT', 'RESTANT'].includes(business.billingStatus) && business.billingDueAt && business.billingDueAt <= new Date()) {
      billingAlert = { status: business.billingStatus, dueAt: business.billingDueAt, amount: business.billingAmount === null ? null : Number(business.billingAmount), hasInvoice: Boolean(business.billingInvoiceUrl) }
    }
  }

  const [guideUnread,supportUnread,agreement] = businessId ? await Promise.all([unreadGuideCount(businessId),helpUnreadCount(businessId),dpaStatus(businessId)]) : [0,0,undefined] as const
  const host = isAccommodationCategory(category) && canManageRooms(session as RoomSession)
  const navItems = [
    ...(host ? [
      { href: '/dashboard/cazare', label: 'Recepție și cazare', icon: 'calendar' },
      { href: '/dashboard/servicii', label: 'Camere', icon: 'servicii' },
      NAV_ITEMS[1],
    ] : NAV_ITEMS.slice(0, 3)),
    ...(category === 'FITNESS' ? [{ href: '/dashboard/fitness', label: 'Fitness & coaching', icon: 'fitness' }] : []),
    ...(category === 'CLINICA' ? [{ href: '/dashboard/cnas', label: 'CNAS', icon: 'cnas' }] : []),
    ...(!host && category !== 'FITNESS' && teamSize > 1 ? [{ href: '/dashboard/medici', label: practitionerLabel(category).plural, icon: 'medici' }] : []),
    ...NAV_ITEMS.slice(3).filter(item => !host || !['/dashboard/clienti', '/dashboard/statistici'].includes(item.href)),
  ].map((item) => ({
      ...item,
      badge:
        item.href === '/dashboard/ghid-utilizare' ? guideUnread || undefined : item.href === '/dashboard/mesaje' && needsOperatorCount > 0
          ? needsOperatorCount
          : item.href === '/dashboard/programari' && unseenConfirmationsCount > 0
            ? unseenConfirmationsCount
            : undefined,
    }))
    .map((item) => ({
      ...item,
      lockedTo: REQUIRED_PLAN[item.href] && !hasBusinessPlan(currentPlan, REQUIRED_PLAN[item.href]) ? REQUIRED_PLAN[item.href] : undefined,
      label:
        isPatientCategory(category)
          ? CLINIC_NAV_LABEL_OVERRIDES[item.href] ?? item.label
          : item.href === '/dashboard/programari'
            ? bookingTerminology(category).heading
            : item.label,
    }))
    .concat([
      ...(currentPlan === 'PRO' && isWalletEligibleCategory(category) && walletAvailable()
        ? [{ href: '/dashboard/check-in', label: 'Check-in Google Wallet', icon: 'wallet', badge: undefined, lockedTo: undefined }]
        : []),
    ])
    .concat(isSuperAdmin ? [{ href: '/superadmin', label: 'Super Admin', badge: undefined, icon: 'superadmin', lockedTo: undefined }] : [])

  return (
    <ResponsiveShell
      logoHref="/dashboard"
      logoLabel="bookeasy.ro"
      profileName={businessName ?? undefined}
      publicLinks={publicLinks}
      navItems={navItems}
      currentPlan={currentPlan}
      accentColor={brandColor ?? undefined}
      accountContent={<SidebarUserBlock label={userEmail || 'Cont'} showSupport supportUnread={supportUnread} />}
      enableLiveBadges
    >
      {isImpersonatingBusiness && (
        <div className="mx-4 mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-950 lg:mx-8">
          <span><strong>Acces Super Admin:</strong> lucrezi în contul {businessName} cu drepturi complete.</span>
          <ExitBusinessAccessButton />
        </div>
      )}
      {businessId && !isImpersonatingBusiness && <SupportUnreadBanner initialUnread={supportUnread} />}
      {billingAlert && <div className="mx-4 mt-4 lg:mx-8 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 flex items-center justify-between gap-3 flex-wrap"><span><strong>Abonament scadent.</strong> {billingAlert.amount !== null ? `${billingAlert.amount.toLocaleString('ro-RO')} RON · ` : ''}Plătește în maximum 15 zile de la scadență pentru a evita suspendarea.</span><Link href="/dashboard/setari" className="font-medium underline">Vezi factura</Link></div>}
      {agreement && (!agreement.allowed || agreement.outdated) && <div role="status" className="mx-3 my-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950 sm:mx-6">
        <span>{agreement.outdated ? 'Furnizorul de găzduire s-a schimbat de la Vercel la Cloudflare. Consultă acordul actualizat în Setări. Poți transmite obiecții la contact@bookeasy.ro.' :
          agreement.pending ? 'Programările noi sunt oprite până la contrasemnarea acordului GDPR de către BookEasy.' :
          'Programările noi sunt oprite până la validarea acordului GDPR. Cele existente rămân accesibile.'}</span>
        {((session as any).role === 'OWNER' || isSuperAdmin) && <Link className="font-semibold underline" href="/dashboard/setari#contracte">Verifică acordul</Link>}
      </div>}
      {children}
    </ResponsiveShell>
  )
}
