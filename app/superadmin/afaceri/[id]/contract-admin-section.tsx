import { ContractSignButton } from '@/components/contract-sign-button'
import { company } from '@/lib/company'
import type { DpaState } from '@/lib/dpa-status'
import { BookingOverride, EmptyDpa } from './booking-override'

type Signed = { id: string; type: 'SERVICES' | 'DPA'; hash: string; customerSignerName: string; customerSignedAt: string; providerSignedAt: string | null }

type Props = {
  businessId: string
  name: string
  agreement?: DpaState
  signatures: Signed[]
  currentHashes: Record<'SERVICES' | 'DPA', string>
}

export function ContractAdminSection({ businessId, name, agreement, signatures, currentHashes }: Props) {
  // Signatures arrive newest first. The exception belongs to the business, not to an individual signature.
  const latestDpa = signatures.find(signed => signed.type === 'DPA')
  const control = agreement && <BookingOverride key={JSON.stringify([businessId, agreement.overrideRevision, agreement.party, agreement.allowed])}
    name={name} state={agreement} />
  return <section id="documente-b2b" className="card mt-6 scroll-mt-20 p-4 sm:p-5">
    <h2 className="text-lg font-semibold">Contracte BookEasy</h2>
    <p className="mt-1 text-sm text-gray-500">Titularul semnează din Setări. Deschide exemplarul și verifică datele înainte de contrasemnare.</p>
    <div className="mt-4 space-y-3">
      {signatures.map((signed) => <div key={signed.id} className="rounded-xl border border-gray-200 p-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 break-words"><p className="font-medium">{signed.type === 'DPA' ? 'Acord GDPR' : 'Contract de servicii'}</p><p className="text-gray-500">{signed.customerSignerName} · {new Date(signed.customerSignedAt).toLocaleString('ro-RO')}</p></div>
          <div className="flex flex-wrap items-center gap-3">
            <a href={`/contracte/${signed.id}`} target="_blank" rel="noopener noreferrer" className="text-[var(--brand-teal-dark)] underline">Citește documentul</a>
            {signed.providerSignedAt ? <span className="text-green-700">Contrasemnat</span> : signed.hash !== currentHashes[signed.type] ? <span className="text-amber-700">Date schimbate · cere semnare nouă</span> : <ContractSignButton providerBusinessId={businessId} contractId={signed.id} type={signed.type} documentHash={signed.hash} initialName={company.representativeName} signerRole={company.representativeRole} />}
          </div>
        </div>
        {signed.id === latestDpa?.id && control}
      </div>)}
      {!latestDpa && <div className="rounded-xl border border-gray-200 p-3">
        <EmptyDpa />
        {control}
      </div>}
    </div>
  </section>
}
