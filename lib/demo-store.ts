import { createHash } from 'node:crypto'
import { getCloudflareContext } from '@opennextjs/cloudflare'
import { applyDemoAction, emptyDemo, type DemoState } from './demo-account'

type DemoBucket = {
  get(key: string): Promise<{ httpEtag: string; json(): Promise<DemoState> } | null>
  put(key: string, value: string, options: { onlyIf: Headers }): Promise<unknown | null>
}

// Keep simulations outside the booking tables, SMS queues and public file paths.
function demoStorage(sessionId: string) {
  const bucket = (getCloudflareContext().env as { BOOKEASY_FILES?: DemoBucket }).BOOKEASY_FILES
  if (!bucket) throw new Error('Demo storage unavailable')
  const key = '_internal/demo/v1/' + createHash('sha256').update(sessionId).digest('hex')

  const read = async () => {
    const object = await bucket.get(key)
    if (!object) return { state: emptyDemo(), etag: null }
    return { state: await object.json(), etag: object.httpEtag }
  }

  return { bucket, key, read }
}

export async function readDemo(sessionId: string) {
  return (await demoStorage(sessionId).read()).state
}

export async function updateDemo(sessionId: string, revision: number, action: unknown) {
  const { bucket, key, read } = demoStorage(sessionId)
  const { state, etag } = await read()
  if (revision !== state.revision) return { conflict: true, state }

  // Never replay a stale action against a different state, even on the first write.
  const next = applyDemoAction(state, action)
  const onlyIf = new Headers(etag ? { 'If-Match': etag } : { 'If-None-Match': '*' })
  const written = await bucket.put(key, JSON.stringify(next), { onlyIf })
  if (!written) return { conflict: true, state: (await read()).state }
  return { conflict: false, state: next }
}
