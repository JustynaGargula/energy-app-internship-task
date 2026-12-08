import { useEffect, useState } from 'react'
import { apiUrl } from '../api'
import { requestErrorMessage, responseError } from './requestUtils'
import type { ChargerListResponse, ReservationResponse, ReservationsResponse } from './types'

export function useReservationData() {
  const [chargers, setChargers] = useState<ChargerListResponse['chargers']>([])
  const [chargerLoading, setChargerLoading] = useState(true)
  const [chargerError, setChargerError] = useState<string | null>(null)
  const [reservations, setReservations] = useState<ReservationResponse[]>([])
  const [reservationsLoading, setReservationsLoading] = useState(false)
  const [reservationsError, setReservationsError] = useState<string | null>(null)
  const [cancellingReservationId, setCancellingReservationId] = useState<number | null>(null)
  const [cancellationError, setCancellationError] = useState<string | null>(null)
  const [reservationLoading, setReservationLoading] = useState(false)
  const [reservationError, setReservationError] = useState<string | null>(null)
  const [reservationSuccess, setReservationSuccess] = useState<string | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)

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

  async function createReservation(chargerId: number, startsAt: string, endsAt: string) {
    if (reservationLoading) return null
    setReservationLoading(true)
    setReservationError(null)
    setReservationSuccess(null)

    try {
      const response = await fetch(apiUrl('/api/reservations'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chargerId, startsAt, endsAt }),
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
      setRefreshKey((current) => current + 1)
      return body.id
    } catch (requestError) {
      setReservationError(requestErrorMessage(requestError, 'Nie udało się utworzyć rezerwacji.'))
      return null
    } finally {
      setReservationLoading(false)
    }
  }

  function clearReservationMessages() {
    setReservationError(null)
    setReservationSuccess(null)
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

  return {
    chargers,
    chargerLoading,
    chargerError,
    reservations,
    reservationsLoading,
    reservationsError,
    cancellationError,
    cancellingReservationId,
    reservationLoading,
    reservationError,
    reservationSuccess,
    refreshKey,
    createReservation,
    clearReservationMessages,
    cancelReservation,
  }
}
