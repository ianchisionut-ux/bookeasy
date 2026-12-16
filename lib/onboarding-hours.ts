import { z } from 'zod'

const time = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, 'Completează ore valide în formatul HH:MM.')

export const onboardingHours = z.array(
  z.object({
    weekday: z.number().int().min(0).max(6),
    startTime: time,
    endTime: time,
  }).refine(({ startTime, endTime }) => startTime < endTime, {
    message: 'Ora de deschidere trebuie să fie înaintea orei de închidere.',
  })
).min(1, 'Alege cel puțin o zi deschisă.').refine(hours => {
  const sorted = [...hours].sort((a, b) => a.weekday - b.weekday || a.startTime.localeCompare(b.startTime))
  return sorted.every((hour, index) => {
    const previous = sorted[index - 1]
    return !previous || previous.weekday !== hour.weekday || previous.endTime <= hour.startTime
  })
}, 'Intervalele din aceeași zi nu se pot suprapune.')

export type OnboardingHour = z.infer<typeof onboardingHours>[number]
