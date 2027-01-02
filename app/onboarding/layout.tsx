import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import BrandLogo from '@/components/ui/brand-logo'
import type { Metadata } from 'next'

export const metadata: Metadata = { robots: { index: false, follow: false } }

export default async function OnboardingLayout({ children }: { children: React.ReactNode }) {
  const session = await auth()
  if (!session) redirect('/login')

  const businessId = (session as any).businessId
  const business = businessId ? await prisma.business.findUnique({ where: { id: businessId } }) : null

  if (business?.onboardingDone) redirect('/dashboard')

  return (
    <main className="ui-safe-inline flex min-h-dvh flex-col items-center bg-[var(--surface-muted)] py-5 sm:py-10">
      <Link href="/" aria-label="BookEasy" className="mb-5 flex min-h-11 items-center sm:mb-8">
        <BrandLogo className="h-10 w-auto sm:h-12" />
      </Link>
      <div className="w-full max-w-xl [&_input]:accent-[var(--accent)] sm:[&>.card]:p-8">{children}</div>
    </main>
  )
}
