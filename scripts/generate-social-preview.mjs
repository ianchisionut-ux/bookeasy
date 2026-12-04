import sharp from 'sharp'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const mark = await readFile(path.join(root, 'public', 'logo-mark-square.png'))
const markUri = `data:image/png;base64,${mark.toString('base64')}`

// Static, crawler-friendly image for the link previews shared on social networks.
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="a" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#159a9c"/><stop offset="1" stop-color="#006d75"/></linearGradient>
    <linearGradient id="b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f5fbf7"/><stop offset="1" stop-color="#e4f4ef"/></linearGradient>
    <filter id="shadow" x="-20%" y="-20%" width="150%" height="150%"><feDropShadow dx="0" dy="18" stdDeviation="20" flood-color="#00474e" flood-opacity=".19"/></filter>
  </defs>
  <rect width="1200" height="630" fill="url(#b)"/>
  <path d="M681 0h519v630H631c88-138 96-268 50-393C653 157 652 69 681 0Z" fill="url(#a)"/>
  <circle cx="1152" cy="69" r="140" fill="#35bcb6" opacity=".26"/>
  <circle cx="730" cy="612" r="170" fill="#47c9a8" opacity=".27"/>

  <image href="${markUri}" x="65" y="58" width="82" height="82"/>
  <text x="160" y="117" fill="#123f45" font-family="Arial, sans-serif" font-size="44" font-weight="800">book<tspan fill="#64b638">easy</tspan><tspan fill="#778080">.ro</tspan></text>
  <text x="69" y="195" fill="#187f83" font-family="Arial, sans-serif" font-size="16" font-weight="700" letter-spacing="3">SERVICII LOCALE · PROGRAMARI ONLINE</text>
  <text x="66" y="282" fill="#123f45" font-family="Arial, sans-serif" font-size="51" font-weight="800">Descopera servicii locale.</text>
  <text x="66" y="349" fill="#138d90" font-family="Arial, sans-serif" font-size="51" font-weight="800">Programeaza-te simplu.</text>
  <text x="69" y="412" fill="#496b71" font-family="Arial, sans-serif" font-size="23">Alege serviciul si ora potrivita.</text>
  <text x="69" y="444" fill="#496b71" font-family="Arial, sans-serif" font-size="23">Totul intr-un singur loc.</text>
  <rect x="68" y="500" width="240" height="59" rx="29.5" fill="#147f84"/>
  <text x="107" y="539" fill="#ffffff" font-family="Arial, sans-serif" font-size="24" font-weight="700">bookeasy.ro</text>

  <g filter="url(#shadow)">
    <rect x="738" y="77" width="410" height="490" rx="26" fill="#ffffff"/>
    <text x="775" y="128" fill="#173f45" font-family="Arial, sans-serif" font-size="24" font-weight="700">Calendar programari</text>
    <rect x="1044" y="97" width="69" height="35" rx="17.5" fill="#e6f5f0"/>
    <text x="1057" y="120" fill="#188887" font-family="Arial, sans-serif" font-size="15" font-weight="700">Sapt.</text>
    <line x1="772" y1="154" x2="1114" y2="154" stroke="#d7e7e4" stroke-width="2"/>
    <text x="783" y="195" fill="#59747a" font-family="Arial, sans-serif" font-size="17">Luni</text>
    <text x="864" y="195" fill="#59747a" font-family="Arial, sans-serif" font-size="17">Marti</text>
    <text x="947" y="195" fill="#59747a" font-family="Arial, sans-serif" font-size="17">Miercuri</text>
    <text x="1054" y="195" fill="#59747a" font-family="Arial, sans-serif" font-size="17">Joi</text>
    <line x1="772" y1="211" x2="1114" y2="211" stroke="#e9f1ef" stroke-width="2"/>
    <line x1="772" y1="296" x2="1114" y2="296" stroke="#e9f1ef" stroke-width="2"/>
    <line x1="772" y1="381" x2="1114" y2="381" stroke="#e9f1ef" stroke-width="2"/>
    <line x1="854" y1="211" x2="854" y2="462" stroke="#e9f1ef" stroke-width="2"/>
    <line x1="937" y1="211" x2="937" y2="462" stroke="#e9f1ef" stroke-width="2"/>
    <line x1="1030" y1="211" x2="1030" y2="462" stroke="#e9f1ef" stroke-width="2"/>
    <rect x="782" y="225" width="65" height="55" rx="9" fill="#d5f5e1" stroke="#7dcf9d"/>
    <text x="791" y="246" fill="#20624a" font-family="Arial, sans-serif" font-size="13" font-weight="700">10:00</text>
    <text x="791" y="266" fill="#20624a" font-family="Arial, sans-serif" font-size="12">Salon</text>
    <rect x="863" y="312" width="66" height="54" rx="9" fill="#e8ddff" stroke="#b699ef"/>
    <text x="872" y="333" fill="#6946a0" font-family="Arial, sans-serif" font-size="13" font-weight="700">11:30</text>
    <text x="872" y="353" fill="#6946a0" font-family="Arial, sans-serif" font-size="12">Masaj</text>
    <rect x="946" y="229" width="76" height="54" rx="9" fill="#dcefff" stroke="#91c1e6"/>
    <text x="956" y="250" fill="#2c638b" font-family="Arial, sans-serif" font-size="13" font-weight="700">14:00</text>
    <text x="956" y="270" fill="#2c638b" font-family="Arial, sans-serif" font-size="12">Clinica</text>
    <rect x="1038" y="314" width="72" height="54" rx="9" fill="#d5f5e1" stroke="#7dcf9d"/>
    <text x="1047" y="335" fill="#20624a" font-family="Arial, sans-serif" font-size="13" font-weight="700">16:30</text>
    <text x="1047" y="355" fill="#20624a" font-family="Arial, sans-serif" font-size="12">Fitness</text>
    <rect x="773" y="477" width="340" height="57" rx="16" fill="#e7f7f2"/>
    <circle cx="807" cy="505" r="17" fill="#6fc687"/>
    <path d="m799 505 5 5 10-11" fill="none" stroke="#ffffff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
    <text x="837" y="511" fill="#176b60" font-family="Arial, sans-serif" font-size="19" font-weight="700">Rezervare confirmata</text>
  </g>
</svg>`

const output = path.join(root, 'public', 'bookeasy-social.png')
await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toFile(output)
console.log(`Created ${output}`)

const businessSvg = svg
  .replace('SERVICII LOCALE · PROGRAMARI ONLINE', 'BOOKEASY PENTRU AFACERI')
  .replace('Descopera servicii locale.', 'Programarile afacerii,')
  .replace('Programeaza-te simplu.', 'intr-un singur loc.')
  .replace('Alege serviciul si ora potrivita.', 'Calendar, echipa si servicii,')
  .replace('Totul intr-un singur loc.', 'organizate in acelasi panou.')
  .replace('width="240" height="59" rx="29.5" fill="#147f84"', 'width="355" height="59" rx="29.5" fill="#147f84"')
  .replace('x="107" y="539" fill="#ffffff" font-family="Arial, sans-serif" font-size="24" font-weight="700">bookeasy.ro</text>', 'x="91" y="538" fill="#ffffff" font-family="Arial, sans-serif" font-size="20" font-weight="700">bookeasy.ro/pentru-afaceri</text>')

const businessOutput = path.join(root, 'public', 'bookeasy-business-social.png')
await sharp(Buffer.from(businessSvg)).png({ compressionLevel: 9 }).toFile(businessOutput)
console.log(`Created ${businessOutput}`)
