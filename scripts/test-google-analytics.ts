import assert from 'node:assert/strict'
import { test } from 'node:test'
import { NextRequest } from 'next/server'
import { GET } from '../app/api/site-analytics/config/route'
import { COOKIE_CONSENT_KEY, readCookieConsent } from '../lib/cookie-consent'
import { googleAnalyticsPageView, publicGoogleAnalyticsVisit, validGoogleAnalyticsId } from '../lib/google-analytics'

const origin = 'https://bookeasy.ro'

test('a direct landing or refresh sanitizes the URL and preserves campaign attribution', () => {
  const url = new URL(`${origin}/descopera/zalau?utm_source=newsletter&utm_campaign=lansare_2026&email=user%40example.org&token=secret#contact`)
  const visit = publicGoogleAnalyticsVisit(url, 'https://www.google.com/search?q=personal')
  assert.ok(visit)
  assert.deepEqual(googleAnalyticsPageView(visit, visit, null), {
    page_location: `${origin}/descopera/zalau?utm_source=newsletter&utm_campaign=lansare_2026`,
    page_title: 'Zalau | BookEasy',
    page_referrer: 'https://www.google.com/',
  })
})

test('filters sensitive or malformed values even under a recognized campaign key', () => {
  const url = new URL(`${origin}/?utm_source=facebook&utm_medium=social&utm_term=user%40example.org&utm_campaign=07-123-45-678&` +
    'utm_id=2f998b6b-ec8b-4aeb-8501-1130def37938&utm_content=one&utm_content=two&gclid=discarded')
  const visit = publicGoogleAnalyticsVisit(url, `${origin}/reset-password?token=secret`)
  assert.ok(visit)
  assert.deepEqual(googleAnalyticsPageView(visit, visit, null), {
    page_location: `${origin}/?utm_source=facebook&utm_medium=social`,
    page_title: 'BookEasy',
    page_referrer: '',
  })
})

test('passes campaign and source to the first public view after consent and uses sanitized internal referrers afterward', () => {
  const entry = publicGoogleAnalyticsVisit(new URL(`${origin}/?utm_source=google&utm_medium=organic`), 'https://google.com/search?q=personal')
  const current = publicGoogleAnalyticsVisit(new URL(`${origin}/pentru-afaceri`), '')
  const next = publicGoogleAnalyticsVisit(new URL(`${origin}/signup?invite=secret`), '')
  assert.ok(entry && current && next)
  const firstView = googleAnalyticsPageView(current, entry, null)
  assert.equal(firstView.page_location, `${origin}/pentru-afaceri?utm_source=google&utm_medium=organic`)
  assert.equal(firstView.page_referrer, 'https://google.com/')
  const nextView = googleAnalyticsPageView(next, null, current.location)
  assert.equal(nextView.page_location, `${origin}/signup`)
  assert.equal(nextView.page_referrer, `${origin}/pentru-afaceri`)
})

test('does not measure private flows, business profiles, or arbitrary city slugs', () => {
  for (const path of ['/cont', '/cont/programari', '/dashboard', '/superadmin', '/reset-password', '/clinica/rezerva', '/clinica', '/billing', '/descopera/arbitrary-person-name']) {
    assert.equal(publicGoogleAnalyticsVisit(new URL(`${origin}${path}`), ''), null, path)
  }
})

test('an existing Cloudflare consent and marketing choice do not enable Google Analytics', () => {
  const saved = { essential: true, functional: true, analytics: true, marketing: false, version: 3, savedAt: '2026-11-25' }
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'window')
  let state: typeof saved & { googleAnalytics?: boolean } = saved
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage: { getItem: (key: string) => key === COOKIE_CONSENT_KEY && JSON.stringify(state) } },
  })
  try {
    assert.equal(readCookieConsent()?.analytics, true)
    assert.equal(readCookieConsent()?.marketing, false)
    assert.equal(readCookieConsent()?.googleAnalytics, undefined)
    state = { ...saved, googleAnalytics: true }
    assert.equal(readCookieConsent()?.googleAnalytics, true)
    state = { ...saved, googleAnalytics: false }
    assert.equal(readCookieConsent()?.googleAnalytics, false)
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'window', descriptor)
    else Reflect.deleteProperty(globalThis, 'window')
  }
})

test('publishes the measurement ID only on production hostnames', async () => {
  const originalId = process.env.GOOGLE_ANALYTICS_MEASUREMENT_ID
  const originalCloudflare = process.env.CLOUDFLARE_WEB_ANALYTICS_TOKEN
  const id = 'G-TEST123456'
  const token = '0'.repeat(32)
  process.env.GOOGLE_ANALYTICS_MEASUREMENT_ID = id
  process.env.CLOUDFLARE_WEB_ANALYTICS_TOKEN = token
  try {
    assert.equal(validGoogleAnalyticsId('GTM-TEST123456'), null)
    for (const host of ['bookeasy.ro', 'www.bookeasy.ro', 'preview.workers.dev', 'bookeasy.ro.invalid']) {
      const response = GET(new NextRequest(`https://${host}/api/site-analytics/config`))
      assert.equal(response.headers.get('Cache-Control'), 'no-store')
      assert.deepEqual(await response.json(), {
        token,
        measurementId: host === 'bookeasy.ro' || host === 'www.bookeasy.ro' ? id : null,
      })
    }
    delete process.env.GOOGLE_ANALYTICS_MEASUREMENT_ID
    assert.equal((await GET(new NextRequest(`${origin}/api/site-analytics/config`)).json()).measurementId, null)
  } finally {
    if (originalId === undefined) delete process.env.GOOGLE_ANALYTICS_MEASUREMENT_ID
    else process.env.GOOGLE_ANALYTICS_MEASUREMENT_ID = originalId
    if (originalCloudflare === undefined) delete process.env.CLOUDFLARE_WEB_ANALYTICS_TOKEN
    else process.env.CLOUDFLARE_WEB_ANALYTICS_TOKEN = originalCloudflare
  }
})
