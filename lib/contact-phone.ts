export const INVALID_PHONE = 'Introdu un număr de telefon valid, cu prefix de țară pentru numerele din străinătate.'

// Plausibility only, not ownership verification. Keep landlines and international
// numbers, accepting common separators without silently stripping arbitrary text.
export function isPlausiblePhone(raw: string): boolean {
  const phone = raw.trim()
  if (phone.length > 30 || !/^\+?[\d ()\/.\-\u00a0\u202f]+$/.test(phone)) return false
  const digits = phone.replace(/\D/g, '')
  const plus = phone.startsWith('+')
  const international = plus || digits.startsWith('00')
  const number = !plus && international ? digits.slice(2) : digits
  if (!/^\d{7,15}$/.test(number) || /^(\d)\1+$/.test(number)) return false
  if (number.startsWith('0')) return !international && /^0[1-9]\d{8}$/.test(number)
  if (number.startsWith('40')) return /^40[1-9]\d{8}$/.test(number)
  return true
}
