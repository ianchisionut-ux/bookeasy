import type { ReactNode } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import BrandLogo from '@/components/ui/brand-logo'

/** Keep the form first. The decorative panel is omitted on narrow screens. */
export default function AccountShell({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  return (
    <main className="ui-safe-inline flex min-h-dvh items-center justify-center bg-[var(--surface-muted)] py-5 sm:py-10">
      <div className="w-full max-w-[480px] lg:max-w-[1024px]">
        <div className="grid overflow-hidden rounded-[20px] border border-[var(--border-soft)] bg-white shadow-[var(--shadow-card)] lg:grid-cols-[minmax(0,1fr)_46%]">
          <div className="flex min-w-0 flex-col justify-center p-5 sm:p-9 lg:px-12 lg:py-10">
            <Link href="/" aria-label="BookEasy" className="mb-7 inline-flex min-h-11 items-center self-start">
              <BrandLogo className="h-10 w-auto" />
            </Link>
            {children}
          </div>
          <div aria-hidden="true" className="relative hidden min-h-[480px] overflow-hidden bg-white lg:block">
            <Image src="/brand/hero-art.webp" alt="" fill unoptimized className="object-contain object-right" />
          </div>
        </div>
        {footer && <div className="mt-4 flex min-w-0 flex-col items-center text-center text-sm text-[var(--foreground-muted)]">{footer}</div>}
      </div>
    </main>
  )
}
