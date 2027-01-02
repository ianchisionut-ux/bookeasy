import Link from 'next/link'
import BrandLogo from '@/components/ui/brand-logo'

export default function OfflinePage() {
  return (
    <main className="min-h-dvh flex items-center justify-center p-6 bg-[var(--surface-muted)]">
      <div className="card max-w-md w-full p-7 text-center">
        <BrandLogo className="mx-auto mb-4 h-12 w-auto" />
        <h1 className="text-xl font-bold tracking-tight mb-2">Nu există conexiune la internet</h1>
        <p className="ui-muted text-sm leading-relaxed mb-5">BookEasy nu păstrează offline programări sau date despre clienți, pentru siguranța informațiilor. Reconectează-te și încearcă din nou.</p>
        <Link href="/dashboard" className="btn-primary inline-flex">Încearcă din nou</Link>
      </div>
    </main>
  )
}
