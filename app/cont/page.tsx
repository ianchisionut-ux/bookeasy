import { auth } from '@/lib/auth'
import { PublicHeader } from '@/components/ui/public-header'
import CustomerAccount from './customer-account'
import { getClientProfile } from '@/lib/client-profile'
import ClientPageLinks from '@/components/client-page-links'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { clientIdentity } from '@/lib/client-profile'
import { Dumbbell, ArrowRight } from 'lucide-react'

export const dynamic = 'force-dynamic'

export default async function CustomerAccountPage({ searchParams }: { searchParams: Promise<{ error?: string; next?: string; deleted?: string; registered?: string }> }) {
  const [session, query] = await Promise.all([auth(), searchParams])
  const customer = (session as any)?.role === 'CUSTOMER'
  const customerEmail = customer ? session?.user?.email ?? null : null
  const businessSession = Boolean(session && !customer)
  const showAccount = Boolean(customerEmail || businessSession)
  const role = (session as any)?.role
  if (role === 'SUPER_ADMIN') redirect('/superadmin/afaceri')
  if (role === 'OWNER' || role === 'STAFF') redirect('/dashboard')
  if (customer && query.next === '/fitness') redirect('/fitness')
  const profile = await getClientProfile(session)
  const identity = clientIdentity(session)
  const hasFitness = identity ? await prisma.fitnessMember.findFirst({ where: { active: true, clientProfile: { ownerKey: identity.ownerKey }, business: { category: 'FITNESS', accountActive: true } }, select: { id: true } }) : null
  return (
    <div className="min-h-screen bg-[var(--surface-muted)]">
      <PublicHeader />
      <main className={`ui-safe-inline ui-stack mx-auto py-5 sm:py-8 lg:py-12 ${showAccount ? 'max-w-xl' : 'max-w-lg lg:max-w-[67rem]'}`}>
        {showAccount && <h1 className="ui-page-title tracking-tight">Contul meu</h1>}
        {!session && query.registered === '1' && <p role="status" className="ui-feedback" data-tone="success">Contul de afacere a fost creat. Intră în cont cu emailul și parola alese.</p>}
        {!session && ['customer', 'business'].includes(query.deleted ?? '') && <p role="status" className="ui-feedback" data-tone="info">{query.deleted === 'business' ? 'Contul afacerii a fost șters. Accesul echipei și pagina publică au fost eliminate.' : 'Contul personal BookEasy a fost șters. Ai fost deconectat.'}</p>}
        {hasFitness && <Link href="/fitness" className="card card-interactive ui-touch-target flex items-center gap-3 p-5 text-[var(--accent-hover)]"><Dumbbell size={24} className="shrink-0" aria-hidden /><span className="min-w-0 flex-1"><strong className="block text-sm">Programul meu Fitness</strong><span className="ui-caption ui-muted">Antrenamente, nutriție și sarcini zilnice</span></span><ArrowRight size={18} className="shrink-0" aria-hidden /></Link>}
        <div className={showAccount ? undefined : 'card grid min-w-0 overflow-hidden lg:grid-cols-2'}>
          <CustomerAccount
            email={customerEmail}
            name={profile ? [profile.firstName, profile.lastName].filter(Boolean).join(' ') || null : null}
            googleAccount={customer && Boolean((session as any)?.googleSub)}
            businessSession={businessSession}
            googleAvailable={Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)}
            oauthError={Boolean(query.error)}
            profile={profile}
            returnTo={query.next === '/fitness' ? '/fitness' : '/cont'}
          />
          {!showAccount && <div aria-hidden="true" className="hidden bg-[url('/brand/hero-art.webp')] bg-cover bg-center lg:block" />}
        </div>
        <ClientPageLinks className="mt-2" />
      </main>
    </div>
  )
}
