import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import ChargingWindowSection from '../ChargingWindowSection'
import EnergyMixSection from '../EnergyMixSection'
import ReservationSection from '../ReservationSection'

type MockResponse = { body: unknown; status?: number }

function response({ body, status = 200 }: MockResponse) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response
}

function stubFetch(handler: (url: string, init?: RequestInit) => MockResponse) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => response(handler(String(input), init)))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function makeReservation({
  id,
  chargerId,
  chargerName,
  location,
  startsAt,
  status = 'ACTIVE',
}: {
  id: number
  chargerId: number
  chargerName: string
  location: string
  startsAt: string
  status?: string
}) {
  return {
    id,
    chargerId,
    chargerName,
    location,
    startsAt,
    endsAt: new Date(Date.parse(startsAt) + 60 * 60 * 1000).toISOString(),
    status,
    createdAt: new Date(Date.parse(startsAt) - 24 * 60 * 60 * 1000).toISOString(),
  }
}

const energyMix = {
  days: [
    { date: 'today', status: 'COMPLETE', averageMix: [{ fuel: 'wind', percentage: 40 }], averageCleanEnergyPercentage: 48.5 },
    { date: 'tomorrow', status: 'COMPLETE', averageMix: [{ fuel: 'wind', percentage: 55 }], averageCleanEnergyPercentage: 64.2 },
    { date: 'day-after-tomorrow', status: 'PARTIAL', averageMix: [{ fuel: 'wind', percentage: 50 }], averageCleanEnergyPercentage: 57.1 },
  ],
}

function createAvailability() {
  const halfHour = 30 * 60 * 1000
  const firstStart = Math.ceil((Date.now() + 60 * 60 * 1000) / halfHour) * halfHour
  return Array.from({ length: 12 }, (_, index) => {
    const startsAt = firstStart + index * halfHour
    return {
      startsAt: new Date(startsAt).toISOString(),
      endsAt: new Date(startsAt + halfHour).toISOString(),
      available: true,
    }
  })
}

function stubBookingApi(postStatus = 201, postBody: unknown = {
  id: 101,
  chargerId: 1,
  startsAt: '2026-12-10T10:00:00Z',
  endsAt: '2026-12-10T11:00:00Z',
  status: 'ACTIVE',
  createdAt: '2026-12-09T10:00:00Z',
}) {
  return stubFetch((url, init) => {
    if (url === '/api/chargers') {
      return { body: { chargers: [{ id: 1, name: 'Northstar', location: 'London — King’s Cross' }] } }
    }
    if (url.startsWith('/api/chargers/availability')) {
      return { body: { chargerId: 1, from: '', to: '', intervals: createAvailability() } }
    }
    if (url === '/api/reservations' && init?.method === 'POST') {
      return { body: postBody, status: postStatus }
    }
    if (url === '/api/reservations') return { body: { reservations: [] } }
    return { body: { message: 'Nie znaleziono zasobu.' }, status: 404 }
  })
}

describe('Analiza miksu energetycznego', () => {
  it('pokazuje trzy dni, udziały czystej energii i wyróżnia najczystszy dzień', async () => {
    stubFetch(() => ({ body: energyMix }))

    render(<EnergyMixSection />)

    expect(await screen.findByRole('heading', { name: 'Prognoza miksu energetycznego' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Dzisiaj' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Jutro' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Pojutrze' })).toBeInTheDocument()
    const cards = screen.getAllByRole('article')
    expect(cards[0].querySelector('.clean-total strong')).toHaveTextContent('48.5%')
    expect(cards[1].querySelector('.clean-total strong')).toHaveTextContent('64.2%')
    expect(cards[2].querySelector('.clean-total strong')).toHaveTextContent('57.1%')
    expect(screen.getByText('Najczystszy dzień').closest('.day-card'))
      .toHaveTextContent('Jutro')
  })
})

describe('Najlepsze okno ładowania', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
  })

  it('odrzuca czas poza zakresem 1–6 godzin bez wysyłania zapytania', async () => {
    const user = userEvent.setup()
    render(<ChargingWindowSection />)

    const duration = screen.getByLabelText('Czas ładowania')
    await user.clear(duration)
    await user.type(duration, '7')
    await user.click(screen.getByRole('button', { name: 'Wyszukaj' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Podaj pełną liczbę godzin od 1 do 6.')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('pokazuje datę i godzinę początku oraz końca wraz z udziałem czystej energii', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response({ body: {
      durationHours: 5,
      timezone: 'UTC',
      status: 'COMPLETE',
      window: {
        startAt: '2026-12-10T09:00:00Z',
        endAt: '2026-12-10T14:00:00Z',
        averageCleanEnergyPercentage: 72.4,
      },
    } }))
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    render(<ChargingWindowSection />)

    await user.clear(screen.getByLabelText('Czas ładowania'))
    await user.type(screen.getByLabelText('Czas ładowania'), '5')
    await user.click(screen.getByRole('button', { name: 'Wyszukaj' }))

    expect(await screen.findByText('Najlepsze okno · 5 godz.')).toBeInTheDocument()
    expect(screen.getByText('Rozpoczęcie')).toBeInTheDocument()
    expect(screen.getByText('Zakończenie')).toBeInTheDocument()
    expect(screen.getAllByText('10 grudnia 2026')).toHaveLength(2)
    expect(document.querySelector('.window-clean-share strong')).toHaveTextContent('72.4%')
    expect(fetchMock).toHaveBeenCalledWith('/api/charging-window?durationHours=5')
  })
})

describe('Rezerwacja ładowarki', () => {
  async function selectChargerAndOneHour(user: ReturnType<typeof userEvent.setup>) {
    render(<ReservationSection view="booking" />)
    const chargerSearch = screen.getByRole('combobox', { name: 'Ładowarka' })
    await waitFor(() => expect(chargerSearch).toBeEnabled())
    await user.click(chargerSearch)
    await user.click(await screen.findByRole('option', { name: /Northstar/ }))

    const availableSlots = await screen.findAllByRole('button', { name: /dostępny/i })
    await user.click(availableSlots[0])
    await user.click(availableSlots[1])
    await waitFor(() => expect(screen.getByRole('button', { name: 'Zarezerwuj' })).toBeEnabled())
  }

  it('wysyła rezerwację wybranego terminu o długości jednej godziny', async () => {
    const fetchMock = stubBookingApi()
    const user = userEvent.setup()
    await selectChargerAndOneHour(user)

    await user.click(screen.getByRole('button', { name: 'Zarezerwuj' }))

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/reservations', expect.objectContaining({ method: 'POST' })))
    const request = fetchMock.mock.calls.find(([url, init]) => url === '/api/reservations' && init?.method === 'POST')
    expect(request).toBeDefined()
    const body = JSON.parse(String(request?.[1]?.body)) as { chargerId: number; startsAt: string; endsAt: string }
    expect(body.chargerId).toBe(1)
    expect(Date.parse(body.endsAt) - Date.parse(body.startsAt)).toBe(60 * 60 * 1000)
  })

  it('pokazuje zrozumiały komunikat, gdy wybrany termin został zajęty', async () => {
    const message = 'Ten termin został już zarezerwowany. Wybierz inny dostępny termin.'
    stubBookingApi(409, { code: 'RESERVATION_CONFLICT', message })
    const user = userEvent.setup()
    await selectChargerAndOneHour(user)

    await user.click(screen.getByRole('button', { name: 'Zarezerwuj' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(message)
  })
})

describe('Lista rezerwacji i kalendarz', () => {
  const listedReservations = [
    makeReservation({ id: 1, chargerId: 1, chargerName: 'Beta', location: 'Londyn', startsAt: new Date(Date.now() + 4 * 86400000).toISOString() }),
    makeReservation({ id: 2, chargerId: 2, chargerName: 'Alfa', location: 'Bristol', startsAt: new Date(Date.now() + 2 * 86400000).toISOString(), status: 'CANCELLED' }),
    makeReservation({ id: 3, chargerId: 2, chargerName: 'Alfa', location: 'Bristol', startsAt: new Date(Date.now() + 3 * 86400000).toISOString() }),
  ]

  it('filtruje rezerwacje po ładowarce i statusie oraz sortuje je według nazwy', async () => {
    const user = userEvent.setup()
    stubFetch((url) => {
      if (url === '/api/chargers') return { body: { chargers: [] } }
      if (url === '/api/reservations') return { body: { reservations: listedReservations } }
      return { body: {} }
    })
    render(<ReservationSection view="list" />)

    await screen.findByText('Wyświetlono 3 z 3 rezerwacji.')
    await user.selectOptions(screen.getByLabelText('Sortuj według'), 'charger-a-z')
    let rows = screen.getAllByRole('listitem')
    expect(within(rows[0]).getByText('Alfa')).toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('Status'), 'CANCELLED')
    rows = screen.getAllByRole('listitem')
    expect(rows).toHaveLength(1)
    expect(within(rows[0]).getByText('Anulowana')).toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('Ładowarka'), '1')
    expect(await screen.findByText('Brak rezerwacji pasujących do wybranych filtrów.')).toBeInTheDocument()
  })

  it('anuluje aktywną rezerwację i odświeża jej status na liście', async () => {
    const user = userEvent.setup()
    const reservation = makeReservation({
      id: 77,
      chargerId: 1,
      chargerName: 'Northstar',
      location: 'London',
      startsAt: new Date(Date.now() + 3 * 86400000).toISOString(),
    })
    let status = 'ACTIVE'
    const fetchMock = stubFetch((url, init) => {
      if (url === '/api/chargers') return { body: { chargers: [] } }
      if (url === '/api/reservations/77' && init?.method === 'DELETE') {
        status = 'CANCELLED'
        return { body: null, status: 204 }
      }
      if (url === '/api/reservations') return { body: { reservations: [{ ...reservation, status }] } }
      return { body: {} }
    })
    render(<ReservationSection view="list" />)

    await user.click(await screen.findByRole('button', { name: 'Anuluj' }))

    expect(await screen.findByText('Anulowana')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith('/api/reservations/77', { method: 'DELETE' })
    expect(screen.queryByRole('button', { name: 'Anuluj' })).not.toBeInTheDocument()
  })

  it('pokazuje aktywne rezerwacje w kalendarzu, pomijając anulowane', async () => {
    const londonParts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(new Date())
    const parts = Object.fromEntries(londonParts.map(({ type, value }) => [type, value]))
    const start = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), 12)).toISOString()
    const reservations = [
      makeReservation({ id: 80, chargerId: 1, chargerName: 'Visible charger', location: 'London', startsAt: start }),
      makeReservation({ id: 81, chargerId: 2, chargerName: 'Cancelled charger', location: 'Leeds', startsAt: start, status: 'CANCELLED' }),
    ]
    stubFetch((url) => {
      if (url === '/api/chargers') return { body: { chargers: [] } }
      if (url === '/api/reservations') return { body: { reservations } }
      return { body: {} }
    })
    render(<ReservationSection view="calendar" />)

    expect(await screen.findByText('Visible charger')).toBeInTheDocument()
    expect(screen.queryByText('Cancelled charger')).not.toBeInTheDocument()
    expect(screen.getByText('1 aktywna rezerwacja w tym miesiącu')).toBeInTheDocument()
  })
})

describe('Nawigacja widoków', () => {
  it('otwiera osobne widoki najlepszej prognozy i rezerwacji', async () => {
    const user = userEvent.setup()
    stubFetch((url) => {
      if (url === '/api/energy-mix') return { body: energyMix }
      if (url === '/api/chargers') return { body: { chargers: [] } }
      if (url === '/api/reservations') return { body: { reservations: [] } }
      return { body: {} }
    })
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'Najlepsze okno ładowania' }))
    expect(screen.getByRole('heading', { name: 'Znajdź najczystszy termin' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Kalendarz' }))
    expect(screen.getByRole('heading', { name: 'Kalendarz rezerwacji' })).toBeInTheDocument()
  })
})
