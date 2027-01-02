import { formatPlanPrice } from './plan-pricing-display'

// Increment when the legal text, acceptance statement or commercial wording changes.
// Both forms submit the version they displayed. The server rejects stale pages.
export const SIGNUP_TERMS_VERSION = '2.5'
export type SignupLocale = 'ro' | 'en'
export type SignupPlanCode = 'STANDARD' | 'PRO' | 'FREE' | 'CAMPAIGN'
type Promotion = { freeMonths: number; freeUntilNotice: boolean; regularMinor: number }
export type OfferInput = {
  plan: SignupPlanCode
  monthlyMinor: number | null
  priceVersion: string
  locale: SignupLocale
  promoCode?: string
  campaign?: Promotion
}

export function signupOffer({ plan, monthlyMinor, campaign, promoCode, locale, priceVersion }: OfferInput) {
  const en = locale === 'en'
  const regularMinor = campaign ? (campaign.freeUntilNotice ? 0 : campaign.regularMinor) : monthlyMinor
  const price = en && regularMinor !== null ? regularMinor / 100 + ' RON/month' : formatPlanPrice(regularMinor)
  const code = campaign ? promoCode?.trim().toUpperCase() : null
  if (Boolean(campaign) !== (plan === 'CAMPAIGN') || (campaign && !code)) throw Error('Invalid signup offer')
  const label = plan === 'PRO' ? 'PRO' : 'Standard'
  let text: string
  if (campaign) {
    const months = campaign.freeMonths
    const period = en
      ? months + (months === 1 ? ' month free' : ' months free') + ' after setup, then ' + price + '. No automatic charges.'
      : months + (months === 1 ? ' lună gratuită' : ' luni gratuite') + ' după configurare, apoi ' + price + '. Fără debitare automată.'
    const open = en
      ? 'Free until further notice. A paid plan requires at least 30 days’ notice and my express acceptance.'
      : 'Gratuitate fără termen stabilit. Un plan plătit viitor necesită notificare cu minimum 30 de zile înainte și acordul meu expres.'
    text = (en ? 'Code ' : 'Cod ') + code + ' · ' + (campaign.freeUntilNotice ? open : period) +
      (en ? ' PRO features while enrolled.' : ' Acces PRO cât timp înscrierea în campanie este activă.')
  } else if (plan === 'FREE') {
    text = en ? 'FREE plan, no monthly fee.' : 'Plan FREE, fără abonament lunar.'
  } else if (regularMinor === null) {
    text = en ? 'PRO plan. Pricing and billing are agreed separately.' : 'Plan PRO, cu tariful și facturarea stabilite separat cu echipa BookEasy.'
  } else {
    const staff = plan === 'PRO' ? (en ? 'up to 10' : 'până la 10') : '1–3'
    const trial = regularMinor > 0 ? (en ? '30 days free after setup, then ' : '30 de zile gratuite după configurare, apoi ') : ''
    text = label + ' · ' + staff + (en ? ' professionals. ' : ' profesioniști. ') + trial + price + (en
      ? '. No automatic charges. Clinics receive a separate quote.'
      : '. Fără debitare automată. Clinicile primesc o ofertă separată.')
  }
  return {
    plan, locale, currency: 'RON', regularMinor, priceVersion, text,
    trialDays: !campaign && plan !== 'FREE' && regularMinor !== null && regularMinor > 0 ? 30 : 0,
    promoCode: code ?? null, freeMonths: campaign?.freeUntilNotice ? null : campaign?.freeMonths ?? null,
    freeUntilNotice: campaign?.freeUntilNotice ?? false,
  }
}

export function signupStatements(locale: SignupLocale) {
  return locale === 'en' ? {
    agreement: 'I am authorised to represent this business and accept the terms of use and the offer shown.',
    special: 'I expressly accept the clauses on suspension of access, limitations of liability and applicable law (sections 3, 6, 7 and 11).',
  } : {
    agreement: 'Am dreptul să reprezint afacerea și accept termenii de utilizare și oferta afișată.',
    special: 'Accept expres clauzele privind suspendarea accesului, limitarea răspunderii și legea aplicabilă (secțiunile 3, 6, 7 și 11).',
  }
}
