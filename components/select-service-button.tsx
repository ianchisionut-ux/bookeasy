'use client'

import type { ReactNode } from 'react'

// A service card on the business page: picks that offer in the booking panel
// (BookingFlow listens for the event) and brings the panel into view.
export default function SelectServiceButton({ serviceId, className, children }: { serviceId: string; className?: string; children: ReactNode }) {
  return (
    <button
      type="button"
      className={className}
      onClick={() => {
        window.dispatchEvent(new CustomEvent('bookeasy-select-service', { detail: serviceId }))
        document.getElementById('rezervare')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }}
    >
      {children}
    </button>
  )
}
