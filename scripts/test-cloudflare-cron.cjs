const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')

function load(file, dependencies = {}) {
  const exports = {}
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  vm.runInNewContext(code, { exports, Headers, Request, Response, URL, crypto, console, require: name => dependencies[name] })
  return exports
}

async function main() {
  const calls = []
  let status = 200
  let googleResult = {}
  let ipayPending = false
  let onIpayScan
  let onGoogleScan
  const mock = { default: { fetch: async (request, env, ctx) => {
    calls.push({ request, env, ctx })
    if (new URL(request.url).pathname.endsWith('/billing-payments')) {
      await onIpayScan?.()
      return Response.json({ pending: ipayPending }, { status })
    }
    if (new URL(request.url).pathname.endsWith('/google-calendar-sync')) {
      await onGoogleScan?.()
      return Response.json(googleResult, { status })
    }
    return Response.json({}, { status })
  } } }
  const calendarCron = load('lib/google-calendar-cron-state.ts')
  const ipayCron = load('lib/billing-ipay-cron.ts')
  const { default: worker } = load('cloudflare-worker.ts', {
    './lib/billing-ipay-cron': ipayCron,
    './.open-next/worker.js': mock,
    './lib/google-calendar-cron-state': calendarCron,
  })
  const pending = []
  const ctx = { waitUntil: promise => pending.push(promise) }
  const env = { APP_URL: 'https://bookeasy.ro', CRON_SECRET: 'test-only', ENABLE_CRON_TRIGGERS: 'true' }
  const billingCron = { cron: '0 3-7 * * *', scheduledTime: Date.UTC(2026, 10, 24, 5) }
  await worker.scheduled(billingCron, { ...env, ENABLE_CRON_TRIGGERS: 'false' }, ctx)
  await worker.scheduled(billingCron, { ...env, BOOKEASY_CLOUDFLARE_PREVIEW: 'true' }, ctx)
  await worker.scheduled({ cron: 'unknown' }, env, ctx)
  await worker.scheduled({ cron: '*/5 * * * *', scheduledTime: Date.UTC(2026, 10, 24, 5) }, env, ctx)
  assert.equal(calls.length, 0, 'missing BT credentials must not dispatch any request')
  assert.equal(pending.length, 0, 'missing BT credentials must not enqueue work')

  const { GET: disabledIpayCron } = load('app/api/cron/billing-payments/route.ts', {
    '@/lib/billing-ipay': { canReconcilePlatformIpay: () => false },
    'next/server': { NextResponse: { json: (body, init) => Response.json(body, init) } },
    '@/lib/cron-auth': { isAuthorizedCronRequest: req => req.headers.get('authorization') === 'Bearer test-only' },
    '@/lib/billing-ipay-reconciliation': new Proxy({}, { get() { throw new Error('disabled cron must not access reconciliation') } }),
  })
  const cronUrl = 'https://bookeasy.ro/api/cron/billing-payments'
  assert.equal((await disabledIpayCron(new Request(cronUrl))).status, 401)
  const disabled = await disabledIpayCron(new Request(cronUrl, { headers: { authorization: 'Bearer test-only' } }))
  assert.equal(disabled.status, 200)
  assert.deepEqual(await disabled.json(), { checked: 0, confirmed: 0, declined: 0, disabled: true })
  const routes = [
    ['*/15 * * * *', 0, 'google-calendar-sync'],
    ['0 3-7 * * *', 3, 'launch-campaign'],
    ['0 3-7 * * *', 4, 'account-cleanup'],
    ['0 3-7 * * *', 5, 'billing'],
    ['0 3-7 * * *', 6, 'check-tokens'],
    ['0 3-7 * * *', 7, 'sync-google-reviews'],
  ]
  for (const [cron, utcHour, path] of routes) {
    await worker.scheduled({ cron, scheduledTime: Date.UTC(2026, 10, 24, utcHour) }, env, ctx)
    await pending.pop()
    const call = calls.at(-1)
    assert.equal(call.request.url, `https://bookeasy.ro/api/cron/${path}`)
    assert.equal(call.request.headers.get('Authorization'), 'Bearer test-only')
    assert.equal(call.env, env)
    assert.equal(call.ctx, ctx)
  }
  const productionConfig = JSON.parse(fs.readFileSync('wrangler.jsonc', 'utf8'))
  assert.deepEqual(productionConfig.triggers.crons, ['0 3-7 * * *', '*/15 * * * *', '*/5 * * * *'])
  const previewConfig = JSON.parse(fs.readFileSync('wrangler.preview.jsonc', 'utf8'))
  assert.equal(previewConfig.routes, undefined)
  assert.equal(previewConfig.triggers, undefined)
  const previewResponse = await worker.fetch(new Request('https://preview.example/'), previewConfig.vars, ctx)
  assert.equal(previewResponse.headers.get('X-Robots-Tag'), 'noindex, nofollow')

  let marker = null
  let readFails = false
  const bucket = {
    async head() {
      if (readFails) throw new Error('test R2 outage')
      return marker
    },
    async put(_key, value, { customMetadata, onlyIf }) {
      if (onlyIf?.has('if-none-match') && marker) return null
      if (onlyIf?.has('if-match') && onlyIf.get('if-match') !== marker?.httpEtag) return null
      return marker = { httpEtag: `"${value}"`, customMetadata, uploaded: new Date() }
    },
  }
  const googleTick = async () => {
    await worker.scheduled({ cron: '*/15 * * * *' }, { ...env, BOOKEASY_FILES: bucket }, ctx)
    await pending.pop()
  }
  googleResult = { considered: 0, claimed: 0, pending: false }
  await googleTick()
  assert.equal(marker.customMetadata.state, 'idle', 'bootstrap an empty marker only after a real scan')
  const afterBootstrap = calls.length
  await googleTick()
  assert.equal(calls.length, afterBootstrap, 'an idle cron must not call the database route')

  await calendarCron.signalGoogleCalendarSync(bucket)
  const writeSignal = marker.httpEtag
  await googleTick()
  assert.equal(marker.httpEtag, writeSignal, 'a recently started transaction must retain its signal')
  marker.uploaded = new Date(Date.now() - 3 * 60_000)
  googleResult.pending = true
  await googleTick()
  assert.equal(marker.httpEtag, writeSignal, 'a booking in retry cooldown keeps the next scan enabled')

  googleResult.pending = false
  onGoogleScan = () => calendarCron.signalGoogleCalendarSync(bucket)
  await googleTick()
  assert.notEqual(marker.httpEtag, writeSignal)
  assert.equal(marker.customMetadata.state, 'pending', 'an empty scan must preserve a concurrent write')
  onGoogleScan = undefined
  marker.uploaded = new Date(Date.now() - 3 * 60_000)
  await googleTick()
  assert.equal(marker.customMetadata.state, 'idle')

  marker.uploaded = new Date(Date.now() - 61 * 60_000)
  const beforeRecovery = calls.length
  await googleTick()
  assert.equal(calls.length, beforeRecovery + 1, 'a stale idle marker triggers a recovery scan')
  readFails = true
  await googleTick()
  assert.equal(calls.length, beforeRecovery + 2, 'R2 errors must fall back to scanning Neon')

  for (const [model, operation, args] of [
    ['Booking', 'createMany', { data: [] }],
    ['Booking', 'updateMany', { data: { status: 'CONFIRMED', googleCalendarSyncedAt: null } }],
    ['GoogleCalendarConnection', 'update', { data: { syncEnabled: true } }],
    ['Business', 'update', { data: { teamSize: 1 } }],
  ]) assert.equal(calendarCron.affectsGoogleCalendarSync(model, operation, args), true)
  assert.equal(calendarCron.affectsGoogleCalendarSync('Booking', 'update', { data: { googleCalendarSyncAttemptedAt: new Date() } }), false)

  const ipayTick = async () => {
    await worker.scheduled({ cron: '*/5 * * * *' }, {
      ...env, PLATFORM_IPAY_USERNAME: 'fake', PLATFORM_IPAY_PASSWORD: 'fake',
      PLATFORM_IPAY_ENABLED: 'false', BOOKEASY_FILES: bucket,
    }, ctx)
    await pending.pop()
  }
  readFails = false
  marker = null
  await ipayTick()
  assert.equal(calls.at(-1).request.url, cronUrl)
  assert.equal(marker.customMetadata.state, 'idle')
  const idleCount = calls.length
  await ipayTick()
  assert.equal(calls.length, idleCount)
  await ipayCron.signalIpayWork(bucket)
  marker.uploaded = new Date(Date.now() - 180000)
  ipayPending = true
  await ipayTick()
  assert.equal(marker.customMetadata.state, 'pending')
  ipayPending = false
  onIpayScan = () => ipayCron.signalIpayWork(bucket)
  await ipayTick()
  assert.equal(marker.customMetadata.state, 'pending', 'an overlapping order must survive an empty scan')
  onIpayScan = undefined
  marker.uploaded = new Date(Date.now() - 180000)
  await ipayTick()
  assert.equal(marker.customMetadata.state, 'idle')
  marker.uploaded = new Date(Date.now() - 61 * 60_000)
  await ipayTick()
  readFails = true
  await ipayTick()
  assert.equal(calls.length, idleCount + 5)
  console.log('PASS: iPay enabled pending queue, idle skip, concurrent marker, recovery and R2 failure')
  status = 500
  await worker.scheduled(billingCron, env, ctx)
  await assert.rejects(pending.pop(), /HTTP 500/)
  console.log('PASS: internal cron dispatch, idle Google Calendar skip, retries and concurrent writes')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
