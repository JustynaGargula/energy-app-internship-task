import ReservationBookingView from './reservations/ReservationBookingView'
import ReservationCalendarView from './reservations/ReservationCalendarView'
import ReservationListView from './reservations/ReservationListView'
import { useReservationData } from './reservations/useReservationData'
import type { ReservationView } from './reservations/types'

export default function ReservationSection({ view }: { view: ReservationView }) {
  const reservationData = useReservationData()

  return (
    <div className={view === 'booking' ? 'reservation-section' : 'reservation-view-shell'}>
      {view === 'booking' && (
        <ReservationBookingView
          chargers={reservationData.chargers}
          chargerLoading={reservationData.chargerLoading}
          chargerError={reservationData.chargerError}
          reservationLoading={reservationData.reservationLoading}
          reservationError={reservationData.reservationError}
          reservationSuccess={reservationData.reservationSuccess}
          refreshKey={reservationData.refreshKey}
          clearReservationMessages={reservationData.clearReservationMessages}
          onCreateReservation={reservationData.createReservation}
        />
      )}

      {view === 'list' && (
        <ReservationListView
          reservations={reservationData.reservations}
          loading={reservationData.reservationsLoading}
          error={reservationData.reservationsError}
          cancellationError={reservationData.cancellationError}
          cancellingReservationId={reservationData.cancellingReservationId}
          onCancelReservation={(reservationId) => void reservationData.cancelReservation(reservationId)}
        />
      )}

      {view === 'calendar' && (
        <ReservationCalendarView reservations={reservationData.reservations} />
      )}
    </div>
  )
}
