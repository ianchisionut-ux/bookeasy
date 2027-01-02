import Link from 'next/link'
import { BarChart3 } from 'lucide-react'
import PromotionManager from './promotion-manager'
export const metadata={title:'Coduri promoționale | BookEasy'}
export default function PromotionPage() {
  return <div className="dashboard-page">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h1 className="text-2xl font-semibold">Coduri promoționale</h1>
      <Link href="/superadmin/inscrieri" prefetch={false} className="btn-secondary min-h-11 text-sm">
        <BarChart3 size={16} aria-hidden />Înscrieri și statistici
      </Link>
    </div>
    <p className="mb-6 mt-2 text-sm text-gray-500">Poți restaura sau șterge definitiv campaniile din arhivă. Ofertele deja acceptate se păstrează.</p>
    <PromotionManager />
  </div>
}
