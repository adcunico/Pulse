import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { toast } from 'sonner'
import { Loader2, RefreshCw, TrendingUp, TrendingDown, Minus, Sparkles, Plus } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useAuth } from '@/contexts/AuthContext'

type HealthScoreRow = {
  id: string
  score: number
  error_rate_score: number
  resolution_score: number
  recurring_score: number
  commit_quality_score: number
  error_count_7d: number
  error_count_prev_7d: number
  bugs_resolved_7d: number
  avg_resolution_hours: number
  recurring_count: number
  calculated_at: string
}

type Suggestion = {
  title: string
  description: string
  severity: 'high' | 'medium' | 'low'
  metric: 'error_rate' | 'resolution_speed' | 'recurring_bugs' | 'commit_quality'
}

const METRIC_LABEL: Record<Suggestion['metric'], string> = {
  error_rate: 'Error rate',
  resolution_speed: 'Resolution speed',
  recurring_bugs: 'Recurring bugs',
  commit_quality: 'Commit quality',
}

const SEVERITY_STYLE: Record<Suggestion['severity'], string> = {
  high: 'bg-red-900/20 text-red-300 border-red-700/40',
  medium: 'bg-amber-900/20 text-amber-300 border-amber-700/40',
  low: 'bg-blue-900/20 text-blue-300 border-blue-700/40',
}

function scoreColor(score: number) {
  if (score >= 80) return { text: 'text-confidence-high', ring: 'ring-confidence-high', fill: '#22c55e', bg: 'bg-green-900/20' }
  if (score >= 50) return { text: 'text-confidence-medium', ring: 'ring-confidence-medium', fill: '#f59e0b', bg: 'bg-amber-900/20' }
  return { text: 'text-confidence-low', ring: 'ring-confidence-low', fill: '#ef4444', bg: 'bg-red-900/20' }
}

function scoreLabel(score: number) {
  if (score >= 85) return 'Excellent'
  if (score >= 70) return 'Good'
  if (score >= 50) return 'Fair'
  if (score >= 30) return 'Needs attention'
  return 'Critical'
}

function timeAgo(iso: string) {
  const diff = Date.now() - new Date(iso).getTime()
  const m = Math.floor(diff / 60000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h ago`
  return `${Math.floor(h / 24)}d ago`
}

function Sparkline({ scores }: { scores: number[] }) {
  if (scores.length < 2) return null
  const W = 160, H = 36, pad = 2
  const pts = scores.slice(-10)
  const xStep = (W - pad * 2) / Math.max(pts.length - 1, 1)
  const points = pts.map((s, i) => ({ x: pad + i * xStep, y: pad + (H - pad * 2) * (1 - s / 100) }))
  const polyline = points.map((p) => `${p.x},${p.y}`).join(' ')
  const area = `M${points[0].x},${H} ` + points.map((p) => `L${p.x},${p.y}`).join(' ') + ` L${points[points.length - 1].x},${H} Z`
  const lastScore = pts[pts.length - 1]
  const color = scoreColor(lastScore)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-9 w-40" preserveAspectRatio="none">
      <path d={area} fill={color.fill} fillOpacity="0.12" />
      <polyline points={polyline} fill="none" stroke={color.fill} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={points[points.length - 1].x} cy={points[points.length - 1].y} r="2.5" fill={color.fill} />
    </svg>
  )
}

function SubScore({ label, value, max = 25 }: { label: string; value: number; max?: number }) {
  const pct = (value / max) * 100
  const barColor = pct >= 80 ? 'bg-confidence-high' : pct >= 50 ? 'bg-confidence-medium' : 'bg-confidence-low'
  return (
    <div className="min-w-0">
      <div className="mb-0.5 flex items-center justify-between gap-1">
        <span className="truncate text-[10px] text-text-muted">{label}</span>
        <span className="text-[10px] font-bold text-text-secondary">{value}/{max}</span>
      </div>
      <div className="h-1 overflow-hidden rounded-full bg-white/10">
        <div className={cn('h-full rounded-full transition-all', barColor)} style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

interface Props {
  ownerId: string
}

export function HealthScore({ ownerId }: Props) {
  const { user } = useAuth()
  const [scores, setScores] = useState<HealthScoreRow[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [suggestions, setSuggestions] = useState<Suggestion[] | null>(null)
  const [loadingSuggestions, setLoadingSuggestions] = useState(false)
  const [addingIndex, setAddingIndex] = useState<number | null>(null)

  useEffect(() => { loadScores() }, [ownerId])

  async function loadScores() {
    const { data } = await supabase
      .from('health_scores')
      .select('*')
      .eq('owner_id', ownerId)
      .order('calculated_at', { ascending: false })
      .limit(20)
    setScores((data as HealthScoreRow[]) ?? [])
    setLoading(false)
  }

  async function refresh() {
    setRefreshing(true)
    try {
      await supabase.functions.invoke('calculate-health', { body: {} })
      await loadScores()
    } catch {
      // score will appear on next load
    } finally {
      setRefreshing(false)
    }
  }

  async function loadSuggestions() {
    setLoadingSuggestions(true)
    setSuggestions(null)
    try {
      const { data, error } = await supabase.functions.invoke('health-suggestions', { body: {} })
      if (error) throw new Error(error.message)
      if (data.error) throw new Error(data.error)
      setSuggestions(data.suggestions ?? [])
    } catch (err: any) {
      toast.error('Failed to generate suggestions', { description: err.message })
      setSuggestions([])
    } finally {
      setLoadingSuggestions(false)
    }
  }

  async function addToBoard(suggestion: Suggestion, index: number) {
    if (!user) return
    setAddingIndex(index)
    const { error } = await supabase.from('bugs').insert({
      owner_id: user.id,
      title: suggestion.title,
      description: suggestion.description,
      source: 'manual',
      severity: suggestion.severity,
      status: 'open',
      module: METRIC_LABEL[suggestion.metric],
    })
    if (error) {
      toast.error('Failed to add to board')
    } else {
      toast.success('Added to board')
      setSuggestions((prev) => prev ? prev.filter((_, i) => i !== index) : prev)
    }
    setAddingIndex(null)
  }

  if (loading) {
    return (
      <div className="mb-6 flex h-[68px] items-center justify-center rounded-xl border border-border bg-surface shadow-sm">
        <Loader2 className="h-4 w-4 animate-spin text-primary" />
      </div>
    )
  }

  if (scores.length === 0) {
    return (
      <div className="mb-6 flex items-center justify-between rounded-xl border border-border bg-surface px-5 py-4 shadow-sm">
        <div>
          <p className="text-[13px] font-semibold text-text-primary">Codebase Health Score</p>
          <p className="mt-0.5 text-[11px] text-text-muted">No score yet. Click calculate to generate the first one.</p>
        </div>
        <button
          onClick={refresh}
          disabled={refreshing}
          className="flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-[12px] font-semibold text-white transition hover:bg-primary-hover disabled:opacity-60"
        >
          {refreshing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
          Calculate
        </button>
      </div>
    )
  }

  const latest = scores[0]
  const previous = scores[1]
  const trend = previous ? latest.score - previous.score : 0
  const color = scoreColor(latest.score)
  const sparklineData = [...scores].reverse().map((s) => s.score)

  return (
    <div className="mb-6 rounded-xl border border-border bg-surface shadow-sm overflow-hidden">
      <button className="w-full text-left" onClick={() => setExpanded((e) => !e)}>
        <div className="flex items-center gap-5 px-5 py-4">
          <div className={cn('flex h-14 w-14 flex-shrink-0 items-center justify-center rounded-full ring-2', color.ring, color.bg)}>
            <span className={cn('text-[22px] font-bold tabular-nums leading-none', color.text)}>
              {latest.score}
            </span>
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className={cn('text-[15px] font-bold', color.text)}>{scoreLabel(latest.score)}</span>
              {trend !== 0 && (
                <span className={cn('flex items-center gap-0.5 text-[11px] font-semibold', trend > 0 ? 'text-confidence-high' : 'text-confidence-low')}>
                  {trend > 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                  {trend > 0 ? '+' : ''}{trend} pts
                </span>
              )}
              {trend === 0 && previous && (
                <span className="flex items-center gap-0.5 text-[11px] text-text-muted">
                  <Minus className="h-3 w-3" /> stable
                </span>
              )}
            </div>
            <p className="mt-0.5 text-[11px] text-text-muted">
              Codebase Health · {timeAgo(latest.calculated_at)}
            </p>
          </div>

          <div className="flex-shrink-0"><Sparkline scores={sparklineData} /></div>

          <button
            onClick={(e) => { e.stopPropagation(); refresh() }}
            disabled={refreshing}
            className="flex-shrink-0 rounded-md p-1.5 text-text-muted transition hover:bg-white/5 hover:text-text-primary disabled:opacity-40"
            title="Recalculate"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')} />
          </button>
        </div>
      </button>

      {expanded && (
        <div className="border-t border-border px-5 py-4">
          <div className="grid grid-cols-2 gap-x-8 gap-y-3 sm:grid-cols-4">
            <SubScore label="Error rate" value={latest.error_rate_score} />
            <SubScore label="Resolution speed" value={latest.resolution_score} />
            <SubScore label="Recurring bugs" value={latest.recurring_score} />
            <SubScore label="Commit quality" value={latest.commit_quality_score} />
          </div>
          <div className="mt-3 flex flex-wrap gap-4 text-[11px] text-text-muted">
            <span>Errors (7d): <strong className="text-text-primary">{latest.error_count_7d}</strong></span>
            <span>Errors (prev 7d): <strong className="text-text-primary">{latest.error_count_prev_7d}</strong></span>
            <span>Resolved (30d): <strong className="text-text-primary">{latest.bugs_resolved_7d}</strong></span>
            {latest.avg_resolution_hours > 0 && (
              <span>Avg resolution: <strong className="text-text-primary">{latest.avg_resolution_hours}h</strong></span>
            )}
            {latest.recurring_count > 0 && (
              <span>Regressions: <strong className="text-confidence-low">{latest.recurring_count}</strong></span>
            )}
          </div>

          <div className="mt-4 border-t border-border pt-4">
            {suggestions === null && !loadingSuggestions && (
              <button
                onClick={(e) => { e.stopPropagation(); loadSuggestions() }}
                className="flex items-center gap-1.5 text-[12px] font-semibold text-primary hover:text-primary-hover transition"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Generate improvement suggestions
              </button>
            )}

            {loadingSuggestions && (
              <div className="flex items-center gap-2 text-[12px] text-text-muted">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Analysing metrics…
              </div>
            )}

            {suggestions !== null && !loadingSuggestions && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-text-secondary">Improvement suggestions</span>
                  <button
                    onClick={(e) => { e.stopPropagation(); loadSuggestions() }}
                    className="flex items-center gap-1 text-[10px] text-text-muted hover:text-text-primary transition"
                  >
                    <RefreshCw className="h-3 w-3" /> Regenerate
                  </button>
                </div>

                {suggestions.length === 0 ? (
                  <p className="text-[12px] text-text-muted">No suggestions — health is good!</p>
                ) : (
                  suggestions.map((s, i) => (
                    <div
                      key={i}
                      className={cn('flex items-start justify-between gap-3 rounded-lg border px-3 py-2.5', SEVERITY_STYLE[s.severity])}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
                          <span className="text-[10px] font-bold uppercase tracking-wide opacity-70">
                            {METRIC_LABEL[s.metric]}
                          </span>
                          <span className="text-[10px] font-semibold opacity-70">· {s.severity} priority</span>
                        </div>
                        <p className="text-[12px] font-semibold leading-snug">{s.title}</p>
                        <p className="mt-0.5 text-[11px] leading-relaxed opacity-80">{s.description}</p>
                      </div>
                      <button
                        onClick={(e) => { e.stopPropagation(); addToBoard(s, i) }}
                        disabled={addingIndex === i}
                        className="flex-shrink-0 flex items-center gap-1 rounded-md bg-white/10 px-2 py-1 text-[11px] font-semibold transition hover:bg-white/20 disabled:opacity-50"
                      >
                        {addingIndex === i ? <Loader2 className="h-3 w-3 animate-spin" /> : <Plus className="h-3 w-3" />}
                        Board
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
