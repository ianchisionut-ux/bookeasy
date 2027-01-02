import { redirect } from 'next/navigation'
import { discoverRedirect, signalTag } from '@/lib/signal-campaign'
import ForBusinessesPage, { metadata as homeMetadata } from './pentru-afaceri/page'

export const metadata = homeMetadata
export const dynamic = 'force-dynamic'

export default async function HomePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // Keep the intended booking destination for previously distributed customer campaigns.
  const query = await searchParams
  if (typeof query.utm_campaign === 'string' && signalTag(query.utm_campaign)) {
    redirect(discoverRedirect(query))
  }
  return <ForBusinessesPage />
}
