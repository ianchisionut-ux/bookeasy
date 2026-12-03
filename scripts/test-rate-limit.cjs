const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

const cleanupCounts = [500, 177]
const cleanupCalls = []
const prisma = {
  $executeRaw: async (parts, ...values) => {
    cleanupCalls.push({ sql: parts.join('?'), values })
    return cleanupCounts.shift() ?? 0
  },
}
const moduleUnderTest = { exports: {} }
const source = fs.readFileSync(path.join(__dirname, '../lib/rate-limit.ts'), 'utf8')
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
new Function('require', 'module', 'exports', compiled)(
  name => name === './prisma' ? { prisma } : require(name),
  moduleUnderTest,
  moduleUnderTest.exports,
)
const { getClientIp, cleanupExpiredRateLimitBuckets } = moduleUnderTest.exports
const request = headers => new Request('https://bookeasy.ro/signup', { headers })

async function main() {
  const previousEnvironment = process.env.NODE_ENV
  try {
    process.env.NODE_ENV = 'production'
    assert.equal(getClientIp(request({ 'cf-connecting-ip': '203.0.113.8', 'x-forwarded-for': '198.51.100.7', 'x-real-ip': '192.0.2.9' })), '203.0.113.8')
    assert.equal(getClientIp(request({ 'cf-connecting-ip': '2001:DB8::8', 'x-forwarded-for': '198.51.100.7' })), '2001:db8::8')
    const originalError = console.error
    console.error = () => {}
    try {
      assert.throws(() => getClientIp(request({ 'x-forwarded-for': '198.51.100.7' })), /Trusted client IP unavailable/)
      assert.throws(() => getClientIp(request({ 'cf-connecting-ip': 'not-an-ip', 'x-real-ip': '192.0.2.9' })), /Trusted client IP unavailable/)
      delete process.env.NODE_ENV
      assert.throws(() => getClientIp(request({ 'x-forwarded-for': '198.51.100.7' })), /Trusted client IP unavailable/)
    } finally { console.error = originalError }

    process.env.NODE_ENV = 'development'
    assert.equal(getClientIp(request({ 'x-forwarded-for': '198.51.100.7, 192.0.2.9' })), '198.51.100.7')
    assert.equal(getClientIp(request({ 'x-real-ip': ' ', 'x-forwarded-for': '198.51.100.7' })), '198.51.100.7')
    assert.equal(getClientIp(request({})), '127.0.0.1')

    assert.equal(await cleanupExpiredRateLimitBuckets(), 677)
    assert.equal(cleanupCalls.length, 2)
    for (const call of cleanupCalls) {
      assert.match(call.sql, /DELETE FROM "RateLimitBucket"/)
      assert.match(call.sql, /"resetAt" < clock_timestamp\(\) - interval '1 day'/)
      assert.deepEqual(call.values, [500])
    }

    cleanupCounts.push(2, 2, 2)
    const originalWarn = console.warn
    console.warn = () => {}
    try { assert.equal(await cleanupExpiredRateLimitBuckets(2, 2), 4) }
    finally { console.warn = originalWarn }
    assert.equal(cleanupCalls.length, 4)
    assert.deepEqual(cleanupCalls[2].values, [2])
    assert.deepEqual(cleanupCalls[3].values, [2])
    assert.deepEqual(cleanupCounts, [2])
  } finally {
    if (previousEnvironment === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = previousEnvironment
  }
  console.log('PASS trusted client IP selection, fail-closed production fallback, and bounded expired bucket cleanup')
}

main().catch(error => { console.error(error); process.exitCode = 1 })
