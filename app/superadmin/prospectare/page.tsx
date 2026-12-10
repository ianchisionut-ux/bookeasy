import { auth } from '@/lib/auth'
import { redirect } from 'next/navigation'
import ProspectingClient from './prospecting-client'

export const metadata = { title: 'Prospectare firme', robots: { index: false, follow: false } }

export default async function ProspectingPage() {
  const session = await auth() as { isSuperAdmin?: boolean } | null
  if (session?.isSuperAdmin !== true) redirect('/dashboard')

  return (
    <div className="dashboard-page ui-stack">
      <header className="ui-page-header">
        <h1 className="ui-page-title">Prospectare firme</h1>
      </header>
      <ProspectingClient />
    </div>
  )
}
