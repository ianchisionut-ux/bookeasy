'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { fetchWithTimeout } from '@/lib/fetch-with-timeout'
import { OnboardingProgress } from '@/components/onboarding-progress'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Time10Select } from '@/components/working-date-time-picker'
import { onboardingHours, type OnboardingHour } from '@/lib/onboarding-hours'

const WEEKDAY_LABELS = ['Duminică', 'Luni', 'Marți', 'Miercuri', 'Joi', 'Vineri', 'Sâmbătă']

type WorkingHour = OnboardingHour & { closed: boolean }

// Keep imported times outside the 10-minute grid (including 23:59) visible.
function TimeField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  if (!value.endsWith('0')) {
    return <input type="time" aria-label="Ora în format 24 de ore" className="input-field" value={value} onChange={event => onChange(event.target.value)} />
  }
  return <Time10Select value={value} onChange={onChange} />
}

const DEFAULT_HOURS: WorkingHour[] = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
  weekday,
  startTime: '09:00',
  endTime: '18:00',
  closed: weekday === 0,
}))

export default function Step2Form({ saved }: { saved: OnboardingHour[] }) {
  const router = useRouter()
  const [hours, setHours] = useState<WorkingHour[]>(() => saved.length === 0 ? DEFAULT_HOURS : DEFAULT_HOURS.flatMap<WorkingHour>(day => {
    const ranges = saved.filter(hour => hour.weekday === day.weekday)
    return ranges.length ? ranges.map(hour => ({ ...hour, closed: false })) : [{ ...day, closed: true }]
  }))
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  function updateHour(index: number, patch: Partial<WorkingHour>) {
    setHours((prev) => prev.map((h, i) => (i === index ? { ...h, ...patch } : h)))
  }

  async function handleSubmit() {
    const workingHours = hours
      .filter((h) => !h.closed)
      .map((h) => ({ weekday: h.weekday, startTime: h.startTime, endTime: h.endTime }))
    const result = onboardingHours.safeParse(workingHours)
    if (!result.success) {
      setError(result.error.issues[0].message)
      return
    }
    setLoading(true)
    setError('')

    try {
      const response = await fetchWithTimeout('/api/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ step: 2, data: { workingHours } }),
      })
      if (!response.ok) { const result = await response.json(); throw new Error(typeof result.error === 'string' ? result.error : 'Programul nu a putut fi salvat.') }
      router.push('/onboarding/step-3')
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Conexiune eșuată. Încearcă din nou.')
      setLoading(false)
    }
  }

  return (
    <Card>
      <OnboardingProgress step={2} />
      <p className="text-xs text-gray-500 mb-1">Pasul 2 din 4</p>
      <h1 className="text-xl font-semibold mb-1">Care e programul tău?</h1>
      <p className="text-sm text-gray-500 mb-6">Botul va propune clienților doar sloturi din acest program.</p>

      <div className="flex flex-col gap-2">
        {hours.map((h, index) => (
          <div key={index} className="flex flex-wrap items-center gap-2 sm:gap-3 text-sm py-1">
            <span className="w-20 sm:w-24 text-gray-600 shrink-0">{WEEKDAY_LABELS[h.weekday]}</span>
            <label className="flex items-center gap-1.5 text-gray-500 shrink-0">
              <input type="checkbox" checked={!h.closed} onChange={(e) => updateHour(index, { closed: !e.target.checked })} />
              deschis
            </label>
            {!h.closed && (
              <div className="flex items-center gap-2 shrink-0">
                <TimeField value={h.startTime} onChange={(value) => updateHour(index, { startTime: value })} />
                <span className="text-gray-400">–</span>
                <TimeField value={h.endTime} onChange={(value) => updateHour(index, { endTime: value })} />
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="flex justify-between mt-6">
        <Button variant="secondary" onClick={() => router.push('/onboarding/step-1')}>
          ← Înapoi
        </Button>
        <Button onClick={handleSubmit} disabled={loading}>
          {loading ? 'Se salvează...' : 'Continuă →'}
        </Button>
      </div>
      {error && <p role="alert" className="text-sm text-red-600 mt-3 text-right">{error}</p>}
    </Card>
  )
}
