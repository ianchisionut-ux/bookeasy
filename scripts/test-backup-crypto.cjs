const assert = require('node:assert/strict')
const { spawnSync } = require('node:child_process')
const { generateKeyPairSync } = require('node:crypto')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookeasy-backup-'))
try {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  })
  const pub = path.join(dir, 'public.pem')
  const priv = path.join(dir, 'private.pem')
  const plain = path.join(dir, 'plain.dump')
  const encrypted = path.join(dir, 'backup.enc')
  const restored = path.join(dir, 'restored.dump')
  fs.writeFileSync(pub, publicKey)
  fs.writeFileSync(priv, privateKey)
  fs.writeFileSync(plain, Buffer.from('BookEasy backup fixture\n'.repeat(10000)))
  const run = (...args) => spawnSync(process.execPath, [path.join(__dirname, 'backup-crypto.cjs'), ...args], { encoding: 'utf8' })
  assert.equal(run('encrypt', pub, plain, encrypted).status, 0)
  assert.equal(run('decrypt', priv, encrypted, restored).status, 0)
  assert.deepEqual(fs.readFileSync(restored), fs.readFileSync(plain))
  fs.writeFileSync(restored, 'keep this restore target')
  assert.notEqual(run('decrypt', priv, encrypted, restored).status, 0)
  assert.equal(fs.readFileSync(restored, 'utf8'), 'keep this restore target')
  const damaged = fs.readFileSync(encrypted)
  damaged[Math.floor(damaged.length / 2)] ^= 1
  fs.writeFileSync(encrypted, damaged)
  fs.rmSync(restored)
  assert.notEqual(run('decrypt', priv, encrypted, restored).status, 0)
  assert.equal(fs.existsSync(restored), false, 'A failed authentication must not leave a plaintext backup')
  console.log('Backup encryption, restore and corruption rejection passed')
} finally {
  fs.rmSync(dir, { recursive: true, force: true })
}
