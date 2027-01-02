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
    return <input type="time" aria-label="Ora în format 24 de ore" className="input-field min-w-0 w-full tabular-nums" value={value} onChange={event => onChange(event.target.value)} />
  }
  return <Time10Select className="input-field min-w-0 w-full tabular-nums" value={value} onChange={onChange} />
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
      <p className="mb-1.5 text-xs font-semibold tracking-wide text-[var(--accent)]">Pasul 2 din 4</p>
      <h1 className="mb-2 text-2xl font-bold tracking-tight">Care e programul tău?</h1>
      <p className="ui-muted mb-6 text-sm leading-relaxed">Clienții vor vedea doar orele disponibile din acest program.</p>

      <div className="divide-y divide-[var(--border-soft)]">
        {hours.map((h, index) => (
          <div key={index} className="grid grid-cols-[1fr_auto] items-center gap-x-3 py-2 text-sm sm:grid-cols-[6rem_auto_1fr]">
            <span className="font-medium">{WEEKDAY_LABELS[h.weekday]}</span>
            <label className="ui-muted flex min-h-11 cursor-pointer items-center gap-2">
              <input type="checkbox" className="size-4" aria-label={`${WEEKDAY_LABELS[h.weekday]} deschis`} checked={!h.closed} onChange={(e) => updateHour(index, { closed: !e.target.checked })} />
              deschis
            </label>
            {!h.closed && (
              <div className="col-span-2 grid min-w-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:col-span-1">
                <TimeField value={h.startTime} onChange={(value) => updateHour(index, { startTime: value })} />
                <span className="ui-muted">–</span>
                <TimeField value={h.endTime} onChange={(value) => updateHour(index, { endTime: value })} />
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="flex flex-wrap justify-between gap-2 mt-6">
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
