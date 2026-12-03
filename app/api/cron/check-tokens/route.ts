import { googleBusinessCredentials, refreshGoogleBusinessToken } from '@/lib/google-business-oauth'
import { NextRequest, NextResponse } from 'next/server'
import { isAuthorizedCronRequest } from '@/lib/cron-auth'
import { prisma } from '@/lib/prisma'
import { sendAlertEmail } from '@/lib/email'
import { decrypt, encrypt } from '@/lib/crypto'

const WARNING_WINDOW_DAYS = 5

export async function GET(req: NextRequest) {
  if (!isAuthorizedCronRequest(req)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

  const now = new Date()
  const warningThreshold = new Date(now.getTime() + WARNING_WINDOW_DAYS * 24 * 60 * 60 * 1000)

  const channels = await prisma.channel.findMany({
    where: { status: { in: ['ACTIVE', 'EXPIRING_SOON', 'EXPIRED'] }, expiresAt: { not: null, lte: warningThreshold } },
    include: { business: { include: { users: { where: { role: 'OWNER' } } } } },
  })

  const results = { expired: 0, expiringSoon: 0, autoRefreshed: 0, alertsSent: 0, alertsFailed: 0 }

  for (const channel of channels) {
    if (channel.type === 'GOOGLE_BUSINESS' && channel.refreshToken && googleBusinessCredentials()) {
      try {
        const refreshed = await tryRefreshGoogleToken(channel.id, channel.refreshToken)
        if (refreshed) {
          results.autoRefreshed++
          continue
        }
      } catch (error) {
        // Tokenurile criptate cu cheia veche necesită reconectarea contului.
        console.error('[check-tokens] Reconectare Google necesară:', channel.id, error)
      }
    }

    if (channel.type === 'INSTAGRAM' && channel.authProvider === 'instagram' && channel.expiresAt! > now) {
      try {
        const url = new URL('https://graph.instagram.com/refresh_access_token')
        url.search = new URLSearchParams({ grant_type: 'ig_refresh_token', access_token: decrypt(channel.accessToken) }).toString()
        const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(15000) })
        const token = await response.json()
        if (response.ok && token.access_token && Number.isFinite(token.expires_in) && token.expires_in > 0) {
          await prisma.channel.update({ where: { id: channel.id }, data: { accessToken: encrypt(token.access_token), expiresAt: new Date(Date.now() + token.expires_in * 1000), status: 'ACTIVE', expiryAlertSentFor: null, expiryAlertSentStatus: null } })
          results.autoRefreshed++
          continue
        }
      } catch { console.error('[check-tokens] Instagram refresh failed', { channelId: channel.id }) }
    }
    const isExpired = channel.expiresAt! <= now
    const newStatus = isExpired ? 'EXPIRED' : 'EXPIRING_SOON'
    const owner = channel.business.users[0]
    const alertAlreadySent = channel.expiryAlertSentStatus === newStatus
      && channel.expiryAlertSentFor?.getTime() === channel.expiresAt!.getTime()
    if (!owner || alertAlreadySent) {
      if (channel.status !== newStatus) {
        await prisma.channel.updateMany({ where: { id: channel.id, expiresAt: channel.expiresAt, status: channel.status }, data: { status: newStatus } })
      }
      continue
    }

    // A lease prevents concurrent cron invocations from sending the same alert.
    // A failed send leaves sentFor untouched and becomes retryable after release.
    const leaseUntil = new Date(Date.now() + 5 * 60_000)
    const claimed = await prisma.channel.updateMany({
      where: {
        id: channel.id, expiresAt: channel.expiresAt, status: channel.status,
        OR: [{ expiryAlertLeaseUntil: null }, { expiryAlertLeaseUntil: { lte: now } }],
      },
      data: { status: newStatus, expiryAlertLeaseUntil: leaseUntil },
    })
    if (claimed.count !== 1) continue
    if (channel.status !== newStatus) isExpired ? results.expired++ : results.expiringSoon++

    const daysLeft = Math.ceil((channel.expiresAt!.getTime() - now.getTime()) / (24 * 60 * 60 * 1000))
    try {
      await sendAlertEmail({
        to: owner.email,
        subject: isExpired ? `Canalul ${channel.type} nu mai funcționează` : `Canalul ${channel.type} expiră în ${daysLeft} zile`,
        businessName: channel.business.name,
        channelType: channel.type,
        isExpired,
        daysLeft,
        reconnectUrl: `${process.env.APP_URL}/dashboard/canale`,
        requireDelivery: true,
      })
      await prisma.channel.updateMany({
        where: { id: channel.id, expiresAt: channel.expiresAt, expiryAlertLeaseUntil: leaseUntil },
        data: { expiryAlertSentFor: channel.expiresAt, expiryAlertSentStatus: newStatus, expiryAlertLeaseUntil: null },
      })
      results.alertsSent++
    } catch (error) {
      await prisma.channel.updateMany({
        where: { id: channel.id, expiresAt: channel.expiresAt, expiryAlertLeaseUntil: leaseUntil },
        data: { expiryAlertLeaseUntil: null },
      }).catch(() => null)
      results.alertsFailed++
      console.error('[check-tokens] Alertă netrimisă:', channel.id, error)
    }
  }

  return NextResponse.json({ checked: channels.length, ...results })
}

async function tryRefreshGoogleToken(channelId: string, refreshTokenEncrypted: string) {
  const refreshToken = decrypt(refreshTokenEncrypted)

  const data = await refreshGoogleBusinessToken(refreshToken)

  await prisma.channel.update({
    where: { id: channelId },
    data: {
      accessToken: encrypt(data.access_token),
      expiresAt: new Date(Date.now() + data.expires_in * 1000),
      status: 'ACTIVE',
      expiryAlertSentFor: null,
      expiryAlertSentStatus: null,
    },
  })

  return true
}
