import { redirectPublicAlias } from '@/lib/business-public-slug'
import { prisma } from '@/lib/prisma'
import { notFound } from 'next/navigation'
import { PublicHeader } from '@/components/ui/public-header'
import { BackLink } from '@/components/ui/back-link'
import ReviewForm from './review-form'
import { auth } from '@/lib/auth'

export default async function RecenziePage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  const { slug } = await params
  await redirectPublicAlias(slug, '/recenzie', (await searchParams) ?? {})
  const business = await prisma.business.findUnique({ where: { slug }, select: { name: true, publicListed: true, accountActive: true } })
  if (!business?.publicListed || !business.accountActive) notFound()
  const session = await auth()
  const googleEmail = (session as any)?.role === 'CUSTOMER' ? session?.user?.email ?? null : null
  const googleAvailable = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)

  return (
    <main className="min-h-dvh bg-[var(--surface-muted)]">
      <PublicHeader />
      <div className="mx-auto max-w-lg break-words px-4 py-6 sm:px-6 sm:py-10">
        <div className="mb-4">
          <BackLink href={`/${slug}`} label={`Înapoi la ${business.name}`} />
        </div>
        <h1 className="mb-1 text-2xl font-bold tracking-tight sm:text-3xl">Lasă o recenzie</h1>
        <p className="ui-muted mb-6 text-sm">pentru {business.name}</p>

        <ReviewForm slug={slug} googleEmail={googleEmail} googleAvailable={googleAvailable} />
      </div>
    </main>
  )
}
