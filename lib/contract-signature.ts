import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import { MAX_POINTS, MAX_STROKES, type SignaturePoint } from './contract-signing-text'
import { getClientIp } from './rate-limit'

const point = z.tuple([z.number().int().min(0).max(600), z.number().int().min(0).max(220)])
const signingData = z.object({
  type: z.enum(['SERVICES', 'DPA']),
  documentHash: z.string().regex(/^[a-f0-9]{64}$/),
  signerName: z.string().trim().min(3).max(120),
  signerRole: z.string().trim().min(2).max(120),
  confirmed: z.literal(true),
  mandateVerified: z.literal(true).optional(),
  mandateReference: z.string().trim().min(5).max(160).refine(value =>
    !/[\u0000-\u001f]/.test(value) && !/\d{13}/.test(value.replace(/[^\d]/g, ''))).optional(),
  strokes: z.array(z.array(point).min(2).max(MAX_POINTS)).min(1).max(MAX_STROKES),
})

export const signatureRequest = z.discriminatedUnion('action', [
  signingData.extend({ action: z.literal('request-code') }).strict(),
  signingData.extend({
    action: z.literal('sign'),
    challengeId: z.string().regex(/^[a-f0-9]{32}$/),
    code: z.string().regex(/^\d{6}$/),
  }).strict(),
])

// Only validated numeric points are rendered. A pasted image, a tap or an
// invisible trace cannot become the recorded signature. No device biometrics.
export function signatureDrawing(strokes: SignaturePoint[][]) {
  const points = strokes.flat()
  if (points.length > MAX_POINTS || points.length < 4) return null
  let length = 0, extent = 0
  for (const stroke of strokes) {
    for (let i = 1; i < stroke.length; i++) {
      const [x,y] = stroke[i]
      length += Math.hypot(x - stroke[i-1][0], y - stroke[i-1][1])
      extent = Math.max(extent, Math.hypot(x - stroke[0][0], y - stroke[0][1]))
    }
  }
  if (length < 30 || extent < 12) return null
  const path = strokes.map(stroke => 'M' + stroke.map(([x, y]) => x + ',' + y).join(' ')).join(' ')
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="220" viewBox="0 0 600 220"><path d="' + path + '" fill="none" stroke="#1d3440" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  return 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64')
}

export function signingMetadata(request: Request) {
  return {
    ip: getClientIp(request),
    userAgent: request.headers.get('user-agent')?.slice(0, 500) || null,
  }
}

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex')

export function contractMac(purpose: 'otp' | 'proof', fields: unknown[]) {
  const secret = process.env.ENCRYPTION_KEY
  if (!secret || !/^[a-f0-9]{64}$/i.test(secret)) throw Error('Cheia pentru contracte este indisponibilă.')
  const key = createHmac('sha256', Buffer.from(secret, 'hex')).update('bookeasy/contracts/v1/' + purpose).digest()
  return createHmac('sha256', key).update(JSON.stringify(fields)).digest('hex')
}

export function matchesMac(stored: string, actual: string) {
  return /^[a-f0-9]{64}$/.test(stored) && timingSafeEqual(Buffer.from(stored, 'hex'), Buffer.from(actual, 'hex'))
}
