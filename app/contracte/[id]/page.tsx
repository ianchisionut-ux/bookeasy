import { notFound } from 'next/navigation'
import type { ContractDocument } from '@/lib/business-contracts'
import { allowedContract } from '@/lib/contract-access'
import { verifyContractProofs } from '@/lib/contract-proof'
import { ResendButton } from './resend-button'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { ContractDocumentView } from '@/components/contract-document-view'
import { PrintButton } from './print-button'

const date = (value: Date) => new Intl.DateTimeFormat('ro-RO', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Bucharest' }).format(value)

export default async function SignedContractPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth()
  const { id } = await params
  if (!session) return <main className="mx-auto max-w-lg p-6">
    <h1 className="mb-3 text-xl font-bold">Document protejat</h1>
    <p>Intră în contul BookEasy folosit la semnare. Revino apoi aici pentru a deschide documentul.</p>
    <div className="mt-4 flex flex-wrap gap-3">
      <a href="/cont" target="_blank" rel="noopener noreferrer" className="btn-primary px-4 py-2">Intră în cont</a>
      <a href={'/contracte/' + encodeURIComponent(id)} className="btn-secondary px-4 py-2">Deschide documentul</a>
    </div>
  </main>
  const access = await allowedContract(session, id)
  if (!access) notFound()
  const { user, signed } = access
  const provider = user.role === 'SUPER_ADMIN'
  const proof = await verifyContractProofs(prisma, signed)
  const document = signed.document as unknown as ContractDocument
  if (!proof.valid) {
    console.error('[contract-integrity] Hash invalid pentru documentul', signed.id)
    return <main className="min-h-screen bg-gray-100 p-4 sm:p-8">
      <div className="mx-auto max-w-2xl rounded-2xl border border-red-100 bg-white p-6 shadow-sm">
        <h1 className="text-lg font-semibold text-red-700">Documentul nu poate fi afișat în siguranță</h1>
        <p className="mt-2 text-sm text-gray-600">Integritatea exemplarului salvat nu a putut fi confirmată. Din motive de siguranță, documentul nu este afișat până la verificarea administratorului.</p>
        <a href={(session as any).isSuperAdmin ? `/superadmin/afaceri/${signed.businessId}` : '/dashboard/setari'} className="mt-4 inline-flex text-sm underline">Înapoi la setări</a>
      </div>
    </main>
  }

  const deliveries = proof.sealed && signed.providerSignedAt
    ? await prisma.$queryRaw<{party:string; state:string; attemptedAt:Date}[]>`
        SELECT DISTINCT ON ("party") "party", "state", "attemptedAt"
        FROM "ContractSignatureDelivery"
        WHERE "contractId"=${signed.id} AND (${provider}::boolean OR "party"='CUSTOMER')
        ORDER BY "party","attemptedAt" DESC`
    : []

  return <main className="contract-print-page min-h-screen bg-gray-100 p-4 sm:p-8 print:bg-white print:p-0">
    <style media="print">{'@page { size: A4 portrait; margin: 14mm 15mm 16mm; }'}</style>
    <div className="mx-auto mb-4 flex max-w-4xl flex-wrap items-center justify-between gap-3 print:hidden">
      <a href={(session as any).isSuperAdmin ? `/superadmin/afaceri/${signed.businessId}` : '/dashboard/setari'} className="text-sm underline">Înapoi la setări</a>
      {proof.sealed && signed.providerSignedAt && user.id === (provider ? signed.providerUserId : signed.customerUserId)
        && <ResendButton id={id} provider={provider} />}
      <PrintButton />
    </div>
    {proof.sealed && signed.providerSignedAt && <section className="mx-auto mb-4 max-w-4xl rounded-lg border bg-white p-4 text-sm print:hidden">
      <h2 className="font-semibold">Expedierea exemplarului final</h2>
      {(provider ? ['CUSTOMER','PROVIDER'] : ['CUSTOMER']).map(party => {
        const row = deliveries.find(d=>d.party===party)
        const state = row?.state === 'ACCEPTED' ? 'Acceptat pentru trimitere' : row?.state === 'PENDING' ? 'În curs de trimitere' : 'Trimitere neconfirmată'
        return <p key={party}>{party==='CUSTOMER' ? 'Beneficiar' : 'Furnizor'} · {state}{row && ' · ' + date(row.attemptedAt)}</p>
      })}
      <p className="text-xs text-gray-600">Confirmarea expedierii nu garantează primirea mesajului. Poți salva documentul și de aici.</p>
    </section>}
    <ContractDocumentView document={document}
      customerSignature={{ image: signed.customerSignature, name: signed.customerSignerName, at: date(signed.customerSignedAt) }}
      providerSignature={signed.providerSignature && signed.providerSignerName && signed.providerSignedAt ? { image: signed.providerSignature, name: signed.providerSignerName, at: date(signed.providerSignedAt) } : null}
    />
    <div className="contract-audit mx-auto max-w-4xl break-words bg-white px-6 pb-8 text-xs text-gray-500 [overflow-wrap:anywhere] sm:px-10 print:px-0">
      {proof.sealed ? <>
        <p>BookEasy a verificat integritatea dovezilor. Fiecare semnatar a confirmat printr-un cod primit pe e-mailul contului. Aceasta este o semnătură electronică simplă.</p>
        <p>Amprenta internă a dovezilor beneficiarului · {proof.customerSeal}</p>
        {proof.providerSeal && <p>Amprenta internă a dovezilor furnizorului · {proof.providerSeal}</p>}
      </> : <p>Exemplar anterior introducerii codurilor de confirmare. Amprenta conținutului a fost verificată.</p>}
      <p>ID document: {signed.id}</p><p>Amprentă SHA-256 a conținutului: {signed.documentHash}</p>
      <p>Semnat din contul BookEasy {signed.customerEmail ?? signed.customerUserId} la {date(signed.customerSignedAt)}. {signed.providerSignedAt ? `Contrasemnat din contul ${signed.providerEmail ?? signed.providerUserId} la ${date(signed.providerSignedAt)}.` : 'În așteptarea contrasemnării furnizorului.'}</p>
    </div>
  </main>
}
