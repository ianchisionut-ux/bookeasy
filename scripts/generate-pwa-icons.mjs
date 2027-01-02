import sharp from 'sharp'
import { readFile, writeFile } from 'node:fs/promises'

const icon = new URL('../public/icon-512.png', import.meta.url)
const source = await readFile(icon)
for (const name of ['192', '512', 'maskable']) {
  const maskable = name === 'maskable'
  const size = name === '192' ? 192 : 512
  // Keep the entire monogram inside the central safe area on Android.
  const background = '#0F2942'
  let asset = sharp(source).resize(size)
  if (maskable) asset = sharp(source).resize(424).flatten({ background }).extend({ top: 44, bottom: 44, left: 44, right: 44, background })
  const data = await asset.png().toBuffer()
  for (const suffix of ['', '-v2']) {
    await writeFile(new URL('../public/pwa-icon-' + name + '-white' + suffix + '.png', import.meta.url), data)
  }
}
