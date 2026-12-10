'use client'

import { useEffect, useState } from 'react'
import { LifeBuoy } from 'lucide-react'
import { SupportChatPanel } from './support-chat-button'

export function SupportUnreadBanner({ initialUnread }: { initialUnread: number }) {
  const [unread, setUnread] = useState(initialUnread)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const updateCount = (event: Event) => {
      const count = (event as CustomEvent<{ supportUnread?: number }>).detail?.supportUnread
      if (typeof count === 'number') setUnread(count)
    }
    window.addEventListener('bookeasy-notification-counts', updateCount)
    return () => window.removeEventListener('bookeasy-notification-counts', updateCount)
  }, [])

  return (
    <>
      {unread > 0 && (
        <section role="status" aria-labelledby="support-unread-title" className="mx-4 mt-4 flex flex-col gap-4 rounded-2xl bg-[#114d50] px-4 py-4 text-white shadow-lg sm:flex-row sm:items-center sm:justify-between lg:mx-8">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15" aria-hidden="true"><LifeBuoy size={21} /></span>
            <div>
              <h2 id="support-unread-title" className="font-semibold">
                {unread === 1 ? 'Ai un mesaj nou de la echipa BookEasy' : `Ai mesaje noi în ${unread} conversații cu echipa BookEasy`}
              </h2>
              <p className="mt-1 text-sm text-white/85">Deschide Suport tehnic pentru a citi și răspunde.</p>
            </div>
          </div>
          <button type="button" onClick={() => setOpen(true)} className="min-h-11 w-full shrink-0 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-[#114d50] shadow-sm transition hover:bg-teal-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:w-auto">
            Citește mesajul
          </button>
        </section>
      )}
      <SupportChatPanel open={open} onClose={() => setOpen(false)} />
    </>
  )
}
