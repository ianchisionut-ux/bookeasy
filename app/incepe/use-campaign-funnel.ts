'use client'

import { useEffect, useRef } from 'react'
import { sendSignupFunnel } from '@/lib/signup-analytics-client'

// Count the landing and the first completed selection once per mounted wizard.
// Back navigation does not inflate the funnel. Only campaign labels leave the page.
export function useCampaignFunnel(step: number, promoCode: string) {
  const viewed = useRef(false)
  const started = useRef(false)
  useEffect(() => {
    if (!viewed.current) {
      viewed.current = true
      sendSignupFunnel('view', promoCode)
    }
  }, [promoCode])

  useEffect(() => {
    if (step <= 1 || started.current) return
    started.current = true
    sendSignupFunnel('start', promoCode)
  }, [step, promoCode])
}
