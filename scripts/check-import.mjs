// Self-check for the pasted-report parser. Run: node scripts/check-import.mjs
// (Node 24 strips the TypeScript types on import — no build step needed.)
import assert from 'node:assert/strict'
import { parseProgressPaste } from '../src/lib/hub/importProgress.ts'

const counts = (raw) =>
  parseProgressPaste(raw)
    .map((r) => [r.email, r.count])
    .sort()

// ── Shape 1: one row per completion, which is what NFHS User Lookup gives
// when you filter to My Staff and copy the results table.
const nfhs = [
  'Name\tEmail\tCourse\tCompleted',
  'Burdette, Loralye\tloralyeburdette@apps.anderson1.org\tFundamentals of Coaching\t09/12/2026',
  'Burdette, Loralye\tloralyeburdette@apps.anderson1.org\tConcussion in Sports\t09/19/2026',
  'Kirby, Hunter\thunterkirby@apps.anderson1.org\tConcussion in Sports\t09/19/2026',
].join('\n')
assert.deepEqual(counts(nfhs), [
  ['hunterkirby@apps.anderson1.org', 1],
  ['loralyeburdette@apps.anderson1.org', 2],
])

// A retake shows up as a second row for the same course and must not count
// twice — this is the whole reason the parser keeps distinct course names
// rather than counting rows.
const retake = [
  'Name\tEmail\tCourse\tCompleted',
  'A\ta@x.org\tConcussion in Sports\t09/19/2026',
  'A\ta@x.org\tConcussion in Sports\t10/02/2026',
].join('\n')
assert.deepEqual(counts(retake), [['a@x.org', 1]])

// ── Shape 2: one row per student with the total already worked out, which is
// closer to how Leader in Me's Modules report reads.
const summary = [
  'Student,Email,Modules Completed',
  '"Powell, Jaela",jaelapowell@apps.anderson1.org,4',
  '"Phillips, Brady",bradyphillips@apps.anderson1.org,0',
].join('\n')
assert.deepEqual(counts(summary), [
  ['bradyphillips@apps.anderson1.org', 0],
  ['jaelapowell@apps.anderson1.org', 4],
])

// A stated total is ignored when the same address appears on several rows —
// there the rows are the report and the number is per-row, not a total.
const perRowNumber = [
  'Email,Course,Score',
  'a@x.org,Concussion in Sports,95',
  'a@x.org,Heat Illness,88',
].join('\n')
assert.deepEqual(counts(perRowNumber), [['a@x.org', 2]])

// ── Paste hygiene ────────────────────────────────────────────
// No header row at all: still works, counting distinct rows per address.
assert.deepEqual(
  counts('a@x.org\tConcussion\na@x.org\tHeat Illness\nb@x.org\tConcussion'),
  [
    ['a@x.org', 2],
    ['b@x.org', 1],
  ]
)

// Quoted CSV cells containing the separator do not split the row.
assert.deepEqual(
  counts('Email,Course\n"a@x.org","Coaching, Level 2"'),
  [['a@x.org', 1]]
)

// "Name <address>" cells, which is how some reports render a contact.
assert.deepEqual(counts('Jane Doe <Jane@X.org>\tConcussion'), [['jane@x.org', 1]])

// Rows with no address at all (totals row, blank line, footer) are skipped
// rather than counted against somebody.
assert.deepEqual(
  counts('Email\tCourse\na@x.org\tConcussion\n\nTotal\t1 user'),
  [['a@x.org', 1]]
)

// A row knocked out of shape by an unquoted comma is not read by column —
// the count falls back to what can be seen rather than reporting the wrong
// field with confidence.
assert.deepEqual(
  counts('Student,Email,Modules Completed\nPowell, Jaela,a@x.org,4'),
  [['a@x.org', 1]]
)

// Nothing in, nothing out — not a row for the empty string.
assert.deepEqual(parseProgressPaste(''), [])
assert.deepEqual(parseProgressPaste('   \n\n '), [])

// The preview needs to show WHAT was counted, so a wrong guess is visible.
assert.deepEqual(parseProgressPaste(nfhs)[0].items, [
  'Fundamentals of Coaching',
  'Concussion in Sports',
])

console.log('progress import OK')
