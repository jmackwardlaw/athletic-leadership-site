// ─────────────────────────────────────────────
// Application deadline
// ─────────────────────────────────────────────
// Spring 2027 term applications close at midnight Eastern at the END of
// Friday, December 18, 2026 (i.e. the instant Saturday December 19 begins).
// December 2026 is during EST (Eastern Standard Time), UTC-5.
// Fall 2027–2028 applications open in April 2027 — move this date then.
export const APPLICATION_DEADLINE = new Date('2026-12-19T00:00:00-05:00')

// Last day applications are taken: the deadline instant, a moment earlier.
const closesOn = new Date(APPLICATION_DEADLINE.getTime() - 1)
const label = (year?: 'numeric') =>
  closesOn.toLocaleDateString('en-US', {
    weekday: 'long', month: 'long', day: 'numeric', year, timeZone: 'America/New_York',
  })
export const DEADLINE_LABEL = label()            // "Friday, December 18"
export const DEADLINE_LABEL_FULL = label('numeric') // "Friday, December 18, 2026"

export function isDeadlinePassed(): boolean {
  return Date.now() >= APPLICATION_DEADLINE.getTime()
}

function formatTimeRemaining(): string {
  const diff = APPLICATION_DEADLINE.getTime() - Date.now()
  if (diff <= 0) return ''

  const days = Math.floor(diff / 86_400_000)
  const hours = Math.floor((diff % 86_400_000) / 3_600_000)
  const minutes = Math.floor((diff % 3_600_000) / 60_000)

  if (days >= 2) return `${days} days left`
  if (days === 1) return '1 day left'
  if (hours >= 2) return `${hours} hours left`
  if (hours === 1) return '1 hour left'
  if (minutes >= 2) return `${minutes} minutes left`
  return 'Closing soon'
}

export default function DeadlineBanner() {
  if (isDeadlinePassed()) return null
  const remaining = formatTimeRemaining()

  return (
    <div className="bg-[#d81300] text-white overflow-hidden">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 sm:py-2.5 flex items-center justify-center gap-2 sm:gap-3">
        {/* Pinging alert dot */}
        <span className="relative flex h-2 w-2 flex-shrink-0">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75"></span>
          <span className="relative inline-flex rounded-full h-2 w-2 bg-white"></span>
        </span>
        <span className="text-[10px] sm:text-xs font-black uppercase tracking-[0.12em] sm:tracking-[0.18em] text-center leading-tight">
          Spring Term Applications Close {DEADLINE_LABEL} at Midnight
          {remaining && (
            <>
              <span className="mx-1.5 sm:mx-2 opacity-60">•</span>
              <span className="whitespace-nowrap">{remaining}</span>
            </>
          )}
        </span>
      </div>
    </div>
  )
}
