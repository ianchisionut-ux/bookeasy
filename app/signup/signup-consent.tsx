'use client'

import Link from 'next/link'
import { SIGNUP_TERMS_VERSION, signupStatements, type signupOffer } from '@/lib/signup-agreement'

type Props = {
  offer: ReturnType<typeof signupOffer> | null
  english: boolean
  checked: boolean
  special: boolean
  onCheck: (accept: boolean) => void
  onSpecial: (accept: boolean) => void
  busy: boolean
}

export default function SignupConsent({ offer, english, checked, special, onCheck, onSpecial, busy }: Props) {
  const wording = signupStatements(english ? 'en' : 'ro')
  const boxClass = 'mt-0.5 h-5 w-5 shrink-0 accent-[var(--accent)]'
  const labelClass = 'flex min-h-11 cursor-pointer items-start gap-3'
  return <fieldset className="min-w-0 space-y-3 text-xs leading-relaxed text-gray-700" disabled={!offer || busy} translate="no">
    <legend className="sr-only">{english ? 'Offer and terms' : 'Ofertă și condiții'}</legend>
    {offer && <p className="font-medium">{offer.text}</p>}
    <div className="flex flex-wrap gap-x-3 gap-y-1">
      <Link href="/legal/termeni" target="_blank" rel="noopener noreferrer" className="underline">{english ? 'Terms of use' : 'Termeni de utilizare'} · v{SIGNUP_TERMS_VERSION}</Link>
      {offer?.freeUntilNotice && <Link href="/legal/termeni#campanie-gratuita" target="_blank" rel="noopener noreferrer" className="underline">{english ? 'Free campaign terms' : 'Condițiile campaniei gratuite'}</Link>}
      <Link href="/legal/confidentialitate" target="_blank" rel="noopener noreferrer" className="underline">{english ? 'Privacy policy' : 'Politica de confidențialitate'}</Link>
    </div>
    <label className={labelClass}><input type="checkbox" className={boxClass} checked={checked} onChange={event => onCheck(event.target.checked)} required /><span>{wording.agreement}</span></label>
    <label className={labelClass}><input type="checkbox" className={boxClass} checked={special} onChange={event => onSpecial(event.target.checked)} required /><span>{wording.special}</span></label>
    <p>{english
      ? 'Review and correct your details before creating your account. The Romanian agreement and your receipt will be available immediately in your account. Before processing customer data, sign the '
      : 'Poți corecta datele înainte de a crea contul. Termenii în română și confirmarea se păstrează în cont și pot fi salvate imediat. Înainte de a prelucra datele clienților, semnează '}
      <Link className="underline" target="_blank" rel="noopener noreferrer" href="/dpa">{english ? 'data processing agreement' : 'acordul de prelucrare a datelor'}</Link>
      {english ? ' in Settings.' : ' din Setări.'}
    </p>
  </fieldset>
}
