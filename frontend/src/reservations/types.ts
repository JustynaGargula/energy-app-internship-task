export type Charger = {
  id: number
  name: string
  location: string
}

export type ChargerListResponse = {
  chargers: Charger[]
}

export type AvailabilityInterval = {
  startsAt: string
  endsAt: string
  available: boolean
}

export type AvailabilityResponse = {
  chargerId: number
  from: string
  to: string
  intervals: AvailabilityInterval[]
}

export type ScheduleSlot = AvailabilityInterval & {
  index: number
  dateKey: string
  dateLabel: string
  timeLabel: string
  past: boolean
}

export type ScheduleDay = {
  key: string
  label: string
  slots: ScheduleSlot[]
}

export type ReservationStatus = 'ACTIVE' | 'CANCELLED' | 'PAST'

export type ReservationResponse = {
  id: number
  chargerId: number
  chargerName?: string
  location?: string
  startsAt: string
  endsAt: string
  status: ReservationStatus
  createdAt: string
}

export type ReservationsResponse = {
  reservations: ReservationResponse[]
}

export type ReservationView = 'booking' | 'list' | 'calendar'

export type ReservationStatusFilter = 'all' | ReservationStatus

export type ReservationSort = 'date-nearest' | 'date-farthest' | 'charger-a-z' | 'charger-z-a'

export type ReservationSelection = {
  anchor: number
  focus: number
}
