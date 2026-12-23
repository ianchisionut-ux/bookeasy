import { redirect } from 'next/navigation'
import { discoverRedirect } from '@/lib/signal-campaign'

export default async function HomePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  redirect(discoverRedirect(await searchParams))
}
