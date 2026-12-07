import { useState } from 'react'
import ChargingWindowSection from './ChargingWindowSection'
import EnergyMixSection from './EnergyMixSection'
import ReservationSection from './ReservationSection'

type FeatureView = 'energy-mix' | 'charging-window' | 'reservation-booking' | 'reservation-list' | 'reservation-calendar'

function App() {
  const [activeView, setActiveView] = useState<FeatureView>('energy-mix')

  return (
    <div className="page-shell">
      <header className="page-header">
        <a className="brand" href="/" aria-label="Electric car helper — strona główna">
          <span className="brand-mark">e</span>
          <span>electric car <span className="brand-light"> helper</span></span>
        </a>
        <nav className="main-navigation" aria-label="Główna nawigacja">
          <button type="button" aria-current={activeView === 'energy-mix' ? 'page' : undefined} onClick={() => setActiveView('energy-mix')}>
            Miks energetyczny
          </button>
          <button type="button" aria-current={activeView === 'charging-window' ? 'page' : undefined} onClick={() => setActiveView('charging-window')}>
            Najlepsze okno ładowania
          </button>
          <button type="button" aria-current={activeView === 'reservation-booking' ? 'page' : undefined} onClick={() => setActiveView('reservation-booking')}>
            Zarezerwuj ładowarkę
          </button>
          <button type="button" aria-current={activeView === 'reservation-list' ? 'page' : undefined} onClick={() => setActiveView('reservation-list')}>
            Lista rezerwacji
          </button>
          <button type="button" aria-current={activeView === 'reservation-calendar' ? 'page' : undefined} onClick={() => setActiveView('reservation-calendar')}>
            Kalendarz
          </button>
        </nav>
        <span className="header-note"><span className="live-dot" /> Wielka Brytania · prognoza krajowa</span>
      </header>

      <main className="forecast-section">
        {activeView === 'energy-mix' && <EnergyMixSection />}
        {activeView === 'charging-window' && <ChargingWindowSection />}
        {activeView.startsWith('reservation-') && (
          <ReservationSection
            view={activeView === 'reservation-list' ? 'list' : activeView === 'reservation-calendar' ? 'calendar' : 'booking'}
          />
        )}

        <footer className="page-footer">
          <span>Dane: Carbon Intensity API</span>
          <span>Udział czystej energii obejmuje biomasę, atom, wodę, wiatr i słońce.</span>
        </footer>
      </main>
    </div>
  )
}

export default App
