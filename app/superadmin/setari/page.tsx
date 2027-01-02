import { auth } from '@/lib/auth'
import { redirect } from 'next/navigation'
import { WorkspaceHeader } from '@/components/ui/workspace-header'
import SmsGatewayActivity from '@/components/sms-gateway-activity'
import SmsApiConnectionTest from '@/components/smsapi-connection-test'
import { getPlanPrices } from '@/lib/plan-pricing'
import { smsApiDailyLimit, usesSmsApi } from '@/lib/smsapi'
import PriceManager from '../planuri/price-manager'
import PhotoOptimizer from '../poze/photo-optimizer'
import styles from './setari.module.css'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Setări platformă | BookEasy' }

export default async function PlatformSettingsPage() {
  const session = await auth()
  if (!(session as { isSuperAdmin?: boolean } | null)?.isSuperAdmin) redirect('/dashboard')
  const prices = await getPlanPrices()
  const automaticReconfirmation = usesSmsApi() && process.env.SMSAPI_AUTO_RECONFIRMATION === 'true'

  return (
    <div className="dashboard-page">
      <WorkspaceHeader
        title="Setări platformă"
        description="Gestionezi prețurile, verifici serviciul SMS și optimizezi fotografiile afacerilor."
        actions={
          <nav aria-label="Setări platformă" className={styles.links}>
            <a href="#planuri">Planuri</a>
            <a href="#sms">SMS</a>
            <a href="#poze">Poze</a>
          </nav>
        }
      />

      <section id="planuri" className={styles.section} aria-labelledby="planuri-title">
        <header className="mb-4">
          <h2 id="planuri-title" className="text-lg font-semibold">Planuri și prețuri</h2>
          <p className={styles.description}>Prețuri totale în RON pentru înscrierile viitoare. Afacerile existente și condițiile campaniilor deja acceptate rămân neschimbate.</p>
        </header>
        <PriceManager initial={prices} />
      </section>

      <div className={styles.tools}>
        <section id="sms" className={styles.section} aria-labelledby="sms-title">
          <header>
            <h2 id="sms-title" className="text-lg font-semibold">SMS</h2>
            <p className={styles.description}>{`SMSAPI permite un singur SMS de programare per rezervare și cel mult ${smsApiDailyLimit()} încercări în 24 de ore pentru toate afacerile.`}</p>
          </header>
          <div className="min-w-0 space-y-4">
            <SmsApiConnectionTest />
            <SmsGatewayActivity />
            <p className="text-sm leading-6 text-[var(--foreground-muted)]">Reconfirmări automate {automaticReconfirmation ? 'permise pentru afacerile care le-au activat' : 'oprite'}. Verifică expeditorul, creditul și livrările în portalul SMSAPI.</p>
          </div>
        </section>

        <section id="poze" className={styles.section} aria-labelledby="poze-title">
          <header>
            <h2 id="poze-title" className="text-lg font-semibold">Poze</h2>
            <p className={styles.description}>Pozele noi se comprimă automat la încărcare. Aici verifici spațiul ocupat și poți comprima pozele încărcate anterior.</p>
          </header>
          <PhotoOptimizer />
        </section>
      </div>
    </div>
  )
}
