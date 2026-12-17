import type { Metadata } from 'next'
import DemoAccount from './demo-account'

export const metadata: Metadata = {
  title: 'Cont demo | BookEasy',
  description: 'Încearcă programările, calendarul și mesajele simulate într-un cont BookEasy separat.',
  robots: { index: false, follow: false },
}

export default function DemoAccountPage() {
  return <DemoAccount />
}
