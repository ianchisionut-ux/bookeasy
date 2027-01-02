'use client'

import { useRef, useState, type FormEvent } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import {
  ArrowRight, Hotel, Home, TentTree, CarFront, Check, ChevronDown, ChevronLeft, ChevronRight, Dumbbell,
  Flower2, Hand, PawPrint, Scissors, ScissorsLineDashed, Smartphone, Sparkles, Stethoscope, X,
} from 'lucide-react'
import BrandLogo from '@/components/ui/brand-logo'
import { LanguageSwitch } from '@/components/interface-language'
import { CookiePreferencesButton } from '@/components/cookie-preferences-button'
import AccessRequestForm from '@/components/access-request-form'
import { useInterfaceLanguage } from '@/lib/interface-language'
import type { PlanPrices } from '@/lib/plan-pricing-display'
import { canonicalCity, ROMANIAN_CITIES } from '@/lib/romanian-cities'
import SignupForm from '../signup/signup-form'
import { useCampaignFunnel } from './use-campaign-funnel'
import { categoryFor, examples, featured, otherCategories, type Example } from './examples'
import BookingPreview from './booking-preview'
import styles from './wizard.module.css'

const icons = {
  HOTEL: Hotel, PENSIUNE: Home, CABANA: TentTree,
  COAFURA_FRIZERIE: Scissors, BARBER_SHOP: ScissorsLineDashed, NAILS: Hand, MASAJ: Flower2,
  CLINICA: Stethoscope, FITNESS: Dumbbell, GROOMING: PawPrint, COSMETICA: Sparkles, DETAILING_AUTO: CarFront,
}
type Plan = 'STANDARD' | 'PRO'
type Props = { prices: PlanPrices; lockedPromoCode?: string; initialPlan: Plan; initialCategory?: Example }

export default function CampaignWizard({ prices, lockedPromoCode, initialPlan, initialCategory }: Props) {
  const { english } = useInterfaceLanguage()
  const lang = english ? 1 : 0
  const [step, setStep] = useState(initialCategory ? 2 : 1)
  useCampaignFunnel(step, lockedPromoCode ?? '')
  const [example, setExample] = useState<Example>(initialCategory ?? 'COAFURA_FRIZERIE')
  const [hovered, setHovered] = useState<Example | null>(null)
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
  const assisted = clinic || choice === 'CUSTOM' || (choice === 'PRO' && prices.proMinor == null && !lockedPromoCode)
  const title = step === 1 ? (english ? 'What kind of business do you run?' : 'Ce fel de afacere ai?')
    : step === 2 ? (english ? 'Tell us about your business' : 'Cum se numește afacerea ta?')
    : assisted ? (english ? 'Request a tailored quote' : 'Cere o ofertă personalizată')
    : (english ? 'Create your account' : 'Creează-ți contul')
  const intro = step === 1 ? (english ? 'Select your field to preview your booking page.' : 'Alege domeniul și vezi cum ar putea arăta pagina ta de rezervări.')
    : step === 2 ? (english ? 'Your clients will see these details on your page.' : 'Clienții vor vedea aceste detalii pe pagina ta.')
    : assisted ? (english ? 'We’ll contact you to discuss your setup and pricing.' : 'Te contactăm pentru a stabili detaliile configurării și prețul.')
    : (english ? 'Use these details to manage bookings from any device.' : 'Cu aceste date poți gestiona programările de pe orice dispozitiv.')

  function go(next: number) {
    setStep(next)
    setHovered(null)
    setError(null)
    setPreviewOpen(false)
    window.requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true })
      window.scrollTo(0, 0)
    })
  }

  function choose(key: Example) {
    if (key !== example) setChoice(key === 'FITNESS' ? 'STANDARD' : initialPlan)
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
    setName(name.trim())
    setCity(normalizedCity)
    go(3)
  }

  const monthly = (minor: number) => (minor / 100).toLocaleString(english ? 'en-GB' : 'ro-RO') + (english ? ' RON/month' : ' lei/lună')
  const custom = english ? 'Custom quote' : 'Ofertă personalizată'
  const choices = [
    { id: 'STANDARD', label: solo ? (english ? '1 trainer' : '1 instructor') : (english ? '1–3 professionals' : '1–3 profesioniști'),
      price: 'Standard · ' + monthly(prices.standardMinor) },
    { id: 'PRO', label: english ? '4–10 professionals' : '4–10 profesioniști', price: prices.proMinor == null ? custom : 'PRO · ' + monthly(prices.proMinor) },
    { id: 'CUSTOM', label: english ? 'Larger team or custom integrations' : 'Echipă mai mare sau integrări speciale', price: custom },
  ] as const

  return (
    <main className={styles.page} data-campaign-step={step}>
      <div className={styles.column}>
        <div className={styles.inner}>
          <div className={styles.toolbar}>
            {step > 1 && <button type="button" className={styles.round} aria-label={english ? 'Back' : 'Înapoi'} onClick={() => go(step - 1)}><ChevronLeft size={22} /></button>}
            <Link href="/pentru-afaceri" prefetch={false} className={styles.brand}><BrandLogo /></Link>
            <LanguageSwitch />
            <Link href="/pentru-afaceri" prefetch={false} className={styles.round} aria-label={english ? 'Exit setup' : 'Ieși din configurare'}><X size={17} /></Link>
          </div>
          <div role="progressbar" aria-label={english ? 'Setup' : 'Configurare'} aria-valuemin={1} aria-valuemax={3} aria-valuenow={step} className={styles.progress}>
            <span style={{ width: (step / 3) * 100 + '%' }} />
          </div>

          <header className={styles.heading} translate="no">
            <h1 ref={heading} tabIndex={-1}>{title}</h1>
            <p>{step === 2 && <strong>{examples[example].title[lang]} · </strong>}{intro}</p>
          </header>

          {step === 1 && <div translate="no">
            <div className={styles.categories} onMouseLeave={() => setHovered(null)}>
              {featured.map(key => {
                const Icon = icons[key]
                return (
                  <button type="button" key={key} className={styles.category} onClick={() => choose(key)}
                    onMouseEnter={() => setHovered(key)} onFocus={() => setHovered(key)} onBlur={() => setHovered(null)}>
                    <Image src={'/categories/cards/' + key.toLowerCase() + '.webp'} alt="" fill unoptimized loading="eager" />
                    <span><Icon strokeWidth={1.8} size={19} aria-hidden /></span>
                    <strong>{examples[key].title[lang]}</strong>
                  </button>
                )
              })}
            </div>
            <label className={styles.other}>
              <select aria-label={english ? 'Other field' : 'Alt domeniu'} value="" onChange={event => {
                const selected = otherCategories.find(key => key === event.target.value)
                if (selected) choose(selected)
              }}>
                <option value="" disabled>{english ? 'Other field' : 'Alt domeniu'}</option>
                {otherCategories.map(key => <option key={key} value={key}>{examples[key].title[lang]}</option>)}
              </select>
              <ChevronRight size={19} aria-hidden />
            </label>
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
            {clinic || lockedPromoCode ? <p className={styles.note}>
              {clinic ? (english ? 'We’ll help you configure your clinic and prepare a tailored quote.' : 'Te ajutăm să configurezi clinica și îți pregătim o ofertă personalizată.')
                : (english ? 'You can review your invitation terms in the next step.' : 'La pasul următor vei vedea condițiile ofertei din invitație.')}
            </p> : <fieldset className={styles.choices}>
              <legend>{english ? 'Who takes bookings?' : 'Cine primește programări?'}</legend>
              {choices.filter(item => !solo || item.id !== 'PRO').map(item =>
                <label key={item.id}>
                  <input type="radio" name="team" value={item.id} checked={choice === item.id} onChange={() => setChoice(item.id)} />
                  <span>{item.label}<small>{item.price}</small></span>
                  <span className={styles.mark}>{choice === item.id && <Check size={14} strokeWidth={3} />}</span>
                </label>)}
            </fieldset>}
            {!assisted && !lockedPromoCode && <small className={styles.note}>{english
              ? 'First 30 days free after setup. No card required.'
              : 'Primele 30 de zile după configurare sunt gratuite. Fără card.'}</small>}
            <button type="submit" className={styles.next}>{english ? 'Continue' : 'Continuă'} <ArrowRight size={17} /></button>
          </form>}

          {step === 3 && <div className={styles.signup}>
            {assisted ? <AccessRequestForm initialName={name} initialCategory={category} campaignCity={city} /> :
              <SignupForm prices={prices} embedded launchOpen lockedPromoCode={lockedPromoCode}
                campaignProfile={{ name, city, category }} initialPlan={choice === 'PRO' ? 'PRO' : 'STANDARD'} />}
          </div>}

          <button ref={previewButton} type="button" className={styles.showPreview} aria-expanded={previewOpen} aria-controls="booking-preview"
            onClick={togglePreview}>
            <Smartphone size={17} /> {english ? 'Booking page preview' : 'Previzualizează pagina'} <ChevronDown size={16} />
          </button>
          <footer className={styles.footer}>
            <Link href="/login" prefetch={false}>{english ? 'Already registered? Sign in' : 'Ai deja cont? Intră în cont'}</Link>
            <CookiePreferencesButton />
          </footer>
        </div>
      </div>
      <aside ref={preview} tabIndex={-1} className={styles.previewPane} id="booking-preview" aria-label={english ? 'Sample booking page' : 'Exemplu de pagină de programări'} data-open={previewOpen}>
        <BookingPreview key={hovered ?? example} example={hovered ?? example} english={english} businessName={name} city={city} />
        {previewOpen && <button className={styles.showPreview} type="button" onClick={togglePreview}><ChevronLeft size={16} />{english ? 'Back to setup' : 'Înapoi la configurare'}</button>}
      </aside>
    </main>
  )
}
