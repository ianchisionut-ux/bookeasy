import { useRef, type ReactNode } from 'react'
import { ArrowLeft, ChevronLeft, ChevronRight, Plus, SlidersHorizontal, X } from 'lucide-react'
import { PrintButton } from '@/components/print-button'

const views = [
  ['day', 'Zi'],
  ['week', 'Săptămână'],
  ['month', 'Lună'],
  ['agenda', 'Agendă'],
] as const

type PhoneToolbarProps = {
  view: string
  onView: (view: (typeof views)[number][0]) => void
  date: string
  dateLabel: string
  onDate: (date: string) => void
  onNavigate: (direction: -1 | 1) => void
  onToday: () => void
  onBack: () => void
  bookingSingular: string
  onAdd: () => void
  blockButton: ReactNode
  hasFilters: boolean
  onReset: () => void
  children: ReactNode
}

export default function CalendarPhoneToolbar({
  view, onView, date, dateLabel, onDate, onNavigate, onToday, onBack, bookingSingular,
  onAdd, blockButton, hasFilters, onReset, children,
}: PhoneToolbarProps) {
  const filters = useRef<HTMLDialogElement>(null)
  const closeFilters = () => filters.current?.close()

  return (
    <header className="calendar-phone-toolbar screen-only">
      <div className="calendar-phone-navigation">
        <button type="button" aria-label="Înapoi la lună și agendă" onClick={onBack}><ArrowLeft size={21} /></button>
        <button type="button" aria-label="Intervalul anterior" onClick={() => onNavigate(-1)}><ChevronLeft size={20} /></button>
        <label className="calendar-phone-date">
          <span aria-live="polite">{dateLabel}</span>
          <input type="date" aria-label="Alege data" value={date} onChange={event => onDate(event.target.value)} />
        </label>
        <button type="button" aria-label="Intervalul următor" onClick={() => onNavigate(1)}><ChevronRight size={20} /></button>
        <button
          type="button"
          className="calendar-mobile-options-trigger"
          aria-label={hasFilters ? 'Căutare și filtre active' : 'Căutare și filtre'}
          aria-haspopup="dialog"
          onClick={() => filters.current?.showModal()}
        >
          <SlidersHorizontal size={19} />
          {hasFilters && <span aria-hidden="true" />}
        </button>
        <button type="button" className="calendar-phone-add" aria-label={`Adaugă ${bookingSingular}`} onClick={onAdd}>
          <Plus size={23} />
        </button>
      </div>
      <div className="calendar-phone-actions">
        <div className="calendar-phone-views" role="group" aria-label="Vizualizare calendar">
          {views.map(([key, label]) => (
            <button key={key} type="button" aria-pressed={view === key} onClick={() => onView(key)} aria-label={label}>
              {key === 'week' ? (
                <>
                  <span className="calendar-week-full">{label}</span>
                  <span className="calendar-week-short">Săpt.</span>
                </>
              ) : label}
            </button>
          ))}
        </div>
        {blockButton}
      </div>
      <dialog ref={filters} className="calendar-block-dialog calendar-phone-filters" aria-labelledby="calendar-filter-title">
        <div className="flex items-center justify-between gap-2">
          <h2 id="calendar-filter-title" className="text-lg font-semibold">Căutare și filtre</h2>
          <button type="button" className="calendar-icon-button" aria-label="Închide" onClick={closeFilters}><X size={18} /></button>
        </div>
        <div className="calendar-mobile-fields">{children}</div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary" onClick={() => { onToday(); closeFilters() }}>Astăzi</button>
          <PrintButton />
          {hasFilters && <button type="button" className="btn-secondary" onClick={onReset}>Resetează filtrele</button>}
        </div>
        <button type="button" className="btn-primary mt-3 w-full" onClick={closeFilters}>Vezi calendarul</button>
      </dialog>
    </header>
  )
}
