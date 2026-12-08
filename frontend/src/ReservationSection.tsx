import { useEffect, useMemo, useState } from 'react'
import { apiUrl } from './api'

type Charger = {
  id: number
  name: string
  location: string
}

type ChargerListResponse = {
  chargers: Charger[]
}

type AvailabilityInterval = {
  startsAt: string
  endsAt: string
  available: boolean
}

type AvailabilityResponse = {
  chargerId: number
  from: string
  to: string
  intervals: AvailabilityInterval[]
}

type ScheduleSlot = AvailabilityInterval & {
  index: number
  dateKey: string
  dateLabel: string
  timeLabel: string
  past: boolean
}

type ScheduleDay = {
  key: string
  label: string
  slots: ScheduleSlot[]
}

type ReservationResponse = {
  id: number
  chargerId: number
  chargerName?: string
  location?: string
  startsAt: string
  endsAt: string
  status: ReservationStatus
  createdAt: string
}

type ReservationsResponse = {
  reservations: ReservationResponse[]
}

type Selection = {
  anchor: number
  focus: number
}

const londonPartsFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London',
  calendar: 'gregory',
  numberingSystem: 'latn',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})

const londonTimeFormatter = new Intl.DateTimeFormat('pl-PL', {
  timeZone: 'Europe/London',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

const londonDateTimeFormatter = new Intl.DateTimeFormat('pl-PL', {
  timeZone: 'Europe/London',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

const londonDayFormatter = new Intl.DateTimeFormat('pl-PL', {
  timeZone: 'Europe/London',
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
})

const londonReservationDateFormatter = new Intl.DateTimeFormat('pl-PL', {
  timeZone: 'Europe/London',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
})

const londonMonthFormatter = new Intl.DateTimeFormat('pl-PL', {
  timeZone: 'Europe/London',
  month: 'long',
  year: 'numeric',
})

const calendarWeekdays = ['Pon', 'Wt', 'Śr', 'Czw', 'Pt', 'Sob', 'Niedz']

function londonDateParts(date: Date) {
  const parts = Object.fromEntries(londonPartsFormatter.formatToParts(date).map(({ type, value }) => [type, value]))
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
  }
}

function londonDateKey(date: Date) {
  const { year, month, day } = londonDateParts(date)
  return `${year.toString().padStart(4, '0')}-${month.toString().padStart(2, '0')}-${day.toString().padStart(2, '0')}`
}

function addLondonCalendarDays(dateKey: string, numberOfDays: number) {
  const [year, month, day] = dateKey.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day + numberOfDays)).toISOString().slice(0, 10)
}

function londonMidnight(dateKey: string) {
  const [year, month, day] = dateKey.split('-').map(Number)
  const desiredUtc = Date.UTC(year, month - 1, day)
  let candidate = desiredUtc

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const local = londonDateParts(new Date(candidate))
    const representedAsUtc = Date.UTC(
      local.year,
      local.month - 1,
      local.day,
      local.hour,
      local.minute,
      local.second,
    )
    candidate += desiredUtc - representedAsUtc
  }

  return new Date(candidate)
}

function formatTime(value: string) {
  return londonTimeFormatter.format(new Date(value))
}

function formatReservationRange(startsAt: string, endsAt: string) {
  const start = new Date(startsAt)
  const end = new Date(endsAt)
  const startDate = londonReservationDateFormatter.format(start)
  const endDate = londonReservationDateFormatter.format(end)
  const startTime = formatTime(startsAt)
  const endTime = formatTime(endsAt)

  return londonDateKey(start) === londonDateKey(end)
    ? `${startDate}, ${startTime}–${endTime}`
    : `${startDate}, ${startTime} – ${endDate}, ${endTime}`
}

function formatCalendarReservationTime(startsAt: string, endsAt: string) {
  const crossesDay = londonDateKey(new Date(startsAt)) !== londonDateKey(new Date(endsAt))
  return `${formatTime(startsAt)}–${formatTime(endsAt)}${crossesDay ? ' (+1 dzień)' : ''}`
}

function fullHourLabel(value: string) {
  return londonDateParts(new Date(value)).minute === 0 ? formatTime(value) : ''
}

function buildScheduleDays(intervals: AvailabilityInterval[], now: number): ScheduleDay[] {
  const groups = new Map<string, ScheduleDay>()
  const sortedIntervals = [...intervals].sort(
    (first, second) => Date.parse(first.startsAt) - Date.parse(second.startsAt),
  )

  sortedIntervals.forEach((interval, index) => {
    const start = new Date(interval.startsAt)
    const key = londonDateKey(start)
    let group = groups.get(key)
    if (!group) {
      const label = londonDayFormatter.format(start)
      group = {
        key,
        label: label.charAt(0).toLocaleUpperCase('pl-PL') + label.slice(1),
        slots: [],
      }
      groups.set(key, group)
    }
    group.slots.push({
      ...interval,
      index,
      dateKey: key,
      dateLabel: group.label,
      timeLabel: `${formatTime(interval.startsAt)}–${formatTime(interval.endsAt)}`,
      past: Date.parse(interval.startsAt) <= now,
    })
  })

  return [...groups.values()]
}

async function responseError(response: Response, fallback: string) {
  const body = await response.json().catch(() => null) as { message?: string } | null
  return body?.message || fallback
}

function requestErrorMessage(requestError: unknown, fallback: string) {
  if (requestError instanceof TypeError) {
    return 'Nie udało się połączyć z serwerem. Sprawdź połączenie i spróbuj ponownie.'
  }
  return requestError instanceof Error ? requestError.message : fallback
}

type ReservationView = 'booking' | 'list' | 'calendar'
type ReservationStatus = 'ACTIVE' | 'CANCELLED' | 'PAST'
type ReservationStatusFilter = 'all' | ReservationStatus
type ReservationSort = 'date-nearest' | 'date-farthest' | 'charger-a-z' | 'charger-z-a'
const reservationStatusOrder: Record<ReservationStatus, number> = { ACTIVE: 0, PAST: 1, CANCELLED: 2 }

export default function ReservationSection({ view }: { view: ReservationView }) {
  const [chargers, setChargers] = useState<Charger[]>([])
  const [chargerSearch, setChargerSearch] = useState('')
  const [selectedChargerId, setSelectedChargerId] = useState<number | null>(null)
  const [searchOpen, setSearchOpen] = useState(false)
  const [chargerLoading, setChargerLoading] = useState(true)
  const [chargerError, setChargerError] = useState<string | null>(null)
  const [availability, setAvailability] = useState<AvailabilityResponse | null>(null)
  const [availabilityLoading, setAvailabilityLoading] = useState(false)
  const [availabilityError, setAvailabilityError] = useState<string | null>(null)
  const [windowShift, setWindowShift] = useState(0)
  const [selection, setSelection] = useState<Selection | null>(null)
  const [reservationLoading, setReservationLoading] = useState(false)
  const [reservationError, setReservationError] = useState<string | null>(null)
  const [reservationSuccess, setReservationSuccess] = useState<string | null>(null)
  const [reservations, setReservations] = useState<ReservationResponse[]>([])
  const [reservationsLoading, setReservationsLoading] = useState(false)
  const [reservationsError, setReservationsError] = useState<string | null>(null)
  const [cancellingReservationId, setCancellingReservationId] = useState<number | null>(null)
  const [cancellationError, setCancellationError] = useState<string | null>(null)
  const [reservationChargerFilter, setReservationChargerFilter] = useState('all')
  const [reservationStatusFilter, setReservationStatusFilter] = useState<ReservationStatusFilter>('all')
  const [reservationSort, setReservationSort] = useState<ReservationSort>('date-nearest')
  const [refreshKey, setRefreshKey] = useState(0)
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const today = londonDateParts(new Date())
    return new Date(Date.UTC(today.year, today.month - 1, 1))
  })

  useEffect(() => {
    const controller = new AbortController()

    async function loadChargers() {
      try {
        const response = await fetch(apiUrl('/api/chargers'), { signal: controller.signal })
        if (!response.ok) {
          throw new Error(await responseError(response, `Nie udało się pobrać ładowarek (błąd ${response.status}).`))
        }
        const body = await response.json() as ChargerListResponse
        setChargers(body.chargers ?? [])
      } catch (requestError) {
        if (requestError instanceof DOMException && requestError.name === 'AbortError') return
        setChargerError(requestErrorMessage(requestError, 'Nie udało się pobrać ładowarek.'))
      } finally {
        if (!controller.signal.aborted) setChargerLoading(false)
      }
    }

    void loadChargers()
    return () => controller.abort()
  }, [])

  useEffect(() => {
    const controller = new AbortController()

    async function loadReservations() {
      setReservationsLoading(true)
      setReservationsError(null)
      try {
        const response = await fetch(apiUrl('/api/reservations'), { signal: controller.signal })
        if (!response.ok) {
          throw new Error(await responseError(response, `Nie udało się pobrać rezerwacji (błąd ${response.status}).`))
        }
        const body = await response.json() as ReservationsResponse
        setReservations(body.reservations ?? [])
      } catch (requestError) {
        if (requestError instanceof DOMException && requestError.name === 'AbortError') return
        setReservationsError(requestErrorMessage(requestError, 'Nie udało się pobrać rezerwacji.'))
      } finally {
        if (!controller.signal.aborted) setReservationsLoading(false)
      }
    }

    void loadReservations()
    return () => controller.abort()
  }, [refreshKey])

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
      setReservationError(null)
      setReservationSuccess(null)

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
  const windowDurationMs = 12 * 60 * 60 * 1000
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
  const reservationChargerOptions = [...new Map(reservations.map((reservation) => [
    reservation.chargerId,
    {
      id: reservation.chargerId,
      name: reservation.chargerName ?? 'Ładowarka',
      location: reservation.location ?? '',
    },
  ])).values()].sort((first, second) => first.name.localeCompare(second.name, 'pl-PL'))
  const filteredReservations = reservations.filter((reservation) =>
    (reservationChargerFilter === 'all' || String(reservation.chargerId) === reservationChargerFilter)
      && (reservationStatusFilter === 'all' || reservation.status === reservationStatusFilter),
  )
  const sortedReservations = [...filteredReservations].sort((first, second) => {
    const groupOrder = reservationStatusOrder[first.status] - reservationStatusOrder[second.status]
    if (groupOrder !== 0) return groupOrder

    const dateOrder = Date.parse(first.startsAt) - Date.parse(second.startsAt)
    const chargerOrder = (first.chargerName ?? '').localeCompare(second.chargerName ?? '', 'pl-PL')
    if (reservationSort === 'date-nearest') return dateOrder
    if (reservationSort === 'date-farthest') return -dateOrder
    if (reservationSort === 'charger-z-a') return -chargerOrder || dateOrder
    return chargerOrder || dateOrder
  })
  const calendarYear = calendarMonth.getUTCFullYear()
  const calendarMonthIndex = calendarMonth.getUTCMonth()
  const calendarFirstDayOffset = (new Date(Date.UTC(calendarYear, calendarMonthIndex, 1)).getUTCDay() + 6) % 7
  const calendarDaysInMonth = new Date(Date.UTC(calendarYear, calendarMonthIndex + 1, 0)).getUTCDate()
  const calendarCellCount = Math.ceil((calendarFirstDayOffset + calendarDaysInMonth) / 7) * 7
  const calendarDays = Array.from({ length: calendarCellCount }, (_, index) => {
    const date = new Date(Date.UTC(calendarYear, calendarMonthIndex, index - calendarFirstDayOffset + 1))
    return {
      date,
      key: date.toISOString().slice(0, 10),
      inMonth: date.getUTCMonth() === calendarMonthIndex,
    }
  })
  const activeReservations = reservations.filter((reservation) => reservation.status === 'ACTIVE')
  const activeReservationsByStartDate = new Map<string, ReservationResponse[]>()
  activeReservations.forEach((reservation) => {
    const key = londonDateKey(new Date(reservation.startsAt))
    const dayReservations = activeReservationsByStartDate.get(key) ?? []
    dayReservations.push(reservation)
    activeReservationsByStartDate.set(key, dayReservations)
  })
  const activeReservationsInMonth = activeReservations.filter((reservation) => {
    const reservationDate = londonDateParts(new Date(reservation.startsAt))
    return reservationDate.year === calendarYear && reservationDate.month === calendarMonthIndex + 1
  })

  function chooseCharger(charger: Charger) {
    setChargerSearch(`${charger.name} — ${charger.location}`)
    setSelectedChargerId(charger.id)
    setWindowShift(0)
    setSearchOpen(false)
  }

  function selectSlot(index: number) {
    const clickedSlot = allSlots[index]
    if (!clickedSlot?.available || clickedSlot.past) return

    if (!selection) {
      setSelection({ anchor: index, focus: index })
      setReservationError(null)
      setReservationSuccess(null)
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
    setReservationError(null)
    setReservationSuccess(null)
  }

  async function reserveSelectedTime() {
    if (!selectedCharger || !selectionIsValid || reservationLoading) return
    const startSlot = allSlots[selectedStart]
    const endSlot = allSlots[selectedEnd]
    setReservationLoading(true)
    setReservationError(null)
    setReservationSuccess(null)

    try {
      const response = await fetch(apiUrl('/api/reservations'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chargerId: selectedCharger.id,
          startsAt: startSlot.startsAt,
          endsAt: endSlot.endsAt,
        }),
      })
      const body = await response.json().catch(() => null) as ReservationResponse | { message?: string } | null
      if (!response.ok) {
        throw new Error(body && 'message' in body && body.message
          ? body.message
          : `Nie udało się utworzyć rezerwacji (błąd ${response.status}).`)
      }
      if (!body || !('id' in body)) {
        throw new Error('Backend utworzył rezerwację, ale zwrócił nieprawidłową odpowiedź.')
      }

      setReservationSuccess(`Rezerwacja #${body.id} została utworzona.`)
      setSelection(null)
      setRefreshKey((current) => current + 1)
    } catch (requestError) {
      setReservationError(requestErrorMessage(requestError, 'Nie udało się utworzyć rezerwacji.'))
    } finally {
      setReservationLoading(false)
    }
  }

  async function cancelReservation(reservationId: number) {
    if (cancellingReservationId !== null) return
    setCancellingReservationId(reservationId)
    setCancellationError(null)
    try {
      const response = await fetch(apiUrl(`/api/reservations/${reservationId}`), { method: 'DELETE' })
      if (!response.ok) {
        throw new Error(await responseError(response, `Nie udało się anulować rezerwacji (błąd ${response.status}).`))
      }
      setReservations((current) => current.map((reservation) => reservation.id === reservationId
        ? { ...reservation, status: 'CANCELLED' }
        : reservation))
      setRefreshKey((current) => current + 1)
    } catch (requestError) {
      setCancellationError(requestErrorMessage(requestError, 'Nie udało się anulować rezerwacji.'))
    } finally {
      setCancellingReservationId(null)
    }
  }

  return (
    <div className={view === 'booking' ? 'reservation-section' : 'reservation-view-shell'}>
      {view === 'booking' && <>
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
              <h3>Dostępność w 12-godzinnym oknie</h3>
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
              aria-label="Poprzednie 12 godzin"
              title="Poprzednie 12 godzin"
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
              aria-label="Następne 12 godzin"
              title="Następne 12 godzin"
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
      </>}

      {view === 'list' && <section className="reservation-list-panel" aria-labelledby="reservation-list-title">
        <div className="reservation-list-heading">
          <div>
            <p className="eyebrow">Zarządzaj rezerwacjami</p>
            <h2 id="reservation-list-title">Lista rezerwacji</h2>
            <p>Filtruj według ładowarki lub statusu albo zmień kolejność wyświetlania.</p>
          </div>
        </div>
        {reservations.length > 0 && (
          <div className="reservation-list-filters">
            <label>
              Ładowarka
              <select value={reservationChargerFilter} onChange={(event) => setReservationChargerFilter(event.target.value)}>
                <option value="all">Wszystkie ładowarki</option>
                {reservationChargerOptions.map((charger) => (
                  <option value={String(charger.id)} key={charger.id}>{charger.name}{charger.location ? ` · ${charger.location}` : ''}</option>
                ))}
              </select>
            </label>
            <label>
              Status
              <select value={reservationStatusFilter} onChange={(event) => setReservationStatusFilter(event.target.value as ReservationStatusFilter)}>
                <option value="all">Wszystkie statusy</option>
                <option value="ACTIVE">Aktywne</option>
                <option value="CANCELLED">Anulowane</option>
                <option value="PAST">Minione</option>
              </select>
            </label>
            <div className="reservation-sort-filter">
              <div className="reservation-sort-label-row">
                <label htmlFor="reservation-sort">Sortuj według</label>
                <span className="reservation-sort-help-wrap">
                  <button
                    type="button"
                    className="reservation-sort-help"
                    aria-label="Jak działa sortowanie?"
                    aria-describedby="reservation-sort-tooltip"
                  >?
                  </button>
                  <span id="reservation-sort-tooltip" role="tooltip" className="reservation-sort-tooltip">
                    Najpierw wyświetlane są aktywne, potem minione, a na końcu anulowane rezerwacje. Wybrane sortowanie działa osobno w każdej grupie.
                  </span>
                </span>
              </div>
              <select
                id="reservation-sort"
                value={reservationSort}
                onChange={(event) => setReservationSort(event.target.value as ReservationSort)}
              >
                <option value="date-nearest">Data · najbliższa</option>
                <option value="date-farthest">Data · najdalsza</option>
                <option value="charger-a-z">Ładowarka · A–Z</option>
                <option value="charger-z-a">Ładowarka · Z–A</option>
              </select>
            </div>
          </div>
        )}
        {reservationsLoading && <p className="reservation-list-message">Pobieram rezerwacje…</p>}
        {reservationsError && <p className="reservation-error" role="alert">{reservationsError}</p>}
        {cancellationError && <p className="reservation-error" role="alert">{cancellationError}</p>}
        {!reservationsLoading && !reservationsError && reservations.length === 0 && (
          <p className="reservation-list-message">Brak zapisanych rezerwacji.</p>
        )}
        {!reservationsLoading && !reservationsError && reservations.length > 0 && sortedReservations.length === 0 && (
          <p className="reservation-list-message">Brak rezerwacji pasujących do wybranych filtrów.</p>
        )}
        {!reservationsLoading && !reservationsError && sortedReservations.length > 0 && (
          <p className="reservation-list-count">Wyświetlono {sortedReservations.length} z {reservations.length} rezerwacji.</p>
        )}
        {!reservationsLoading && sortedReservations.length > 0 && (
          <ul className="reservation-list-items">
            {sortedReservations.map((reservation) => {
              const statusLabel = reservation.status === 'CANCELLED'
                ? 'Anulowana'
                : reservation.status === 'PAST' ? 'Miniona' : 'Aktywna'
              return (
                <li className="reservation-list-item" key={reservation.id} data-reservation-id={reservation.id}>
                  <div className="reservation-list-details">
                    <strong>{reservation.chargerName ?? 'Ładowarka'}</strong>
                    <span>{reservation.location ?? ''}</span>
                  </div>
                  <div className="reservation-list-time">
                    <strong>{formatReservationRange(reservation.startsAt, reservation.endsAt)}</strong>
                  </div>
                  <span className={`reservation-status reservation-status-${reservation.status.toLowerCase()}`}>
                    {statusLabel}
                  </span>
                  {reservation.status === 'ACTIVE' && (
                    <button
                      type="button"
                      className="cancel-reservation-button"
                      disabled={cancellingReservationId !== null}
                      onClick={() => void cancelReservation(reservation.id)}
                    >
                      {cancellingReservationId === reservation.id ? 'Anuluję…' : 'Anuluj'}
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </section>}

      {view === 'calendar' && <section className="reservation-calendar-panel" aria-labelledby="reservation-calendar-title">
        <div className="reservation-calendar-heading">
          <div>
            <p className="eyebrow">Widok miesięczny</p>
            <h2 id="reservation-calendar-title">Kalendarz rezerwacji</h2>
            <p>Aktywne rezerwacje są pokazane w dniu rozpoczęcia.</p>
          </div>
          <div className="calendar-month-navigation" aria-label="Wybór miesiąca">
            <button
              type="button"
              aria-label="Poprzedni miesiąc"
              onClick={() => setCalendarMonth((month) => new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() - 1, 1)))}
            >‹</button>
            <strong>{londonMonthFormatter.format(calendarMonth)}</strong>
            <button
              type="button"
              aria-label="Następny miesiąc"
              onClick={() => setCalendarMonth((month) => new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 1)))}
            >›</button>
          </div>
        </div>
        <div className="reservation-calendar-scroll" role="region" aria-label="Kalendarz zarezerwowanych terminów" tabIndex={0}>
          <div className="reservation-calendar-grid" role="grid" aria-label={londonMonthFormatter.format(calendarMonth)}>
            {calendarWeekdays.map((weekday) => (
              <div className="reservation-calendar-weekday" role="columnheader" key={weekday}>{weekday}</div>
            ))}
            {calendarDays.map(({ date, key, inMonth }) => {
              const dayReservations = inMonth ? activeReservationsByStartDate.get(key) ?? [] : []
              const today = key === londonDateKey(new Date())
              return (
                <div
                  className={`reservation-calendar-day${inMonth ? '' : ' calendar-day-outside'}${today ? ' calendar-day-today' : ''}`}
                  role="gridcell"
                  aria-label={londonReservationDateFormatter.format(date)}
                  key={key}
                >
                  <span className="calendar-day-number">{date.getUTCDate()}</span>
                  <div className="calendar-day-events">
                    {dayReservations.map((reservation) => (
                      <article className="calendar-reservation" key={reservation.id} title={`${reservation.chargerName ?? 'Ładowarka'} · ${formatReservationRange(reservation.startsAt, reservation.endsAt)}`}>
                        <strong>{formatCalendarReservationTime(reservation.startsAt, reservation.endsAt)}</strong>
                        <span>{reservation.chargerName ?? 'Ładowarka'}</span>
                        {reservation.location && <span className="calendar-reservation-location">{reservation.location}</span>}
                      </article>
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
        <p className="reservation-calendar-count">
          {activeReservationsInMonth.length === 1
            ? '1 aktywna rezerwacja w tym miesiącu'
            : `Ilość rezerwacji w tym miesiącu: ${activeReservationsInMonth.length}`}
        </p>
      </section>}
    </div>
  )
}
