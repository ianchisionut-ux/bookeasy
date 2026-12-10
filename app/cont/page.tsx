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
  const role = (session as any)?.role
  if (role === 'SUPER_ADMIN') redirect('/superadmin/afaceri')
  if (role === 'OWNER' || role === 'STAFF') redirect('/dashboard')
  if (customer && query.next === '/fitness') redirect('/fitness')
  const profile = await getClientProfile(session)
  const identity = clientIdentity(session)
  const hasFitness = identity ? await prisma.fitnessMember.findFirst({ where: { active: true, clientProfile: { ownerKey: identity.ownerKey }, business: { category: 'FITNESS', accountActive: true } }, select: { id: true } }) : null
  return (
    <div className="themed-static-bg min-h-screen">
      <PublicHeader />
      <main className="ui-safe-inline ui-stack mx-auto max-w-md py-8 sm:py-12">
        <h1 className="ui-page-title mb-2 text-center">{customer ? 'Contul meu' : 'Intră în cont'}</h1>
        {!session && query.registered === '1' && <p role="status" className="ui-feedback" data-tone="success">Contul de afacere a fost creat. Intră în cont cu emailul și parola alese.</p>}
        {!session && ['customer', 'business'].includes(query.deleted ?? '') && <p role="status" className="ui-feedback" data-tone="info">{query.deleted === 'business' ? 'Contul afacerii a fost șters. Accesul echipei și pagina publică au fost eliminate.' : 'Contul personal BookEasy a fost șters. Ai fost deconectat.'}</p>}
        {hasFitness && <Link href="/fitness" className="card card-interactive ui-touch-target flex items-center gap-3 p-5 text-[var(--accent-hover)]"><Dumbbell size={24} className="shrink-0" aria-hidden /><span className="min-w-0 flex-1"><strong className="block text-sm">Programul meu Fitness</strong><span className="ui-caption ui-muted">Antrenamente, nutriție și sarcini zilnice</span></span><ArrowRight size={18} className="shrink-0" aria-hidden /></Link>}
        <CustomerAccount
          email={customer ? session?.user?.email ?? null : null}
          name={profile ? [profile.firstName, profile.lastName].filter(Boolean).join(' ') || null : null}
          googleAccount={customer && Boolean((session as any)?.googleSub)}
          businessSession={Boolean(session && !customer)}
          googleAvailable={Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)}
          oauthError={Boolean(query.error)}
          profile={profile}
          returnTo={query.next === '/fitness' ? '/fitness' : '/cont'}
        />
        <ClientPageLinks className="mt-2" />
      </main>
    </div>
  )
}
