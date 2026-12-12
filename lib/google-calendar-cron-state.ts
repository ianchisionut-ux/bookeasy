const stateKey = '_internal/google-calendar-cron/v1'
// Recover if a write to R2 failed or a booking was changed outside this Worker.
const recoveryInterval = 60 * 60_000
// Give transactions that have signalled but have yet to commit time to finish.
const writeGracePeriod = 2 * 60_000

type CalendarCronMarker = {
  httpEtag: string
  uploaded: Date
  customMetadata?: Record<string, string>
}

export type CalendarCronBucket = {
  head(key: string): Promise<CalendarCronMarker | null>
  put(key: string, value: string, options: { customMetadata: Record<string, string>; onlyIf?: Headers }): Promise<unknown>
}

export function affectsGoogleCalendarSync(model: string | undefined, operation: string, args: unknown) {
  const { data } = (args ?? {}) as { data?: { googleCalendarSyncedAt?: unknown; googleCalendarSyncError?: unknown; syncEnabled?: unknown; teamSize?: unknown } }

  if (model === 'Booking') {
    return ['create', 'createMany', 'createManyAndReturn', 'upsert'].includes(operation)
      || (data?.googleCalendarSyncedAt === null || typeof data?.googleCalendarSyncError === 'string')
  }
  if (model === 'GoogleCalendarConnection') {
    return ['create', 'createMany', 'upsert'].includes(operation) || data?.syncEnabled === true
  }
  return model === 'Business' && data?.teamSize !== undefined
}

export async function signalGoogleCalendarSync(bucket: CalendarCronBucket) {
  try {
    // A unique body prevents two writes from sharing the ETag used to clear the marker.
    await bucket.put(stateKey, crypto.randomUUID(), { customMetadata: { state: 'pending' } })
  } catch (error) {
    console.warn('[google-calendar-cron] Could not signal pending work', error)
  }
}

export async function readGoogleCalendarCronMarker(bucket: CalendarCronBucket | undefined) {
  try {
    return await bucket?.head(stateKey)
  } catch (error) {
    // Fall back to the database whenever R2 cannot tell us whether work exists.
    console.warn('[google-calendar-cron] Could not read pending work', error)
  }
}

export function canSkipGoogleCalendarCron(marker: CalendarCronMarker | null | undefined, now: number) {
  return marker?.customMetadata?.state === 'idle' && now - marker.uploaded.getTime() < recoveryInterval
}

export async function markGoogleCalendarCronIdle(bucket: CalendarCronBucket, marker: CalendarCronMarker | null, scanStartedAt: number) {
  if (marker?.customMetadata?.state === 'pending' && scanStartedAt - marker.uploaded.getTime() < writeGracePeriod) return

  try {
    await bucket.put(stateKey, crypto.randomUUID(), {
      customMetadata: { state: 'idle' },
      onlyIf: new Headers(marker ? { 'If-Match': marker.httpEtag } : { 'If-None-Match': '*' }),
    })
  } catch (error) {
    console.warn('[google-calendar-cron] Could not record idle state', error)
  }
}
