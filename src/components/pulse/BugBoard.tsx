import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { toast } from 'sonner'
import { RefreshCw, Plus, Terminal, Loader2, Settings, RotateCcw, Sparkles, Search, X } from 'lucide-react'
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  useDroppable,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import { cn } from '@/lib/utils'
import { BugCard } from './BugCard'
import { PromptModal } from './PromptModal'
import { AnalysisModal } from './AnalysisModal'
import { AddBugPanel } from './AddBugPanel'
import { InstallPanel } from './InstallPanel'
import { DetectionConfig } from './DetectionConfig'
import { HealthScore } from './HealthScore'
import { ErrorBudget } from './ErrorBudget'
import { RecommendModal } from './RecommendModal'
import type { Bug, PulseConfig } from '@/types/pulse'

// Don't start drag when pointer lands on an interactive element
class SmartPointerSensor extends PointerSensor {
  static activators = [
    {
      eventName: 'onPointerDown' as const,
      handler: ({ nativeEvent }: React.PointerEvent): boolean => {
        let el = nativeEvent.target as Element | null
        while (el) {
          if (['BUTTON', 'INPUT', 'TEXTAREA', 'SELECT', 'A'].includes(el.tagName)) return false
          el = el.parentElement
        }
        return true
      },
    },
  ]
}

const COLUMNS: { key: Bug['status']; label: string }[] = [
  { key: 'open', label: 'Open' },
  { key: 'in_progress', label: 'In Progress' },
  { key: 'resolved', label: 'Resolved' },
]

function DroppableColumn({ id, label, count, children }: {
  id: string; label: string; count: number; children: React.ReactNode
}) {
  const { setNodeRef, isOver } = useDroppable({ id })
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <span className="text-[13px] font-semibold text-text-primary">{label}</span>
        <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-bold text-text-muted">
          {count}
        </span>
      </div>
      <div
        ref={setNodeRef}
        className={cn(
          'flex min-h-[80px] flex-col gap-3 rounded-lg p-1 transition-colors',
          isOver && 'bg-primary/5 ring-1 ring-primary/20',
        )}
      >
        {children}
      </div>
    </div>
  )
}

interface Props {
  config: PulseConfig
}

export function BugBoard({ config }: Props) {
  const [bugs, setBugs] = useState<Bug[]>([])
  const [loadingBugs, setLoadingBugs] = useState(true)
  const [syncing, setSyncing] = useState(false)
  const [activeBug, setActiveBug] = useState<Bug | null>(null)
  const [analysisBug, setAnalysisBug] = useState<Bug | null>(null)
  const [showAdd, setShowAdd] = useState(false)
  const [showInstall, setShowInstall] = useState(false)
  const [showDetectionConfig, setShowDetectionConfig] = useState(false)
  const [showRecommend, setShowRecommend] = useState(false)
  const [analysingCount, setAnalysingCount] = useState(0)
  const [draggingBug, setDraggingBug] = useState<Bug | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<string[] | null>(null)
  const [searching, setSearching] = useState(false)

  const sensors = useSensors(
    useSensor(SmartPointerSensor, { activationConstraint: { distance: 8 } }),
  )

  useEffect(() => { fetchBugs() }, [config.id])

  useEffect(() => {
    const channel = supabase
      .channel(`bugs-${config.owner_id}`)
      .on(
        'postgres_changes' as any,
        {
          event: 'INSERT',
          schema: 'public',
          table: 'bugs',
          filter: `owner_id=eq.${config.owner_id}`,
        },
        (payload: any) => {
          const newBug = payload.new as Bug
          setBugs((prev) => {
            if (prev.some((b) => b.id === newBug.id)) return prev
            return [newBug, ...prev]
          })
          if (newBug.is_regression) {
            toast.warning('⚠ Regression detected', {
              description: `"${newBug.title}" reappeared.`,
              duration: 10000,
            })
          }
        },
      )
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [config.owner_id])

  useEffect(() => {
    const count = bugs.filter((b) => b.analysis_status === 'analysing').length
    setAnalysingCount(count)
    if (count === 0) return

    const interval = setInterval(async () => {
      const { data } = await supabase
        .from('bugs')
        .select('id, analysis_status')
        .eq('owner_id', config.owner_id)
        .eq('analysis_status', 'analysing')

      if (!data) return
      const stillAnalysing = new Set(data.map((r: any) => r.id))
      setAnalysingCount(stillAnalysing.size)

      setBugs((prev) =>
        prev.map((b) => {
          if (b.analysis_status !== 'analysing' || stillAnalysing.has(b.id)) return b
          supabase
            .from('bugs')
            .select('analysis_status, analysis_confidence, analysis_root_cause, analysis_commit_sha, analysis_commit_message, analysis_diff, analysed_at, analysis_triggered_by')
            .eq('id', b.id)
            .single()
            .then(({ data: updated }) => {
              if (updated) setBugs((p) => p.map((x) => (x.id === b.id ? { ...x, ...updated } : x)))
            })
          return b
        }),
      )
    }, 5000)

    return () => clearInterval(interval)
  }, [analysingCount, config.owner_id, bugs])

  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults(null)
      setSearching(false)
      return
    }
    setSearching(true)
    const timer = setTimeout(async () => {
      try {
        const { data } = await supabase.functions.invoke('search-bugs', {
          body: { query: searchQuery },
        })
        setSearchResults(data?.results ?? [])
      } catch {
        setSearchResults([])
      } finally {
        setSearching(false)
      }
    }, 380)
    return () => clearTimeout(timer)
  }, [searchQuery])

  async function fetchBugs() {
    setLoadingBugs(true)
    const { data, error } = await supabase
      .from('bugs')
      .select('*')
      .eq('owner_id', config.owner_id)
      .is('discarded_at', null)
      .order('last_seen_at', { ascending: false })
    if (error) toast.error('Failed to load bugs')
    else setBugs((data as Bug[]) ?? [])
    setLoadingBugs(false)
  }

  async function syncGitHub() {
    setSyncing(true)
    try {
      const { data, error } = await supabase.functions.invoke('sync-github', {
        body: { config_id: config.id },
      })
      if (error) throw new Error(error.message)
      toast.success(`Synced: ${data.issues_synced} issues, ${data.commits_synced} commits`)
      await fetchBugs()
    } catch (err: any) {
      toast.error('Sync failed', { description: err.message })
    } finally {
      setSyncing(false)
    }
  }

  async function handleFix(bug: Bug) {
    setBugs((prev) =>
      prev.map((b) => (b.id === bug.id ? { ...b, analysis_status: 'analysing' } : b)),
    )
    setAnalysingCount((n) => n + 1)
    try {
      const { error } = await supabase.functions.invoke('analyse-bug', {
        body: { bug_id: bug.id, triggered_by: 'manual' },
      })
      if (error) throw new Error(error.message)
      toast.success('Analysis started — results will appear shortly')
    } catch (err: any) {
      setBugs((prev) =>
        prev.map((b) => (b.id === bug.id ? { ...b, analysis_status: 'failed' } : b)),
      )
      setAnalysingCount((n) => Math.max(0, n - 1))
      toast.error('Analysis failed', { description: err.message })
    }
  }

  function handleDragStart(event: DragStartEvent) {
    const bug = event.active.data.current?.bug as Bug | undefined
    if (bug) setDraggingBug(bug)
  }

  async function handleDragEnd(event: DragEndEvent) {
    setDraggingBug(null)
    const { active, over } = event
    if (!over) return

    const bugId = active.id as string
    const newStatus = over.id as Bug['status']
    const bug = bugs.find((b) => b.id === bugId)
    if (!bug || bug.status === newStatus) return

    setBugs((prev) => prev.map((b) => (b.id === bugId ? { ...b, status: newStatus } : b)))

    const patch: Record<string, unknown> = { status: newStatus }
    if (newStatus === 'resolved') patch.resolved_at = new Date().toISOString()

    const { error } = await supabase.from('bugs').update(patch).eq('id', bugId)
    if (error) {
      toast.error('Failed to move bug')
      setBugs((prev) => prev.map((b) => (b.id === bugId ? { ...b, status: bug.status } : b)))
    }
  }

  function handleBugUpdated(patch: Partial<Bug> & { id: string }) {
    setBugs((prev) => prev.map((b) => (b.id === patch.id ? { ...b, ...patch } : b)))
    setAnalysisBug((prev) => (prev?.id === patch.id ? { ...prev, ...patch } : prev))
  }

  function handleBugCreated(bug: Bug) {
    setBugs((prev) => [bug, ...prev])
  }

  function handleResolved(id: string) {
    setBugs((prev) => prev.map((b) => (b.id === id ? { ...b, status: 'resolved' } : b)))
  }

  function handleDiscard(id: string) {
    setBugs((prev) => prev.filter((b) => b.id !== id))
  }

  const byStatus = (status: Bug['status']) => {
    const inStatus = bugs.filter((b) => b.status === status)
    if (!searchResults) return inStatus
    return searchResults
      .map((id) => inStatus.find((b) => b.id === id))
      .filter(Boolean) as Bug[]
  }

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4">
          <div>
            <h1 className="text-[20px] font-bold text-text-primary">Bug Board</h1>
            <p className="mt-0.5 font-mono text-[12px] text-text-muted">
              {config.github_owner}/{config.github_repo}
            </p>
          </div>
          {analysingCount > 0 && (
            <div className="flex items-center gap-1.5 rounded-full bg-violet-900/30 px-3 py-1 text-[11px] font-semibold text-violet-300">
              <RotateCcw className="h-3 w-3 animate-spin" />
              {analysingCount} {analysingCount === 1 ? 'analysis' : 'analyses'} running
            </div>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowRecommend(true)}
            className="flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-[12px] font-semibold text-white shadow-sm transition hover:bg-primary-hover"
          >
            <Sparkles className="h-3.5 w-3.5" />
            What to fix now?
          </button>
          <button
            onClick={() => setShowDetectionConfig(true)}
            className="flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-[12px] font-medium text-text-secondary shadow-sm transition hover:bg-white/5"
            title="Auto-detection settings"
          >
            <Settings className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={syncGitHub}
            disabled={syncing}
            className="flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-[12px] font-medium text-text-secondary shadow-sm transition hover:bg-white/5 disabled:opacity-60"
          >
            {syncing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            Sync GitHub
          </button>
          <button
            onClick={() => setShowAdd(true)}
            className="flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-[12px] font-medium text-text-secondary shadow-sm transition hover:bg-white/5"
          >
            <Plus className="h-3.5 w-3.5" />
            Add bug
          </button>
          <button
            onClick={() => setShowInstall(true)}
            className="flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-[12px] font-medium text-text-secondary shadow-sm transition hover:bg-white/5"
          >
            <Terminal className="h-3.5 w-3.5" />
            Install tracker
          </button>
        </div>
      </div>

      <div className="mb-5 relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-text-muted" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search bugs… e.g. 'auth error last week'"
          className="w-full rounded-lg border border-border bg-surface py-2 pl-9 pr-9 text-[13px] text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-1 focus:ring-primary"
        />
        {searching && (
          <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 animate-spin text-primary" />
        )}
        {!searching && searchQuery && (
          <button
            onClick={() => { setSearchQuery(''); setSearchResults(null) }}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {searchResults !== null && !searching && (
        <p className="mb-3 text-[12px] text-text-muted">
          {searchResults.length === 0
            ? 'No results for this search.'
            : `${searchResults.length} result${searchResults.length !== 1 ? 's' : ''} for "${searchQuery}"`}
        </p>
      )}

      <ErrorBudget ownerId={config.owner_id} />
      <HealthScore ownerId={config.owner_id} />

      {loadingBugs ? (
        <div className="flex h-48 items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      ) : (
        <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {COLUMNS.map(({ key, label }) => {
              const items = byStatus(key)
              return (
                <DroppableColumn key={key} id={key} label={label} count={items.length}>
                  {items.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-border py-8 text-center text-[12px] text-text-muted">
                      {searchResults !== null ? 'No results' : 'No bugs'}
                    </div>
                  ) : (
                    items.map((bug) => (
                      <BugCard
                        key={bug.id}
                        bug={bug}
                        onGenerate={setActiveBug}
                        onFix={handleFix}
                        onViewAnalysis={(b) => setAnalysisBug(b)}
                        onBugUpdated={handleBugUpdated}
                        onDiscard={handleDiscard}
                      />
                    ))
                  )}
                </DroppableColumn>
              )
            })}
          </div>

          <DragOverlay dropAnimation={null}>
            {draggingBug ? (
              <BugCard
                bug={draggingBug}
                onGenerate={() => {}}
                onFix={() => {}}
                onViewAnalysis={() => {}}
                onBugUpdated={() => {}}
                onDiscard={() => {}}
                ghost
              />
            ) : null}
          </DragOverlay>
        </DndContext>
      )}

      {activeBug && (
        <PromptModal bug={activeBug} onClose={() => setActiveBug(null)} onResolved={handleResolved} />
      )}
      {analysisBug && (
        <AnalysisModal bug={analysisBug} onClose={() => setAnalysisBug(null)} onResolved={handleResolved} />
      )}
      {showDetectionConfig && (
        <DetectionConfig onClose={() => setShowDetectionConfig(false)} />
      )}
      {showRecommend && (
        <RecommendModal
          onClose={() => setShowRecommend(false)}
          onViewAnalysis={(bug) => { setShowRecommend(false); setAnalysisBug(bug) }}
          onFix={(bug) => { setShowRecommend(false); handleFix(bug) }}
        />
      )}
      {showAdd && (
        <AddBugPanel onClose={() => setShowAdd(false)} onCreated={handleBugCreated} />
      )}
      {showInstall && (
        <InstallPanel config={config} onClose={() => setShowInstall(false)} />
      )}
    </>
  )
}
