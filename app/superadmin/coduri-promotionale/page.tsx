import { WorkspaceHeader } from '@/components/ui/workspace-header'
import Link from 'next/link'
import { BarChart3 } from 'lucide-react'
import PromotionManager from './promotion-manager'
export const metadata={title:'Coduri promoționale | BookEasy'}
export default function PromotionPage() {
  return <div className="dashboard-page">
    <WorkspaceHeader title="Coduri promoționale"
      description="Poți restaura sau șterge definitiv campaniile din arhivă. Ofertele deja acceptate se păstrează."
      actions={<Link href="/superadmin/inscrieri" prefetch={false} className="btn-secondary min-h-11 text-sm">
        <BarChart3 size={16} aria-hidden />Înscrieri și statistici
      </Link>}
    />
    <PromotionManager />
  </div>
}
