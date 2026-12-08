import { useState } from 'react'
import { apiUrl } from './api'
import type { FormEvent } from 'react'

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

function describeError(error: unknown) {
  if (error instanceof TypeError) return 'Nie udało się połączyć z serwerem. Sprawdź połączenie i spróbuj ponownie.'
  if (error instanceof Error) return error.message
  return 'Nie udało się znaleźć najlepszego okna ładowania.'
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

export default function ChargingWindowSection() {
  const [durationHours, setDurationHours] = useState('3')
  const [chargingWindow, setChargingWindow] = useState<ChargingWindowResponse | null>(null)
  const [chargingWindowError, setChargingWindowError] = useState<string | null>(null)
  const [chargingWindowLoading, setChargingWindowLoading] = useState(false)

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
      const response = await fetch(apiUrl(`/api/charging-window?durationHours=${encodeURIComponent(durationHours)}`))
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
    <section className="charging-window-section" aria-labelledby="charging-window-title">
      <div className="charging-window-copy">
        <p className="eyebrow">Zaplanuj ładowanie</p>
        <h2 id="charging-window-title">Znajdź najczystszy termin</h2>
        <p>Wybierz długość ładowania, a wskażemy proponowane okno czasowe spośród dwóch kolejnych dni.</p>
      </div>
      <form className="charging-window-form" onSubmit={searchChargingWindow} noValidate>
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
              <div><span className="overview-kicker">Najlepsze okno · {chargingWindow.durationHours} godz.</span></div>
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
  )
}
