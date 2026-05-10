import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { toast } from 'sonner'
import { Loader2, RefreshCw, X, GripVertical } from 'lucide-react'
import { useDraggable } from '@dnd-kit/core'
import { cn } from '@/lib/utils'
import type { Bug } from '@/types/pulse'

const SEVERITY_BORDER: Record<string, string> = {
  critical: 'border-l-severity-critical',
  high: 'border-l-severity-high',
  medium: 'border-l-severity-medium',
  low: 'border-l-severity-low',
}
const SEVERITY_DOT: Record<string, string> = {
  critical: 'bg-severity-critical',
  high: 'bg-severity-high',
  medium: 'bg-severity-medium',
  low: 'bg-severity-low',
}
const SEVERITY_LABEL: Record<string, string> = {
  critical: 'CRITICAL', high: 'HIGH', medium: 'MEDIUM', low: 'LOW',
}
const SOURCE_STYLE: Record<string, string> = {
  error_tracker: 'bg-blue-900/40 text-blue-300',
  github_issue: 'bg-purple-900/40 text-purple-300',
  manual: 'bg-white/10 text-text-secondary',
}
const SOURCE_LABEL: Record<string, string> = {
  error_tracker: 'tracker', github_issue: 'github issue', manual: 'manual',
}

function timeAgo(iso: string) {
  const diff = Date.now() - new Date(iso).getTime()
  const m = Math.floor(diff / 60000)
  if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h ago`
  const d = Math.floor(h / 24)
  return `${d}d ago`
}

interface Props {
  bug: Bug
  onGenerate: (bug: Bug) => void
  onFix: (bug: Bug) => void
  onViewAnalysis: (bug: Bug) => void
  onBugUpdated: (bug: Partial<Bug> & { id: string }) => void
  onDiscard: (id: string) => void
  ghost?: boolean
}

export function BugCard({ bug, onGenerate, onFix, onViewAnalysis, onBugUpdated, onDiscard, ghost }: Props) {
  const [generating, setGenerating] = useState(false)
  const [discarding, setDiscarding] = useState(false)

  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: bug.id,
    data: { bug },
    disabled: !!ghost,
  })

  const style = transform
    ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` }
    : undefined

  useEffect(() => {
    if (bug.analysis_status !== 'analysing') return
    const interval = setInterval(async () => {
      const { data } = await supabase
        .from('bugs')
        .select('analysis_status, analysis_confidence, analysis_root_cause, analysis_commit_sha, analysis_commit_message, analysis_diff, analysed_at, analysis_triggered_by')
        .eq('id', bug.id)
        .single()
      if (data && data.analysis_status !== 'analysing') {
        onBugUpdated({ id: bug.id, ...data })
        clearInterval(interval)
      }
    }, 3000)
    return () => clearInterval(interval)
  }, [bug.analysis_status, bug.id])

  async function handleDiscard(e: React.MouseEvent) {
    e.stopPropagation()
    setDiscarding(true)
    const { error } = await supabase
      .from('bugs')
      .update({ discarded_at: new Date().toISOString() })
      .eq('id', bug.id)
    if (error) {
      toast.error('Failed to discard bug')
      setDiscarding(false)
    } else {
      onDiscard(bug.id)
      toast.success('Bug discarded')
    }
  }

  function handleGenerate(e: React.MouseEvent) {
    e.stopPropagation()
    setGenerating(true)
    onGenerate(bug)
    setTimeout(() => setGenerating(false), 2000)
  }

  const isAnalysing = bug.analysis_status === 'analysing'
  const isComplete = bug.analysis_status === 'complete'
  const isFailed = bug.analysis_status === 'failed'
  const isAuto = bug.analysis_triggered_by && bug.analysis_triggered_by !== 'manual'

  return (
    <div
      ref={ghost ? undefined : setNodeRef}
      style={style}
      {...(ghost ? {} : listeners)}
      {...(ghost ? {} : attributes)}
      className={cn(
        'group relative rounded-lg border border-border bg-surface shadow-sm border-l-[3px] transition hover:border-white/20 select-none cursor-grab active:cursor-grabbing',
        SEVERITY_BORDER[bug.severity],
        isDragging && 'opacity-40',
        ghost && 'rotate-1 shadow-xl opacity-95',
      )}
    >
      <div className="flex items-center justify-between px-3 pt-2.5">
        <div className="touch-none text-text-muted">
          <GripVertical className="h-3.5 w-3.5" />
        </div>
        <button
          onClick={handleDiscard}
          disabled={discarding}
          className="rounded p-0.5 text-text-muted opacity-40 transition hover:opacity-100 hover:bg-red-900/30 hover:text-severity-critical disabled:opacity-20"
          title="Discard bug"
        >
          {discarding ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <X className="h-3.5 w-3.5" />}
        </button>
      </div>

      <div className="px-4 pb-4 pt-1.5">
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          <span className="flex items-center gap-1 text-[10px] font-bold tracking-wider text-text-secondary">
            <span className={cn('h-1.5 w-1.5 rounded-full', SEVERITY_DOT[bug.severity])} />
            {SEVERITY_LABEL[bug.severity]}
          </span>
          <span className={cn('rounded px-1.5 py-0.5 text-[10px] font-medium', SOURCE_STYLE[bug.source])}>
            {SOURCE_LABEL[bug.source]}
          </span>
          {bug.module && (
            <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-text-secondary">
              {bug.module}
            </span>
          )}
          {isAnalysing && (
            <span className="flex items-center gap-1 rounded bg-violet-900/40 px-1.5 py-0.5 text-[10px] font-semibold text-violet-300 animate-pulse">
              <Loader2 className="h-2.5 w-2.5 animate-spin" /> Analysing
            </span>
          )}
          {isComplete && (
            <span className={cn(
              'rounded px-1.5 py-0.5 text-[10px] font-bold',
              isAuto ? 'bg-violet-900/40 text-violet-300' : 'bg-blue-900/40 text-blue-300',
            )}>
              ✦ {isAuto ? 'AUTO' : 'MANUAL'}
            </span>
          )}
          {bug.is_regression && (
            <span className="rounded bg-amber-900/30 px-1.5 py-0.5 text-[10px] font-bold text-amber-400 border border-amber-700/40">
              ⚠ REGRESSION
            </span>
          )}
        </div>

        <p className="text-[13px] font-semibold leading-snug text-text-primary">{bug.title}</p>

        {bug.is_regression && !isComplete && !isAnalysing && (
          <p className="mt-1.5 text-[11px] text-amber-400">
            Reappeared after being resolved
            {bug.regressed_from_resolved_at
              ? ` on ${new Date(bug.regressed_from_resolved_at).toLocaleDateString()}`
              : ''}
          </p>
        )}
        {isComplete && bug.analysis_root_cause ? (
          <div className="mt-1.5 space-y-1">
            <p className="text-[11px] font-medium text-confidence-high">
              ✓ Cause identified ·{' '}
              {bug.analysis_confidence === 'high' ? 'High confidence' :
               bug.analysis_confidence === 'medium' ? 'Medium confidence' : 'Low confidence'}
            </p>
            {bug.analysis_commit_sha && (
              <p className="font-mono text-[10px] text-text-muted truncate">
                {bug.analysis_commit_sha.slice(0, 7)} · {bug.analysis_commit_message?.slice(0, 50)}
              </p>
            )}
          </div>
        ) : isFailed ? (
          <p className="mt-1 text-[11px] text-severity-medium">⚠ Analysis failed</p>
        ) : !isAnalysing && !bug.is_regression && bug.description ? (
          <p className="mt-1 line-clamp-2 text-[12px] leading-relaxed text-text-muted">
            {bug.description}
          </p>
        ) : null}

        <div className="mt-3 flex items-center justify-between border-t border-border pt-2.5">
          <span className="text-[11px] text-text-muted">
            {bug.error_count > 1 ? `${bug.error_count} occurrences · ` : ''}
            {timeAgo(bug.last_seen_at)}
          </span>

          {isAnalysing ? (
            <span className="text-[11px] text-violet-400">analysing...</span>
          ) : isComplete ? (
            <button
              onClick={(e) => { e.stopPropagation(); onViewAnalysis(bug) }}
              className="rounded-md bg-primary px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-primary-hover"
            >
              View fix →
            </button>
          ) : (
            <div className="flex items-center gap-1.5">
              <button
                onClick={handleGenerate}
                disabled={generating}
                className="flex items-center gap-1 rounded-md border border-border bg-white/5 px-2 py-1 text-[11px] font-semibold text-text-secondary transition hover:bg-white/10 disabled:opacity-60"
              >
                {generating ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
                Prompt
              </button>
              <button
                onClick={(e) => { e.stopPropagation(); onFix(bug) }}
                className="flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-primary-hover"
              >
                {isFailed ? <RefreshCw className="h-3 w-3" /> : null}
                {isFailed ? 'Retry' : 'Fix it →'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
