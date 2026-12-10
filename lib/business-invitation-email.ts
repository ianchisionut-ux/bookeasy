import { escapeEmail } from './invitation-mail'

export const DEFAULT_INVITATION_HEADER = '/email/bookeasy-invitation-header-wide.jpg'
export const DEFAULT_INVITATION_SUBJECT = 'Invitație BookEasy pentru afacerea ta'
export const DEFAULT_INVITATION_TITLE = 'Invitație BookEasy'

export function validInvitationHeader(value: string | undefined | null) {
  if (!value) return null
  if (value === DEFAULT_INVITATION_HEADER) return value
  return /^\/api\/storage\/public\/public\/invitation-headers\/[a-f0-9-]{36}\.jpg$/.test(value) ? value : null
}

type BusinessInvitationContent = {
  businessName: string
  offerDescription: string
  ctaUrl: string
  existing: boolean
  headerImageUrl?: string | null
  emailSubject?: string | null
  emailTitle?: string | null
  emailMessage?: string | null
}

export function personalizeInvitationCopy(value: string, businessName: string) {
  const name = businessName.replace(/\s+/gu, ' ').trim() || 'afacerea ta'
  return value.replace(/\{afacere\}/gi, () => name)
}

export function resolveInvitationSubject(subject: string | null | undefined, businessName: string) {
  return personalizeInvitationCopy(subject?.trim() || DEFAULT_INVITATION_SUBJECT, businessName)
}

export function businessInvitationEmail(input: BusinessInvitationContent) {
  const image = validInvitationHeader(input.headerImageUrl) || DEFAULT_INVITATION_HEADER
  const imageUrl = `https://bookeasy.ro${image}`
  const name = input.businessName.replace(/\s+/gu, ' ').trim()
  const subject = resolveInvitationSubject(input.emailSubject, name)
  const title = personalizeInvitationCopy(input.emailTitle?.trim() || DEFAULT_INVITATION_TITLE, name)
  const newBusiness = name
    ? `Te invităm să înscrii afacerea „${name}” pe BookEasy. Clienții se pot programa online, iar tu gestionezi programările într-un singur calendar.`
    : 'Te invităm să îți înscrii afacerea pe BookEasy. Clienții se pot programa online, iar tu gestionezi programările într-un singur calendar.'
  const defaultMessage = input.existing
    ? 'Salut,\n\nPoți continua configurarea afacerii tale în BookEasy folosind invitația de mai jos.'
    : `Salut,\n\n${newBusiness}`
  const message = (input.emailMessage?.trim()
    ? personalizeInvitationCopy(input.emailMessage.trim(), name)
    : defaultMessage).replace(/\r\n?/g, '\n')
  const terms = input.existing
    ? 'Conectează-te cu contul tău BookEasy. Invitația nu schimbă automat planul.'
    : 'La înscriere, alegi parola și accepți condițiile planului.'
  const cta = input.existing ? 'Continuă înrolarea' : 'Vreau să îmi înscriu afacerea'
  const expiry = 'Linkul de înscriere este valabil 24 de ore.'
  const reply = 'Dacă ai întrebări sau nu mai dorești mesaje despre invitație, răspunde la acest email.'
  const preview = input.ctaUrl === '#'
  const fallback = preview ? 'Linkul unic se generează la trimitere.' : `${cta}: ${input.ctaUrl}`
  const text = `${title}\n\n${message}\n\nOferta din invitația ta: ${input.offerDescription}\n\n${terms} ${expiry}\n\n${fallback}\n\n${reply}\n\nEchipa BookEasy · contact@bookeasy.ro · +40 712 345 002`

  const safe = escapeEmail
  const paragraphs = message.split(/\n(?:[ \t]*\n)+/).map(paragraph =>
    `<p style="font-size:16px;line-height:1.55;margin:0 0 14px">${safe(paragraph).replace(/\n/g, '<br>')}</p>`
  ).join('')
  const html = `<!doctype html>
<html lang="ro">
<head><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;background:#f1f7f6;font-family:Arial,Helvetica,sans-serif;color:#243c40">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:16px 8px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:1400px;background:#fff;border-radius:12px;overflow:hidden">
      <tr><td><img src="${safe(imageUrl)}" width="1400" alt="BookEasy" style="display:block;width:100%;height:auto;border:0"></td></tr>
      <tr><td style="padding:24px">
        <h1 style="font-size:25px;line-height:1.2;color:#173d41;margin:0 0 16px">${safe(title)}</h1>
        ${paragraphs}
        <div style="background:#eaf7f4;border-radius:8px;padding:14px;margin:18px 0">
          <strong style="display:block;color:#126f73;margin-bottom:5px">Oferta din invitația ta</strong>
          <span style="font-size:14px;line-height:1.5">${safe(input.offerDescription)}</span>
        </div>
        <p style="font-size:14px;line-height:1.5;color:#536b6f;margin:0 0 16px">${safe(terms)} ${safe(expiry)}</p>
        <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 16px"><tr>
          <td bgcolor="#168e92" style="border-radius:8px"><a href="${safe(input.ctaUrl)}" style="display:inline-block;padding:13px 20px;font-size:15px;font-weight:bold;color:#fff;text-decoration:none">${safe(cta)}</a></td>
        </tr></table>
        ${preview
          ? `<p style="font-size:12px;color:#536b6f">${safe(fallback)}</p>`
          : `<p style="font-size:12px;color:#536b6f;word-break:break-all">Dacă butonul nu funcționează, folosește adresa <a href="${safe(input.ctaUrl)}" style="color:#126f73">${safe(input.ctaUrl)}</a>.</p>`}
      </td></tr>
      <tr><td style="padding:16px 24px;border-top:1px solid #e5efee;color:#536b6f;font-size:13px;line-height:1.5">
        <p style="margin:0 0 8px">${safe(reply)}</p>
        Echipa BookEasy · <a href="mailto:contact@bookeasy.ro" style="color:#126f73">contact@bookeasy.ro</a> · <a href="tel:+40712345002" style="color:#126f73">+40 712 345 002</a>
      </td></tr>
    </table>
  </td></tr></table>
</body></html>`
  return { subject, text, html }
}
