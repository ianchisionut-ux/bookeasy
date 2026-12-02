const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

const source = fs.readFileSync(path.join(__dirname, '../app/api/auth/reset-password/route.ts'), 'utf8')
const output = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText

const token = 'f'.repeat(64)
let resetToken
let passwordWrites = 0
let passwordHash = ''
const db = {
  passwordResetToken: {
    findUnique: async () => ({ ...resetToken }),
    updateMany: async ({ where, data }) => {
      if (where.id !== resetToken.id || resetToken.usedAt || resetToken.expiresAt <= where.expiresAt.gt) return { count: 0 }
      resetToken.usedAt = data.usedAt
      return { count: 1 }
    },
  },
  user: {
    update: async ({ data }) => {
      passwordWrites++
      passwordHash = data.password
    },
  },
  $transaction: async operation => operation(db),
}
const mocks = {
  'next/server': { NextResponse: { json: (body, options) => ({ body, status: options?.status ?? 200 }) } },
  '@/lib/prisma': { prisma: db },
  bcryptjs: { hash: async value => `hash:${value}` },
}
const moduleUnderTest = { exports: {} }
new Function('require', 'module', 'exports', output)(name => name in mocks ? mocks[name] : require(name), moduleUnderTest, moduleUnderTest.exports)
const { POST } = moduleUnderTest.exports
const request = body => ({ json: async () => body })
function reset() {
  resetToken = { id: 'reset', userId: 'owner', token, usedAt: null, expiresAt: new Date(Date.now() + 60_000) }
  passwordWrites = 0
  passwordHash = ''
}

async function main() {
  reset()
  assert.equal((await POST({ json: async () => { throw new SyntaxError('invalid JSON') } })).status, 400)
  assert.equal((await POST(request({ token, newPassword: 'a'.repeat(73) }))).status, 400)
  assert.equal((await POST(request({ token, newPassword: 'é'.repeat(37) }))).status, 400)
  assert.equal(passwordWrites, 0)
  assert.equal(resetToken.usedAt, null)

  assert.equal((await POST(request({ token, newPassword: 'a'.repeat(72) }))).status, 200)
  assert.equal(passwordHash, `hash:${'a'.repeat(72)}`)
  assert.equal((await POST(request({ token, newPassword: 'another password' }))).status, 400)
  assert.equal(passwordWrites, 1)

  reset()
  const results = await Promise.all([
    POST(request({ token, newPassword: 'first password' })),
    POST(request({ token, newPassword: 'second password' })),
  ])
  assert.deepEqual(results.map(result => result.status).sort(), [200, 400])
  assert.equal(passwordWrites, 1)
  console.log('PASS password reset rejects bcrypt truncation and consumes each token once')
}

main().catch(error => { console.error(error); process.exitCode = 1 })
