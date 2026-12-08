// Bulk import of NFHS / Leader in Me completion counts from a pasted report.
//
// Neither vendor offers a school an API, but both show the teacher a table of
// their own students. A browser copies an HTML table as tab-separated text, so
// the shortest honest path from their page to this one is the clipboard.
//
// Nothing is written until the teacher has seen exactly what will change:
// the parser has to guess at report shapes it cannot be tested against, so the
// preview — not the parser — is what keeps a bad read out of the database.
import { useMemo, useState } from 'react'
import { ClipboardPaste, Check } from 'lucide-react'
import { parseProgressPaste } from '../../lib/hub/importProgress'
import { inputClass } from './ui'

type Field = 'nfhsModulesComplete' | 'lrlCredentialsEarned'

interface Target {
  uid: string
  email: string
  name: string
  nfhs: number
  lrl: number
}

interface Change {
  uid: string
  name: string
  email: string
  from: number
  to: number
  items: string[]
}

export default function ProgressImport({
  students,
  onApply,
}: {
  students: Target[]
  /** Writes the counts; resolves to how many actually saved. */
  onApply: (field: Field, changes: { uid: string; value: number }[]) => Promise<void>
}) {
  const [open, setOpen] = useState(false)
  const [field, setField] = useState<Field>('nfhsModulesComplete')
  const [raw, setRaw] = useState('')
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState<string | null>(null)

  const { changes, unmatched, unchanged } = useMemo(() => {
    const parsed = parseProgressPaste(raw)
    const byEmail = new Map(students.map((s) => [s.email.trim().toLowerCase(), s]))
    const changes: Change[] = []
    const unmatched: string[] = []
    let unchanged = 0
    for (const row of parsed) {
      const student = byEmail.get(row.email)
      if (!student) {
        unmatched.push(row.email)
        continue
      }
      const from = field === 'nfhsModulesComplete' ? student.nfhs : student.lrl
      if (from === row.count) {
        unchanged++
        continue
      }
      changes.push({
        uid: student.uid,
        name: student.name,
        email: student.email,
        from,
        to: row.count,
        items: row.items,
      })
    }
    return { changes, unmatched, unchanged }
  }, [raw, students, field])

  const apply = async () => {
    setSaving(true)
    try {
      await onApply(
        field,
        changes.map((c) => ({ uid: c.uid, value: c.to }))
      )
      setDone(
        `Updated ${changes.length} student${changes.length === 1 ? '' : 's'}.`
      )
      setRaw('')
      setOpen(false)
    } finally {
      setSaving(false)
    }
  }

  if (!open) {
    return (
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <button
          onClick={() => {
            setOpen(true)
            setDone(null)
          }}
          className="btn btn-outline !py-1.5 !px-3.5 !text-xs"
        >
          <ClipboardPaste className="w-4 h-4" /> Import progress
        </button>
        {done && <span className="text-xs text-green-300">{done}</span>}
      </div>
    )
  }

  return (
    <div className="mb-6 rounded-token border border-white/10 bg-surface-sunken/50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div className="text-sm font-bold text-ink-primary">Import progress</div>
        <button
          onClick={() => setOpen(false)}
          className="btn btn-outline !py-1 !px-3 !text-xs"
        >
          Cancel
        </button>
      </div>

      <ol className="mb-3 text-xs text-ink-muted space-y-1 list-decimal list-inside">
        <li>
          Open{' '}
          <a
            href="https://nfhslearn.com/lookup/users"
            target="_blank"
            rel="noreferrer"
            className="underline hover:text-ink-primary"
          >
            NFHS User Lookup
          </a>{' '}
          and tick <em>Show my staff members</em> (or open the Leader in Me
          Modules report).
        </li>
        <li>Select the results table and copy it.</li>
        <li>Paste below — nothing is saved until you have read the preview.</li>
      </ol>

      <div className="flex flex-wrap items-center gap-3 mb-3">
        <label htmlFor="import-field" className="text-xs text-ink-muted">
          These counts are
        </label>
        <select
          id="import-field"
          value={field}
          onChange={(e) => setField(e.target.value as Field)}
          className={`${inputClass} !w-auto !py-1.5 !text-xs`}
        >
          <option value="nfhsModulesComplete">NFHS modules</option>
          <option value="lrlCredentialsEarned">Leader in Me credentials</option>
        </select>
      </div>

      <textarea
        value={raw}
        onChange={(e) => setRaw(e.target.value)}
        placeholder="Paste the copied table here"
        className={`${inputClass} min-h-[120px] resize-y font-mono !text-[12px]`}
      />

      {raw.trim().length > 0 && (
        <div className="mt-4">
          {changes.length === 0 && unmatched.length === 0 ? (
            <p className="text-xs text-yellow-200">
              {unchanged > 0
                ? `Nothing to change — all ${unchanged} students already have these counts.`
                : 'No email addresses found in that paste. Copy the results table itself, including the column headers.'}
            </p>
          ) : (
            <>
              <div className="overflow-x-auto rounded-token border border-white/10">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-ink-muted uppercase tracking-[0.1em] border-b border-white/10">
                      <th className="px-3 py-2 font-bold">Student</th>
                      <th className="px-3 py-2 font-bold text-center">Now</th>
                      <th className="px-3 py-2 font-bold text-center">After</th>
                      <th className="px-3 py-2 font-bold">Counted</th>
                    </tr>
                  </thead>
                  <tbody>
                    {changes.map((c) => (
                      <tr key={c.uid} className="border-b border-white/5 last:border-0">
                        <td className="px-3 py-2">
                          <div className="font-medium">{c.name}</div>
                          <div className="text-ink-faint">{c.email}</div>
                        </td>
                        <td className="px-3 py-2 text-center text-ink-muted">{c.from}</td>
                        <td
                          className={`px-3 py-2 text-center font-bold ${
                            c.to < c.from ? 'text-yellow-200' : 'text-green-300'
                          }`}
                        >
                          {c.to}
                        </td>
                        <td className="px-3 py-2 text-ink-faint">
                          {c.items.join(', ') || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-3">
                <button
                  onClick={apply}
                  disabled={saving || changes.length === 0}
                  className="btn btn-primary !text-xs disabled:opacity-60"
                >
                  <Check className="w-4 h-4" />
                  {saving
                    ? 'Saving…'
                    : `Apply ${changes.length} change${changes.length === 1 ? '' : 's'}`}
                </button>
                {unchanged > 0 && (
                  <span className="text-xs text-ink-muted">
                    {unchanged} already up to date.
                  </span>
                )}
              </div>
            </>
          )}

          {unmatched.length > 0 && (
            <p className="mt-3 text-xs text-yellow-200">
              {unmatched.length} address{unmatched.length === 1 ? '' : 'es'} in the
              paste {unmatched.length === 1 ? 'is' : 'are'} not a student who has
              signed in here, so {unmatched.length === 1 ? 'it was' : 'they were'}{' '}
              skipped: {unmatched.slice(0, 5).join(', ')}
              {unmatched.length > 5 ? ', …' : ''}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
