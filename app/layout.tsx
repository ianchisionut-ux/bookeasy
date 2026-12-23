import { company } from '@/lib/company'
import './globals.css'
import CustomerSession from '@/components/customer-session'
import { Manrope } from 'next/font/google'
import type { Metadata, Viewport } from 'next'
import PwaManager from '@/components/pwa-manager'
import CookieConsent from '@/components/cookie-consent'
import ClientBottomNav from '@/components/client-bottom-nav'
import ClientArrivalMonitor from '@/components/client-arrival-monitor'
import SiteAnalytics from '@/components/site-analytics'
import GoogleAnalytics from '@/components/google-analytics'
import { Suspense } from 'react'
import SignalCampaign from '@/components/signal-campaign'
import { jsonLd, SITE_DESCRIPTION, SITE_URL } from '@/lib/seo'
import { ADSENSE_CLIENT } from '@/lib/adsense'

const manrope = Manrope({ subsets: ['latin', 'latin-ext'], variable: '--font-manrope' })

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: 'BookEasy - Programari online si rezervari',
  description: SITE_DESCRIPTION,
  manifest: '/bookeasy-v2.webmanifest',
  applicationName: 'BookEasy',
  appleWebApp: { capable: true, statusBarStyle: 'default', title: 'BookEasy' },
  formatDetection: { telephone: false },
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/favicon-16x16.png', sizes: '16x16', type: 'image/png' },
      { url: '/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
      { url: '/pwa-icon-192-white-v2.png', sizes: '192x192', type: 'image/png' },
      { url: '/pwa-icon-512-white-v2.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: '/apple-touch-icon.png',
  },
  // Connects the site to the AdSense account; ads themselves load only with consent.
  other: { 'google-adsense-account': ADSENSE_CLIENT },
}
export const viewport: Viewport = {
  themeColor: '#178f92',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
}



// Sitewide brand entity: the same name, contact and address everywhere (NAP),
// so search engines and AI answers can tie BookEasy mentions to one entity.
const siteSchema = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': `${SITE_URL}/#organization`,
      name: 'BookEasy',
      url: SITE_URL,
      logo: `${SITE_URL}/logo-mark-square.png`,
      legalName: company.legalName,
      email: company.legalEmail,
      telephone: company.supportPhone,
      address: { '@type': 'PostalAddress', streetAddress: 'Str. Fundătura nr. 1A', addressLocality: 'Mirșid', addressRegion: 'Sălaj', addressCountry: 'RO' },
      sameAs: ['https://www.instagram.com/bookeasyro/', 'https://play.google.com/store/apps/details?id=ro.bookeasy.app'],
    },
    {
      '@type': 'WebSite',
      '@id': `${SITE_URL}/#website`,
      name: 'BookEasy',
      url: SITE_URL,
      inLanguage: 'ro-RO',
      publisher: { '@id': `${SITE_URL}/#organization` },
    },
  ],
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ro" className={manrope.variable}>
      <body>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(siteSchema) }} />
        <CustomerSession>
        {children}
        <PwaManager />
        <CookieConsent />
        <ClientBottomNav />
        <ClientArrivalMonitor />
        <SiteAnalytics />
        <Suspense fallback={null}><SignalCampaign /></Suspense>
        <GoogleAnalytics />
        </CustomerSession>
      </body>
    </html>
  )
}
