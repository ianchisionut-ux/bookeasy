export const requestLabels = {
  REQUESTED: 'De verificat', ACCEPTED: 'Acceptată de clinică', DECLINED: 'Refuzată de clinică',
} as const
export const resultLabels = {
  INSURED: 'Asigurat', UNINSURED: 'Neasigurat', INCONCLUSIVE: 'Rezultat neconcludent',
} as const
export type CnasConfigFields = {
  enabled: boolean
  casName: string
  contractNumber: string
  serviceIds: string[]
  referralServiceIds: string[]
}
export type CnasCheckInfo = { result: string; checkedAt: string }
// A family can share a phone. Never infer that its owner is the person being booked.
export function matchesPatient(contactName: string | null, patientName: string | null) {
  const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .trim().toLowerCase().split(/\s+/).sort().join(' ')
  return Boolean(patientName?.trim() && (!contactName || normalize(contactName) === normalize(patientName)))
}
export function checkLabel(result: string) {
  return resultLabels[result as keyof typeof resultLabels] ?? 'Neverificat'
}
export function cnasTime(value: string | Date) {
  return new Date(value).toLocaleString('ro-RO', { timeZone: 'Europe/Bucharest', dateStyle: 'medium', timeStyle: 'short' })
}
