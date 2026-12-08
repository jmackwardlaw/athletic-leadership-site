// /hub/teacher/roster — the class list. One row per enrolled student, whether
// or not they have signed in yet, plus approved internship hours and CSV export.
import { useEffect, useMemo, useState } from 'react'
import { Download, Plus, UserPlus, X } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useHubData } from '../../context/HubDataContext'
import {
  archiveStudent,
  bulkCreateApprovedLogs,
  bulkUpdateCredentials,
  getAllLogs,
  getClassLists,
  getStudents,
  setClassLists,
  updateStudentCredentials,
} from '../../lib/hub/db'
import { flattenClassLists, mergeRoster, parseEmailList } from '../../lib/hub/roster'
import type {
  ClassList,
  InternshipLog,
  UserProfile,
  WithId,
} from '../../lib/hub/types'
import { dateInputToTimestamp, hoursLabel, todayInput } from '../../lib/hub/format'
import { EmptyState, PageHeading, inputClass } from '../../components/hub/ui'
import HubLoading from '../../components/hub/HubLoading'
import ProgressImport from '../../components/hub/ProgressImport'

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
  const { user } = useAuth()
  const { settings } = useHubData()
  const [students, setStudents] = useState<WithId<UserProfile>[]>([])
  const [logs, setLogs] = useState<WithId<InternshipLog>[]>([])
  const [loading, setLoading] = useState(true)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [lists, setLists] = useState<ClassList[]>([])
  const [activeId, setActiveId] = useState('')
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      setLoading(true)
      const [s, l, r] = await Promise.all([
        getStudents(),
        getAllLogs(),
        getClassLists(),
      ])
      if (!cancelled) {
        setStudents(s)
        setLogs(l)
        setLists(r.lists)
        setActiveId(r.activeListId)
        setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const required = settings?.internshipHoursRequired ?? 0

  // getClassLists always returns at least one list, so `active` is only ever
  // undefined in the frame before the first load lands.
  const active = lists.find((l) => l.id === activeId) ?? lists[0]
  const enrolled = active?.studentEmails ?? []
  // Access is "on any list", so last term's students keep theirs — which is
  // also why the gate, the strays block and the table read different sets:
  // the gate and strays use every list, the table only the one on screen.
  const everyEnrolled = useMemo(() => flattenClassLists(lists), [lists])

  /**
   * The ONLY writer of the class lists. It writes first and updates local
   * state after, so a refused write can never look like a success — the old
   * panel patched state optimistically, which is how an edit could appear to
   * save and then be gone on the next page load.
   */
  const saveLists = async (
    next: ClassList[],
    nextActiveId: string,
    message: string | null
  ) => {
    setSaveError(null)
    setNotice(null)
    try {
      await setClassLists(next, nextActiveId)
      setLists(next)
      setActiveId(nextActiveId)
      if (message) setNotice(message)
      return true
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('[AL Hub] could not save class lists:', err)
      setSaveError('Could not save the class list — nothing changed. Try again.')
      return false
    }
  }

  /** Edits the students on the list currently on screen. */
  const saveEnrolled = async (next: string[], message: string) => {
    if (!active) return false
    return saveLists(
      lists.map((l) =>
        l.id === active.id ? { ...l, studentEmails: next } : l
      ),
      active.id,
      message
    )
  }

  const newList = async () => {
    const label = window.prompt(
      'Name the new list — a term, a class period, whatever you call it:',
      ''
    )
    if (label === null || !label.trim()) return
    const list: ClassList = {
      // Date-based so two lists made on different machines cannot collide.
      id: `list-${Date.now()}`,
      label: label.trim(),
      studentEmails: [],
    }
    await saveLists([...lists, list], list.id, `Created ${list.label}.`)
  }

  const renameList = async () => {
    if (!active) return
    const label = window.prompt('Rename this list:', active.label)
    if (label === null || !label.trim() || label.trim() === active.label) return
    await saveLists(
      lists.map((l) =>
        l.id === active.id ? { ...l, label: label.trim() } : l
      ),
      active.id,
      `Renamed to ${label.trim()}.`
    )
  }

  const deleteList = async () => {
    if (!active) return
    if (lists.length === 1) {
      setSaveError('That is the only list — rename it or empty it instead.')
      return
    }
    if (
      !window.confirm(
        `Delete "${active.label}" and its ${active.studentEmails.length} student${
          active.studentEmails.length === 1 ? '' : 's'
        }?\n\nAnyone on this list and no other loses access to the hub at their next sign-in. Hours they logged are kept.`
      )
    )
      return
    const next = lists.filter((l) => l.id !== active.id)
    await saveLists(next, next[0].id, `Deleted ${active.label}.`)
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
    const elsewhere = lists.some(
      (l) => l.id !== active?.id && l.studentEmails.includes(email)
    )
    if (
      !window.confirm(
        `Remove ${email} from ${active?.label ?? 'this list'}?\n\n${
          elsewhere
            ? 'They are on another list, so they keep access to the hub.'
            : 'They lose access to the hub at their next sign-in.'
        } Hours they logged are kept.`
      )
    )
      return
    await saveEnrolled(
      enrolled.filter((e) => e.trim().toLowerCase() !== email),
      `Removed ${email}.`
    )
  }

  /**
   * For a student who has left: take the account off every teacher page. The
   * list block below the table exists to answer "why is this person here?",
   * and once the answer is "they are not in the class any more" the row should
   * be gone, not sitting there permanently.
   */
  const archive = async (row: Row) => {
    if (!row.uid) return
    if (
      !window.confirm(
        `Remove ${row.name} from the roster for good?\n\nThey disappear from the roster, the class work day picker and to-do assignment. Hours they already logged stay in the database — this hides the account, it does not delete records.`
      )
    )
      return
    setSaveError(null)
    setNotice(null)
    try {
      await archiveStudent(row.uid)
      setStudents((prev) => prev.filter((s) => s.id !== row.uid))
      setNotice(`${row.name} removed from the roster.`)
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('[AL Hub] could not archive student:', err)
      setSaveError('Could not remove that student — nothing changed. Try again.')
    }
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
    return mergeRoster(everyEnrolled, students)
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
  }, [students, logs, enrolled, everyEnrolled])

  // Three different questions, three different sets:
  //   the table  — who is on the list currently on screen
  //   the strays — who signed in and is on NO list (a student who has left;
  //                somebody in another period must not show up here)
  //   the gate   — every list at once, which is the `enrolled` flag's source
  // With no lists filled in at all the gate is off, so the table falls back to
  // everyone who has signed in rather than sitting empty.
  const gateOn = everyEnrolled.length > 0
  const onActiveList = new Set(enrolled)
  const tableRows = gateOn
    ? rows.filter((r) => onActiveList.has(r.email))
    : rows
  const strayRows = gateOn ? rows.filter((r) => !r.enrolled) : []

  /**
   * Typing a new approved total writes ONE adjustment log for the difference,
   * rather than an override field on the student. The student's hours page,
   * the dashboard rings and the approval queue all add up the same logs, so an
   * override would be a second source of truth that quietly disagrees with
   * them — and the adjustment showing up in the student's own list is the
   * point: a correction to someone's hours should be visible, not silent.
   */
  const saveApprovedHours = async (row: Row, target: number) => {
    if (!row.uid || !user) return
    const delta = target - row.approved
    if (Math.abs(delta) < 0.01) return
    setSaveError(null)
    setNotice(null)
    try {
      await bulkCreateApprovedLogs(
        [row.uid],
        {
          date: dateInputToTimestamp(todayInput()),
          hours: delta,
          site: 'Hours adjustment',
          supervisorName: user.displayName || 'Coach Wardlaw',
          supervisorEmail: (user.email || '').toLowerCase(),
          description: `Total set to ${hoursLabel(target)} (was ${hoursLabel(
            row.approved
          )}) by teacher`,
        },
        user.uid,
        'Hours adjustment'
      )
      // Re-read rather than patch: the total is a sum of logs, and guessing at
      // it here is how the cell and the progress bar end up disagreeing.
      setLogs(await getAllLogs())
      setNotice(`${row.name}: approved hours set to ${hoursLabel(target)}.`)
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('[AL Hub] could not adjust approved hours:', err)
      setSaveError('Could not save those hours — nothing changed. Try again.')
    }
  }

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

  /** Applies an imported report in one batch, then patches local state so the
   *  roster shows what was just written without a refetch. */
  const applyImportedCounts = async (
    field: 'nfhsModulesComplete' | 'lrlCredentialsEarned',
    changes: { uid: string; value: number }[]
  ) => {
    setSaveError(null)
    try {
      await bulkUpdateCredentials(field, changes)
      const byUid = new Map(changes.map((c) => [c.uid, c.value]))
      setStudents((prev) =>
        prev.map((s) => (byUid.has(s.id) ? { ...s, [field]: byUid.get(s.id)! } : s))
      )
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('[AL Hub] could not apply imported counts:', err)
      setSaveError('Could not save those counts — nothing changed. Try again.')
      throw err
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
    const lines = tableRows.map((r) =>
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
    a.download = `${csvFileStem(active?.label)}-hours.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  if (loading) return <HubLoading />

  return (
    <div>
      <PageHeading eyebrow="Teacher" title="Roster">
        <button
          onClick={exportCsv}
          disabled={tableRows.length === 0}
          className="btn btn-outline !py-2 !px-4 !text-xs disabled:opacity-50"
        >
          <Download className="w-4 h-4" /> Export CSV
        </button>
      </PageHeading>

      <ListSwitcher
        lists={lists}
        activeId={active?.id ?? ''}
        onSwitch={(id) => saveLists(lists, id, null)}
        onNew={newList}
        onRename={renameList}
        onDelete={deleteList}
      />

      <AddStudentForm
        label={active?.label ?? 'this list'}
        count={enrolled.length}
        onAdd={addStudents}
      />

      <ProgressImport
        students={rows
          .filter((r) => r.uid)
          .map((r) => ({
            uid: r.uid!,
            email: r.email,
            name: r.name,
            nfhs: r.nfhs,
            lrl: r.lrl,
          }))}
        onApply={applyImportedCounts}
      />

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
            Every class list is empty
          </span>
          <span className="text-yellow-200/80">
            {' '}
            — so anyone with a school Google account can sign in and see course
            content. Add your students above to lock it down.
          </span>
        </div>
      )}

      {tableRows.length === 0 ? (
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
              {tableRows.map((r) => {
                const pct =
                  required > 0 ? Math.min(100, Math.round((r.approved / required) * 100)) : 0
                return (
                  <tr key={r.email} className="border-b border-white/5 last:border-0">
                    <td className="px-4 py-3">
                      <div className="font-medium">{r.name}</div>
                      <div className="text-xs text-ink-muted">{r.email}</div>
                    </td>
                    <td className="px-4 py-3">
                      {r.uid ? (
                        <span className="text-xs text-ink-muted">Signed in</span>
                      ) : (
                        <span className="text-xs text-yellow-200">
                          Hasn’t signed in yet
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {r.uid ? (
                        <HoursInput
                          value={r.approved}
                          required={required}
                          onSave={(v) => saveApprovedHours(r, v)}
                          label={`Approved hours for ${r.name}`}
                        />
                      ) : (
                        <span className="text-ink-faint">—</span>
                      )}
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

      {strayRows.length > 0 && (
        <StrayAccounts rows={strayRows} onAdd={addStudents} onRemove={archive} />
      )}
    </div>
  )
}

/**
 * Accounts that signed in but are not on the class list — nearly always a
 * student who has left. They used to sit in the table with an "add" button
 * beside them, which read as a chore the teacher had forgotten to do; they are
 * listed here instead, where the answer to "why is this person here?" is in
 * the heading and doing nothing is the right move.
 */
function StrayAccounts({
  rows,
  onAdd,
  onRemove,
}: {
  rows: Row[]
  onAdd: (raw: string) => Promise<boolean>
  onRemove: (row: Row) => Promise<void>
}) {
  return (
    <div className="mt-5 rounded-token border border-white/10 bg-surface-sunken/50 p-4">
      <div className="text-xs font-bold uppercase tracking-[0.1em] text-ink-muted">
        Signed in but not on the class list
      </div>
      <p className="mt-1 mb-3 text-xs text-ink-muted">
        Usually a student who has left the class. They lose access the next time
        they sign in. Add one back to the class, or remove them for good — their
        logged hours are kept either way.
      </p>
      <ul className="space-y-2">
        {rows.map((r) => (
          <li
            key={r.email}
            className="flex flex-wrap items-center justify-between gap-3 text-sm"
          >
            <div className="min-w-0">
              <span className="font-medium">{r.name}</span>
              <span className="text-xs text-ink-muted">
                {' '}
                · {r.email} · {hoursLabel(r.approved)} hrs approved
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => onAdd(r.email)}
                className="btn btn-outline !py-1 !px-3 !text-[11px] whitespace-nowrap"
              >
                Add to class
              </button>
              <button
                onClick={() => onRemove(r)}
                aria-label={`Remove ${r.email} from the roster for good`}
                title="Remove from the roster for good"
                className="text-ink-faint hover:text-red-300 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

/**
 * Term / class period switcher. A list is just a named set of emails, so one
 * control covers "Spring 2026" and "3rd Period" alike rather than making the
 * teacher model terms and periods as separate things. Switching only changes
 * what is on screen: everybody on every list keeps access, which is why a
 * student who finishes in the fall can still log internship hours in March.
 */
function ListSwitcher({
  lists,
  activeId,
  onSwitch,
  onNew,
  onRename,
  onDelete,
}: {
  lists: ClassList[]
  activeId: string
  onSwitch: (id: string) => void
  onNew: () => void
  onRename: () => void
  onDelete: () => void
}) {
  return (
    <div className="mb-5 flex flex-wrap items-center gap-3">
      <label htmlFor="class-list" className="text-sm font-bold text-ink-primary">
        Showing
      </label>
      <select
        id="class-list"
        value={activeId}
        onChange={(e) => onSwitch(e.target.value)}
        className={`${inputClass} !w-auto !py-2 min-w-[180px]`}
      >
        {lists.map((l) => (
          <option key={l.id} value={l.id}>
            {l.label} ({l.studentEmails.length})
          </option>
        ))}
      </select>
      <button onClick={onNew} className="btn btn-outline !py-1.5 !px-3 !text-xs">
        <Plus className="w-3.5 h-3.5" /> New list
      </button>
      <button onClick={onRename} className="btn btn-outline !py-1.5 !px-3 !text-xs">
        Rename
      </button>
      <button
        onClick={onDelete}
        className="btn btn-outline !py-1.5 !px-3 !text-xs !text-red-300 !border-red-500/30"
      >
        Delete
      </button>
    </div>
  )
}

/** "Spring 2026 — 3rd Period" -> "spring-2026-3rd-period", for the CSV name. */
function csvFileStem(label: string | undefined): string {
  const slug = (label || 'roster')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  return slug || 'roster'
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
  label,
  count,
  onAdd,
}: {
  label: string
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
        Adds to <span className="text-ink-secondary">{label}</span>, which has{' '}
        {count} student{count === 1 ? '' : 's'}. Anyone on any list can sign in
        — staff always can, so you do not need to add yourself. Paste a whole
        column from a spreadsheet to add a class at once. An address gets in
        even if it is not a school account, so you can enrol a transfer
        student.
      </p>
    </div>
  )
}

/**
 * The approved total, editable. Hours come in halves, so this is its own input
 * rather than CountInput's integers. A blank or nonsense entry snaps back
 * instead of saving — a stray Delete should not zero out someone's hours.
 */
function HoursInput({
  value,
  required,
  onSave,
  label,
}: {
  value: number
  required: number
  onSave: (target: number) => void
  label: string
}) {
  const [draft, setDraft] = useState(hoursLabel(value))

  useEffect(() => {
    setDraft(hoursLabel(value))
  }, [value])

  const commit = () => {
    const n = Number(draft)
    if (draft.trim() === '' || !Number.isFinite(n) || n < 0) {
      setDraft(hoursLabel(value))
      return
    }
    if (n !== value) onSave(n)
  }

  return (
    <div className="flex items-center justify-end gap-1">
      <input
        type="number"
        min={0}
        step={0.5}
        inputMode="decimal"
        aria-label={label}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
        }}
        className={`${inputClass} !w-20 !px-2 !py-1.5 text-right font-bold`}
      />
      <span className="text-xs text-ink-faint whitespace-nowrap">
        / {hoursLabel(required)}
      </span>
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
