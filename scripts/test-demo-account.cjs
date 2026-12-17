// Run from the project root: node scripts/test-demo-account.cjs
const assert = require('node:assert/strict')
const { test } = require('node:test')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { NextRequest, NextResponse } = require('next/server')
const ts = require('typescript')

const origin = 'https://demo.invalid'
const endpoint = origin + '/api/demo/cont'
const source = new Map()

// Exercise the real handlers and reducer. No implicit imports of production integrations.
function load(file, imports = {}, globals = {}) {
  if (!source.has(file)) {
    const input = readFileSync(join(__dirname, '..', file), 'utf8')
    source.set(file, ts.transpileModule(input, {
      fileName: file,
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    }).outputText)
  }
  const exports = {}
  const resolve = name => {
    assert.ok(Object.hasOwn(imports, name), 'Unexpected dependency in ' + file + ': ' + name)
    return imports[name]
  }
  const run = new Function('require', 'exports', ...Object.keys(globals), source.get(file))
  run(resolve, exports, ...Object.values(globals))
  return exports
}

function fixture(t) {
  const objects = new Map()
  const controls = { allowed: true, failStorage: false, conflicts: 0, now: Date.now() }
  const network = []
  const globals = {
    Date: class extends Date { static now() { return controls.now } },
    process: { env: { NODE_ENV: 'production', AUTH_SECRET: 'demo-test-only' } },
    fetch(url) { network.push(url); throw new Error('No external requests in demo') },
  }
  t.after(() => assert.deepEqual(network, []))

  const bucket = {
    async get(key) {
      if (controls.failStorage) throw new Error('private storage detail')
      const row = objects.get(key)
      return row && { httpEtag: row.etag, json: async () => JSON.parse(row.value) }
    },
    async put(key, value, { onlyIf }) {
      // Let two pending requests read the same revision before either write commits.
      await new Promise(resolve => setImmediate(resolve))
      const previous = objects.get(key)
      const allowed = previous
        ? onlyIf.get('If-Match') === previous.etag
        : onlyIf.get('If-None-Match') === '*'
      if (!allowed) {
        controls.conflicts++
        return null
      }
      const etag = '"' + JSON.parse(value).revision + '"'
      objects.set(key, { value, etag })
      return { httpEtag: etag }
    },
  }
  const account = load('lib/demo-account.ts', {
    zod: require('zod'), './public-booking-dates': load('lib/public-booking-dates.ts', {}, globals),
  }, globals)
  const store = load('lib/demo-store.ts', {
    'node:crypto': require('node:crypto'), './demo-account': account,
    '@opennextjs/cloudflare': { getCloudflareContext: () => ({ env: { BOOKEASY_FILES: bucket } }) },
  }, globals)
  const route = load('app/api/demo/cont/route.ts', {
    'node:crypto': require('node:crypto'), 'next/server': { NextResponse },
    '@/lib/demo-account': account, '@/lib/demo-store': store,
    '@/lib/rate-limit': { getClientIp: () => '192.0.2.1', rateLimit: async () => ({ allowed: controls.allowed }) },
  }, globals)

  async function request(method, cookie = '', body, headers = {}, query = '') {
    const req = new NextRequest(endpoint + query, {
      method, body, headers: { origin, cookie, 'content-type': 'application/json', ...headers },
    })
    const response = await route[method](req)
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
    const issued = response.headers.get('set-cookie')
    if (method === 'POST') assert.equal(issued, null)
    const result = await response.json()
    if (!response.ok) assert.equal(typeof result.error, 'string')
    return { ...result, status: response.status, issued, cookie: issued?.split(';')[0] }
  }
  const get = (cookie, query) => request('GET', cookie, undefined, {}, query)
  const post = (cookie, revision, action) => request('POST', cookie, JSON.stringify({ revision, action }))
  return { request, get, post, objects, controls, account, globals }
}

const booking = { clientId: 'client-0', serviceId: 'hair', date: '2030-07-12', time: '09:00', status: 'PENDING' }
const create = (time, extra = {}) => ({ type: 'create', booking: { ...booking, time, ...extra } })
const sms = (id, kind = 'confirmation') => ({ type: 'sms', id, kind })

test('separate browser sessions, private keys, signed expiring cookies and no URL login', async t => {
  const { get, post, objects, controls } = fixture(t)
  const a = await get()
  const b = await get('', '?session=' + encodeURIComponent(a.cookie))
  assert.equal(a.status, 200)
  for (const flag of ['Path=/api/demo/cont', 'HttpOnly', 'Secure', 'SameSite=lax']) {
    assert.ok(a.issued.toLowerCase().includes(flag.toLowerCase()), flag)
  }
  assert.notEqual(a.cookie, b.cookie)
  assert.equal(objects.size, 0)
  const created = await post(a.cookie, 0, create('09:00'))
  assert.equal(created.status, 200)
  assert.deepEqual((await get(a.cookie)).state, created.state)
  assert.deepEqual((await get(b.cookie)).state, b.state)
  const id = created.state.bookings[0].id
  assert.equal((await post(b.cookie, 0, sms(id))).status, 400)
  assert.equal((await post(b.cookie, 0, create('09:00'))).status, 200)
  assert.equal(objects.size, 2)
  for (const key of objects.keys()) assert.match(key, /^_internal\/demo\/v1\/[a-f0-9]{64}$/)

  const tampered = a.cookie.slice(0, -1) + (a.cookie.endsWith('0') ? '1' : '0')
  for (const cookie of ['', tampered, 'bookeasy_demo_v1=arbitrary']) {
    assert.equal((await post(cookie, 1, create('10:00'))).status, 401)
  }
  controls.now += 31 * 86400_000
  assert.equal((await post(a.cookie, 1, create('10:00'))).status, 401)
  assert.deepEqual((await get(a.cookie)).state, a.state)
  assert.equal(objects.size, 2)
})

test('conditional creation and update prevent lost writes, including the tenth slot', async t => {
  const { get, post, controls } = fixture(t)
  const { cookie } = await get()
  async function race(revision, first, second) {
    const results = await Promise.all([first, second].map(time => post(cookie, revision, create(time))))
    const [winner, loser] = results.sort((a, b) => a.status - b.status)
    assert.equal(winner.status, 200)
    assert.equal(loser.status, 409)
    assert.deepEqual(loser.state, winner.state)
    assert.equal(winner.state.revision, revision + 1)
    assert.equal(winner.state.bookings.length, revision + 1)
  }
  await race(0, '08:00', '09:00')
  for (let i = 1; i < 9; i++) assert.equal((await post(cookie, i, create((i + 9) + ':00'))).status, 200)
  await race(9, '18:00', '19:00')
  assert.equal(controls.conflicts, 2)
  const stale = await post(cookie, 9, create('12:00'))
  assert.equal(stale.status, 409)
  assert.deepEqual(stale.state, (await get(cookie)).state)

  const first = stale.state.bookings[0]
  const cancelled = await post(cookie, 10, { type: 'edit', booking: { ...first, status: 'CANCELLED' } })
  assert.equal(cancelled.status, 200)
  const eleventh = await post(cookie, 11, create(first.time))
  assert.equal(eleventh.status, 400)
  assert.match(eleventh.error, /10/)
  assert.equal((await post(cookie, 11, sms(first.id))).status, 400)
  assert.deepEqual((await get(cookie)).state, cancelled.state)
  assert.equal((await post((await get()).cookie, 0, create(first.time))).status, 200)
})

test('both SMS buttons preview before simulating a single message; no external sends', async t => {
  const { get, post, account, globals } = fixture(t)
  const { cookie } = await get()
  let { state } = await post(cookie, 0, create('09:00'))
  const item = state.bookings[0]
  for (const [label, kind] of [['Reconfirmare SMS', 'confirmation'], ['SMS reminder', 'reminder']]) {
    let cursor = 0
    const values = []
    const Dialog = load('app/demo/cont/demo-booking-dialog.tsx', {
      react: {
        useRef: current => ({ current }), useEffect() {},
        useState(initial) {
          const i = cursor++
          if (!(i in values)) values[i] = typeof initial === 'function' ? initial() : initial
          return [values[i], value => { values[i] = value }]
        },
      },
      'react/jsx-runtime': require('react/jsx-runtime'), 'lucide-react': {},
      '@/lib/demo-account': account, './demo-booking-dialog.css': {},
    }, globals).default
    const before = state.revision
    async function mutate(action) {
      assert.deepEqual(action, sms(item.id, kind))
      const saved = await post(cookie, state.revision, action)
      assert.equal(saved.status, 200)
      state = saved.state
      return true
    }
    function nodes(node) {
      return [node, ...[].concat(node?.props?.children ?? []).flatMap(nodes)]
    }
    function render() {
      cursor = 0
      return nodes(Dialog({ state, booking: item, date: item.date, smsMode: true, busy: false, mutate }))
    }
    function button(text) {
      return render().find(n => n?.type === 'button' && nodes(n).includes(text))
    }
    button(label).props.onClick()
    const send = button('Trimite SMS')
    assert.equal(send.props.disabled, false)
    assert.equal(state.revision, before)
    await send.props.onClick()
    assert.equal(state.revision, before + 1)
    assert.equal(button('Trimite SMS'), undefined)
    assert.ok(render().some(n => n?.props?.role === 'status'))
  }
})

test('SMS history is bounded and stores only fictitious identifiers', async t => {
  const { get, post, objects } = fixture(t)
  const { cookie } = await get()
  const created = await post(cookie, 0, create('09:00'))
  const id = created.state.bookings[0].id
  assert.equal((await post(cookie, 1, { ...sms(id), phone: 'not-a-destination' })).status, 400)
  assert.equal((await post(cookie, 1, sms(id, 'live'))).status, 400)
  for (let revision = 1; revision <= 31; revision++) {
    const kind = revision % 2 ? 'confirmation' : 'reminder'
    const result = await post(cookie, revision, sms(id, kind))
    assert.equal(result.status, 200)
    const [entry] = result.state.sms
    assert.deepEqual(entry, { bookingId: id, clientId: booking.clientId, kind, at: entry.at })
    assert.ok(Number.isFinite(Date.parse(entry.at)))
  }
  const { state } = await get(cookie)
  assert.equal(state.sms.length, 30)
  assert.deepEqual(state.bookings, created.state.bookings)
  assert.equal(objects.size, 1)
})

test('blocking, unblocking, adjacent slots and booking collisions', async t => {
  const { get, post } = fixture(t)
  const { cookie } = await get()
  const block = { type: 'block', start: booking.date + 'T09:30', end: booking.date + 'T11:00', reason: 'Pauză' }
  const { state } = await post(cookie, 0, block)
  assert.equal((await post(cookie, 1, block)).status, 400)
  assert.equal((await post(cookie, 1, create('09:00'))).status, 400)
  assert.equal((await post(cookie, 1, create('11:00'))).status, 200)
  assert.equal((await post(cookie, 2, create('11:30'))).status, 400)
  assert.equal((await post(cookie, 2, { type: 'unblock', id: state.blocks[0].id })).status, 200)
  assert.equal((await post(cookie, 3, create('09:00'))).status, 200)
  assert.equal((await post(cookie, 4, block)).status, 400)
})

test('malformed, cross-origin and oversized requests, throttling and private storage failures', async t => {
  const { get, post, request, controls, objects } = fixture(t)
  const { cookie } = await get()
  const valid = JSON.stringify({ revision: 0, action: create('09:00') })
  for (const [body, headers, expected] of [
    [valid, { origin: 'https://other.invalid' }, 403], [valid, { origin: '' }, 403],
    [valid, { 'content-type': 'text/plain' }, 415], ['{', {}, 400], ['{}', {}, 400],
    [valid, { 'content-length': '4097' }, 413], ['ă'.repeat(2049), {}, 413],
  ]) assert.equal((await request('POST', cookie, body, headers)).status, expected)
  for (const extra of [{ date: '2030-02-31' }, { clientId: 'real' }, { phone: 'private' }, { serviceId: 'unknown' }]) {
    assert.equal((await post(cookie, 0, create('09:00', extra))).status, 400)
  }
  controls.allowed = false
  assert.equal((await post(cookie, 0, create('09:00'))).status, 429)
  controls.allowed = true
  controls.failStorage = true
  for (const response of [await get(cookie), await post(cookie, 0, create('09:00'))]) {
    assert.equal(response.status, 503)
    assert.doesNotMatch(response.error, /private storage detail/)
  }
  assert.equal(objects.size, 0)
})

test('demo opens without activating optional cookie consent or recording an analytics visit', () => {
  const handlers = new Map()
  const writes = []
  const localStorage = { getItem: () => null, setItem: (...args) => writes.push(args) }
  const window = { localStorage, addEventListener: (name, fn) => handlers.set(name, fn) }
  const globals = { window, localStorage, document: { body: {} } }
  const helper = load('lib/cookie-consent.ts', {}, globals)
  const values = []
  let index, mount
  const react = {
    useState(initial) {
      const i = index++
      if (mount) values[i] = initial
      return [values[i], value => { values[i] = value }]
    },
    useEffect(effect) { if (mount) effect() },
  }
  const { default: consent } = load('components/cookie-consent.tsx', {
    react, 'react/jsx-runtime': require('react/jsx-runtime'),
    'react-dom': { createPortal: child => child },
    'next/navigation': { usePathname: () => '/demo/cont' },
    'next/link': { default: 'a' }, 'lucide-react': { X: 'svg', Settings2: 'svg' },
    '@/lib/cookie-consent': helper,
  }, globals)
  function render(first = false) { index = 0; mount = first; return consent() }
  render(true)
  assert.equal(render(), null)
  handlers.get(helper.COOKIE_PREFERENCES_OPEN_EVENT)()
  assert.ok(render(), 'manual preferences are still available')
  assert.deepEqual(writes, [])
  const analytics = load('lib/google-analytics.ts', { './public-marketplace': { romanianPublicCities: [] } })
  assert.equal(analytics.publicGoogleAnalyticsVisit(new URL('/demo/cont', origin), ''), null)
})
