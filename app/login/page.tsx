import { redirect } from 'next/navigation'

export default async function LoginPage({ searchParams }: {
  searchParams: Promise<{ next?: string; deleted?: string; registered?: string; error?: string }>
}) {
  const query = await searchParams
  const params = new URLSearchParams()
  if (query.next === '/fitness') params.set('next', '/fitness')
  if (query.deleted === 'customer' || query.deleted === 'business') params.set('deleted', query.deleted)
  if (query.registered === '1') params.set('registered', '1')
  if (query.error) params.set('error', '1')
  const search = params.toString()
  redirect(search ? `/cont?${search}` : '/cont')
}
