import { NextResponse, type NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { allowedContract } from '@/lib/contract-access'
import { verifyContractProofs } from '@/lib/contract-proof'
import { rateLimit } from '@/lib/rate-limit'
import { sendSignedCopy, deliverFinalCopies } from '@/lib/contract-mail'

export async function POST(req: NextRequest, {params}: {params:Promise<{contractId:string}>}) {
  const fail = (error:string,status:number) => NextResponse.json({error},{status})
  if (req.headers.get('origin') !== req.nextUrl.origin) return fail('Acces interzis.',403)
  const {contractId} = await params
  const access = await allowedContract(await auth(),contractId)
  if (!access) return fail('Exemplarul nu este disponibil.',404)
  const {user,signed} = access
  const provider = user.role === 'SUPER_ADMIN'
  if (provider ? user.id !== signed.providerUserId : user.id !== signed.customerUserId) return fail('Doar semnatarul poate cere retrimiterea.',403)
  if (!signed.providerSignedAt || !(await verifyContractProofs(prisma,signed)).sealed) return fail('Exemplarul final verificat nu este disponibil.',409)
  if (!(await rateLimit('contract-resend:' + user.id + ':' + signed.id, 3, 3600_000)).allowed)
    return fail('Ai solicitat deja trei retrimiteri în ultima oră.',429)
  try {
    const sent = provider ? await deliverFinalCopies(signed) : await sendSignedCopy(signed,'CUSTOMER')
    if (sent) return NextResponse.json({success:true})
  } catch { /* Do not expose recipient addresses or mail provider errors. */ }
  return fail('Retrimiterea nu a fost confirmată. Poți salva PDF-ul direct din această pagină.',503)
}
