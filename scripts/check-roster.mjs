// Self-check for enrollment list parsing. Run: node scripts/check-roster.mjs
import assert from 'node:assert/strict'
import {
  enrollmentEnabled,
  flattenClassLists,
  isEnrolled,
  mergeRoster,
  parseEmailList,
  readClassLists,
} from '../src/lib/hub/roster.ts'

// One per line, the common case.
assert.deepEqual(parseEmailList('a@x.org\nb@x.org'), ['a@x.org', 'b@x.org'])

// Comma-separated out of a spreadsheet, with a trailing comma and spaces.
assert.deepEqual(parseEmailList('a@x.org, b@x.org, '), ['a@x.org', 'b@x.org'])

// Mixed separators, mixed case, duplicates — normalised and deduped, order kept.
assert.deepEqual(
  parseEmailList('B@x.org; a@X.org\n b@x.org , A@x.org'),
  ['b@x.org', 'a@x.org']
)

// Paste artifacts without an "@" are dropped rather than enrolled.
assert.deepEqual(parseEmailList('Name\tEmail\na@x.org'), ['a@x.org'])

// Empty / whitespace input is an empty list, not [''].
assert.deepEqual(parseEmailList(''), [])
assert.deepEqual(parseEmailList('   \n  '), [])

// The gate is off unless the list actually has someone in it.
assert.equal(enrollmentEnabled([]), false)
assert.equal(enrollmentEnabled(null), false)
assert.equal(enrollmentEnabled(undefined), false)
assert.equal(enrollmentEnabled(['a@x.org']), true)

// Membership is case-insensitive, and nobody is enrolled when the gate is off.
assert.equal(isEnrolled('A@X.org', ['a@x.org']), true)
assert.equal(isEnrolled('c@x.org', ['a@x.org']), false)
assert.equal(isEnrolled('a@x.org', []), false)

// A hand-edited console entry with stray case/space still matches.
assert.equal(isEnrolled('a@x.org', [' A@x.org ']), true)

// ── mergeRoster: the roster table a teacher sees ──────────────
const acct = (email) => ({ email })

// An enrolled student who has never signed in still gets a row.
assert.deepEqual(mergeRoster(['a@x.org'], []), [
  { email: 'a@x.org', account: null, enrolled: true },
])

// Matching is case/space-insensitive, so a hand-edited entry still pairs up
// with the account rather than showing twice.
assert.deepEqual(mergeRoster([' A@x.org '], [acct('a@x.org')]), [
  { email: 'a@x.org', account: acct('a@x.org'), enrolled: true },
])

// Someone who signed in without being enrolled is kept, flagged, and sorted
// after the enrolled students.
assert.deepEqual(mergeRoster(['a@x.org'], [acct('b@x.org'), acct('a@x.org')]), [
  { email: 'a@x.org', account: acct('a@x.org'), enrolled: true },
  { email: 'b@x.org', account: acct('b@x.org'), enrolled: false },
])

// Duplicates in the stored list collapse to one row.
assert.deepEqual(mergeRoster(['a@x.org', 'A@x.org'], []), [
  { email: 'a@x.org', account: null, enrolled: true },
])

// ── class lists ──────────────────────────────────────────────
// The pre-lists doc becomes list one, so nobody's class vanishes on upgrade.
assert.deepEqual(readClassLists({ studentEmails: ['a@x.org'] }, 'Fall'), [
  { id: 'list-1', label: 'Fall', studentEmails: ['a@x.org'] },
])

// A doc with no roster at all still yields one empty list to type into.
assert.deepEqual(readClassLists(null), [
  { id: 'list-1', label: 'Class list', studentEmails: [] },
])

// Lists win over the legacy field once they exist, and entries are normalised
// the same way the textarea paste is.
assert.deepEqual(
  readClassLists({
    lists: [{ id: 'fall', label: 'Fall', studentEmails: [' A@x.org ', 'a@x.org'] }],
    studentEmails: ['ignored@x.org'],
  }),
  [{ id: 'fall', label: 'Fall', studentEmails: ['a@x.org'] }]
)

// An empty lists array is not a class: fall back rather than show nothing.
assert.deepEqual(readClassLists({ lists: [], studentEmails: ['a@x.org'] }), [
  { id: 'list-1', label: 'Class list', studentEmails: ['a@x.org'] },
])

// The gate reads every list at once, deduped — a student in two periods is
// one address, and last term's students keep access.
assert.deepEqual(
  flattenClassLists([
    { studentEmails: ['a@x.org', 'b@x.org'] },
    { studentEmails: ['B@x.org', 'c@x.org'] },
  ]),
  ['a@x.org', 'b@x.org', 'c@x.org']
)

console.log('roster parsing OK')
