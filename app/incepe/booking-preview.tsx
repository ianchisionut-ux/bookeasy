import { useState } from 'react'
import Image from 'next/image'
import { ArrowRight, Check, CheckCircle2, Link2, MapPin } from 'lucide-react'
import { examples, previewImage, type Example } from './examples'
import styles from './wizard.module.css'

type PreviewProps = { example: Example; english: boolean; businessName: string; city: string }

export default function BookingPreview({ example, english, businessName, city }: PreviewProps) {
  const [service, setService] = useState(0)
  const [slot, setSlot] = useState(0)
  const [confirmed, setConfirmed] = useState(false)
  const lang = english ? 1 : 0
  const demo = examples[example]
  const name = businessName.trim() || demo.name
  const slug = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'demo'
  const stay = demo.services[0][2] === 0
  const times = stay
    ? (english ? ['Fri', 'Sat', 'Sun'] : ['Vin', 'Sâm', 'Dum'])
    : [['09:30', '12:00', '16:30'], ['10:00', '14:30', '17:00'], ['09:00', '13:00', '16:00']][service]

  return <div className={styles.preview} translate="no">
    <div className={styles.previewBar}>
      <p className={styles.live}>{english ? 'Interactive example' : 'Exemplu interactiv'}</p>
      <p className={styles.address}><Link2 size={14} aria-hidden />bookeasy.ro/<strong>{slug}</strong></p>
    </div>
      <div className={styles.screen}>
        <div className={styles.cover}>
          <Image unoptimized fill src={previewImage(example)} alt="" />
          <div className={styles.identity}>
            <strong>{name}</strong>
            <span><MapPin size={13} aria-hidden />{city.trim() || 'Cluj-Napoca'}</span>
          </div>
        </div>
        {confirmed ? (
          <div className={styles.confirmed} role="status">
            <CheckCircle2 size={40} aria-hidden />
            <strong>{english ? 'Booking preview' : 'Simulare de rezervare'}</strong>
            <p>{demo.services[service][lang]} · {times[slot]}</p>
            <small>{english ? 'This is a demo. No booking was made.' : 'Acesta este un exemplu. Nu s-a făcut o rezervare reală.'}</small>
          </div>
        ) : (
          <div className={styles.previewBody}>
            <h2>{stay ? (english ? 'Stay options' : 'Opțiuni de cazare') : (english ? 'Services' : 'Servicii')}</h2>
            {demo.services.map((item, index) => (
              <button type="button" className={styles.service} key={item[0]} aria-pressed={service === index}
                onClick={() => { setService(index); setSlot(0) }}>
                <span className={styles.tick}>{service === index && <Check size={12} strokeWidth={3} />}</span>
                <span>{item[lang]}<small>{stay ? (english ? '1 night' : '1 noapte') : item[2] + ' min'}</small></span>
                <strong>{item[3]} {english ? 'RON' : 'lei'}</strong>
              </button>
            ))}
            <h2>{stay ? (english ? 'Arrival day' : 'Ziua sosirii') : (english ? 'Available tomorrow' : 'Ore libere mâine')}</h2>
            <div className={styles.slots}>
              {times.map((time, index) => <button key={time} type="button" aria-pressed={slot === index} onClick={() => setSlot(index)}>{time}</button>)}
            </div>
          </div>
        )}
        <button type="button" className={styles.reserve} onClick={() => setConfirmed(!confirmed)}>
          {confirmed ? (english ? 'Try another option' : 'Încearcă altă opțiune') : stay
            ? (english ? 'Simulate a request' : 'Simulează cererea') : (english ? 'Simulate booking' : 'Simulează rezervarea')} <ArrowRight size={16} aria-hidden />
        </button>
      </div>
  </div>
}
