import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { X, Loader2, Sparkles, Clock, Zap, AlertTriangle } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Bug } from '@/types/pulse'

type Recommendation = {
  bug_id: string
  priority: number
  reasoning: string
  estimated_complexity: 'low' | 'medium' | 'high'
  estimated_time: string
  impact: string
  bug: Bug | null
}

type Result = {
  recommendations: Recommendation[]
  summary: string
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

const COMPLEXITY_CONFIG = {
  low: { label: 'Simple', color: 'text-confidence-high bg-green-900/20' },
  medium: { label: 'Medium', color: 'text-confidence-medium bg-amber-900/20' },
  high: { label: 'Complex', color: 'text-confidence-low bg-red-900/20' },
}

interface Props {
  onClose: () => void
  onViewAnalysis: (bug: Bug) => void
  onFix: (bug: Bug) => void
}

export function RecommendModal({ onClose, onViewAnalysis, onFix }: Props) {
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<Result | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function fetchRecommendations() {
    setLoading(true)
    setError(null)
    try {
      const { data, error: fnError } = await supabase.functions.invoke('recommend-fixes', { body: {} })
      if (fnError) throw new Error(fnError.message)
      if (data.error) throw new Error(data.error)
      setResult(data as Result)
    } catch (err: any) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { fetchRecommendations() }, [])

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(0,0,0,.7)' }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="flex w-full max-w-[620px] flex-col rounded-xl bg-surface border border-border shadow-2xl" style={{ maxHeight: '85vh' }}>
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Sparkles className="h-4 w-4 text-primary" />
            <h2 className="text-[15px] font-semibold text-text-primary">What to fix now?</h2>
          </div>
          <button onClick={onClose} className="text-text-muted hover:text-text-primary">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto">
          {loading && (
            <div className="flex flex-col items-center justify-center gap-3 py-16">
              <Loader2 className="h-7 w-7 animate-spin text-primary" />
              <p className="text-[13px] text-text-muted">Analysing your backlog with Claude…</p>
            </div>
          )}

          {error && !loading && (
            <div className="flex flex-col items-center gap-3 px-6 py-12">
              <AlertTriangle className="h-6 w-6 text-severity-medium" />
              <p className="text-center text-[13px] text-text-secondary">{error}</p>
              <button
                onClick={fetchRecommendations}
                className="rounded-lg bg-primary px-4 py-2 text-[13px] font-semibold text-white hover:bg-primary-hover"
              >
                Try again
              </button>
            </div>
          )}

          {result && !loading && (
            <div className="space-y-0">
              <div className="border-b border-border bg-white/5 px-6 py-3">
                <p className="text-[12px] leading-relaxed text-text-secondary">{result.summary}</p>
              </div>

              {result.recommendations.length === 0 ? (
                <div className="px-6 py-12 text-center text-[13px] text-text-muted">
                  No open bugs. Great work!
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {result.recommendations.map((rec, idx) => {
                    const bug = rec.bug
                    const complexity = COMPLEXITY_CONFIG[rec.estimated_complexity] ?? COMPLEXITY_CONFIG.medium
                    const hasAnalysis = bug?.analysis_status === 'complete'

                    return (
                      <div key={rec.bug_id} className={cn('px-6 py-5', idx === 0 && 'bg-white/[0.02]')}>
                        <div className="flex items-start gap-3">
                          <div className={cn(
                            'flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full text-[12px] font-bold',
                            idx === 0 ? 'bg-primary text-white' : 'bg-white/10 text-text-secondary',
                          )}>
                            {rec.priority}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              {bug && (
                                <span className="flex items-center gap-1 text-[10px] font-bold tracking-wider text-text-secondary">
                                  <span className={cn('h-1.5 w-1.5 rounded-full', SEVERITY_DOT[bug.severity])} />
                                  {SEVERITY_LABEL[bug.severity]}
                                </span>
                              )}
                              <span className={cn('rounded px-1.5 py-0.5 text-[10px] font-semibold', complexity.color)}>
                                {complexity.label}
                              </span>
                              <span className="flex items-center gap-1 text-[10px] text-text-muted">
                                <Clock className="h-3 w-3" />
                                {rec.estimated_time}
                              </span>
                            </div>
                            <p className="mt-1 text-[13px] font-semibold text-text-primary">
                              {bug?.title ?? rec.bug_id}
                            </p>
                          </div>
                        </div>

                        <div className="ml-10 mt-2 space-y-1.5">
                          <p className="text-[12px] font-medium text-text-secondary">{rec.impact}</p>
                          <p className="text-[11px] leading-relaxed text-text-muted">{rec.reasoning}</p>
                        </div>

                        {bug && (
                          <div className="ml-10 mt-3 flex items-center gap-2">
                            {hasAnalysis ? (
                              <button
                                onClick={() => { onViewAnalysis(bug); onClose() }}
                                className="rounded-md bg-primary px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-primary-hover"
                              >
                                View fix →
                              </button>
                            ) : (
                              <button
                                onClick={() => { onFix(bug); onClose() }}
                                className="flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-primary-hover"
                              >
                                <Zap className="h-3 w-3" />
                                Analyse now
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {result && !loading && (
          <div className="border-t border-border px-6 py-3">
            <button
              onClick={fetchRecommendations}
              className="flex items-center gap-1.5 text-[11px] text-text-muted hover:text-text-primary"
            >
              <Sparkles className="h-3 w-3" />
              Regenerate recommendation
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
