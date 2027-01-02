import sharp from 'sharp'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
const root = fileURLToPath(new URL('../public/', import.meta.url))
const canvas = (width, height) => sharp({create: { width, height, channels: 3, background: '#ffffff' }})
const art = width => sharp(path.join(root, 'brand/hero-art.webp')).resize(width).png().toBuffer()
const wordmark = width => sharp(path.join(root, 'logo.png')).resize(width).png().toBuffer()
for (const [file, first, second] of [
  ['bookeasy-social.png', 'Programări online.', 'Aproape de tine.'],
  ['bookeasy-business-social.png', 'Automatizare', 'programări'],
]) {
  const caption = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="250">
    <g font-family="Inter, Arial, sans-serif" font-weight="700" font-size="49">
      <text x="0" y="58" fill="#0F2942">${first}</text>
      <text x="0" y="122" fill="#00777C">${second}</text>
      <text x="2" y="212" font-size="25" fill="#52677A">bookeasy.ro</text>
    </g></svg>`)
  await canvas(1200, 630).composite([
    { input: await art(600), left: 600, top: 0 },
    { input: await wordmark(308), left: 70, top: 100 },
    { input: caption, left: 70, top: 267 },
  ]).png({ palette: true, colours: 256 }).toFile(path.join(root, file))
}
for (const [name, width, height] of [['bookeasy-invitation-header-wide', 1800, 600], ['bookeasy-invitation-header', 1200, 630]]) {
  const imageWidth = Math.floor(height * 720 / 756)
  await canvas(width, height).composite([
    {input: await art(imageWidth), left: width - imageWidth, top: 0},
    {input: await wordmark(Math.round(width * 0.39)), left: Math.round(width * 0.074), top: Math.round((height - width * .15) / 2)},
  ]).jpeg({quality: 93, progressive: true}).toFile(path.join(root, 'email', name + '.jpg'))
}
