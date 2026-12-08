// /hub — student landing/dashboard (spec §6).
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, ExternalLink, Clock, BookOpen } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useHubData } from '../../context/HubDataContext'
import {
  approvedHours,
  getPublishedItems,
  getPublishedModules,
  getStudentLogs,
  getStudentProgress,
  getTodosForStudent,
  getUser,
} from '../../lib/hub/db'
import { completedIds, courseProgress, moduleProgress } from '../../lib/hub/progress'
import type { Tally } from '../../lib/hub/progress'
import type {
  InternshipLog,
  Module,
  Todo,
  UserProfile,
  WithId,
} from '../../lib/hub/types'
import { formatDate, hoursLabel } from '../../lib/hub/format'
import {
  Card,
  EmptyState,
  ProgressBar,
  ProgressRing,
  SectionTitle,
  StatusBadge,
} from '../../components/hub/ui'
import HubLoading from '../../components/hub/HubLoading'

/**
 * The two outside sites students are sent to constantly. Neither publishes a
 * stable deep link to its sign-in form, so these point at the front door,
 * which always has the Sign In button and never 404s. If the class goes
 * through a district portal (Clever, ClassLink) instead, swap the url here —
 * that is the only place either address appears.
 */
const QUICK_LINKS = [
  {
    label: 'NFHS Learn',
    caption: 'Sign in to take your NFHS modules',
    url: 'https://nfhslearn.com',
  },
  {
    label: 'Leader in Me',
    caption: 'Sign in for your micro-credentials',
    url: 'https://www.leaderinme.org/lim-online/',
  },
]

export default function StudentDashboard() {
  const { user } = useAuth()
  const { settings, course, loading: settingsLoading } = useHubData()
  const [todos, setTodos] = useState<WithId<Todo>[]>([])
  const [logs, setLogs] = useState<WithId<InternshipLog>[]>([])
  const [modules, setModules] = useState<WithId<Module>[]>([])
  const [tallies, setTallies] = useState<Record<string, Tally>>({})
  const [profile, setProfile] = useState<WithId<UserProfile> | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!user || settingsLoading) return
    let cancelled = false
    ;(async () => {
      setLoading(true)
      try {
        const [t, l, m, progress, p] = await Promise.all([
          getTodosForStudent(user.uid),
          getStudentLogs(user.uid),
          course?.id ? getPublishedModules(course.id) : Promise.resolve([]),
          getStudentProgress(user.uid),
          getUser(user.uid),
        ])
        if (cancelled) return
        setTodos(t)
        setLogs(l)
        setModules(m)
        setProfile(p)

        // ponytail: one items read per module. At one-class scale that's a
        // handful of reads; if the course ever grows past ~20 modules, denormalise
        // an itemCount onto the module doc instead.
        const done = completedIds(progress)
        const perModule = await Promise.all(
          m.map(async (mod) => {
            const items = course?.id ? await getPublishedItems(course.id, mod.id) : []
            return [mod.id, moduleProgress(items.map((i) => i.id), done)] as const
          })
        )
        if (!cancelled) setTallies(Object.fromEntries(perModule))
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [user, course?.id, settingsLoading])

  if (loading || settingsLoading) return <HubLoading />

  const firstName = (user?.displayName || '').split(' ')[0] || 'there'
  const required = settings?.internshipHoursRequired ?? 0
  const nfhsRequired = settings?.nfhsModulesRequired ?? 0
  const lrlRequired = settings?.lrlCredentialsRequired ?? 0
  const approved = approvedHours(logs)
  const overall = courseProgress(Object.values(tallies))

  return (
    <div className="space-y-12">
      <div>
        <div className="eyebrow-accent mb-2">Welcome back</div>
        <h1
          className="text-3xl sm:text-4xl font-black leading-none"
          style={{ fontFamily: "'Racesport', 'Barlow Condensed', sans-serif" }}
        >
          {firstName}
        </h1>
      </div>

      {/* Progress rings */}
      <section>
        <SectionTitle>Your Progress</SectionTitle>
        <Card>
          <div className="flex flex-wrap justify-center gap-x-10 gap-y-8 py-2">
            <ProgressRing
              value={approved}
              total={required}
              label="Internship Hours"
              caption="Approved hours"
            />
            {nfhsRequired > 0 && (
              <ProgressRing
                value={profile?.nfhsModulesComplete ?? 0}
                total={nfhsRequired}
                label="NFHS"
                caption="Modules complete"
              />
            )}
            {lrlRequired > 0 && (
              <ProgressRing
                value={profile?.lrlCredentialsEarned ?? 0}
                total={lrlRequired}
                label="Leader in Me"
                caption="Micro-credentials"
              />
            )}
          </div>
        </Card>
      </section>

      {/* Quick Links — the two sites students are always hunting for. */}
      <section>
        <SectionTitle>Quick Links</SectionTitle>
        <div className="grid gap-3 sm:grid-cols-2">
          {QUICK_LINKS.map((link) => (
            <a
              key={link.url}
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              className="block group"
            >
              <Card className="h-full card-lift flex flex-col">
                <div className="flex items-start justify-between gap-3">
                  <ExternalLink className="w-5 h-5 text-brand-red shrink-0" />
                  <ArrowUpRight className="w-4 h-4 text-ink-faint group-hover:text-white transition-colors" />
                </div>
                <h3 className="mt-3 font-headline font-black uppercase tracking-[0.04em] text-base">
                  {link.label}
                </h3>
                <p className="mt-1 text-sm text-ink-muted">{link.caption}</p>
              </Card>
            </a>
          ))}
        </div>
      </section>

      {/* This Week — only when the teacher has actually assigned something.
          An empty "you're all caught up" card every day is furniture. */}
      {todos.length > 0 && (
        <section>
          <SectionTitle>This Week</SectionTitle>
          <div className="grid gap-3 sm:grid-cols-2">
            {todos.map((todo) => (
              <TodoCard key={todo.id} todo={todo} />
            ))}
          </div>
        </section>
      )}

      {/* Internship Hours widget */}
      <section>
        <SectionTitle>Internship Hours</SectionTitle>
        <RecentHours recent={logs.slice(0, 3)} />
      </section>

      {/* Modules */}
      <section>
        <SectionTitle>Modules</SectionTitle>
        {modules.length === 0 ? (
          <EmptyState>No modules published yet. Check back soon.</EmptyState>
        ) : (
          <>
            {overall.total > 0 && (
              <Card className="mb-4">
                <ProgressBar {...overall} label="lessons complete" />
              </Card>
            )}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {modules.map((m) => {
                const tally = tallies[m.id]
                return (
                  <Link key={m.id} to={`/hub/modules/${m.id}`} className="block group">
                    <Card className="h-full card-lift flex flex-col">
                      <div className="flex items-start justify-between gap-3">
                        <BookOpen className="w-5 h-5 text-brand-red shrink-0" />
                        <ArrowUpRight className="w-4 h-4 text-ink-faint group-hover:text-white transition-colors" />
                      </div>
                      <h3 className="mt-3 font-headline font-black uppercase tracking-[0.04em] text-base">
                        {m.title}
                      </h3>
                      {m.description && (
                        <p className="mt-1 text-sm text-ink-muted line-clamp-2">
                          {m.description}
                        </p>
                      )}
                      {tally && tally.total > 0 && (
                        <div className="mt-4 pt-1">
                          <ProgressBar {...tally} />
                        </div>
                      )}
                    </Card>
                  </Link>
                )
              })}
            </div>
          </>
        )}
      </section>
    </div>
  )
}

function TodoCard({ todo }: { todo: WithId<Todo> }) {
  return (
    <Card className="flex flex-col">
      <div className="flex-1">
        <h3 className="font-bold text-ink-primary">{todo.title}</h3>
        {todo.description && (
          <p className="mt-1 text-sm text-ink-muted">{todo.description}</p>
        )}
        {todo.dueDate && (
          <p className="mt-2 text-xs font-bold uppercase tracking-[0.08em] text-ink-secondary">
            Due {formatDate(todo.dueDate)}
          </p>
        )}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {todo.moduleItemRef && (
          <Link
            to={moduleItemRefToPath(todo.moduleItemRef)}
            className="btn btn-outline !py-2 !px-4 !text-xs"
          >
            Open
          </Link>
        )}
        {todo.gcSubmitUrl && (
          <a
            href={todo.gcSubmitUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-primary !py-2 !px-4 !text-xs"
          >
            Submit in Classroom <ExternalLink className="w-3.5 h-3.5" />
          </a>
        )}
      </div>
    </Card>
  )
}

// Totals live in the ring above, so this is just the log + the way to add to it.
function RecentHours({ recent }: { recent: WithId<InternshipLog>[] }) {
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Clock className="w-5 h-5 text-brand-red" />
          <span className="text-sm text-ink-secondary">
            {recent.length > 0 ? 'Your most recent entries' : 'No hours logged yet.'}
          </span>
        </div>
        <Link to="/hub/internship" className="btn btn-primary !py-2.5 !px-5 !text-xs">
          Log Hours
        </Link>
      </div>

      {recent.length > 0 && (
        <ul className="mt-4 space-y-2">
          {recent.map((log) => (
            <li
              key={log.id}
              className="flex items-center justify-between gap-3 text-sm border-t border-white/5 pt-2"
            >
              <span className="text-ink-secondary">
                {formatDate(log.date)} · {hoursLabel(log.hours)} hrs · {log.site}
              </span>
              <StatusBadge status={log.status} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

// Turns a stored item path (courses/.../items/itemId) into an in-Hub route.
function moduleItemRefToPath(ref: string): string {
  const m = ref.match(/modules\/([^/]+)\/items\/([^/]+)/)
  if (m) return `/hub/modules/${m[1]}/items/${m[2]}`
  const mod = ref.match(/modules\/([^/]+)/)
  if (mod) return `/hub/modules/${mod[1]}`
  return '/hub'
}
