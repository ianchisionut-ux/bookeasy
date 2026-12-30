import { Resend } from 'resend'

function escapeHtml(value: string) {
  const entities: Record<string, string> = {
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }
  return value.replace(/[&<>"']/g, (character) => entities[character])
}

let resendClient: Resend | null = null

function getResend() {
  if (!resendClient) {
    if (!process.env.RESEND_API_KEY) {
      throw new Error('RESEND_API_KEY nu e setat — email-urile de alertă nu pot fi trimise.')
    }
    resendClient = new Resend(process.env.RESEND_API_KEY)
  }
  return resendClient
}

const CHANNEL_LABELS: Record<string, string> = {
  WHATSAPP: 'WhatsApp',
  INSTAGRAM: 'Instagram',
  FACEBOOK: 'Facebook Messenger',
  GOOGLE_BUSINESS: 'Google Business Profile',
}

export async function sendAccessRequestNotification({
  name,
  businessName,
  email,
  phone,
  category,
  message,
}: {
  name: string
  businessName: string
  email: string
  phone: string
  category: string | null
  message: string | null
}) {
  if (!process.env.RESEND_API_KEY) {
    console.warn('RESEND_API_KEY lipsește — sar peste notificarea de cerere de acces.')
    return
  }

  const to = process.env.ADMIN_NOTIFICATION_EMAIL
  if (!to) {
    console.warn('ADMIN_NOTIFICATION_EMAIL lipsește — sar peste notificarea de cerere de acces.')
    return
  }

  await getResend().emails.send({
    from: 'bookeasy.ro <noreply@bookeasy.ro>',
    replyTo: 'contact@bookeasy.ro',
    to,
    subject: `Cerere de acces nouă — ${businessName}`,
    html: `
      <p>Cerere nouă de pe homepage:</p>
      <ul>
        <li><strong>Nume:</strong> ${escapeHtml(name)}</li>
        <li><strong>Afacere:</strong> ${escapeHtml(businessName)}</li>
        <li><strong>Categorie:</strong> ${escapeHtml(category ?? '—')}</li>
        <li><strong>Email:</strong> ${escapeHtml(email)}</li>
        <li><strong>Telefon:</strong> ${escapeHtml(phone)}</li>
        ${message ? `<li><strong>Mesaj:</strong> ${escapeHtml(message)}</li>` : ''}
      </ul>
      <p><a href="${process.env.APP_URL}/superadmin/cereri">Vezi toate cererile</a></p>
    `,
  })
}

export async function sendUnconfirmedBookingAlert({
  to,
  businessName,
  customerName,
  customerPhone,
  serviceName,
  startAt,
}: {
  to: string
  businessName: string
  customerName: string
  customerPhone: string
  serviceName: string
  startAt: Date
}) {
  if (!process.env.RESEND_API_KEY) {
    throw new Error('RESEND_API_KEY lipsește — alerta de rezervare neconfirmată nu a fost trimisă.')
  }

  const time = startAt.toLocaleString('ro-RO', { dateStyle: 'medium', timeStyle: 'short', hour12: false, timeZone: 'Europe/Bucharest' })

  const { error } = await getResend().emails.send({
    from: 'Notificări <alerte@bookeasy.ro>',
    to,
    subject: `Rezervare neconfirmată — ${customerName}, ${time}`,
    html: `
      <p>Salut,</p>
      <p>I-am cerut lui <strong>${escapeHtml(customerName)}</strong> (${escapeHtml(customerPhone)}) să confirme programarea pentru
      <strong>${escapeHtml(serviceName)}</strong>, la ${escapeHtml(businessName)}, pe ${time} — dar nu a răspuns încă, iar ora se apropie.</p>
      <p>Poate fi util să-l suni direct, ca să confirmi că vine.</p>
    `,
  })
  if (error) throw new Error(`Resend a respins alerta: ${error.message}`)
}

export async function sendAlertEmail({
  to,
  subject,
  businessName,
  channelType,
  isExpired,
  daysLeft,
  reconnectUrl,
  requireDelivery = false,
}: {
  to: string
  subject: string
  businessName: string
  channelType: string
  isExpired: boolean
  daysLeft: number
  reconnectUrl: string
  requireDelivery?: boolean
}) {
  if (!process.env.RESEND_API_KEY) {
    if (requireDelivery) throw new Error('RESEND_API_KEY lipsește — email-ul de alertă nu a fost trimis.')
    console.warn('RESEND_API_KEY lipsește — sar peste trimiterea email-ului de alertă.')
    return
  }

  const { error } = await getResend().emails.send({
    from: 'Notificări <alerte@bookeasy.ro>',
    to,
    subject,
    html: `
      <p>Salut,</p>
      <p>${
        isExpired
          ? `Conexiunea ${escapeHtml(businessName)} cu <strong>${escapeHtml(CHANNEL_LABELS[channelType] ?? channelType)}</strong> a expirat sau nu e conectată. Botul nu mai poate primi sau răspunde la mesaje pe acest canal.`
          : `Conexiunea ${escapeHtml(businessName)} cu <strong>${escapeHtml(CHANNEL_LABELS[channelType] ?? channelType)}</strong> expiră în ${daysLeft} zile.`
      }</p>
      <p><a href="${reconnectUrl}">Reconectează canalul</a> ca să nu pierzi rezervări.</p>
    `,
  })
  if (error && requireDelivery) throw new Error(`Resend a respins alerta: ${error.message}`)
}

export async function sendBillingDueEmail({ to, businessName, amount, dueAt, idempotencyKey }: { to: string; businessName: string; amount: number | null; dueAt: Date; idempotencyKey?: string }) {
  if (!process.env.RESEND_API_KEY) throw new Error('RESEND_API_KEY lipsește — notificarea de scadență nu a fost trimisă.')
  const date = dueAt.toLocaleDateString('ro-RO', { timeZone: 'Europe/Bucharest' })
  const { error } = await getResend().emails.send({
    from: 'Facturare bookeasy.ro <noreply@bookeasy.ro>', replyTo: 'contact@bookeasy.ro', to,
    subject: `Abonamentul BookEasy a ajuns la scadență — ${businessName}`,
    html: `<p>Salut,</p><p>Factura pentru abonamentul <strong>${escapeHtml(businessName)}</strong>${amount === null ? '' : `, în valoare de <strong>${amount.toLocaleString('ro-RO')} RON</strong>`}, a ajuns la scadență în ${date}.</p><p>Factura poate fi descărcată din <a href="${process.env.APP_URL}/dashboard/setari">Setări → Abonament</a>.</p><p>Contul se suspendă automat dacă plata nu este înregistrată în 15 zile de la scadență.</p>`,
  }, idempotencyKey ? { idempotencyKey } : undefined)
  if (error) throw new Error(`Resend a respins notificarea de scadență: ${error.message}`)
}
