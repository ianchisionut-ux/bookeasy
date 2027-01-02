import type { Metadata } from 'next'
import { LegalPage } from '@/components/ui/legal-page'
import { termsBody, termsHeader } from '@/lib/signup-terms'

export const metadata: Metadata = { title: 'Termeni si conditii | BookEasy', description: 'Conditiile de utilizare a platformei SaaS BookEasy.' }

export default function TermsPage() {
  return <LegalPage {...termsHeader}>{termsBody}</LegalPage>
}
