import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ChargingWindowSection from '../ChargingWindowSection'
import EnergyMixSection from '../EnergyMixSection'
import ReservationSection from '../ReservationSection'

const backendOrigin = import.meta.env.VITE_BACKEND_URL || 'http://localhost:8080'
const nativeFetch = globalThis.fetch.bind(globalThis)

type ReservationPayload = {
  id: number
  chargerId: number
  startsAt: string
  endsAt: string
}

const liveState: { createdReservation: ReservationPayload | null; deletedReservationIds: number[] } = {
  createdReservation: null,
  deletedReservationIds: [],
}

function useRealBackendFetch() {
  const liveFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const requestUrl = typeof input === 'string'
      ? input
      : input instanceof URL ? input.href : input.url
    const target = requestUrl.startsWith('/') ? new URL(requestUrl, backendOrigin) : requestUrl
    const response = await nativeFetch(target, init)

    if (new URL(target).pathname === '/api/reservations' && init?.method === 'POST' && response.ok) {
      liveState.createdReservation = await response.clone().json() as ReservationPayload
    }
    const deleteMatch = new URL(target).pathname.match(/^\/api\/reservations\/(\d+)$/)
    if (deleteMatch && init?.method === 'DELETE' && response.ok) {
      liveState.deletedReservationIds.push(Number(deleteMatch[1]))
    }
    return response
  }

  vi.stubGlobal('fetch', liveFetch)
}

function londonReservationLabelMatcher(startsAt: string, endsAt: string) {
  const dateFormatter = new Intl.DateTimeFormat('pl-PL', {
    timeZone: 'Europe/London', day: 'numeric', month: 'long', year: 'numeric',
  })
  const timeFormatter = new Intl.DateTimeFormat('pl-PL', {
    timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  })
  const start = new Date(startsAt)
  const end = new Date(endsAt)
  const startDate = dateFormatter.format(start)
  const endDate = dateFormatter.format(end)
  const startTime = timeFormatter.format(start)
  const endTime = timeFormatter.format(end)

  return (_content: string, element: Element | null) => {
    if (element?.tagName !== 'STRONG') return false
    const label = element.textContent ?? ''
    const hasBothTimes = label.includes(startTime) && label.includes(endTime)
    const startDateCount = label.split(startDate).length - 1

    // Same-day reservations must show their shared date exactly once.
    return hasBothTimes && (startDate === endDate
      ? startDateCount === 1
      : startDateCount === 1 && label.includes(endDate))
  }
}
afterEach(async () => {
  const created = liveState.createdReservation
  if (created && !liveState.deletedReservationIds.includes(created.id)) {
    const cleanupResponse = await nativeFetch(`${backendOrigin}/api/reservations/${created.id}`, { method: 'DELETE' })
    if (!cleanupResponse.ok && cleanupResponse.status !== 404) {
      throw new Error(`Nie udało się posprzątać rezerwacji ${created.id} po teście (HTTP ${cleanupResponse.status}).`)
    }
  }
  liveState.createdReservation = null
  liveState.deletedReservationIds = []
})

describe('Integracja interfejsu z lokalnym backendem (bez mocków)', () => {
  it('pobiera z backendu prognozę miksu dla trzech dni', async () => {
    useRealBackendFetch()
    render(<EnergyMixSection />)

    expect(await screen.findByRole('heading', { name: 'Dzisiaj' }, { timeout: 30000 })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Jutro' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Pojutrze' })).toBeInTheDocument()
    expect(screen.getAllByRole('article')).toHaveLength(3)
  }, 40000)

  it('pobiera z backendu najlepsze okno dla wybranego czasu pięciu godzin', async () => {
    useRealBackendFetch()
    const user = userEvent.setup()
    render(<ChargingWindowSection />)

    const duration = screen.getByLabelText('Czas ładowania')
    await user.clear(duration)
    await user.type(duration, '5')
    await user.click(screen.getByRole('button', { name: 'Wyszukaj' }))

    const result = await screen.findByText('Najlepsze okno · 5 godz.', {}, { timeout: 30000 })
    const resultCard = result.closest('.charging-window-result')
    expect(resultCard).toHaveTextContent('Rozpoczęcie')
    expect(resultCard).toHaveTextContent('Zakończenie')
    expect(resultCard?.querySelector('.window-clean-share strong')).not.toBeNull()
  }, 40000)

  it('wyświetla rezerwacje pobrane do listy i kalendarza', async () => {
    useRealBackendFetch()
    const { rerender } = render(<ReservationSection view="list" />)

    expect(await screen.findByRole('heading', { name: 'Lista rezerwacji' }, { timeout: 30000 })).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText('Pobieram rezerwacje…')).not.toBeInTheDocument(), { timeout: 30000 })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    rerender(<ReservationSection view="calendar" />)
    expect(screen.getByRole('heading', { name: 'Kalendarz rezerwacji' })).toBeInTheDocument()
    expect(screen.getByRole('grid', { name: /\d{4}/ })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  }, 40000)

  it('tworzy rezerwację przez interfejs, pokazuje ją na liście i anuluje ją', async () => {
    useRealBackendFetch()
    const user = userEvent.setup()
    const { rerender } = render(<ReservationSection view="booking" />)

    const chargerInput = screen.getByRole('combobox', { name: 'Ładowarka' })
    await waitFor(() => expect(chargerInput).toBeEnabled(), { timeout: 30000 })
    await user.click(chargerInput)
    await user.click((await screen.findAllByRole('option'))[0])

    const timeline = await screen.findByRole('region', { name: 'Harmonogram dostępności na 12 godzin' }, { timeout: 30000 })
    let availablePair: [HTMLButtonElement, HTMLButtonElement] | null = null
    await waitFor(() => {
      const slots = [...timeline.querySelectorAll<HTMLButtonElement>('.schedule-slot')]
      for (let index = 0; index < slots.length - 1; index += 1) {
        const first = slots[index]
        const second = slots[index + 1]
        if (first.classList.contains('slot-available') && second.classList.contains('slot-available')
          && !first.disabled && !second.disabled) {
          availablePair = [first, second]
          break
        }
      }
      expect(availablePair).not.toBeNull()
    }, { timeout: 30000 })

    const [firstSlot, secondSlot] = availablePair!
    await user.click(firstSlot)
    await user.click(secondSlot)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Zarezerwuj' })).toBeEnabled())
    await user.click(screen.getByRole('button', { name: 'Zarezerwuj' }))
    await waitFor(() => expect(liveState.createdReservation).not.toBeNull(), { timeout: 30000 })

    const createdReservation = liveState.createdReservation!
    expect(createdReservation.endsAt).not.toBe(createdReservation.startsAt)

    rerender(<ReservationSection view="list" />)
    const reservationRange = londonReservationLabelMatcher(createdReservation.startsAt, createdReservation.endsAt)
    const rangeLabels = await screen.findAllByText(reservationRange, {}, { timeout: 30000 })
    const reservationRow = rangeLabels
      .map((label) => label.closest('li'))
      .find((row) => row?.getAttribute('data-reservation-id') === String(createdReservation.id))
    expect(reservationRow).not.toBeNull()

    await user.click(within(reservationRow as HTMLElement).getByRole('button', { name: 'Anuluj' }))
    await waitFor(() => expect(within(reservationRow as HTMLElement).getByText('Anulowana')).toBeInTheDocument(), { timeout: 30000 })
    expect(liveState.deletedReservationIds).toContain(createdReservation.id)
  }, 90000)
})
