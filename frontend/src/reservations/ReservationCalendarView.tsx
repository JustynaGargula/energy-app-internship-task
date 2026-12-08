import { useMemo, useState } from 'react'
import {
  calendarWeekdays,
  formatCalendarReservationTime,
  formatReservationRange,
  londonDayFormatter,
  londonDateKey,
  londonDateParts,
  londonMonthFormatter,
  londonReservationDateFormatter,
} from './dateUtils'
import type { ReservationResponse } from './types'

export default function ReservationCalendarView({ reservations }: { reservations: ReservationResponse[] }) {
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const today = londonDateParts(new Date())
    return new Date(Date.UTC(today.year, today.month - 1, 1))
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
  const activeReservationsByStartDate = useMemo(() => {
    const byDate = new Map<string, ReservationResponse[]>()
    activeReservations.forEach((reservation) => {
      const key = londonDateKey(new Date(reservation.startsAt))
      const dayReservations = byDate.get(key) ?? []
      dayReservations.push(reservation)
      byDate.set(key, dayReservations)
    })
    return byDate
  }, [reservations])
  const activeReservationsInMonth = activeReservations.filter((reservation) => {
    const reservationDate = londonDateParts(new Date(reservation.startsAt))
    return reservationDate.year === calendarYear && reservationDate.month === calendarMonthIndex + 1
  })
  const agendaDays = useMemo(() => {
    const days = new Map<string, { date: Date; reservations: ReservationResponse[] }>()
    activeReservationsInMonth.forEach((reservation) => {
      const start = new Date(reservation.startsAt)
      const key = londonDateKey(start)
      const day = days.get(key) ?? { date: start, reservations: [] }
      day.reservations.push(reservation)
      days.set(key, day)
    })
    return [...days.entries()]
      .sort(([firstDate], [secondDate]) => firstDate.localeCompare(secondDate))
      .map(([key, day]) => ({ key, ...day }))
  }, [activeReservationsInMonth])

  return (
    <section className="reservation-calendar-panel" aria-labelledby="reservation-calendar-title">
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
                    <article
                      className="calendar-reservation"
                      key={reservation.id}
                      title={`${reservation.chargerName ?? 'Ładowarka'} · ${formatReservationRange(reservation.startsAt, reservation.endsAt)}`}
                    >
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
      <div className="reservation-calendar-agenda" aria-label="Rezerwacje w tym miesiącu">
        {agendaDays.length === 0 ? (
          <p className="reservation-calendar-agenda-empty">Brak aktywnych rezerwacji w tym miesiącu.</p>
        ) : agendaDays.map((day) => (
          <section className="reservation-calendar-agenda-day" key={day.key}>
            <h3>{londonDayFormatter.format(day.date)}</h3>
            <div className="reservation-calendar-agenda-events">
              {day.reservations.map((reservation) => (
                <article className="calendar-agenda-reservation" key={reservation.id}>
                  <strong>{formatCalendarReservationTime(reservation.startsAt, reservation.endsAt)}</strong>
                  <span>{reservation.chargerName ?? 'Ładowarka'}</span>
                  {reservation.location && <span className="calendar-reservation-location">{reservation.location}</span>}
                </article>
              ))}
            </div>
          </section>
        ))}
      </div>
      <p className="reservation-calendar-count">
        {activeReservationsInMonth.length === 1
          ? '1 aktywna rezerwacja w tym miesiącu'
          : `Ilość rezerwacji w tym miesiącu: ${activeReservationsInMonth.length}`}
      </p>
    </section>
  )
}
