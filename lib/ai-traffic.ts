// Recognises visits that come from AI assistants, so GA4 can report them
// separately from search and social. Only the assistant's name is kept,
// never the conversation URL or the question asked.

const AI_HOSTS: ReadonlyArray<readonly [RegExp, string]> = [
  [/(^|\.)chatgpt\.com$/, 'chatgpt'],
  [/(^|\.)chat\.openai\.com$/, 'chatgpt'],
  [/(^|\.)perplexity\.ai$/, 'perplexity'],
  [/(^|\.)gemini\.google\.com$/, 'gemini'],
  [/(^|\.)bard\.google\.com$/, 'gemini'],
  [/(^|\.)copilot\.microsoft\.com$/, 'copilot'],
  [/(^|\.)claude\.ai$/, 'claude'],
  [/(^|\.)chat\.deepseek\.com$/, 'deepseek'],
  [/(^|\.)meta\.ai$/, 'meta_ai'],
  [/(^|\.)grok\.com$/, 'grok'],
  [/(^|\.)chat\.mistral\.ai$/, 'mistral'],
  [/(^|\.)you\.com$/, 'you'],
]

// Some assistants tag outbound links instead of sending a referrer
// (ChatGPT adds utm_source=chatgpt.com, for example).
const AI_UTM_SOURCES: ReadonlyArray<readonly [RegExp, string]> = [
  [/^chatgpt(\.com)?$|^openai$/i, 'chatgpt'],
  [/^perplexity(\.ai)?$/i, 'perplexity'],
  [/^gemini(\.google\.com)?$/i, 'gemini'],
  [/^copilot(\.microsoft\.com)?$/i, 'copilot'],
  [/^claude(\.ai)?$/i, 'claude'],
  [/^deepseek$/i, 'deepseek'],
  [/^meta\.?ai$/i, 'meta_ai'],
  [/^grok(\.com)?$/i, 'grok'],
]

export function aiTrafficSource(url: URL, referrer: string): string | null {
  const utm = url.searchParams.get('utm_source')?.trim() ?? ''
  for (const [pattern, name] of AI_UTM_SOURCES) if (utm && pattern.test(utm)) return name
  if (!referrer) return null
  try {
    const host = new URL(referrer).hostname.toLowerCase()
    for (const [pattern, name] of AI_HOSTS) if (pattern.test(host)) return name
  } catch {
    return null
  }
  return null
}

const STORAGE_KEY = 'bookeasy_ai_source'
let entrySource: string | null | undefined

// Called once per page load with the landing URL. Kept in memory; written to
// sessionStorage only after analytics consent, so it survives a full reload.
export function rememberEntryAiSource(url: URL, referrer: string) {
  if (entrySource !== undefined) return entrySource
  entrySource = aiTrafficSource(url, referrer)
  return entrySource
}

export function persistAiSource() {
  if (!entrySource) return
  try { sessionStorage.setItem(STORAGE_KEY, entrySource) } catch { /* storage blocked */ }
}

export function clearStoredAiSource() {
  try { sessionStorage.removeItem(STORAGE_KEY) } catch { /* storage blocked */ }
}

export function currentAiSource(): string | null {
  if (entrySource) return entrySource
  try { return sessionStorage.getItem(STORAGE_KEY) } catch { return null }
}
