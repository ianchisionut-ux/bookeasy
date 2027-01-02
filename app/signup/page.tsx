import SignupForm from './signup-form'
import {getPlanPrices} from '@/lib/plan-pricing'
import { listSignupPromotions } from '@/lib/promotion-campaigns'

export const dynamic = 'force-dynamic'
export default async function SignupPage({ searchParams }: { searchParams: Promise<{ promo?: string | string[]; plan?: string | string[] }> }) {
  const query = await searchParams
  const promo = typeof query.promo === 'string' && /^[A-Za-z0-9_-]{3,64}$/.test(query.promo)
    ? query.promo.toUpperCase()
    : undefined
  const [prices, publicPromotions] = await Promise.all([getPlanPrices(), listSignupPromotions()])
  const plan = query.plan === 'PRO' && prices.proMinor != null ? 'PRO' : 'STANDARD'
  return <SignupForm prices={prices} initialPlan={plan} key={promo ?? plan} launchOpen lockedPromoCode={promo} publicPromotions={publicPromotions} />
}
