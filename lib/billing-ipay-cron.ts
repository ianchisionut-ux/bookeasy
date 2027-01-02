import type { CalendarCronBucket } from './google-calendar-cron-state'

// Keep payment wakeups separate from calendar sync. Never put customer,
// invoice or merchant data in the marker.
const key = '_internal/billing-ipay/v1'
type Marker = Awaited<ReturnType<CalendarCronBucket['head']>> | undefined

export async function signalIpayWork(bucket?: CalendarCronBucket) {
  try {
    await bucket?.put(key, crypto.randomUUID(), { customMetadata: { state: 'pending' } })
  } catch {
    console.warn('[billing-ipay] Pending marker unavailable, using recovery scan')
  }
}

export async function readIpayMarker(bucket?: CalendarCronBucket): Promise<Marker> {
  try {
    return await bucket?.head(key)
  } catch {
    console.warn('[billing-ipay] Marker read failed, checking database')
  }
}

export function skipIpayScan(marker: Marker, now: number) {
  // Recover lost writes and orders registered on an older deployment.
  return marker?.customMetadata?.state === 'idle' && now - marker.uploaded.getTime() < 60 * 60_000
}

export async function clearIpayWork(bucket: CalendarCronBucket | undefined, marker: Marker, startedAt: number) {
  if (!bucket || marker === undefined) return
  if (marker?.customMetadata?.state === 'pending' && startedAt - marker.uploaded.getTime() < 120_000) return
  try {
    // A concurrent checkout always wins over a scan that saw an empty queue.
    await bucket.put(key, crypto.randomUUID(), {
      customMetadata: { state: 'idle' },
      onlyIf: new Headers(marker ? { 'If-Match': marker.httpEtag } : { 'If-None-Match': '*' }),
    })
  } catch {
    console.warn('[billing-ipay] Could not mark queue idle')
  }
}
