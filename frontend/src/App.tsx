import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import ReservationSection from './ReservationSection'

type FuelShare = {
  fuel: string
  percentage: number
}

type EnergyDay = {
  date: 'today' | 'tomorrow' | 'day-after-tomorrow'
  status: 'COMPLETE' | 'PARTIAL' | 'UNAVAILABLE'
  averageMix: FuelShare[]
  averageCleanEnergyPercentage: number | null
}

type EnergyMixResponse = {
  days: EnergyDay[]
}

type ChargingWindowResponse = {
  durationHours: number
  timezone: string
  status: 'COMPLETE' | 'PARTIAL'
  window: {
    startAt: string
    endAt: string
    averageCleanEnergyPercentage: number
  }
}

const fuelNames: Record<string, string> = {
  gas: 'Gaz',
  coal: 'Węgiel',
  biomass: 'Biomasa',
  nuclear: 'Energia jądrowa',
  hydro: 'Energia wodna',
  imports: 'Import',
  other: 'Inne',
  wind: 'Wiatr',
  solar: 'Energia słoneczna',
}
const dayNames: Record<EnergyDay['date'], string> = {
  today: 'Dzisiaj',
  tomorrow: 'Jutro',
  'day-after-tomorrow': 'Pojutrze',
}
const colors: Record<string, string> = {
  biomass: '#62d75f',
  nuclear: '#34c230',
  hydro: '#248721',
  wind: '#175616',
  solar: '#0a260a',
  gas: '#202722',
  coal: '#414944',
  imports: '#646d67',
  other: '#89918b',
}
function describeError(error: unknown) {
  if (error instanceof Error) return error.message
  return 'Nie udało się pobrać prognozy miksu energetycznego.'
}

const londonDateFormatter = new Intl.DateTimeFormat('pl-PL', {
  timeZone: 'Europe/London',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
})
const londonTimeFormatter = new Intl.DateTimeFormat('pl-PL', {
  timeZone: 'Europe/London',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

function formatLondonDateTime(value: string) {
  const date = new Date(value)
  return {
    date: londonDateFormatter.format(date),
    time: londonTimeFormatter.format(date),
  }
}

function PieChart({ mix }: { mix: FuelShare[] }) {
  const total = mix.reduce((sum, item) => sum + item.percentage, 0)
  const canvasWidth = 520
  const canvasHeight = 410
  const centerX = 260
  const centerY = 205
  const radius = 132
  let currentAngle = -90
  const slices = mix.map(({ fuel, percentage }) => {
    const startAngle = currentAngle
    const angle = total > 0 ? (percentage / total) * 360 : 0
    currentAngle += angle
    const endAngle = currentAngle
    const start = polarPoint(startAngle, centerX, centerY, radius)
    const end = polarPoint(endAngle, centerX, centerY, radius)
    const largeArc = angle > 180 ? 1 : 0
    return {
      fuel,
      percentage,
      angle,
      middleAngle: startAngle + angle / 2,
      path: `M ${centerX} ${centerY} L ${start.x} ${start.y} A ${radius} ${radius} 0 ${largeArc} 1 ${end.x} ${end.y} Z`,
    }
  })

  type Slice = (typeof slices)[number]
  type Side = 'top' | 'right' | 'bottom' | 'left'
  const calloutBoxHeight = 48
  const insideSlices: Array<Slice & { fuelName: string; labelWidth: number }> = []
  const calloutSlices: Array<Slice & { fuelName: string; boxWidth: number; side: Side; idealX: number; idealY: number }> = []
  slices.forEach((slice) => {
    const fuelName = fuelNames[slice.fuel] ?? slice.fuel
    const percentageText = `${slice.percentage.toFixed(1)}%`
    const labelRadius = radius * 0.58
    const availableWidth = 2 * labelRadius * Math.sin((slice.angle * Math.PI) / 360)
    const requiredWidth = Math.max(fuelName.length * 8.2, percentageText.length * 8.2) + 24
    const fitsInside = slice.angle >= 32 && availableWidth >= requiredWidth
    if (fitsInside) {
      insideSlices.push({ ...slice, fuelName, labelWidth: requiredWidth })
      return
    }

    const ideal = polarPoint(slice.middleAngle, centerX, centerY, radius + 8)
    const dx = ideal.x - centerX
    const dy = ideal.y - centerY
    const side: Side = Math.abs(dx) > Math.abs(dy)
      ? (dx >= 0 ? 'right' : 'left')
      : (dy >= 0 ? 'bottom' : 'top')
    const boxWidth = Math.ceil(Math.max(fuelName.length * 8.2, percentageText.length * 8.2) + 24)
    calloutSlices.push({ ...slice, fuelName, boxWidth, side, idealX: ideal.x, idealY: ideal.y })
  })
  const positionedSlices = calloutSlices.map((slice) => {
    const onSide = calloutSlices
      .filter((candidate) => candidate.side === slice.side)
      .sort((a, b) => slice.side === 'top' || slice.side === 'bottom'
        ? a.idealX - b.idealX
        : a.idealY - b.idealY)
    const index = onSide.findIndex((candidate) => candidate.fuel === slice.fuel)
    const count = onSide.length
    const horizontal = slice.side === 'top' || slice.side === 'bottom'
    const horizontalGap = 8
    const rowWidth = onSide.reduce((sum, item) => sum + item.boxWidth, 0) + horizontalGap * (count - 1)
    const rowStart = (canvasWidth - rowWidth) / 2
    const precedingWidth = onSide.slice(0, index).reduce((sum, item) => sum + item.boxWidth, 0)
    const boxX = horizontal
      ? rowStart + precedingWidth + horizontalGap * index
      : slice.side === 'right' ? canvasWidth - slice.boxWidth : 0
    const boxY = horizontal
      ? slice.side === 'top' ? 4 : canvasHeight - calloutBoxHeight - 4
      : 65 + ((index + 0.5) * 280) / count - calloutBoxHeight / 2
    const labelX = horizontal
      ? boxX + slice.boxWidth / 2
      : slice.side === 'right' ? boxX + 8 : boxX + slice.boxWidth - 8
    const labelY = boxY + 18
    const textAnchor: 'start' | 'end' | 'middle' = horizontal
      ? 'middle'
      : slice.side === 'right' ? 'start' : 'end'
    const lineEnd = horizontal
      ? { x: boxX + slice.boxWidth / 2, y: slice.side === 'top' ? boxY + calloutBoxHeight : boxY }
      : { x: slice.side === 'right' ? boxX : boxX + slice.boxWidth, y: boxY + calloutBoxHeight / 2 }
    const lineStart = polarPoint(slice.middleAngle, centerX, centerY, radius + 4)
    return { ...slice, boxX, boxY, labelX, labelY, textAnchor, lineStart, lineEnd }
  })

  return (
    <svg className="pie-chart" viewBox={`0 0 ${canvasWidth} ${canvasHeight}`} role="img" aria-label="Wykres miksu energetycznego z opisami udziałów paliw">
      {slices.map((slice) => (
        <path key={slice.fuel} d={slice.path} fill={colors[slice.fuel] ?? '#747d76'} stroke="#f8faf6" strokeWidth="1.2" />
      ))}
      {insideSlices.map((slice) => {
        const labelPoint = polarPoint(slice.middleAngle, centerX, centerY, radius * 0.58)
        return (
          <g key={slice.fuel} className="slice-label">
            <rect
              className="slice-label-box"
              x={labelPoint.x - slice.labelWidth / 2}
              y={labelPoint.y - 22}
              width={slice.labelWidth}
              height="44"
              rx="5"
            />
            <text x={labelPoint.x} y={labelPoint.y - 5} textAnchor="middle" className="slice-label-name">
              {slice.fuelName}
              <tspan x={labelPoint.x} dy="18" className="slice-label-value">{slice.percentage.toFixed(1)}%</tspan>
            </text>
          </g>
        )
      })}
      {positionedSlices.map((slice) => (
        <g key={slice.fuel}>
          <path
            className="chart-callout-line"
            d={`M ${slice.lineStart.x} ${slice.lineStart.y} L ${slice.lineEnd.x} ${slice.lineEnd.y}`}
            stroke={colors[slice.fuel] ?? '#747d76'}
          />
          <rect
            className="chart-callout-box"
            x={slice.boxX}
            y={slice.boxY}
            width={slice.boxWidth}
            height={calloutBoxHeight}
            rx="7"
          />
          <text x={slice.labelX} y={slice.labelY} textAnchor={slice.textAnchor} className="chart-callout-name">
            {slice.fuelName}
            <tspan x={slice.labelX} dy="18" className="chart-callout-value">{slice.percentage.toFixed(1)}%</tspan>
          </text>
        </g>
      ))}
    </svg>
  )
}

function polarPoint(angle: number, centerX: number, centerY: number, radius: number) {
  const radians = (angle * Math.PI) / 180
  return { x: centerX + radius * Math.cos(radians), y: centerY + radius * Math.sin(radians) }
}

function DayCard({ day }: { day: EnergyDay }) {
  const isUnavailable = day.status === 'UNAVAILABLE'
  return (
    <article className={`day-card${isUnavailable ? ' day-card-unavailable' : ''}`}>
      <div className="day-card-heading">
        <h2>{dayNames[day.date]}</h2>
        <span className={`status-pill status-${day.status.toLowerCase()}`}>
          {day.status === 'COMPLETE' ? 'Pełne dane' : day.status === 'PARTIAL' ? 'Częściowe dane' : 'Brak danych'}
        </span>
      </div>
      {isUnavailable ? (
        <div className="unavailable-state">Prognoza dla tego dnia nie jest jeszcze dostępna.</div>
      ) : (
        <>
          <PieChart mix={day.averageMix} />
          <div className="clean-total">
            <span>Udział czystej energii</span>
            <strong>{day.averageCleanEnergyPercentage?.toFixed(1) ?? '—'}<small>%</small></strong>
          </div>
        </>
      )}
    </article>
  )
}

function App() {
  const [data, setData] = useState<EnergyMixResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [durationHours, setDurationHours] = useState('3')
  const [chargingWindow, setChargingWindow] = useState<ChargingWindowResponse | null>(null)
  const [chargingWindowError, setChargingWindowError] = useState<string | null>(null)
  const [chargingWindowLoading, setChargingWindowLoading] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    async function loadEnergyMix() {
      try {
        const response = await fetch('/api/energy-mix', { signal: controller.signal })
        if (response.status === 404) {
          throw new Error('Backend nie udostępnia endpointu /api/energy-mix. Uruchom ponownie backend, aby wczytać aktualny kod.')
        }
        if (!response.ok) throw new Error(`Nie udało się pobrać danych (błąd ${response.status}).`)
        const result = (await response.json()) as EnergyMixResponse
        setData(result)
      } catch (requestError) {
        if (requestError instanceof DOMException && requestError.name === 'AbortError') return
        setError(describeError(requestError))
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    void loadEnergyMix()
    return () => controller.abort()
  }, [])

  function adjustDuration(change: number) {
    const current = Number(durationHours)
    const base = Number.isInteger(current) && current >= 1 && current <= 6 ? current : 3
    setDurationHours(String(Math.min(6, Math.max(1, base + change))))
  }

  async function searchChargingWindow(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!/^\d+$/.test(durationHours) || Number(durationHours) < 1 || Number(durationHours) > 6) {
      setChargingWindow(null)
      setChargingWindowError('Podaj pełną liczbę godzin od 1 do 6.')
      return
    }

    setChargingWindowLoading(true)
    setChargingWindowError(null)
    setChargingWindow(null)
    try {
      const response = await fetch(`/api/charging-window?durationHours=${encodeURIComponent(durationHours)}`)
      const body = await response.json().catch(() => null) as ChargingWindowResponse | { message?: string } | null
      if (!response.ok) {
        throw new Error(body && 'message' in body && body.message
          ? body.message
          : `Nie udało się znaleźć okna ładowania (błąd ${response.status}).`)
      }
      if (!body || !('window' in body)) {
        throw new Error('Backend zwrócił nieprawidłowy format okna ładowania.')
      }
      setChargingWindow(body)
    } catch (requestError) {
      setChargingWindowError(describeError(requestError))
    } finally {
      setChargingWindowLoading(false)
    }
  }

  return (
    <main className="page-shell">
      <header className="page-header">
        <a className="brand" href="/" aria-label="Electric car helper — strona główna">
          <span className="brand-mark">e</span>
          <span>electric car <span className="brand-light"> helper</span></span>
        </a>
        <span className="header-note"><span className="live-dot" /> Wielka Brytania · prognoza krajowa</span>
      </header>

      <section className="forecast-section" aria-labelledby="page-title">
        <div className="section-intro">
          <p className="eyebrow">Świadome ładowanie zaczyna się tutaj</p>
          <h1 id="page-title">Prognoza miksu energetycznego</h1>
          <p className="section-description">Sprawdź, skąd pochodzi energia i wybierz czystszy moment na ładowanie.</p>
        </div>

        {loading && <div className="message-card">Pobieram najnowszą prognozę…</div>}
        {error && <div className="message-card error-card" role="alert">{error}</div>}

        {data && (
          <div className="forecast-layout">
            <div className="days-grid">
              {data.days.map((day) => <DayCard key={day.date} day={day} />)}
            </div>
          </div>
        )}

        <ReservationSection />

        <section className="charging-window-section" aria-labelledby="charging-window-title">
          <div className="charging-window-copy">
            <p className="eyebrow">Zaplanuj ładowanie</p>
            <h2 id="charging-window-title">Znajdź najczystszy termin</h2>
            <p>Wybierz długość ładowania, a wskażemy proponowane okno czasowe spośród dwóch kolejnych dni.</p>
          </div>
          <form className="charging-window-form" onSubmit={searchChargingWindow}>
            <label htmlFor="duration-hours">Czas ładowania</label>
            <div className="charging-window-controls">
              <div className="hour-stepper">
                <button type="button" aria-label="Zmniejsz czas ładowania" onClick={() => adjustDuration(-1)}>−</button>
                <input
                  id="duration-hours"
                  type="number"
                  min="1"
                  max="6"
                  step="1"
                  inputMode="numeric"
                  value={durationHours}
                  onChange={(event) => setDurationHours(event.target.value)}
                  aria-describedby="duration-hint"
                />
                <button type="button" aria-label="Zwiększ czas ładowania" onClick={() => adjustDuration(1)}>+</button>
              </div>
              <span id="duration-hint" className="hours-suffix">godz.</span>
              <button className="search-window-button" type="submit" disabled={chargingWindowLoading}>
                {chargingWindowLoading ? 'Szukam…' : 'Wyszukaj'}
              </button>
            </div>
          </form>

          {chargingWindowError && <p className="window-error" role="alert">{chargingWindowError}</p>}
          {chargingWindow && (() => {
            const start = formatLondonDateTime(chargingWindow.window.startAt)
            const end = formatLondonDateTime(chargingWindow.window.endAt)
            return (
              <div className="charging-window-result" aria-live="polite">
                <div className="window-result-heading">
                  <div>
                    <span className="overview-kicker">Najlepsze okno · {chargingWindow.durationHours} godz.</span>
                  </div>
                  <span className={`status-pill status-${chargingWindow.status.toLowerCase()}`}>
                    {chargingWindow.status === 'COMPLETE' ? 'Pełna prognoza' : 'Częściowa prognoza'}
                  </span>
                </div>
                <div className="window-result-details">
                  <div className="window-time">
                    <span>Rozpoczęcie</span>
                    <strong>{start.time}</strong>
                    <small>{start.date}</small>
                  </div>
                  <span className="window-arrow" aria-hidden="true">→</span>
                  <div className="window-time">
                    <span>Zakończenie</span>
                    <strong>{end.time}</strong>
                    <small>{end.date}</small>
                  </div>
                  <div className="window-clean-share">
                    <span>Średni udział czystej energii</span>
                    <strong>{chargingWindow.window.averageCleanEnergyPercentage.toFixed(1)}<small>%</small></strong>
                  </div>
                </div>
                <p className="window-timezone-note">Godziny podano w strefie Europe/London.</p>
              </div>
            )
          })()}
        </section>

        <footer className="page-footer">
          <span>Dane: Carbon Intensity API</span>
          <span>Udział czystej energii obejmuje biomasę, atom, wodę, wiatr i słońce.</span>
        </footer>
      </section>
    </main>
  )
}

export default App
