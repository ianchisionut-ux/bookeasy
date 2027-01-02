import { getPlanPrices } from '@/lib/plan-pricing'
import { listSignupPromotions } from '@/lib/promotion-campaigns'
import { ACCOMMODATION_CATEGORIES } from '@/lib/business-categories'
import CampaignWizard from './campaign-wizard'

export const dynamic = 'force-dynamic'
export const metadata = {
  title: 'Creează pagina de programări a afacerii tale | BookEasy',
  description: 'Alege domeniul, vezi cum arată pagina ta de rezervări și începe configurarea în BookEasy.',
  robots: { index: false, follow: true },
}

export default async function CampaignPage({ searchParams }: {
  searchParams: Promise<{ promo?: string | string[]; plan?: string | string[]; category?: string | string[] }>
}) {
  const [query, prices, publicPromotions] = await Promise.all([searchParams, getPlanPrices(), listSignupPromotions()])
  const promo = typeof query.promo === 'string' && /^[A-Za-z0-9_-]{3,64}$/.test(query.promo)
    ? query.promo.toUpperCase()
    : undefined
  const plan = query.plan === 'PRO' && prices.proMinor != null ? 'PRO' : 'STANDARD'

  const initialCategory = ACCOMMODATION_CATEGORIES.find(key => key === query.category)
  return <CampaignWizard key={(promo ?? plan) + (initialCategory ?? '')} initialCategory={initialCategory} prices={prices} initialPlan={plan} lockedPromoCode={promo} publicPromotions={publicPromotions} />
}
