const { readFileSync } = require('node:fs')
const { runInNewContext } = require('node:vm')
const assert = require('node:assert/strict')
const ts = require('typescript')

async function testRegistration() {
  const { outputText } = ts.transpileModule(readFileSync('components/pwa-manager.tsx', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  })
  const window = new EventTarget()
  const document = { readyState: 'loading' }
  const errors = []
  let idle, registrations = 0, updates = 0
  window.requestIdleCallback = callback => { idle = callback; return 0 }
  window.cancelIdleCallback = () => { idle = undefined }
  const navigator = { onLine: true, serviceWorker: {
    async register(url, options) {
      registrations++
      assert.equal(url, '/sw.js')
      assert.equal(options.scope, '/')
      assert.equal(options.updateViaCache, 'none')
      return { update: () => { updates++ } }
    },
  } }
  const schedule = runInNewContext(outputText + '\nscheduleServiceWorker', {
    exports: {}, require: () => ({}), window, document, navigator, console: { error: (_, error) => errors.push(error) },
  })
  const cleanup = schedule()
  assert.equal(idle, undefined)
  document.readyState = 'complete'
  window.dispatchEvent(new Event('load'))
  await idle()
  window.dispatchEvent(new Event('online'))
  assert.equal(registrations, 1)
  assert.equal(updates, 0)
  assert.equal(errors.length, 0)
  cleanup()
  assert.equal(idle, undefined)

  navigator.onLine = false
  const stop = schedule()
  await idle()
  assert.equal(registrations, 1)
  navigator.onLine = true
  window.dispatchEvent(new Event('online'))
  assert.equal(registrations, 2)
  stop()

  const failure = new Error('test registration failure')
  navigator.serviceWorker.register = async () => { throw failure }
  const unmount = schedule()
  await idle()
  assert.deepEqual(errors, [failure])
  unmount()
  console.log('PASS: one registration after load, no forced update, offline retry, cleanup and error reporting')
}

async function main() {
  await testRegistration()
  const events = {}
  const deleted = []
  const cachedBodies = []
  let claimed = false
  let releaseCache
  const cacheReady = new Promise((resolve) => { releaseCache = resolve })
  runInNewContext(readFileSync('public/sw.js', 'utf8'), {
    URL, Response,
    self: {
      location: { origin: 'https://www.bookeasy.ro' },
      addEventListener: (name, callback) => { events[name] = callback },
      skipWaiting: async () => {},
      clients: { claim: async () => { claimed = true } },
    },
    caches: {
      keys: async () => ['bookeasy-pwa-v1-static', 'unrelated-cache'],
      delete: async (key) => { deleted.push(key) },
      match: async () => undefined,
      open: async () => {
        await cacheReady
        return { put: async (_request, response) => { cachedBodies.push(await response.text()) } }
      },
    },
    fetch: async (request) => {
      if (request.url.endsWith('/logo.png')) return new Response('logo-body')
      throw new Error('Network unavailable')
    },
  })
  let activation
  events.activate({ waitUntil: (promise) => { activation = promise } })
  await activation
  assert.deepEqual(deleted, ['bookeasy-pwa-v1-static'])
  assert.ok(claimed)
  let response
  events.fetch({
    request: { method: 'GET', mode: 'navigate', url: 'https://www.bookeasy.ro/dashboard/calendar' },
    respondWith: (promise) => { response = promise },
  })
  const fallback = await response
  assert.equal(fallback.status, 503)
  assert.equal(fallback.headers.get('cache-control'), 'no-store')
  const html = await fallback.text()
  assert.ok(html.includes('location.reload()'))
  assert.ok(!html.includes('/_next/'))
  for (const path of ['/api/business/bookings', '/_next/static/chunks/example.js']) {
    events.fetch({
      request: { method: 'GET', mode: 'cors', url: `https://www.bookeasy.ro${path}` },
      respondWith: () => assert.fail(`Unexpected interception: ${path}`),
    })
  }
  let assetResponse
  let cacheWrite
  events.fetch({
    request: { method: 'GET', mode: 'cors', url: 'https://www.bookeasy.ro/logo.png' },
    respondWith: (promise) => { assetResponse = promise },
    waitUntil: (promise) => { cacheWrite = promise },
  })
  const logo = await assetResponse
  assert.equal(await logo.text(), 'logo-body')
  releaseCache()
  await cacheWrite
  assert.deepEqual(cachedBodies, ['logo-body'])
  console.log('PASS: offline response works; private routes bypass cache; asset response is cloned before browser consumption; legacy cache removed')
}
main().catch((error) => { console.error(error); process.exitCode = 1 })
