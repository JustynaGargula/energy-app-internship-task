import { useEffect, useMemo, useState } from 'react'
import { apiUrl } from '../api'
import { requestErrorMessage, responseError } from './requestUtils'
import {
  addLondonCalendarDays,
  buildScheduleDays,
  formatTime,
  fullHourLabel,
  londonDateKey,
  londonDateTimeFormatter,
  londonDayFormatter,
  londonMidnight,
} from './dateUtils'
import type { AvailabilityResponse, Charger, ReservationSelection } from './types'

type ReservationBookingViewProps = {
  chargers: Charger[]
  chargerLoading: boolean
  chargerError: string | null
  reservationLoading: boolean
  reservationError: string | null
  reservationSuccess: string | null
  refreshKey: number
  clearReservationMessages(): void
  onCreateReservation(chargerId: number, startsAt: string, endsAt: string): Promise<number | null>
}

const MOBILE_SCHEDULE_QUERY = '(max-width: 760px)'

export default function ReservationBookingView({
  chargers,
  chargerLoading,
  chargerError,
  reservationLoading,
  reservationError,
  reservationSuccess,
  refreshKey,
  clearReservationMessages,
  onCreateReservation,
}: ReservationBookingViewProps) {
  const [chargerSearch, setChargerSearch] = useState('')
  const [selectedChargerId, setSelectedChargerId] = useState<number | null>(null)
  const [searchOpen, setSearchOpen] = useState(false)
  const [availability, setAvailability] = useState<AvailabilityResponse | null>(null)
  const [availabilityLoading, setAvailabilityLoading] = useState(false)
  const [availabilityError, setAvailabilityError] = useState<string | null>(null)
  const [windowShift, setWindowShift] = useState(0)
  const [selection, setSelection] = useState<ReservationSelection | null>(null)
  const [isCompactSchedule, setIsCompactSchedule] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia?.(MOBILE_SCHEDULE_QUERY).matches === true,
  )

  useEffect(() => {
    const mediaQuery = window.matchMedia?.(MOBILE_SCHEDULE_QUERY)
    if (!mediaQuery) return

    const updateScheduleSize = (event: MediaQueryListEvent | MediaQueryList) => {
      setIsCompactSchedule(event.matches)
      setWindowShift(0)
    }
    if (mediaQuery.addEventListener) mediaQuery.addEventListener('change', updateScheduleSize)
    else mediaQuery.addListener(updateScheduleSize)
    return () => {
      if (mediaQuery.removeEventListener) mediaQuery.removeEventListener('change', updateScheduleSize)
      else mediaQuery.removeListener(updateScheduleSize)
    }
  }, [])

  useEffect(() => {
    if (selectedChargerId === null) {
      setAvailability(null)
      setAvailabilityError(null)
      setAvailabilityLoading(false)
      return
    }

    const controller = new AbortController()

    async function loadAvailability() {
      setAvailabilityLoading(true)
      setAvailabilityError(null)
      setAvailability(null)
      setSelection(null)

      const todayInLondon = londonDateKey(new Date())
      const from = londonMidnight(todayInLondon)
      const to = londonMidnight(addLondonCalendarDays(todayInLondon, 7))
      const query = new URLSearchParams({
        chargerId: String(selectedChargerId),
        from: from.toISOString(),
        to: to.toISOString(),
      })

      try {
        const response = await fetch(apiUrl(`/api/chargers/availability?${query}`), { signal: controller.signal })
        if (!response.ok) {
          throw new Error(await responseError(response, `Nie udało się pobrać dostępności (błąd ${response.status}).`))
        }
        const body = await response.json() as AvailabilityResponse
        setAvailability(body)
      } catch (requestError) {
        if (requestError instanceof DOMException && requestError.name === 'AbortError') return
        setAvailabilityError(requestErrorMessage(requestError, 'Nie udało się pobrać dostępności ładowarki.'))
      } finally {
        if (!controller.signal.aborted) setAvailabilityLoading(false)
      }
    }

    void loadAvailability()
    return () => controller.abort()
  }, [selectedChargerId, refreshKey])

  const filteredChargers = chargers.filter((charger) =>
    `${charger.name} ${charger.location}`.toLocaleLowerCase('pl-PL')
      .includes(chargerSearch.toLocaleLowerCase('pl-PL')),
  )
  const scheduleDays = useMemo(
    () => availability ? buildScheduleDays(availability.intervals, Date.now()) : [],
    [availability],
  )
  const allSlots = scheduleDays.flatMap((day) => day.slots)
  const halfHourMs = 30 * 60 * 1000
  const windowHours = isCompactSchedule ? 4 : 12
  const windowDurationMs = windowHours * 60 * 60 * 1000
  const initialWindowStart = Math.floor(Date.now() / halfHourMs) * halfHourMs
  const visibleWindowStart = initialWindowStart + windowShift * windowDurationMs
  const visibleWindowEnd = visibleWindowStart + windowDurationMs
  const visibleSlots = allSlots.filter((slot) => {
    const startsAt = Date.parse(slot.startsAt)
    return startsAt >= visibleWindowStart && startsAt < visibleWindowEnd
  })
  const firstSlotStart = allSlots.length ? Date.parse(allSlots[0].startsAt) : 0
  const lastSlotEnd = allSlots.length ? Date.parse(allSlots[allSlots.length - 1].endsAt) : 0
  const canShowPreviousWindow = visibleWindowStart - windowDurationMs >= firstSlotStart
  const canShowNextWindow = visibleWindowEnd + windowDurationMs <= lastSlotEnd
  const selectedStart = selection ? Math.min(selection.anchor, selection.focus) : -1
  const selectedEnd = selection ? Math.max(selection.anchor, selection.focus) : -1
  const selectedSlots = selectedStart >= 0 ? allSlots.slice(selectedStart, selectedEnd + 1) : []
  const selectedHours = selectedSlots.length / 2
  const selectionIsValid = selectedSlots.length >= 2
    && selectedSlots.length <= 12
    && selectedSlots.length % 2 === 0
    && selectedSlots.every((slot, index) => {
      if (!slot.available || slot.past) return false
      if (index === 0) return true
      return Date.parse(slot.startsAt) === Date.parse(selectedSlots[index - 1].endsAt)
    })
  const selectedCharger = chargers.find((charger) => charger.id === selectedChargerId)

  function chooseCharger(charger: Charger) {
    clearReservationMessages()
    setChargerSearch(`${charger.name} — ${charger.location}`)
    setSelectedChargerId(charger.id)
    setWindowShift(0)
    setSearchOpen(false)
  }

  function selectSlot(index: number) {
    const clickedSlot = allSlots[index]
    if (!clickedSlot?.available || clickedSlot.past) return
    clearReservationMessages()

    if (!selection) {
      setSelection({ anchor: index, focus: index })
      return
    }

    const start = Math.min(selection.anchor, index)
    const end = Math.max(selection.anchor, index)
    const candidate = allSlots.slice(start, end + 1)
    const canExtend = candidate.length <= 12
      && candidate.every((slot, candidateIndex) => {
        if (!slot.available || slot.past) return false
        if (candidateIndex === 0) return true
        return Date.parse(slot.startsAt) === Date.parse(candidate[candidateIndex - 1].endsAt)
      })

    if (canExtend) {
      setSelection({ anchor: selection.anchor, focus: index })
    } else {
      setSelection({ anchor: index, focus: index })
    }
  }

  async function reserveSelectedTime() {
    if (!selectedCharger || !selectionIsValid || reservationLoading) return
    const startSlot = allSlots[selectedStart]
    const endSlot = allSlots[selectedEnd]
    const createdId = await onCreateReservation(
      selectedCharger.id,
      startSlot.startsAt,
      endSlot.endsAt,
    )
    if (createdId !== null) setSelection(null)
  }

  return (
    <>
      <div className="reservation-intro">
        <p className="eyebrow">Zarezerwuj termin</p>
        <h2 id="reservation-title">Wybór ładowarki i utworzenie rezerwacji</h2>
        <p>Wybierz ładowarkę, zaznacz dostępne bloki i zarezerwuj od 1 do 6 pełnych godzin.</p>
      </div>

      <div className="charger-picker-wrap">
        <label htmlFor="charger-search">Ładowarka</label>
        <div className="charger-picker">
          <input
            id="charger-search"
            type="search"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={searchOpen}
            aria-controls="charger-options"
            aria-describedby="charger-picker-hint"
            placeholder={chargerLoading ? 'Pobieram listę ładowarek…' : 'Wpisz nazwę lub lokalizację'}
            value={chargerSearch}
            disabled={chargerLoading || chargers.length === 0}
            onFocus={() => setSearchOpen(true)}
            onBlur={() => window.setTimeout(() => setSearchOpen(false), 120)}
            onChange={(event) => {
              setChargerSearch(event.target.value)
              setSelectedChargerId(null)
              setSearchOpen(true)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') setSearchOpen(false)
              if (event.key === 'Enter' && searchOpen && filteredChargers.length > 0) {
                event.preventDefault()
                chooseCharger(filteredChargers[0])
              }
            }}
          />
          <span className="charger-picker-icon" aria-hidden="true">⌄</span>
          {searchOpen && !chargerLoading && (
            <div className="charger-options" id="charger-options" role="listbox" aria-label="Dostępne ładowarki">
              {filteredChargers.length > 0 ? filteredChargers.map((charger) => (
                <button
                  key={charger.id}
                  type="button"
                  role="option"
                  aria-selected={charger.id === selectedChargerId}
                  className="charger-option"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => chooseCharger(charger)}
                >
                  <span className="charger-option-line">
                    <strong>{charger.name}</strong>
                    <i aria-hidden="true">·</i>
                    <small>{charger.location}</small>
                  </span>
                </button>
              )) : (
                <p className="charger-options-empty">Nie znaleziono ładowarki o tej nazwie.</p>
              )}
            </div>
          )}
        </div>
        <small id="charger-picker-hint">Możesz wyszukiwać po nazwie lub lokalizacji.</small>
        {chargerLoading && <p className="reservation-inline-message">Pobieram listę ładowarek…</p>}
        {chargerError && <p className="reservation-error" role="alert">{chargerError}</p>}
        {!chargerLoading && !chargerError && chargers.length === 0 && (
          <p className="reservation-inline-message">Brak ładowarek do wyświetlenia.</p>
        )}
      </div>

      {selectedCharger && (
        <div className="selected-charger-summary">
          <span className="selected-charger-icon" aria-hidden="true">⚡</span>
          <div>
            <strong>{selectedCharger.name}</strong>
            <span>{selectedCharger.location}</span>
          </div>
          <span className="timezone-chip">Europe/London</span>
        </div>
      )}

      {availabilityLoading && <div className="reservation-inline-message">Pobieram dostępność…</div>}
      {availabilityError && <p className="reservation-error" role="alert">{availabilityError}</p>}

      {availability && !availabilityLoading && (
        <div className="schedule-panel">
          <div className="schedule-heading">
            <div>
              <h3>Dostępność w {windowHours}-godzinnym oknie</h3>
              <p>Kliknij pierwszy, a następnie ostatni blok wybranego terminu.</p>
              <strong className="schedule-window-range">
                {londonDateTimeFormatter.format(new Date(visibleWindowStart))} – {londonDateTimeFormatter.format(new Date(visibleWindowEnd))}
              </strong>
            </div>
            <div className="schedule-legend" aria-label="Legenda harmonogramu">
              <span><i className="legend-swatch legend-available" />Dostępny</span>
              <span><i className="legend-swatch legend-unavailable" />Zajęty</span>
              <span><i className="legend-swatch legend-past" />Miniony</span>
            </div>
          </div>

          <div className="schedule-timeline-navigation">
            <button
              type="button"
              className="schedule-window-arrow schedule-window-arrow-left"
              aria-label={`Poprzednie ${windowHours} godzin${windowHours === 4 ? 'y' : ''}`}
              title={`Poprzednie ${windowHours} godzin${windowHours === 4 ? 'y' : ''}`}
              disabled={!canShowPreviousWindow}
              onClick={() => setWindowShift((shift) => shift - 1)}
            />
            <div className="schedule-scroll" role="region" aria-label="Harmonogram dostępności na 12 godzin" tabIndex={0}>
              <div className="schedule-timeline">
                {visibleSlots.map((slot) => {
                  const selected = selection !== null
                    && slot.index >= selectedStart
                    && slot.index <= selectedEnd
                  const stateClass = slot.past
                    ? 'slot-past'
                    : slot.available ? 'slot-available' : 'slot-unavailable'
                  return (
                    <div className="schedule-timeline-slot" key={slot.startsAt}>
                      <span className="schedule-hour-label" aria-hidden="true">{fullHourLabel(slot.startsAt)}</span>
                      <button
                        type="button"
                        className={`schedule-slot ${stateClass}${selected ? ' slot-selected' : ''}`}
                        disabled={slot.past || !slot.available || reservationLoading}
                        aria-pressed={selected}
                        aria-label={`${slot.dateLabel}, ${slot.timeLabel}, ${slot.past ? 'czas minął' : slot.available ? 'dostępny' : 'zajęty'}`}
                        title={`${slot.dateLabel}, ${slot.timeLabel} · ${slot.past ? 'Czas minął' : slot.available ? 'Dostępny' : 'Zajęty'}`}
                        onClick={() => selectSlot(slot.index)}
                      />
                    </div>
                  )
                })}
                {visibleSlots.length === 0 && <p className="schedule-empty-window">Brak danych dla tego przedziału czasu.</p>}
              </div>
            </div>
            <button
              type="button"
              className="schedule-window-arrow schedule-window-arrow-right"
              aria-label={`Następne ${windowHours} godzin${windowHours === 4 ? 'y' : ''}`}
              title={`Następne ${windowHours} godzin${windowHours === 4 ? 'y' : ''}`}
              disabled={!canShowNextWindow}
              onClick={() => setWindowShift((shift) => shift + 1)}
            />
          </div>

          <div className="reservation-action-row">
            <div className="selection-summary" aria-live="polite">
              {selection ? (
                <>
                  <strong>{selectedHours.toLocaleString('pl-PL')} godz.</strong>
                  <span>
                    {formatTime(allSlots[selectedStart].startsAt)}–{formatTime(allSlots[selectedEnd].endsAt)}
                    {' · '}{londonDayFormatter.format(new Date(allSlots[selectedStart].startsAt))}
                  </span>
                  {!selectionIsValid && <small>Zaznacz parzystą liczbę bloków, od 2 do 12.</small>}
                </>
              ) : (
                <span>Nie wybrano terminu. Rezerwacja musi trwać od 1 do 6 pełnych godzin.</span>
              )}
            </div>
            <button
              type="button"
              className="reserve-button"
              disabled={!selectionIsValid || reservationLoading}
              onClick={() => void reserveSelectedTime()}
            >
              {reservationLoading ? 'Rezerwuję…' : 'Zarezerwuj'}
            </button>
          </div>

          {reservationError && <p className="reservation-error" role="alert">{reservationError}</p>}
          {reservationSuccess && <p className="reservation-success" role="status">{reservationSuccess}</p>}
          <p className="schedule-footnote">Godziny harmonogramu podano w strefie Europe/London.</p>
        </div>
      )}
    </>
  )
}
