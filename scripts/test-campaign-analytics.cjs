// Offline campaign tests. All dependencies, browser and network APIs are local doubles.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

function load(file, dependencies, browser = {}) {
  const source = fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const exports = {}
  const mockRequire = name => {
    assert.ok(Object.hasOwn(dependencies, name), 'Unexpected dependency ' + name)
    return dependencies[name]
  }
  new Function('exports', 'require', 'window', 'document', 'fetch', 'process', outputText)(
    exports, mockRequire, browser.window, browser.document, browser.fetch, { env: browser.env ?? {} },
  )
  return exports
}

const origin = 'https://bookeasy.ro'
const requests = []
const browser = {
  window: { location: new URL('/incepe', origin) },
  fetch(url, options) {
    assert.equal(url, '/api/analytics/signup-funnel')
    requests.push(JSON.parse(options.body))
    return Promise.resolve({ status: 204 })
  },
}
const api = load('lib/signup-analytics-client.ts', { './cookie-consent': {} }, browser)
for (const [url, expected] of [
  ['/incepe', 'incepe'], ['/incepe?utm_campaign=atelier_01', 'atelier_01'],
  ['/incepe?utm_campaign=' + 'x'.repeat(65), 'incepe'],
  ['/signup?utm_campaign=launch', 'launch'], ['/signup?utm_campaign=REDACT%26INVALID', ''], ['/signup', ''],
]) {
  browser.window.location = new URL(url, origin)
  assert.deepEqual(api.signupAttribution('PROMO'), { promoCode: 'PROMO', utmCampaign: expected }, url)
}

const refs = []
let index = 0
const react = {
  useRef(value) { return refs[index++] ??= { current: value } },
  useEffect(callback) { callback() },
}
const { useCampaignFunnel } = load('app/incepe/use-campaign-funnel.ts', {
  react, '@/lib/signup-analytics-client': api,
}, browser)
const landing = '/incepe?utm_campaign=atelier&email=REDACT&name=REDACT&token=REDACT'
browser.window.location = new URL(landing, origin)
for (const step of [1, 1, 2, 2, 3, 2, 1, 2, 3]) {
  index = 0
  useCampaignFunnel(step, '')
}
assert.deepEqual(requests, ['view', 'start'].map(step => ({ step, promoCode: '', utmCampaign: 'atelier' })))
const ga = load('lib/google-analytics.ts', {
  './public-marketplace': { romanianPublicCities: [] },
  './category-seo': { CATEGORY_SEO: {}, categoryFromSlug: () => undefined },
})
const visit = ga.publicGoogleAnalyticsVisit(browser.window.location, 'https://example.org/REDACT?token=REDACT')
assert.deepEqual(ga.googleAnalyticsPageView(visit, visit, null), {
  page_location: origin + '/incepe?utm_campaign=atelier',
  page_title: 'Pagină de programări | BookEasy',
  page_referrer: 'https://example.org/',
})
assert.equal(ga.publicGoogleAnalyticsVisit(new URL('/superadmin/inscrieri', origin), ''), null)
console.log('PASS guided signup deduplicates events, retains valid campaign and excludes personal data')
