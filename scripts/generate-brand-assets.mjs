// Run from the repository root with the extracted BookEasy brand pack's assets directory.
import sharp from 'sharp'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

const source = process.argv[2]
if (!source) throw new Error('Usage: node scripts/generate-brand-assets.mjs <brand-pack/assets>')
const png = name => sharp(path.join(source, name + '.png'))
const brand = 'public/brand'
await mkdir(brand, { recursive: true })
const navy = '#0F2942'
const transparent = { r: 0, g: 0, b: 0, alpha: 0 }

// The original artwork has large transparent margins. Keep the two wordmarks
// on the same canvas to prevent layout shifts between light and dark headers.
const wordmark = await png('logo-horizontal-light')
  .extract({ left: 119, top: 166, width: 1106, height: 424 })
  .resize(780, 300, { fit: 'contain', background: transparent }).png().toBuffer()
await writeFile('public/logo.png', wordmark)
await sharp(wordmark).resize(520, 200).webp({ quality: 94, alphaQuality: 100 }).toFile(brand + '/wordmark.webp')
await png('logo-horizontal-dark')
  .extract({ left: 141, top: 177, width: 1062, height: 402 })
  .resize(520, 200, { fit: 'contain', background: navy }).webp({ quality: 96 }).toFile(brand + '/wordmark-reverse.webp')

await png('monograma-b-transparent').extract({ left: 254, top: 191, width: 516, height: 642 })
  .resize(512, 512, { fit: 'contain', background: transparent }).png().toFile('public/logo-mark-square.png')
const banner = png('banner-hero')
await banner.clone().webp({ quality: 92 }).toFile(brand + '/banner-hero.webp')
await banner.clone().extract({ left: 624, top: 0, width: 720, height: 756 })
  .webp({ quality: 94 }).toFile(brand + '/hero-art.webp')
await banner.png({ palette: true, colours: 256 }).toFile('public/hero-bookeasy.png')

const icon = png('favicon-app-icon').extract({ left: 133, top: 133, width: 758, height: 758 })
for (const size of [16, 32, 192, 512]) {
  const name = size < 100 ? 'favicon-' + size + 'x' + size : 'icon-' + size
  await icon.clone().resize(size).png().toFile('public/' + name + '.png')
}
await icon.clone().resize(180).flatten({ background: navy }).png().toFile('public/apple-touch-icon.png')
const small = await icon.resize(32).png().toBuffer()
const header = Buffer.alloc(22)
header.writeUInt16LE(1, 2)
header.writeUInt16LE(1, 4)
header.writeUInt8(32, 6)
header.writeUInt8(32, 7)
header.writeUInt16LE(1, 10)
header.writeUInt16LE(32, 12)
header.writeUInt32LE(small.length, 14)
header.writeUInt32LE(22, 18)
await writeFile('public/favicon.ico', Buffer.concat([header, small]))
await import('./generate-pwa-icons.mjs')
await import('./generate-social-preview.mjs')
