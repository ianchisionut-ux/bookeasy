import type { ContractSignature, Prisma } from '@prisma/client'
import { randomBytes, randomInt } from 'node:crypto'
import { type NextRequest, NextResponse } from 'next/server'
import { auth } from './auth'
import { auth as businessAuth } from './business-auth'
import { prisma } from './prisma'
import { company } from './company'
import { rateLimit } from './rate-limit'
import { buildContractDocument, contractMissingFields, documentHash } from './business-contracts'
import { contractMac, matchesMac, sha256, signatureDrawing, signatureRequest, signingMetadata } from './contract-signature'
import { MANDATE_DECLARATION, SIGNING_DECLARATION } from './contract-signing-text'
import { type ContractParty, saveContractProof, verifyContractProofs } from './contract-proof'
import { deliverFinalCopies, sendSigningCode } from './contract-mail'

type Target = { id: string; contractId: string }
type Reader = Pick<Prisma.TransactionClient,'business' | 'user' | 'contractSignature' | '$queryRaw'>
type Actor = { businessId: string; userId: string; email: string; party: ContractParty }
const fail = (error: string, status = 400) => NextResponse.json({error}, {status})
const forbidden = () => fail('Conectează-te cu contul autorizat să semneze acest document.', 403)
const conflict = () => fail('Documentul sau datele juridice s-au schimbat. Reîncarcă pagina și recitește exemplarul.', 409)
const tooMany = () => fail('Prea multe solicitări. Încearcă din nou mai târziu.', 429)

async function currentActor(db: Reader, actor: Actor) {
  const account = await db.user.findUnique({where:{id:actor.userId}, select:{email:true,role:true,businessId:true}})
  return account?.email === actor.email && (actor.party === 'CUSTOMER'
    ? account.role === 'OWNER' && account.businessId === actor.businessId
    : account.role === 'SUPER_ADMIN')
}

async function signer(target: Target | undefined): Promise<Actor | null> {
  const session = await (target ? auth() : businessAuth())
  const { userId, businessId, role, isSuperAdmin, isImpersonatingBusiness } = (session ?? {}) as any
  const email = session?.user?.email
  if (!userId || !email || isImpersonatingBusiness) return null
  if (target) return isSuperAdmin && role === 'SUPER_ADMIN' ? {businessId:target.id, userId, email, party:'PROVIDER'} : null
  return businessId && role === 'OWNER' && !isSuperAdmin ? {businessId,userId,email,party:'CUSTOMER'} : null
}

// Both the code request and the final transaction check the signer, commercial
// snapshot and any prior proof. An OTP cannot be used with a different drawing.
export async function handleSigning(req: NextRequest, target?: Target) {
  try {
    if (req.headers.get('origin') !== req.nextUrl.origin) return forbidden()
    const actor = await signer(target)
    if (!actor) return forbidden()
    const { userId, businessId, email, party } = actor
    if (!(await rateLimit('contract-post:' + userId, 60, 3600_000)).allowed) return tooMany()
    const raw = await req.text()
    if (raw.length > 42000) return fail('Desenul este prea mare. Încearcă din nou.')
    const result = signatureRequest.safeParse(JSON.parse(raw || 'null'))
    if (!result.success) return fail('Verifică semnătura, declarațiile și codul de confirmare.')
    const data = result.data
    if (target ? (!data.mandateVerified || !data.mandateReference) : (data.mandateVerified || data.mandateReference)) {
      return fail('Verifică dreptul de reprezentare și completează referința justificativă.')
    }
    const drawing = signatureDrawing(data.strokes)
    if (!drawing) return fail('Desenează o semnătură vizibilă.')
    const { type, signerName, signerRole, documentHash: hash } = data
    const scope = sha256(JSON.stringify([businessId, userId, party, type, target?.contractId]))
    const challengeMac = (challengeId: string, code: string) => contractMac('otp', [
      scope, email, hash, signerName, signerRole, sha256(drawing), SIGNING_DECLARATION,
      target ? MANDATE_DECLARATION : null, data.mandateReference, challengeId, code,
    ])
    async function check(db: Reader) {
      if (!(await currentActor(db, actor!))) return {error:forbidden()}
      const b = await db.business.findUnique({ where: {id:businessId} })
      if (!b || !b.accountActive || contractMissingFields(b, type).length) return {error:conflict()}
      const name = target ? company.representativeName : b.contractRepresentativeName
      const role = target ? company.representativeRole : b.contractRepresentativeRole?.trim() || (b.billingClientType === 'PF' ? 'Titular' : '')
      if (name?.trim() !== signerName || role?.trim() !== signerRole) return {error:conflict()}
      const document = buildContractDocument(b, type)
      if (documentHash(document) !== hash) return {error:conflict()}
      const prior = await db.contractSignature.findUnique({where:{businessId_type_documentHash:{businessId, type, documentHash:hash}}})
      if (!target && prior) return {error:fail('Această versiune a fost deja semnată.',409)}
      if (target) {
        if (!prior || prior.id !== target.contractId || prior.providerSignedAt) return {error:conflict()}
        const proof = await verifyContractProofs(db, prior)
        if (!proof.valid || !proof.customerSeal) return {error:conflict()}
        return { document, businessName:b.name, customerSeal:proof.customerSeal }
      }
      return {document,businessName:b.name,customerSeal:null}
    }

    if (data.action === 'request-code') {
      if (!(await rateLimit('contract-code-wait:' + scope, 1, 60_000)).allowed)
        return fail('Așteaptă un minut înainte de a cere un alt cod.',429)
      if (!(await rateLimit('contract-code:' + userId, 12, 3600_000)).allowed) return tooMany()
      const current = await check(prisma)
      if (current.error) return current.error
      const challengeId = randomBytes(16).toString('hex')
      const code = String(randomInt(1000000)).padStart(6,'0')
      const codeHash = challengeMac(challengeId, code)
      await prisma.$executeRaw`DELETE FROM "ContractSigningChallenge" WHERE "expiresAt" <= clock_timestamp()`
      await prisma.$executeRaw`INSERT INTO "ContractSigningChallenge" ("scope","businessId","challengeId","codeHash","expiresAt")
        VALUES (${scope}, ${businessId}, ${challengeId}, ${codeHash}, clock_timestamp() + interval '10 minutes')
        ON CONFLICT ("scope") DO UPDATE SET "challengeId"=EXCLUDED."challengeId","codeHash"=EXCLUDED."codeHash",
          "expiresAt"=EXCLUDED."expiresAt","attempts"=0`
      try { await sendSigningCode(email,type,code,challengeId,current.businessName,hash) }
      catch {
        await prisma.$executeRaw`DELETE FROM "ContractSigningChallenge" WHERE "challengeId"=${challengeId}`
        return fail('Nu am putut trimite codul. Documentul nu a fost semnat.',503)
      }
      return NextResponse.json({challengeId}, {headers:{'Cache-Control':'no-store'}})
    }

    const { challengeId, code } = data
    const metadata = signingMetadata(req)
    const outcome = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT "id" FROM "Business" WHERE "id"=${businessId} FOR UPDATE`
      // UPDATE takes a row lock. Return a result instead of throwing on a
      // mismatch so failed attempts are committed even on concurrent requests.
      const [challenge] = await tx.$queryRaw<{codeHash:string}[]>`UPDATE "ContractSigningChallenge"
        SET "attempts"="attempts"+1 WHERE "scope"=${scope} AND "challengeId"=${challengeId}
        AND "expiresAt">clock_timestamp() AND "attempts"<5 RETURNING "codeHash"`
      if (!challenge || !matchesMac(challenge.codeHash, challengeMac(challengeId,code)))
        return {error:fail('Cod incorect, expirat sau folosit. După cinci încercări cere alt cod.')}
      const current = await check(tx)
      if (current.error) return {error:current.error}
      await tx.$executeRaw`DELETE FROM "ContractSigningChallenge" WHERE "challengeId"=${challengeId}`
      let signed: ContractSignature
      if (target) {
        signed = await tx.contractSignature.update({
          where: {id:target.contractId,businessId,providerSignedAt:null}, data:{
            providerSignature:drawing,providerSignerName:signerName,providerUserId:userId,providerEmail:email,
            providerSignedAt:new Date(),providerIp:metadata.ip,providerUserAgent:metadata.userAgent,
          },
        })
      } else {
        signed = await tx.contractSignature.create({data:{
          businessId,type,version:current.document.version,document:current.document,documentHash:hash,
          customerSignature:drawing,customerSignerName:signerName,customerUserId:userId,customerEmail:email,
          customerIp:metadata.ip,customerUserAgent:metadata.userAgent,
        }})
      }
      await saveContractProof(tx, signed, party, challengeId, signerRole, current.customerSeal, data.mandateReference ?? null)
      return {signed}
    }, {timeout: 12500})
    if (outcome.error) return outcome.error
    const sent = target ? await deliverFinalCopies(outcome.signed) : undefined
    return NextResponse.json({success:true,id:outcome.signed.id,sent})
  } catch (error) {
    if (error instanceof SyntaxError) return fail('Cerere invalidă.')
    if (['P2002','P2025'].includes((error as any)?.code)) return conflict()
    // Never log the body, code or signature data.
    return fail('Nu am putut finaliza semnarea. Reîncarcă pagina și verifică starea documentului.',503)
  }
}
