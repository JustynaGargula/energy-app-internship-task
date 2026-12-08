import type { AvailabilityInterval, ScheduleDay } from './types'

const londonPartsFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London',
  calendar: 'gregory',
  numberingSystem: 'latn',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})

const londonTimeFormatter = new Intl.DateTimeFormat('pl-PL', {
  timeZone: 'Europe/London',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

export const londonDateTimeFormatter = new Intl.DateTimeFormat('pl-PL', {
  timeZone: 'Europe/London',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

export const londonDayFormatter = new Intl.DateTimeFormat('pl-PL', {
  timeZone: 'Europe/London',
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
})

export const londonReservationDateFormatter = new Intl.DateTimeFormat('pl-PL', {
  timeZone: 'Europe/London',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
})

export const londonMonthFormatter = new Intl.DateTimeFormat('pl-PL', {
  timeZone: 'Europe/London',
  month: 'long',
  year: 'numeric',
})

export const calendarWeekdays = ['Pon', 'Wt', 'Śr', 'Czw', 'Pt', 'Sob', 'Niedz']

export function londonDateParts(date: Date) {
  const parts = Object.fromEntries(londonPartsFormatter.formatToParts(date).map(({ type, value }) => [type, value]))
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
  }
}

export function londonDateKey(date: Date) {
  const { year, month, day } = londonDateParts(date)
  return `${year.toString().padStart(4, '0')}-${month.toString().padStart(2, '0')}-${day.toString().padStart(2, '0')}`
}

export function addLondonCalendarDays(dateKey: string, numberOfDays: number) {
  const [year, month, day] = dateKey.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day + numberOfDays)).toISOString().slice(0, 10)
}

export function londonMidnight(dateKey: string) {
  const [year, month, day] = dateKey.split('-').map(Number)
  const desiredUtc = Date.UTC(year, month - 1, day)
  let candidate = desiredUtc

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const local = londonDateParts(new Date(candidate))
    const representedAsUtc = Date.UTC(
      local.year,
      local.month - 1,
      local.day,
      local.hour,
      local.minute,
      local.second,
    )
    candidate += desiredUtc - representedAsUtc
  }

  return new Date(candidate)
}

export function formatTime(value: string) {
  return londonTimeFormatter.format(new Date(value))
}

export function formatReservationRange(startsAt: string, endsAt: string) {
  const start = new Date(startsAt)
  const end = new Date(endsAt)
  const startDate = londonReservationDateFormatter.format(start)
  const endDate = londonReservationDateFormatter.format(end)
  const startTime = formatTime(startsAt)
  const endTime = formatTime(endsAt)

  return londonDateKey(start) === londonDateKey(end)
    ? `${startDate}, ${startTime}–${endTime}`
    : `${startDate}, ${startTime} – ${endDate}, ${endTime}`
}

export function formatCalendarReservationTime(startsAt: string, endsAt: string) {
  const crossesDay = londonDateKey(new Date(startsAt)) !== londonDateKey(new Date(endsAt))
  return `${formatTime(startsAt)}–${formatTime(endsAt)}${crossesDay ? ' (+1 dzień)' : ''}`
}

export function fullHourLabel(value: string) {
  return londonDateParts(new Date(value)).minute === 0 ? formatTime(value) : ''
}

export function buildScheduleDays(intervals: AvailabilityInterval[], now: number): ScheduleDay[] {
  const groups = new Map<string, ScheduleDay>()
  const sortedIntervals = [...intervals].sort(
    (first, second) => Date.parse(first.startsAt) - Date.parse(second.startsAt),
  )

  sortedIntervals.forEach((interval, index) => {
    const start = new Date(interval.startsAt)
    const key = londonDateKey(start)
    let group = groups.get(key)
    if (!group) {
      const label = londonDayFormatter.format(start)
      group = {
        key,
        label: label.charAt(0).toLocaleUpperCase('pl-PL') + label.slice(1),
        slots: [],
      }
      groups.set(key, group)
    }
    group.slots.push({
      ...interval,
      index,
      dateKey: key,
      dateLabel: group.label,
      timeLabel: `${formatTime(interval.startsAt)}–${formatTime(interval.endsAt)}`,
      past: Date.parse(interval.startsAt) <= now,
    })
  })

  return [...groups.values()]
}
