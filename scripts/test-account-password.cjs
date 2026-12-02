const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

const source = fs.readFileSync(path.join(__dirname, '../app/api/account/password/route.ts'), 'utf8')
const output = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText

let writes = 0
let hashInput = ''
const user = { id: 'owner', password: 'stored-hash' }
const mocks = {
  'next/server': { NextResponse: { json: (body, options) => ({ body, status: options?.status ?? 200 }) } },
  '@/lib/prisma': { prisma: {
    user: {
      findUnique: async () => user,
      update: async () => { writes++ },
    },
  } },
  '@/lib/auth': { auth: async () => ({ userId: user.id }) },
  bcryptjs: {
    compare: async value => value === 'current-password',
    hash: async value => { hashInput = value; return `hash:${value}` },
  },
}
const moduleUnderTest = { exports: {} }
new Function('require', 'module', 'exports', output)(name => name in mocks ? mocks[name] : require(name), moduleUnderTest, moduleUnderTest.exports)
const { PATCH } = moduleUnderTest.exports
const request = newPassword => ({ json: async () => ({ currentPassword: 'current-password', newPassword }) })

async function main() {
  assert.equal((await PATCH({ json: async () => { throw new SyntaxError('invalid JSON') } })).status, 400)
  assert.equal((await PATCH(request('a'.repeat(73)))).status, 400)
  assert.equal((await PATCH(request('é'.repeat(37)))).status, 400)
  assert.equal(writes, 0)
  assert.equal(hashInput, '')

  assert.equal((await PATCH(request('a'.repeat(72)))).status, 200)
  assert.equal(hashInput, 'a'.repeat(72))
  assert.equal(writes, 1)
  console.log('PASS account password rejects bcrypt truncation before hashing')
}

main().catch(error => { console.error(error); process.exitCode = 1 })
