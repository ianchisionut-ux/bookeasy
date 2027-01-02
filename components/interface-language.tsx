'use client'

import { Globe } from 'lucide-react'
import { useEffect, useState } from 'react'
import { changeLanguage, readLanguage, useInterfaceLanguage } from '@/lib/interface-language'

type Original = { ro: string; en: string }
const attributes = ['aria-label', 'aria-description', 'title', 'placeholder', 'alt']
const skip = 'script, style, noscript, template, [translate="no"], [contenteditable], [data-user-content], code, pre, iframe, .leaflet-container, [class^="fc-"]'

/** Translate legacy server and client UI in place without replacing elements,
 * form values, links, event handlers or text outside the local catalog. */
export function localizeInterface(t: (value: string) => string) {
  const sources = new WeakMap<Node, Map<string, Original>>()
  const originals = (node: Node) => {
    let saved = sources.get(node)
    if (!saved) { saved = new Map(); sources.set(node, saved) }
    return saved
  }
  function apply(node: Node, key: string, value: string, set: (s:string) => void, restore: boolean) {
    const saved = sources.get(node)?.get(key)
    if (saved && value === saved.en) {
      if (restore) set(saved.ro)
      return
    }
    if (restore) return
    if (saved) sources.get(node)?.delete(key)
    const en = t(value)
    if (value === en) return
    originals(node).set(key, {ro:value,en})
    set(en)
  }
  function walk(node: Node, restore = false) {
    if (node.nodeType === Node.TEXT_NODE) {
      if (!node.nodeValue?.trim() || node.parentElement?.matches('textarea, option:not([value])')) return
      apply(node, '', node.nodeValue, s => { node.nodeValue = s }, restore)
      return
    }
    if (!(node instanceof Element) || node.matches(skip)) return
    for (const attr of attributes) {
      const field = node.getAttribute(attr)
      if (field) apply(node, attr, field, s => node.setAttribute(attr, s), restore)
    }
    for (let child = node.firstChild; child; child = child.nextSibling) walk(child, restore)
  }
  const observer = new MutationObserver(changes => {
    for (const change of changes) {
      const target = change.target instanceof Element ? change.target : change.target.parentElement
      if (!target?.isConnected || target.closest(skip)) continue
      if (change.type === 'childList') change.addedNodes.forEach(child => walk(child))
      else walk(change.target)
    }
  })
  walk(document.body)
  const title = document.querySelector('title')
  if (title) walk(title)
  observer.observe(document.body, {subtree:true, childList:true, characterData:true, attributes:true, attributeFilter:attributes})
  observer.observe(document.head, {subtree:true, childList:true, characterData:true})
  return () => {
    observer.disconnect()
    walk(document.body, true)
    const title = document.querySelector('title')
    if (title) walk(title, true)
  }
}

export function LanguageSwitch({ fallback = false, placement = 'header' }: { fallback?: boolean; placement?: 'header' | 'sidebar' | 'account' }) {
  const {english} = useInterfaceLanguage()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  async function toggle() {
    setBusy(true)
    setFailed(false)
    try { await changeLanguage(english ? 'ro' : 'en') }
    catch { setFailed(true) }
    finally { setBusy(false) }
  }
  return <div translate="no" className={'be-locale screen-only ' + (fallback ? 'be-locale-backup' : 'be-locale-nav') + ' be-locale-' + placement}>
    <button type="button" disabled={busy} onClick={toggle} aria-label={english ? 'Schimbă în română' : 'Switch to English'} title={english ? 'Română' : 'English'} lang={english ? 'ro' : 'en'}>
      {placement === 'account' && <Globe size={16} aria-hidden="true" />}
      {busy ? '…' : placement === 'account' ? (english ? 'Română' : 'English') : (english ? 'RO' : 'EN')}
    </button>
    {failed && <span role="alert">Limba nu s-a încărcat. Încearcă din nou.</span>}
  </div>
}

export default function InterfaceLanguage() {
  const { t, english } = useInterfaceLanguage()
  useEffect(() => {
    const restore = () => { void changeLanguage(readLanguage(), false).catch(() => {}) }
    const sync = (event: StorageEvent) => { if (!event.key || event.key === 'bookeasy-language') restore() }
    if (readLanguage() === 'en') restore()
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])
  useEffect(() => {
    if (english) return localizeInterface(t)
  }, [t, english])
  return <LanguageSwitch fallback />
}
