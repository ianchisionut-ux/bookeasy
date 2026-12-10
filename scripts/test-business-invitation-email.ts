import assert from 'node:assert/strict'
import {businessInvitationEmail,validInvitationHeader} from '../lib/business-invitation-email'

const invite=businessInvitationEmail({businessName:'Salon <Nou>',offerDescription:'Plan STANDARD & 55 lei/lună',ctaUrl:'https://bookeasy.ro/invitatie-afacere/test',existing:false})
assert.match(invite.html,/bookeasy-invitation-header-wide\.jpg/)
assert.match(invite.html,/max-width:1400px/)
assert.match(invite.html,/Salon &lt;Nou&gt;/)
assert.match(invite.html,/STANDARD &amp; 55/)
assert.match(invite.html,/Vreau să îmi înscriu afacerea/)
assert.match(invite.html,/href="tel:\+40712345002"/)
assert.match(invite.text,/contact@bookeasy\.ro · \+40 712 345 002/)
assert.ok(invite.html.indexOf('Oferta din invitația ta')<invite.html.indexOf('Vreau să îmi înscriu afacerea'))
assert.equal(invite.subject, 'Invitație BookEasy pentru afacerea ta')
assert.match(invite.text,/programa online/)
assert.equal(validInvitationHeader('https://evil.example/banner.jpg'),null)
assert.equal(validInvitationHeader('/api/storage/public/public/invitation-headers/00000000-0000-4000-8000-000000000000.jpg'),'/api/storage/public/public/invitation-headers/00000000-0000-4000-8000-000000000000.jpg')
const personalized = businessInvitationEmail({
  businessName: 'Salon <Nou>',
  offerDescription: 'Oferta selectată',
  ctaUrl: '#',
  existing: false,
  emailSubject: 'Invitație pentru {afacere}',
  emailTitle: 'Bun venit, {afacere}',
  emailMessage: 'Salut!\n\nAi cerut detalii pentru {afacere}.\nApoi: <script>alert(1)</script>',
})
assert.equal(personalized.subject, 'Invitație pentru Salon <Nou>')
assert.match(personalized.html, /Bun venit, Salon &lt;Nou&gt;/)
assert.match(personalized.html, /Salon &lt;Nou&gt;\.<br>Apoi: &lt;script&gt;/)
assert.doesNotMatch(personalized.html, /<script>/)
assert.match(personalized.text, /\n\nAi cerut detalii pentru Salon <Nou>\.\nApoi:/)
assert.match(personalized.text, /Oferta selectată/)
assert.match(personalized.text, /Linkul unic se generează la trimitere/)
assert.doesNotMatch(personalized.html, /invitatie-afacere\//)

const existing = businessInvitationEmail({ businessName: 'Exemplu', offerDescription: 'Planul curent', ctaUrl: '#', existing: true })
assert.match(existing.text, /continua configurarea/)
assert.match(existing.html, /Continuă înrolarea/)
console.log('Business invitation email checks passed.')
