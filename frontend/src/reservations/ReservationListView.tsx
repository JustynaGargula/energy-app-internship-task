import { useMemo, useState } from 'react'
import { formatReservationRange } from './dateUtils'
import type {
  ReservationResponse,
  ReservationSort,
  ReservationStatus,
  ReservationStatusFilter,
} from './types'

const reservationStatusOrder: Record<ReservationStatus, number> = { ACTIVE: 0, PAST: 1, CANCELLED: 2 }

type ReservationListViewProps = {
  reservations: ReservationResponse[]
  loading: boolean
  error: string | null
  cancellationError: string | null
  cancellingReservationId: number | null
  onCancelReservation(reservationId: number): void
}

export default function ReservationListView({
  reservations,
  loading,
  error,
  cancellationError,
  cancellingReservationId,
  onCancelReservation,
}: ReservationListViewProps) {
  const [chargerFilter, setChargerFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState<ReservationStatusFilter>('all')
  const [sort, setSort] = useState<ReservationSort>('date-nearest')

  const chargerOptions = useMemo(() => [...new Map(reservations.map((reservation) => [
    reservation.chargerId,
    {
      id: reservation.chargerId,
      name: reservation.chargerName ?? 'Ładowarka',
      location: reservation.location ?? '',
    },
  ])).values()].sort((first, second) => first.name.localeCompare(second.name, 'pl-PL')),
  [reservations])

  const sortedReservations = useMemo(() => reservations
    .filter((reservation) =>
      (chargerFilter === 'all' || String(reservation.chargerId) === chargerFilter)
      && (statusFilter === 'all' || reservation.status === statusFilter),
    )
    .sort((first, second) => {
      const groupOrder = reservationStatusOrder[first.status] - reservationStatusOrder[second.status]
      if (groupOrder !== 0) return groupOrder

      const dateOrder = Date.parse(first.startsAt) - Date.parse(second.startsAt)
      const chargerOrder = (first.chargerName ?? '').localeCompare(second.chargerName ?? '', 'pl-PL')
      if (sort === 'date-nearest') return dateOrder
      if (sort === 'date-farthest') return -dateOrder
      if (sort === 'charger-z-a') return -chargerOrder || dateOrder
      return chargerOrder || dateOrder
    }), [chargerFilter, reservations, sort, statusFilter])

  return (
    <section className="reservation-list-panel" aria-labelledby="reservation-list-title">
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
            <select value={chargerFilter} onChange={(event) => setChargerFilter(event.target.value)}>
              <option value="all">Wszystkie ładowarki</option>
              {chargerOptions.map((charger) => (
                <option value={String(charger.id)} key={charger.id}>{charger.name}{charger.location ? ` · ${charger.location}` : ''}</option>
              ))}
            </select>
          </label>
          <label>
            Status
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as ReservationStatusFilter)}>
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
              value={sort}
              onChange={(event) => setSort(event.target.value as ReservationSort)}
            >
              <option value="date-nearest">Data · najbliższa</option>
              <option value="date-farthest">Data · najdalsza</option>
              <option value="charger-a-z">Ładowarka · A–Z</option>
              <option value="charger-z-a">Ładowarka · Z–A</option>
            </select>
          </div>
        </div>
      )}
      {loading && <p className="reservation-list-message">Pobieram rezerwacje…</p>}
      {error && <p className="reservation-error" role="alert">{error}</p>}
      {cancellationError && <p className="reservation-error" role="alert">{cancellationError}</p>}
      {!loading && !error && reservations.length === 0 && (
        <p className="reservation-list-message">Brak zapisanych rezerwacji.</p>
      )}
      {!loading && !error && reservations.length > 0 && sortedReservations.length === 0 && (
        <p className="reservation-list-message">Brak rezerwacji pasujących do wybranych filtrów.</p>
      )}
      {!loading && !error && sortedReservations.length > 0 && (
        <p className="reservation-list-count">Wyświetlono {sortedReservations.length} z {reservations.length} rezerwacji.</p>
      )}
      {!loading && sortedReservations.length > 0 && (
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
                    onClick={() => onCancelReservation(reservation.id)}
                  >
                    {cancellingReservationId === reservation.id ? 'Anuluję…' : 'Anuluj'}
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
