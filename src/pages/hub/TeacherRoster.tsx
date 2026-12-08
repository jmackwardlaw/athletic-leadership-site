// /hub/teacher/roster — the class list. One row per enrolled student, whether
// or not they have signed in yet, plus approved internship hours and CSV export.
import { useEffect, useMemo, useState } from 'react'
import { Download, UserPlus, X } from 'lucide-react'
import { useHubData } from '../../context/HubDataContext'
import {
  getAllLogs,
  getEnrolledEmails,
  getStudents,
  setEnrolledEmails,
  updateStudentCredentials,
} from '../../lib/hub/db'
import { mergeRoster, parseEmailList } from '../../lib/hub/roster'
import type { InternshipLog, UserProfile, WithId } from '../../lib/hub/types'
import { hoursLabel } from '../../lib/hub/format'
import { EmptyState, PageHeading, inputClass } from '../../components/hub/ui'
import HubLoading from '../../components/hub/HubLoading'

interface Row {
  uid: string | null // null = enrolled but has never signed in
  name: string
  email: string
  enrolled: boolean
  approved: number
  pending: number
  nfhs: number
  lrl: number
}

export default function TeacherRoster() {
  const { settings } = useHubData()
  const [students, setStudents] = useState<WithId<UserProfile>[]>([])
  const [logs, setLogs] = useState<WithId<InternshipLog>[]>([])
  const [loading, setLoading] = useState(true)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [enrolled, setEnrolled] = useState<string[]>([])
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      setLoading(true)
      const [s, l, e] = await Promise.all([
        getStudents(),
        getAllLogs(),
        getEnrolledEmails(),
      ])
      if (!cancelled) {
        setStudents(s)
        setLogs(l)
        setEnrolled(e)
        setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const required = settings?.internshipHoursRequired ?? 0

  /**
   * The ONLY writer of the enrollment list. It writes first and updates local
   * state after, so a refused write can never look like a success — the old
   * panel patched state optimistically, which is how an edit could appear to
   * save and then be gone on the next page load.
   */
  const saveEnrolled = async (next: string[], message: string) => {
    setSaveError(null)
    setNotice(null)
    try {
      await setEnrolledEmails(next)
      setEnrolled(next)
      setNotice(message)
      return true
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('[AL Hub] could not save enrollment list:', err)
      setSaveError('Could not save the class list — nothing changed. Try again.')
      return false
    }
  }

  const addStudents = async (raw: string) => {
    const incoming = parseEmailList(raw)
    if (incoming.length === 0) {
      setNotice(null)
      setSaveError('That does not look like an email address — it needs an @.')
      return false
    }
    const have = new Set(enrolled.map((e) => e.trim().toLowerCase()))
    const fresh = incoming.filter((e) => !have.has(e))
    if (fresh.length === 0) {
      setSaveError(null)
      setNotice(
        incoming.length === 1
          ? `${incoming[0]} is already on the class list.`
          : 'Those students are already on the class list.'
      )
      return true
    }
    const label =
      fresh.length === 1
        ? `Added ${fresh[0]}. They can sign in with Google now.`
        : `Added ${fresh.length} students. They can sign in with Google now.`
    return saveEnrolled([...enrolled, ...fresh], label)
  }

  const removeStudent = async (email: string) => {
    if (
      !window.confirm(
        `Remove ${email} from the class list? They lose access to the hub the next time they sign in. Any hours they logged are kept.`
      )
    )
      return
    await saveEnrolled(
      enrolled.filter((e) => e.trim().toLowerCase() !== email),
      `Removed ${email}.`
    )
  }

  const rows = useMemo<Row[]>(() => {
    const byStudent = new Map<string, { approved: number; pending: number }>()
    for (const log of logs) {
      const agg = byStudent.get(log.studentUid) ?? { approved: 0, pending: 0 }
      const h = Number(log.hours) || 0
      if (log.status === 'teacher_approved') agg.approved += h
      else if (log.status === 'pending' || log.status === 'supervisor_approved')
        agg.pending += h
      byStudent.set(log.studentUid, agg)
    }
    return mergeRoster(enrolled, students)
      .map(({ email, account, enrolled: isEnrolled }) => {
        const agg = (account && byStudent.get(account.id)) ?? {
          approved: 0,
          pending: 0,
        }
        return {
          uid: account?.id ?? null,
          name: account?.displayName || email,
          email,
          enrolled: isEnrolled,
          approved: agg.approved,
          pending: agg.pending,
          nfhs: account?.nfhsModulesComplete ?? 0,
          lrl: account?.lrlCredentialsEarned ?? 0,
        }
      })
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [students, logs, enrolled])

  // Writes the count immediately and patches local state, so the cell does not
  // snap back to the old value while the roster refetch is in flight.
  const saveCount = async (
    uid: string,
    field: 'nfhsModulesComplete' | 'lrlCredentialsEarned',
    raw: string
  ) => {
    const value = Math.max(0, Math.floor(Number(raw) || 0))
    setStudents((prev) =>
      prev.map((s) => (s.id === uid ? { ...s, [field]: value } : s))
    )
    try {
      await updateStudentCredentials(uid, { [field]: value })
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('[AL Hub] could not save credential count:', err)
      setSaveError('Could not save that count. Check your connection and try again.')
    }
  }

  const exportCsv = () => {
    const header = [
      'Name',
      'Email',
      'Signed In',
      'Approved Hours',
      'Pending Hours',
      'Required',
      'NFHS Modules',
      'LiM Credentials',
    ]
    const lines = rows.map((r) =>
      [
        r.name,
        r.email,
        r.uid ? 'yes' : 'no',
        r.approved,
        r.pending,
        required,
        r.nfhs,
        r.lrl,
      ]
        .map(csvCell)
        .join(',')
    )
    const csv = [header.join(','), ...lines].join('\r\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `internship-hours-${settings?.termLabel || 'export'}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  if (loading) return <HubLoading />

  const gateOn = enrolled.length > 0

  return (
    <div>
      <PageHeading eyebrow="Teacher" title="Roster">
        <button
          onClick={exportCsv}
          disabled={rows.length === 0}
          className="btn btn-outline !py-2 !px-4 !text-xs disabled:opacity-50"
        >
          <Download className="w-4 h-4" /> Export CSV
        </button>
      </PageHeading>

      <AddStudentForm count={enrolled.length} onAdd={addStudents} />

      {notice && (
        <div className="mb-5 p-3 bg-green-500/10 border border-green-500/30 text-green-200 text-xs rounded-token">
          {notice}
        </div>
      )}
      {saveError && (
        <div className="mb-5 p-3 bg-red-500/10 border border-red-500/30 text-red-300 text-xs rounded-token">
          {saveError}
        </div>
      )}

      {!gateOn && (
        <div className="mb-6 rounded-token border border-yellow-500/30 bg-yellow-500/10 p-4 text-sm">
          <span className="font-bold text-yellow-200">
            The class list is empty
          </span>
          <span className="text-yellow-200/80">
            {' '}
            — so anyone with a school Google account can sign in and see course
            content. Add your students above to lock it down.
          </span>
        </div>
      )}

      {rows.length === 0 ? (
        <EmptyState>
          Nobody on the roster yet — add a student above to get started.
        </EmptyState>
      ) : (
        <div className="card-dark overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-ink-muted text-xs uppercase tracking-[0.1em] border-b border-white/10">
                <th className="px-4 py-3 font-bold">Student</th>
                <th className="px-4 py-3 font-bold">Status</th>
                <th className="px-4 py-3 font-bold text-right">Approved</th>
                <th className="px-4 py-3 font-bold text-right">Pending</th>
                <th className="px-4 py-3 font-bold text-center">NFHS</th>
                <th className="px-4 py-3 font-bold text-center">LiM</th>
                <th className="px-4 py-3 font-bold">Progress</th>
                <th className="px-4 py-3 font-bold sr-only">Remove</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const pct =
                  required > 0 ? Math.min(100, Math.round((r.approved / required) * 100)) : 0
                return (
                  <tr key={r.email} className="border-b border-white/5 last:border-0">
                    <td className="px-4 py-3">
                      <div className="font-medium">{r.name}</div>
                      <div className="text-xs text-ink-muted">{r.email}</div>
                    </td>
                    <td className="px-4 py-3">
                      {!r.enrolled ? (
                        <button
                          onClick={() => addStudents(r.email)}
                          className="btn btn-outline !py-1 !px-2.5 !text-[11px] !text-yellow-200 !border-yellow-500/40"
                          title="Signed in but not on the class list — they lose access next sign-in"
                        >
                          Not on list — add
                        </button>
                      ) : r.uid ? (
                        <span className="text-xs text-ink-muted">Signed in</span>
                      ) : (
                        <span className="text-xs text-yellow-200">
                          Hasn’t signed in yet
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-bold">
                      {hoursLabel(r.approved)}
                      <span className="text-ink-faint font-normal"> / {hoursLabel(required)}</span>
                    </td>
                    <td className="px-4 py-3 text-right text-ink-secondary">
                      {hoursLabel(r.pending)}
                    </td>
                    <td className="px-4 py-3 text-center">
                      {r.uid ? (
                        <CountInput
                          value={r.nfhs}
                          max={settings?.nfhsModulesRequired}
                          onSave={(v) => saveCount(r.uid!, 'nfhsModulesComplete', v)}
                          label={`NFHS modules for ${r.name}`}
                        />
                      ) : (
                        <span className="text-ink-faint">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center">
                      {r.uid ? (
                        <CountInput
                          value={r.lrl}
                          max={settings?.lrlCredentialsRequired}
                          onSave={(v) => saveCount(r.uid!, 'lrlCredentialsEarned', v)}
                          label={`Leader in Me credentials for ${r.name}`}
                        />
                      ) : (
                        <span className="text-ink-faint">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 w-40">
                      <div className="h-2 w-full rounded-full bg-surface-sunken overflow-hidden">
                        <div className="h-full bg-brand-red" style={{ width: `${pct}%` }} />
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {r.enrolled && (
                        <button
                          onClick={() => removeStudent(r.email)}
                          aria-label={`Remove ${r.email} from the class list`}
                          title="Remove from the class list"
                          className="text-ink-faint hover:text-red-300 p-1"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

/**
 * Add a student by email. One field, one button, saves on submit — the roster
 * row appears straight away, which is the whole point: the old version was a
 * textarea of every email at once behind an "Edit list" toggle, where adding
 * one student meant editing a wall of text and it was never obvious whether
 * anything had been written.
 *
 * It still takes a paste of many addresses (parseEmailList splits on commas,
 * semicolons and newlines), so start-of-term bulk entry works here too.
 */
function AddStudentForm({
  count,
  onAdd,
}: {
  count: number
  onAdd: (raw: string) => Promise<boolean>
}) {
  const [draft, setDraft] = useState('')
  const [saving, setSaving] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!draft.trim() || saving) return
    setSaving(true)
    const ok = await onAdd(draft)
    setSaving(false)
    if (ok) setDraft('')
  }

  return (
    <div className="mb-5 rounded-token border border-white/10 bg-surface-sunken/50 p-4">
      <form onSubmit={submit} className="flex flex-wrap items-center gap-3">
        <label htmlFor="add-student" className="text-sm font-bold text-ink-primary">
          Add a student
        </label>
        <input
          id="add-student"
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="student@apps.anderson1.org"
          autoComplete="off"
          className={`${inputClass} flex-1 min-w-[260px] font-mono !text-[13px]`}
        />
        <button
          type="submit"
          disabled={saving || !draft.trim()}
          className="btn btn-primary !text-xs disabled:opacity-60"
        >
          <UserPlus className="w-4 h-4" /> {saving ? 'Adding…' : 'Add'}
        </button>
      </form>
      <p className="mt-2.5 text-xs text-ink-muted">
        {count} student{count === 1 ? '' : 's'} on the class list. Only these
        addresses can sign in — staff always can, so you do not need to add
        yourself. Paste a whole column from a spreadsheet to add the class at
        once. An address gets in even if it is not a school account, so you can
        enrol a transfer student.
      </p>
    </div>
  )
}

/** Saves on blur rather than per keystroke, so typing "12" is one write. */
function CountInput({
  value,
  max,
  onSave,
  label,
}: {
  value: number
  max?: number
  onSave: (raw: string) => void
  label: string
}) {
  const [draft, setDraft] = useState(String(value))

  useEffect(() => {
    setDraft(String(value))
  }, [value])

  return (
    <div className="flex items-center justify-center gap-1">
      <input
        type="number"
        min={0}
        max={max}
        inputMode="numeric"
        aria-label={label}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          if (draft !== String(value)) onSave(draft)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
        }}
        className={`${inputClass} !w-16 !px-2 !py-1.5 text-center`}
      />
      {max ? <span className="text-xs text-ink-faint">/{max}</span> : null}
    </div>
  )
}

function csvCell(v: string | number): string {
  const s = String(v)
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
