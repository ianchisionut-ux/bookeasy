'use client'

import { useRef, useState, type FormEvent } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import {
  ArrowRight, Check, ChevronDown, ChevronLeft, ChevronRight, Eye, Search, X,
} from 'lucide-react'
import BrandLogo from '@/components/ui/brand-logo'
import { LanguageSwitch } from '@/components/interface-language'
import { CookiePreferencesButton } from '@/components/cookie-preferences-button'
import AccessRequestForm from '@/components/access-request-form'
import { useInterfaceLanguage } from '@/lib/interface-language'
import type { PlanPrices } from '@/lib/plan-pricing-display'
import { canonicalCity, ROMANIAN_CITIES } from '@/lib/romanian-cities'
import SignupForm from '../signup/signup-form'
import { SignupPromotionPicker, useSignupPromotion } from '../signup/signup-promotion'
import type { SignupPromotion } from '@/lib/promotion-campaigns'
import { useCampaignFunnel } from './use-campaign-funnel'
import { categoryFor, examples, featured, otherCategories, previewImage, type Example } from './examples'
import { isAccommodationCategory } from '@/lib/business-categories'
import BookingPreview from './booking-preview'
import styles from './wizard.module.css'

const allFields = [...featured, ...otherCategories]
const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
function matchesField(key: Example, term: string) {
  const demo = examples[key]
  const words = [...demo.title, ...demo.services.flatMap(([ro, en]) => [ro, en])]
  if (isAccommodationCategory(key)) words.push('cazare accommodation')
  if (key === 'CLINICA') words.push('clinici cabinet medical doctor clinics')
  if (key === 'HOTEL') words.push('hoteluri hotels')
  if (key === 'PENSIUNE') words.push('pensiuni guesthouses')
  return normalize(words.join(' ')).includes(term)
}
type Plan = 'STANDARD' | 'PRO'
type Props = { prices: PlanPrices; lockedPromoCode?: string; initialPlan: Plan; initialCategory?: Example; publicPromotions?: SignupPromotion[] }

export default function CampaignWizard({ prices, lockedPromoCode, initialPlan, initialCategory, publicPromotions }: Props) {
  const { english } = useInterfaceLanguage()
  const lang = english ? 1 : 0
  const [step, setStep] = useState(initialCategory ? 2 : 1)
  useCampaignFunnel(step, lockedPromoCode ?? '')
  const [example, setExample] = useState<Example>(initialCategory ?? 'COAFURA_FRIZERIE')
  const [previewKey, setPreviewKey] = useState<Example | null>(null)
  const [query, setQuery] = useState('')
  const [showAll, setShowAll] = useState(false)
  const [name, setName] = useState('')
  const [city, setCity] = useState('')
  const [error, setError] = useState<'city' | 'name' | null>(null)
  const [choice, setChoice] = useState<Plan | 'CUSTOM'>(initialPlan)
  const [previewOpen, setPreviewOpen] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const previewButton = useRef<HTMLButtonElement>(null)
  const preview = useRef<HTMLElement>(null)
  const category = categoryFor(example)
  const clinic = category === 'CLINICA'
  const solo = category === 'FITNESS'
  const promotion = useSignupPromotion({ offers: publicPromotions, lockedCode: lockedPromoCode, active: step === 2 && !clinic })
  const [submittedPromotion, setSubmittedPromotion] = useState<SignupPromotion>()
  const usingPromo = !clinic && (step === 3 ? Boolean(submittedPromotion) : Boolean(promotion.code.trim()))
  const assisted = clinic || (!usingPromo && (choice === 'CUSTOM' || (choice === 'PRO' && prices.proMinor == null)))
  const term = normalize(query)
  const fields = term ? allFields.filter(key => matchesField(key, term)) : showAll ? allFields : featured
  const sample = step === 1 ? fields.find(key => key === previewKey) ?? fields[0] ?? example : example
  const steps = english ? ['Field', 'Business', assisted ? 'Quote' : 'Account'] : ['Domeniu', 'Afacere', assisted ? 'Ofertă' : 'Cont']
  const title = step === 1 ? (english ? 'What do you do?' : 'În ce domeniu lucrezi?')
    : step === 2 ? (english ? 'Tell us about your business' : 'Cum se numește afacerea ta?')
    : assisted ? (english ? 'Request a tailored quote' : 'Cere o ofertă personalizată')
    : (english ? 'Create your account' : 'Creează-ți contul')
  const intro = step === 1 ? (english ? 'Choose the closest match. You can personalise your page later.' : 'Alege activitatea principală. Personalizezi pagina după înscriere.')
    : step === 2 ? (english ? 'Your clients will see these details on your page.' : 'Clienții vor vedea aceste detalii pe pagina ta.')
    : assisted ? (english ? 'We’ll contact you to discuss your setup and pricing.' : 'Te contactăm pentru a stabili detaliile configurării și prețul.')
    : (english ? 'Use these details to manage bookings from any device.' : 'Cu aceste date poți gestiona programările de pe orice dispozitiv.')

  function go(next: number) {
    setStep(next)
    setError(null)
    setPreviewOpen(false)
    window.requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true })
      window.scrollTo(0, 0)
    })
  }

  function choose(key: Example) {
    if (key !== example) setChoice(key === 'FITNESS' ? 'STANDARD' : initialPlan)
    setPreviewKey(key)
    setExample(key)
    go(2)
  }

  function togglePreview() {
    setPreviewOpen(!previewOpen)
    window.requestAnimationFrame(() => {
      const target = previewOpen ? previewButton.current : preview.current
      target?.focus({ preventScroll: true })
      target?.scrollIntoView({ block: previewOpen ? 'center' : 'start' })
    })
  }

  function next(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const normalizedCity = canonicalCity(city)
    if (name.trim().length < 2 || !normalizedCity) {
      const field = name.trim().length < 2 ? 'name' : 'city'
      setError(field)
      event.currentTarget.querySelector<HTMLInputElement>('#campaign-' + field)?.focus()
      return
    }
    if (!clinic && !promotion.ready()) return
    setSubmittedPromotion(clinic ? undefined : promotion.selected ?? undefined)
    setName(name.trim())
    setCity(normalizedCity)
    go(3)
  }

  const monthly = (minor: number) => (minor / 100).toLocaleString(english ? 'en-GB' : 'ro-RO') + (english ? ' RON/month' : ' lei/lună')
  const custom = english ? 'Custom quote' : 'Ofertă personalizată'
  const choices = [
    { id: 'STANDARD', label: solo ? (english ? '1 trainer' : '1 instructor') : (english ? '1–3 professionals' : '1–3 profesioniști'),
      price: 'Standard · ' + monthly(prices.standardMinor) },
    { id: 'PRO', label: english ? 'Up to 10 professionals' : 'Până la 10 profesioniști', price: prices.proMinor == null ? custom : 'PRO · ' + monthly(prices.proMinor) },
    { id: 'CUSTOM', label: english ? 'Larger team or custom integrations' : 'Echipă mai mare sau integrări speciale', price: custom },
  ] as const

  return (
    <main className={styles.page} data-campaign-step={step}>
      <div className={styles.top}>
        <div className={styles.toolbar}>
          <Link href="/pentru-afaceri" prefetch={false} className={styles.brand}><BrandLogo /></Link>
          <ol className={styles.progress} aria-label={english ? 'Setup' : 'Configurare'} translate="no">
            {steps.map((label, index) => (
              <li key={index} aria-current={index + 1 === step ? 'step' : undefined} data-done={index + 1 < step}>
                <span>{index + 1 < step ? <Check size={14} aria-hidden /> : index + 1}</span>{label}
              </li>
            ))}
          </ol>
          <div className={styles.actions}>
            <LanguageSwitch />
            <Link href="/pentru-afaceri" prefetch={false} className={styles.round} aria-label={english ? 'Exit setup' : 'Ieși din configurare'}><X size={18} /></Link>
          </div>
        </div>
      </div>
      <div className={styles.workspace}>
        <div className={styles.inner}>
          {step > 1 && <button type="button" className={styles.back} onClick={() => go(step - 1)}><ChevronLeft size={16} />{english ? 'Back' : 'Înapoi'}</button>}
          <header className={styles.heading} translate="no">
            <h1 ref={heading} tabIndex={-1}>{title}</h1>
            <p>{step === 2 && <strong>{examples[example].title[lang]} · </strong>}{intro}</p>
          </header>

          {step === 1 && <div translate="no">
            <div className={styles.search}>
              <Search size={19} aria-hidden />
              <input type="search" value={query} onChange={event => setQuery(event.target.value)} aria-controls="fields"
                aria-label={english ? 'Search fields' : 'Caută un domeniu'}
                placeholder={english ? 'Search by field or service' : 'Caută un domeniu sau serviciu'} />
            </div>
            <div className={styles.categories} id="fields">
              {fields.map(key => (
                <button type="button" key={key} className={styles.category} onClick={() => choose(key)}
                  onMouseEnter={() => setPreviewKey(key)} onFocus={() => setPreviewKey(key)}>
                  <Image src={key === 'VILA' || key === 'APARTAMENT' ? previewImage(key) : '/categories/cards/' + key.toLowerCase() + '.webp'}
                    alt="" width={54} height={54} unoptimized />
                  <strong>{examples[key].title[lang]}</strong>
                  <ChevronRight size={16} aria-hidden />
                </button>
              ))}
            </div>
            {!fields.length && <p className={styles.empty} role="status">{english ? 'No matches. Try a different service.' : 'Nu am găsit domeniul. Încearcă alt serviciu.'}</p>}
            {term ? <button className={styles.other} type="button" onClick={() => setQuery('')}><X size={16} />{english ? 'Clear search' : 'Șterge căutarea'}</button>
              : <button className={styles.other} type="button" aria-expanded={showAll} aria-controls="fields" onClick={() => setShowAll(!showAll)}>
                {showAll ? (english ? 'Show fewer' : 'Arată mai puține') : (english ? 'See all fields' : 'Vezi toate domeniile')} <ChevronDown size={16} />
              </button>}
          </div>}

          {step === 2 && <form className={styles.profile} onSubmit={next} translate="no">
            <label>
              {english ? 'Business name' : 'Numele afacerii'}
              <input id="campaign-name" className="input-field" type="text" autoComplete="organization" value={name}
                placeholder={english ? 'e.g. Studio Iris' : 'Ex. Studio Iris'} required maxLength={120} minLength={2}
                aria-invalid={error === 'name'} aria-describedby={error === 'name' ? 'campaign-error' : undefined}
                onChange={e => { setName(e.target.value); setError(null) }} />
            </label>
            <label>
              {english ? 'City' : 'Oraș'}
              <input id="campaign-city" className="input-field" type="text" list="campaign-cities" autoComplete="address-level2"
                placeholder={english ? 'Start typing your city' : 'Începe să scrii numele orașului'} required value={city} maxLength={100}
                aria-invalid={error === 'city'} aria-describedby={error === 'city' ? 'campaign-error' : undefined}
                onChange={e => { setCity(e.target.value); setError(null) }} />
            </label>
            <datalist id="campaign-cities">{ROMANIAN_CITIES.map(item => <option key={item} value={item} />)}</datalist>
            {error && <p role="alert" id="campaign-error" className={styles.error}>
              {error === 'name' ? (english ? 'Enter at least two characters.' : 'Introdu cel puțin două caractere.')
                : (english ? 'Choose a Romanian city from the list.' : 'Alege un oraș din România din listă.')}
            </p>}
            {clinic ? <p className={styles.note}>
              {english ? 'We’ll help you configure your clinic and prepare a tailored quote.' : 'Te ajutăm să configurezi clinica și îți pregătim o ofertă personalizată.'}
            </p> : <SignupPromotionPicker promotion={promotion} english={english} />}
            {!clinic && !promotion.locked && <fieldset className={styles.choices}>
              <legend>{english ? 'Choose a plan' : 'Alege abonamentul'}</legend>
              {choices.filter(item => !solo || item.id !== 'PRO').map(item =>
                <label key={item.id}>
                  <input type="radio" name="team" value={item.id} checked={!usingPromo && choice === item.id}
                    onChange={() => { promotion.clear(); setChoice(item.id) }} />
                  <span>{isAccommodationCategory(category) && item.id !== 'CUSTOM' ? item.price : item.label}
                    <small>{isAccommodationCategory(category) && item.id !== 'CUSTOM'
                      ? (english ? 'Rooms, rates and stay requests' : 'Camere, tarife și cereri de cazare') : item.price}</small></span>
                  <span className={styles.mark}>{!usingPromo && choice === item.id && <Check size={14} strokeWidth={3} />}</span>
                </label>)}
            </fieldset>}
            {!assisted && !usingPromo && <small className={styles.note}>{english
              ? 'First 30 days free after setup. No card required.'
              : 'Primele 30 de zile după configurare sunt gratuite. Fără card.'}</small>}
            <button type="submit" className={styles.next} disabled={!clinic && promotion.checking}>{english ? 'Continue' : 'Continuă'} <ArrowRight size={17} /></button>
          </form>}

          {step === 3 && <div className={styles.signup}>
            {assisted ? <AccessRequestForm initialName={name} initialCategory={category} campaignCity={city} /> :
              <SignupForm prices={prices} embedded launchOpen selectedPromotion={submittedPromotion}
                campaignProfile={{ name, city, category }} initialPlan={choice === 'PRO' ? 'PRO' : 'STANDARD'} />}
          </div>}

          <button ref={previewButton} type="button" className={styles.showPreview} aria-expanded={previewOpen} aria-controls="booking-preview"
            onClick={togglePreview}>
            <Eye size={17} /> {english ? 'Booking page preview' : 'Previzualizează pagina'} <ChevronDown size={16} />
          </button>
          <footer className={styles.footer}>
            <Link href="/login" prefetch={false}>{english ? 'Already registered? Sign in' : 'Ai deja cont? Intră în cont'}</Link>
            <CookiePreferencesButton />
          </footer>
        </div>
        <aside ref={preview} tabIndex={-1} className={styles.previewPane} id="booking-preview" aria-label={english ? 'Sample booking page' : 'Exemplu de pagină de programări'} data-open={previewOpen}>
          <BookingPreview key={sample} example={sample} english={english} businessName={name} city={city} />
          {previewOpen && <button className={styles.showPreview} type="button" onClick={togglePreview}><ChevronLeft size={16} />{english ? 'Back to setup' : 'Înapoi la configurare'}</button>}
        </aside>
      </div>
    </main>
  )
}
