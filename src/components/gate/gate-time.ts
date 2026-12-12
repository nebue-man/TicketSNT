// Times on the gate screens, always in Sri Lanka time.

export function timeOf(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-LK', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Colombo' })
}

export function ageOf(iso: string, now: number): string {
  const min = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000))
  if (min < 1) return 'just now'
  if (min < 60) return `${min} min old`
  const h = Math.floor(min / 60)
  return `${h} h ${min % 60} min old`
}
