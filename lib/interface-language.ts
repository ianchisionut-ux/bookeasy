import { useSyncExternalStore } from 'react'

type Dictionary = Record<string, string>
type Translator = (text: string) => string
const identity: Translator = text => text
const event = 'bookeasy-language'
const preference = 'bookeasy-language'
let current = identity
let loading: Promise<Translator> | undefined
let generation = 0

const normalized = (text: string) => text.trim().replace(/\s+/gu, ' ').normalize('NFC')
const placeholder = /\{(\d+)\}/g

// Use exact copy first, then full UI templates. Do not construct a regular
// expression from copy or user data. Each literal is scanned at most once.
export function makeTranslator(dictionaries: Dictionary[]): Translator {
  const exact = new Map<string,string>()
  const rules = new Map<string,string>()
  for (const dict of dictionaries) {
    for (const [source, target] of Object.entries(dict)) {
      if (!source || typeof target !== 'string' || !target) continue
      const key = normalized(source)
      if (/\{\d+\}/.test(key)) rules.set(key, target)
      else exact.set(key, target)
    }
  }
  const patterns = [...rules].map(([key,target]) => {
    const literals = key.split(/\{\d+\}/)
    const slots = Array.from(key.matchAll(placeholder), m => m[1])
    return { literals, slots, target, weight: literals.join('').length }
  }).filter(({weight, literals}) => weight >= 3 && literals.slice(1,-1).every(Boolean))
    .sort((a,b) => b.weight - a.weight)
  const known = (key: string) => exact.get(key) ?? (key === key.toUpperCase() ? exact.get(key.toLowerCase())?.toUpperCase() : undefined)
  function translate(key: string) {
    const found = known(key)
    if (found) return found
    if (key.length > 700 || !/[A-Za-zăîșâțĂÎȘÂȚ]/.test(key)) return key
    for (const {literals, slots, target} of patterns) {
      if (!key.startsWith(literals[0]) || !key.endsWith(literals[literals.length-1])) continue
      const args: Record<string, string> = {}
      let start = literals[0].length
      let ok = true
      for (let i=0; i<slots.length; i++) {
        const separator = literals[i + 1]
        const end = i === slots.length-1 ? key.length - separator.length : key.indexOf(separator, start)
        if (end <= start) { ok = false; break }
        const value = key.slice(start, end)
        args[slots[i]] = /(?:afacerea|afacerii|Rezervă la|[Ff]otografie |[Ss]alvează |[Ee]limină |[Îî]napoi la )/.test(literals[i]) ? value : known(value) ?? value
        start = end + separator.length
      }
      if (ok) return target.replace(placeholder, (match, slot) => args[slot] ?? match)
    }
    // Text nodes can contain a date followed by a time or a compact status.
    if (/^\d|^(?:luni|marți|miercuri|joi|vineri|sâmbătă|duminică)/i.test(key) && /\d/.test(key))
      return key.replace(/\b(?:luni|marți|miercuri|joi|vineri|sâmbătă|duminică|ianuarie|februarie|martie|aprilie|mai|iunie|iulie|august|septembrie|octombrie|noiembrie|decembrie)(?=[,\s]|$)/gi, word => known(word) ?? known(word.toLowerCase()) ?? word)
    return key
  }
  return text => {
    const key = normalized(text)
    if (!key) return text
    const result = translate(key)
    return key === result ? text : text.replace(text.trim(), () => result)
  }
}

export function readLanguage() {
  try { return localStorage.getItem(preference) === 'en' ? 'en' : 'ro' } catch { return 'ro' }
}
export async function changeLanguage(language: 'en' | 'ro', save = true) {
  const run = ++generation
  let translate = identity
  if (language === 'en') {
    // All copy is first-party and downloaded only when English is selected.
    const files = ['business','admin','guides','articles','legal','customer','common']
    loading ??= Promise.all(files.map(async file => {
      const result = await fetch('/i18n/' + file + '.json?v=20270102c', { credentials: 'omit' })
      if (!result.ok) throw new Error('Language unavailable')
      return await result.json() as Dictionary
    })).then(makeTranslator).catch(error => { loading = undefined; throw error })
    translate = await loading
  }
  if (run !== generation) return
  current = translate
  if (save) {
    try { localStorage.setItem(preference, language) } catch { /* Private session. */ }
  }
  document.documentElement.lang = language
  window.dispatchEvent(new Event(event))
}
function subscribe(update: () => void) {
  window.addEventListener(event, update)
  return () => window.removeEventListener(event, update)
}
export function useInterfaceLanguage() {
  const t = useSyncExternalStore(subscribe, () => current, () => identity)
  return { t, english: t !== identity }
}
