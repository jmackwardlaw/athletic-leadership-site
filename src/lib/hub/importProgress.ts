// ─────────────────────────────────────────────────────────────
// Turning a pasted completion report into credential counts.
//
// The source is NFHS Learn's User Lookup (filtered to "My Staff") or Leader in
// Me's Modules report. Neither publishes an API a school can use, so the data
// arrives the way a browser hands over a table: tab-separated text on the
// clipboard. Pure — no imports — so scripts/check-import.mjs can exercise it.
// ─────────────────────────────────────────────────────────────

export interface ImportedCount {
  email: string
  count: number
  /** What was counted, for the preview — so a wrong guess is visible, not silent. */
  items: string[]
}

/** Cells of one pasted row. Handles tab-separated (what a copied HTML table
 *  gives you) and comma-separated, including quoted cells out of a CSV file. */
function splitRow(line: string): string[] {
  if (line.includes('\t')) return line.split('\t').map((c) => c.trim())
  const cells: string[] = []
  let cur = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"'
        i++
      } else if (ch === '"') quoted = false
      else cur += ch
    } else if (ch === '"') quoted = true
    else if (ch === ',') {
      cells.push(cur.trim())
      cur = ''
    } else cur += ch
  }
  cells.push(cur.trim())
  return cells
}

function emailIn(cells: string[]): string | null {
  for (const c of cells) {
    // A cell can be "Name <a@b.org>" or just the address.
    const m = c.match(/[^\s<>,;]+@[^\s<>,;]+\.[^\s<>,;]+/)
    if (m) return m[0].toLowerCase()
  }
  return null
}

const ITEM_HEADER = /course|module|credential|training|certificat|lesson|title/i
const COUNT_HEADER = /complete|earned|total|count|modules|progress|#/i

/**
 * Reads a pasted report into one count per student.
 *
 * Two shapes show up in the wild and both are handled, because which one you
 * get depends on how the report was filtered rather than on anything the
 * teacher chose:
 *
 *   1. One row per completion (NFHS User Lookup). The count is how many
 *      DISTINCT courses that address completed — a retake appears twice in the
 *      export and must not count twice.
 *   2. One row per student with a number in it (a summary report). The number
 *      is taken as-is.
 *
 * Anything it cannot read is skipped rather than guessed at; the caller shows
 * the result for confirmation before writing, so a misread is caught by eye.
 */
export function parseProgressPaste(raw: string): ImportedCount[] {
  const lines = (raw || '').split(/\r?\n/).filter((l) => l.trim().length > 0)
  if (lines.length === 0) return []

  // A header row is one with no email in it, sitting above rows that have one.
  const first = splitRow(lines[0])
  const hasHeader = emailIn(first) === null && lines.length > 1
  const header = hasHeader ? first.map((h) => h.toLowerCase()) : []
  const body = hasHeader ? lines.slice(1) : lines

  const rows = body.map(splitRow).filter((cells) => emailIn(cells) !== null)

  // A header alone cannot tell a count column from a label column — "Modules
  // Completed" reads as both — so the cells decide: a count column is all
  // numbers, a label column is not. "Completed" holding dates is a label.
  const allNumeric = (col: number) =>
    rows.some((cells) => (cells[col] ?? '').trim() !== '') &&
    rows.every((cells) => {
      const v = (cells[col] ?? '').trim()
      return v === '' || Number.isFinite(Number(v))
    })

  // Column positions only mean anything while every row has the header's
  // shape. An unquoted comma inside a name throws the rest of that row one
  // place right, and reading a column by index then quietly reports the wrong
  // field for everyone; falling back to whole-row labels is honest instead.
  const aligned =
    hasHeader && rows.every((cells) => cells.length === header.length)

  const countCol = aligned
    ? header.findIndex((h, i) => COUNT_HEADER.test(h) && allNumeric(i))
    : -1
  const itemCol = aligned
    ? header.findIndex((h, i) => ITEM_HEADER.test(h) && i !== countCol && !allNumeric(i))
    : -1

  // Insertion-ordered, so the preview lists students in the order they were
  // pasted and the teacher can scan it against the page they copied from.
  const byEmail = new Map<string, { items: Set<string>; stated: number | null }>()

  for (const cells of rows) {
    const email = emailIn(cells)!
    const entry = byEmail.get(email) ?? { items: new Set<string>(), stated: null }

    const stated = countCol >= 0 ? Number(cells[countCol]) : NaN
    if (Number.isFinite(stated)) entry.stated = stated

    // The label for this row: the named column when there is one, otherwise
    // every other cell joined, which still distinguishes two different courses
    // and collapses an exact duplicate row.
    const label =
      itemCol >= 0
        ? cells[itemCol]
        : cells.filter((c) => c && !c.toLowerCase().includes(email)).join(' · ')
    if (label) entry.items.add(label)

    byEmail.set(email, entry)
  }

  const out: ImportedCount[] = []
  for (const [email, { items, stated }] of byEmail) {
    // A stated number only wins when this address appears once; if it appears
    // many times the report is per-completion and the rows are the truth.
    const count = stated !== null && items.size <= 1 ? stated : items.size
    out.push({ email, count: Math.max(0, Math.floor(count)), items: [...items] })
  }
  return out
}
