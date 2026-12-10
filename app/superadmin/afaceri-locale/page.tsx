import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import LocalBusinessSearch from './local-business-search'

export const metadata: Metadata = { title: 'Afaceri locale' }

export default async function LocalBusinessDiscoveryPage() {
  const session = await auth()
  if (!session || !('isSuperAdmin' in session) || session.isSuperAdmin !== true) {
    redirect('/dashboard')
  }

  return (
    <div className="dashboard-page space-y-5">
      <header className="max-w-3xl">
        <h1 className="text-2xl font-semibold">Găsește afaceri pentru BookEasy</h1>
        <p className="mt-2 text-sm text-gray-600">
          Caută afaceri locale care lucrează cu programări și verifică dacă BookEasy le-ar fi util.
        </p>
      </header>
      <LocalBusinessSearch />
    </div>
  )
}
