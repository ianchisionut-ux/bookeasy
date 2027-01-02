import {createHash,randomBytes,randomUUID} from 'node:crypto'
import bcrypt from 'bcryptjs'
import {getPlanPrices,formatPlanPrice} from './plan-pricing'
import {FREE_CAMPAIGN_TERMS} from './free-campaign-terms'
import {prisma} from './prisma'
import {launchSignupData, standardSignupData} from './launch-campaign'
import {findPromotion,normalizePromoCode,promotionIsOpen} from './promotion-campaigns'
import {sendInvitationMail} from './invitation-mail'
import {businessInvitationEmail,validInvitationHeader} from './business-invitation-email'
import {archiveSentBusinessInvitation,INVITATION_ARCHIVE_WARNING} from './business-invitation-history'
import { SIGNUP_TERMS_VERSION, type SignupLocale } from './signup-agreement'
import { saveSignupAcceptance, signupSelection, type SignupTrace } from './signup-acceptance'
export class InvitationError extends Error{constructor(message:string,public status=400){super(message)}}

function accountConflictMessage(role:string,businessId:string|null){
 if(role==='STAFF')return 'Adresa are deja un cont de membru al unei afaceri BookEasy. Lista „Afaceri” afișează afacerile, nu toate conturile de utilizator. Pentru un cont de proprietar, folosește o altă adresă.'
 if(role==='SUPER_ADMIN')return 'Adresa are deja un cont de super administrator BookEasy. Acest cont nu apare ca afacere și nu poate accepta invitația de proprietar cu aceeași adresă.'
 if(role==='OWNER'&&!businessId)return 'Adresa are un cont de proprietar fără o afacere asociată. Acest cont nu apare în lista „Afaceri”; contactează echipa BookEasy pentru verificarea contului înainte de a retrimite invitația.'
 return 'Adresa are deja un cont BookEasy incompatibil cu această invitație. Verifică tipul contului înainte de a continua.'
}

export type InvitationPlan = 'FREE' | 'STANDARD' | 'PRO' | 'CAMPAIGN'

type InvitationEmailCopy = { emailSubject?: string; emailTitle?: string; emailMessage?: string }
type StoredInvitationCopy = { emailSubject: string | null; emailTitle: string | null; emailMessage: string | null }
type Invitation = StoredInvitationCopy & {
  id: string; email: string; name: string; offeredPlan: InvitationPlan; promoCode: string | null
  headerImageUrl: string | null; tokenHash: string; expiresAt: Date; acceptedAt: Date | null
  revokedAt: Date | null; deletedAt: Date | null; businessId: string | null; sentAt: Date | null
  attemptedAt: Date; lastError: string | null; createdAt: Date
}
const digest = (token: string) => createHash('sha256').update(token).digest('hex')

function resolveInvitationCopy(copy: InvitationEmailCopy, stored?: StoredInvitationCopy): StoredInvitationCopy {
  return {
    emailSubject: copy.emailSubject === undefined ? stored?.emailSubject ?? null : copy.emailSubject.trim() || null,
    emailTitle: copy.emailTitle === undefined ? stored?.emailTitle ?? null : copy.emailTitle.trim() || null,
    emailMessage: copy.emailMessage === undefined ? stored?.emailMessage ?? null : copy.emailMessage.trim() || null,
  }
}

export async function listInvitations() {
  return prisma.$queryRaw<Omit<Invitation, 'tokenHash' | 'deletedAt' | 'attemptedAt'>[]>`
    SELECT "id","email","name","offeredPlan","promoCode","headerImageUrl","emailSubject","emailTitle","emailMessage",
      "expiresAt","acceptedAt","revokedAt","businessId","sentAt","lastError","createdAt"
    FROM "BusinessInvitation" WHERE "deletedAt" IS NULL ORDER BY "createdAt" DESC LIMIT 200`
}

async function resolveInvitationOffer(
  email: string | undefined,
  requestedPromoCode: string | undefined,
  offeredPlan: InvitationPlan,
  requestedHeaderImageUrl: string | undefined,
) {
  const owner = email ? await prisma.user.findUnique({
    where: { email_accountKind: { email, accountKind: 'BUSINESS' } },
    select: { role: true, businessId: true },
  }) : null
  if (owner && (owner.role !== 'OWNER' || !owner.businessId)) {
    throw new InvitationError(accountConflictMessage(owner.role, owner.businessId), 409)
  }
  if (owner && (requestedPromoCode || offeredPlan !== 'STANDARD')) {
    throw new InvitationError('Pentru un cont existent, schimbă planul din administrarea afacerii.')
  }
  if (offeredPlan === 'CAMPAIGN' && !requestedPromoCode) throw new InvitationError('Alege codul campaniei.')
  if (offeredPlan !== 'CAMPAIGN' && requestedPromoCode) {
    throw new InvitationError('Codul promoțional se folosește doar pentru o invitație de tip Campanie.')
  }

  const headerImageUrl = validInvitationHeader(requestedHeaderImageUrl)
  if (requestedHeaderImageUrl && !headerImageUrl) throw new InvitationError('Antetul invitației nu este valid.')
  const promoCode = requestedPromoCode ? normalizePromoCode(requestedPromoCode) : null
  const campaign = promoCode ? await findPromotion(promoCode) : null
  if (promoCode && (!campaign || !promotionIsOpen(campaign))) {
    throw new InvitationError('Alege un cod promoțional activ înainte de trimiterea invitației.', 409)
  }

  let offerDescription: string
  if (owner) {
    offerDescription = 'Invitația nu modifică planul afacerii existente.'
  } else if (campaign) {
    const months = campaign.freeMonths === 1 ? 'lună gratuită' : 'luni gratuite'
    offerDescription = campaign.freeUntilNotice
      ? `Campania ${campaign.code}: ${FREE_CAMPAIGN_TERMS}`
      : `Invitația include campania ${campaign.code}: ${campaign.freeMonths} ${months} după configurare și acces PRO cât timp campania este activă. După oferta gratuită, tariful este de ${formatPlanPrice(campaign.regularMinor)}. Oferta se aplică doar dacă o accepți în formular.`
  } else if (offeredPlan === 'FREE') {
    offerDescription = 'Invitația oferă acces la planul FREE, fără abonament lunar.'
  } else {
    const prices = await getPlanPrices()
    const amount = offeredPlan === 'PRO' ? prices.proMinor : prices.standardMinor
    offerDescription = amount === null ? 'Plan PRO cu ofertă personalizată.' :
      'Plan ' + offeredPlan + ' pentru ' + (offeredPlan === 'PRO' ? 'până la 10' : '1–3') + ' profesioniști. Primele 30 de zile de la finalizarea configurării sunt gratuite, apoi ' + formatPlanPrice(amount) + '. Fără card și fără debitare automată. Pentru clinici, prețul se stabilește separat.'
  }
  return { owner, promoCode, headerImageUrl, offerDescription }
}

function renderInvitation(
  name: string,
  offer: Awaited<ReturnType<typeof resolveInvitationOffer>>,
  copy: StoredInvitationCopy,
  ctaUrl: string,
) {
  const content = businessInvitationEmail({
    businessName: name,
    offerDescription: offer.offerDescription,
    ctaUrl,
    existing: Boolean(offer.owner),
    headerImageUrl: offer.headerImageUrl,
    emailSubject: copy.emailSubject ?? undefined,
    emailTitle: copy.emailTitle ?? undefined,
    emailMessage: copy.emailMessage ?? undefined,
  })
  if (content.subject.length > 160 || /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/u.test(content.subject)) {
    throw new InvitationError('Subiectul complet trebuie să aibă cel mult 160 de caractere, pe un singur rând.')
  }
  return content
}

export async function previewBusinessInvitation(
  email: string | undefined,
  name = '',
  requestedPromoCode?: string,
  offeredPlan: InvitationPlan = 'STANDARD',
  requestedHeaderImageUrl?: string,
  copy: InvitationEmailCopy = {},
) {
  const offer = await resolveInvitationOffer(email, requestedPromoCode, offeredPlan, requestedHeaderImageUrl)
  const [stored] = email ? await prisma.$queryRaw<StoredInvitationCopy[]>`
    SELECT "emailSubject","emailTitle","emailMessage" FROM "BusinessInvitation" WHERE "email"=${email}` : []
  return renderInvitation(name, offer, resolveInvitationCopy(copy, stored), '#')
}

export async function sendBusinessInvitation(
  email: string,
  name = '',
  requestedPromoCode?: string,
  offeredPlan: InvitationPlan = 'STANDARD',
  requestedHeaderImageUrl?: string,
  copy: InvitationEmailCopy = {},
) {
  if (!process.env.RESEND_API_KEY) throw new InvitationError('Trimiterea emailurilor nu este configurată.', 503)
  const offer = await resolveInvitationOffer(email, requestedPromoCode, offeredPlan, requestedHeaderImageUrl)
  const token = randomBytes(32).toString('hex')
  const hash = digest(token)
  const id = randomUUID()
  const expires = new Date(Date.now() + 24 * 60 * 60 * 1000)
  const { invitation, content: { subject, ...content } } = await prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`invitation:${email}`}))`
    const [old] = await tx.$queryRaw<Invitation[]>`SELECT * FROM "BusinessInvitation" WHERE "email"=${email}`
    if (old?.attemptedAt && Date.now() - old.attemptedAt.getTime() < 60_000) {
      throw new InvitationError('Așteaptă un minut înainte să retrimiți invitația.', 429)
    }
    const resolvedCopy = resolveInvitationCopy(copy, old)
    const content = renderInvitation(name, offer, resolvedCopy, `https://bookeasy.ro/invitatie-afacere/${token}`)
    const { emailSubject, emailTitle, emailMessage } = resolvedCopy
    const { promoCode, headerImageUrl, owner } = offer
    if (old) {
      await tx.$executeRaw`UPDATE "BusinessInvitation"
        SET "name"=${name},"offeredPlan"=${offeredPlan},"promoCode"=${promoCode},"headerImageUrl"=${headerImageUrl},
          "emailSubject"=${emailSubject},"emailTitle"=${emailTitle},"emailMessage"=${emailMessage},
          "tokenHash"=${hash},"expiresAt"=${expires},"acceptedAt"=NULL,"revokedAt"=NULL,"deletedAt"=NULL,
          "businessId"=${owner?.businessId ?? null},"lastError"=NULL,"sentAt"=NULL,"attemptedAt"=clock_timestamp()
        WHERE "id"=${old.id}`
      return { invitation: old.id, content }
    }
    await tx.$executeRaw`INSERT INTO "BusinessInvitation"
      ("id","email","name","offeredPlan","promoCode","headerImageUrl","emailSubject","emailTitle","emailMessage","tokenHash","expiresAt","businessId")
      VALUES (${id},${email},${name},${offeredPlan},${promoCode},${headerImageUrl},${emailSubject},${emailTitle},${emailMessage},${hash},${expires},${owner?.businessId ?? null})`
    return { invitation: id, content }
  })

  let providerEmailId: string
  try {
    providerEmailId = await sendInvitationMail({
      to: email, subject, message: '', content, idempotencyKey: `business-invite/${invitation}/${hash}`,
    })
  } catch {
    await prisma.$executeRaw`UPDATE "BusinessInvitation"
      SET "lastError"='Trimiterea emailului nu a fost confirmată. Poți retrimite invitația.'
      WHERE "id"=${invitation} AND "tokenHash"=${hash}`
    throw new InvitationError('Invitația a fost salvată, dar trimiterea emailului nu a fost confirmată. Poți retrimite după un minut.', 503)
  }

  const sentAt = new Date()
  try {
    await prisma.$executeRaw`UPDATE "BusinessInvitation" SET "sentAt"=${sentAt},"lastError"=NULL
      WHERE "id"=${invitation} AND "tokenHash"=${hash}`
  } catch (error) {
    console.error('Invitation accepted by Resend but status update failed', providerEmailId, error)
    throw new InvitationError('Resend a acceptat invitația, dar statusul nu a putut fi salvat. Nu o retrimite înainte de verificare.', 503)
  }
  try {
    await archiveSentBusinessInvitation({ providerEmailId, recipient: email, subject, content, sentAt })
  } catch (error) {
    console.error('Invitation sent but local sent-mail archive failed', providerEmailId, error)
    await prisma.$executeRaw`UPDATE "BusinessInvitation" SET "lastError"=${INVITATION_ARCHIVE_WARNING}
      WHERE "id"=${invitation} AND "tokenHash"=${hash}`.catch(() => {})
  }
  return invitation
}

export async function invitationDetails(token:string){
 if(!/^[a-f0-9]{64}$/.test(token))return null
 const rows=await prisma.$queryRaw<Invitation[]>`SELECT * FROM "BusinessInvitation" WHERE "tokenHash"=${digest(token)} LIMIT 1`,row=rows[0]
 if(!row||row.deletedAt||row.revokedAt||row.acceptedAt||row.expiresAt<=new Date())return null
 const owner=await prisma.user.findUnique({where:{email_accountKind:{email:row.email,accountKind:'BUSINESS'}},select:{role:true}})
 if(owner?.role&&owner.role!=='OWNER')return null
 return {email:row.email,name:row.name,offeredPlan:row.offeredPlan,promoCode:row.promoCode,prices:await getPlanPrices(),existing:Boolean(owner),expiresAt:row.expiresAt.toISOString()}
}
export async function acceptBusinessInvitation(token:string,input:{password?:string;acceptTerms?:boolean;promoCode?:string;acceptPromo?:boolean;offerVersion?:string;planPriceVersion?:string;termsVersion?:string;acceptSpecialClauses?:boolean;locale?:SignupLocale},trace:SignupTrace){
 if(!/^[a-f0-9]{64}$/.test(token))throw new InvitationError('Invitația nu este validă.')
 const password=input.password?await bcrypt.hash(input.password,12):null
 return prisma.$transaction(async tx=>{
  const rows=await tx.$queryRaw<Invitation[]>`SELECT * FROM "BusinessInvitation" WHERE "tokenHash"=${digest(token)} FOR UPDATE`,row=rows[0]
  if(!row||row.deletedAt||row.revokedAt||row.acceptedAt||row.expiresAt<=new Date())throw new InvitationError('Invitația a expirat sau a fost deja folosită. Cere o invitație nouă.')
  const owner=await tx.user.findUnique({where:{email_accountKind:{email:row.email,accountKind:'BUSINESS'}}})
  if(owner){if(owner.role!=='OWNER'||!owner.businessId)throw new InvitationError(accountConflictMessage(owner.role,owner.businessId),409);await tx.user.update({where:{id:owner.id},data:{emailVerifiedAt:new Date()}});await tx.$executeRaw`UPDATE "BusinessInvitation" SET "acceptedAt"=clock_timestamp(),"businessId"=${owner.businessId} WHERE "id"=${row.id}`;return {existing:true}}
  if(!password||!input.acceptTerms)throw new InvitationError('Alege parola și acceptă condițiile abonamentului.')
  if(input.termsVersion!==SIGNUP_TERMS_VERSION)throw new InvitationError('Termenii s-au actualizat. Reîncarcă pagina și verifică oferta.',409)
  if(!input.acceptSpecialClauses)throw new InvitationError('Confirmă separat clauzele privind suspendarea, răspunderea și legea aplicabilă.')
  if(row.offeredPlan==='CAMPAIGN'&&normalizePromoCode(input.promoCode??'')!==row.promoCode)throw new InvitationError('Codul promoțional din invitație nu poate fi modificat.')
  if(row.offeredPlan!=='CAMPAIGN'&&input.promoCode)throw new InvitationError('Planul din invitație nu poate fi modificat prin cod promoțional.')
  const prices=await getPlanPrices(tx)
  if((row.offeredPlan==='STANDARD'||row.offeredPlan==='PRO')&&input.planPriceVersion!==prices.version)throw new InvitationError('Tarifele s-au actualizat. Reîncarcă pagina și verifică oferta.',409)
  const offer = row.offeredPlan === 'CAMPAIGN'
    ? await launchSignupData(row.promoCode ?? undefined, tx, input.offerVersion ?? '')
    : row.offeredPlan === 'FREE'
      ? { planName: 'Free', billingStatus: 'GRATUIT' as const, billingAmount: 0, billingSubtotal: 0, launchEnrollment: undefined }
      : row.offeredPlan === 'PRO' && prices.proMinor == null
        ? { planName: 'Pro', billingStatus: 'NEPLATIT' as const, billingAmount: null, billingSubtotal: null, launchEnrollment: undefined }
        : { ...standardSignupData(row.offeredPlan === 'PRO' ? prices.proMinor! : prices.standardMinor, row.offeredPlan === 'PRO' ? 'PRO' : 'STANDARD'), launchEnrollment: undefined }
  if(offer.launchEnrollment&&!input.acceptPromo)throw new InvitationError('Acceptă condițiile codului promoțional.')
  const business=await tx.business.create({select:signupSelection,data:{name:row.name||'Afacerea mea',slug:'afacere-'+randomBytes(6).toString('hex'),category:'SALON',categoryLocked:false,publicListed:false,onboardingStep:1,onboardingDone:false,...offer,smsGatewayEnabled:true,users:{create:{email:row.email,password,role:'OWNER',emailVerificationRequired:true,emailVerifiedAt:new Date()}}}})
  await saveSignupAcceptance(tx, business, 'INVITATION', {
    locale: input.locale ?? 'ro', plan: row.offeredPlan, campaign: offer.launchEnrollment?.create,
    promoCode: row.promoCode ?? undefined,
    monthlyMinor: offer.billingAmount === null ? null : Math.round(offer.billingAmount * 100),
    priceVersion: row.offeredPlan === 'CAMPAIGN' ? input.offerVersion! : row.offeredPlan === 'FREE' ? 'FREE' : prices.version,
  }, trace)
  await tx.$executeRaw`UPDATE "BusinessInvitation" SET "acceptedAt"=clock_timestamp(),"businessId"=${business.id} WHERE "id"=${row.id}`
  return {existing:false}
 },{timeout:20000})
}
