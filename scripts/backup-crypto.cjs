#!/usr/bin/env node
'use strict'

const { createCipheriv, createDecipheriv, publicEncrypt, privateDecrypt, randomBytes } = require('node:crypto')
const { createReadStream, createWriteStream, promises: fs } = require('node:fs')
const { pipeline } = require('node:stream/promises')

const MAGIC = Buffer.from('BEK1')
const NONCE_BYTES = 12
const TAG_BYTES = 16

async function encrypt(publicKeyPath, inputPath, outputPath) {
  const key = randomBytes(32)
  const nonce = randomBytes(NONCE_BYTES)
  const publicKey = await fs.readFile(publicKeyPath)
  const wrappedKey = publicEncrypt({ key: publicKey, oaepHash: 'sha256' }, key)
  const header = Buffer.concat([MAGIC, Buffer.from([wrappedKey.length >> 8, wrappedKey.length & 255]), wrappedKey, nonce])
  const cipher = createCipheriv('aes-256-gcm', key, nonce)
  key.fill(0)
  await fs.writeFile(outputPath, header, { flag: 'wx', mode: 0o600 })
  try {
    await pipeline(createReadStream(inputPath), cipher, createWriteStream(outputPath, { flags: 'a' }))
    await fs.appendFile(outputPath, cipher.getAuthTag())
  } catch (error) {
    await fs.rm(outputPath, { force: true })
    throw error
  }
}

async function decrypt(privateKeyPath, inputPath, outputPath) {
  const file = await fs.open(inputPath, 'r')
  let temporaryPath
  try {
    const stat = await file.stat()
    const prefix = Buffer.alloc(6)
    await file.read(prefix, 0, prefix.length, 0)
    if (!prefix.subarray(0, 4).equals(MAGIC)) throw new Error('Unsupported backup format')
    const wrappedLength = prefix.readUInt16BE(4)
    const headerLength = prefix.length + wrappedLength + NONCE_BYTES
    if (wrappedLength < 32 || stat.size < headerLength + TAG_BYTES) throw new Error('Truncated backup')
    const rest = Buffer.alloc(wrappedLength + NONCE_BYTES)
    await file.read(rest, 0, rest.length, prefix.length)
    const tag = Buffer.alloc(TAG_BYTES)
    await file.read(tag, 0, tag.length, stat.size - TAG_BYTES)
    const key = privateDecrypt({ key: await fs.readFile(privateKeyPath), oaepHash: 'sha256' }, rest.subarray(0, wrappedLength))
    const decipher = createDecipheriv('aes-256-gcm', key, rest.subarray(wrappedLength))
    key.fill(0)
    decipher.setAuthTag(tag)
    temporaryPath = `${outputPath}.${process.pid}.tmp`
    await pipeline(
      createReadStream(inputPath, { start: headerLength, end: stat.size - TAG_BYTES - 1 }),
      decipher,
      createWriteStream(temporaryPath, { flags: 'wx', mode: 0o600 }),
    )
    // An atomic hard link refuses to replace an existing restore target.
    await fs.link(temporaryPath, outputPath)
    await fs.rm(temporaryPath)
    temporaryPath = undefined
  } finally {
    await file.close()
    if (temporaryPath) await fs.rm(temporaryPath, { force: true })
  }
}

async function main() {
  const [mode, keyPath, inputPath, outputPath] = process.argv.slice(2)
  if (!['encrypt', 'decrypt'].includes(mode) || !keyPath || !inputPath || !outputPath) {
    throw new Error('Usage: node scripts/backup-crypto.cjs <encrypt|decrypt> <key.pem> <input> <output>')
  }
  if (mode === 'encrypt') await encrypt(keyPath, inputPath, outputPath)
  else await decrypt(keyPath, inputPath, outputPath)
}

main().catch((error) => { console.error(error.message); process.exitCode = 1 })
