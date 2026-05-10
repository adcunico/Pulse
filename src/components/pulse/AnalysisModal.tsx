import { useState } from 'react'
import { supabase } from '@/lib/supabase'
import { toast } from 'sonner'
import { X, Check, Copy, ExternalLink, Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Bug } from '@/types/pulse'

interface Props {
  bug: Bug
  onClose: () => void
  onResolved: (id: string) => void
}

type DiffLineType = 'removed' | 'added' | 'context' | 'header'

function parseDiff(raw: string): { type: DiffLineType; text: string }[] {
  if (!raw) return []
  return raw.split('\n').map((line) => {
    if (line.startsWith('---') || line.startsWith('+++') || line.startsWith('@@')) {
      return { type: 'header' as DiffLineType, text: line }
    }
    if (line.startsWith('-')) return { type: 'removed' as DiffLineType, text: line }
    if (line.startsWith('+')) return { type: 'added' as DiffLineType, text: line }
    return { type: 'context' as DiffLineType, text: line }
  })
}

const CONFIDENCE_CONFIG = {
  high: { dot: 'bg-confidence-high', label: 'High confidence', hint: 'apply with confidence' },
  medium: { dot: 'bg-confidence-medium', label: 'Medium confidence', hint: 'review before applying' },
  low: { dot: 'bg-confidence-low', label: 'Low confidence', hint: 'use as a starting point only' },
}

function timeAgo(iso: string | null) {
  if (!iso) return ''
  const diff = Date.now() - new Date(iso).getTime()
  const m = Math.floor(diff / 60000)
  if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60)
  return `${h}h ago`
}

export function AnalysisModal({ bug, onClose, onResolved }: Props) {
  const [copied, setCopied] = useState(false)
  const [resolving, setResolving] = useState(false)

  const conf = bug.analysis_confidence
    ? CONFIDENCE_CONFIG[bug.analysis_confidence]
    : CONFIDENCE_CONFIG.low

  const diffLines = parseDiff(bug.analysis_diff ?? '')

  const claudePrompt = `I need you to apply this fix to the codebase.

Bug: ${bug.title}
Root cause: ${bug.analysis_root_cause}

Proposed fix (apply exactly as shown):
${bug.analysis_diff ?? 'No diff available — use root cause to infer the fix'}

After applying:
1. Verify the fix makes sense in context
2. Check for any related code that might need the same fix
3. Confirm no other errors are introduced`

  async function copy() {
    await navigator.clipboard.writeText(claudePrompt)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  async function resolve() {
    setResolving(true)
    const { error } = await supabase
      .from('bugs')
      .update({ status: 'resolved', resolved_at: new Date().toISOString() })
      .eq('id', bug.id)
    if (error) toast.error('Failed to mark as resolved')
    else { onResolved(bug.id); onClose() }
    setResolving(false)
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(0,0,0,.7)' }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div
        className="flex w-full max-w-[700px] flex-col rounded-xl bg-surface border border-border shadow-2xl"
        style={{ maxHeight: '85vh' }}
      >
        <div className="flex items-start justify-between border-b border-border px-6 py-4">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
              Proposed Fix
              {bug.analysis_triggered_by && bug.analysis_triggered_by !== 'manual' && (
                <span className="ml-2 rounded bg-violet-900/40 px-1.5 py-0.5 text-violet-300">
                  auto-detected
                </span>
              )}
            </p>
            <p className="mt-0.5 truncate text-[14px] font-semibold text-text-primary">{bug.title}</p>
            {bug.analysed_at && (
              <p className="mt-0.5 text-[11px] text-text-muted">{timeAgo(bug.analysed_at)}</p>
            )}
          </div>
          <button onClick={onClose} className="ml-4 flex-shrink-0 text-text-muted hover:text-text-primary">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto">
          <div className="border-b border-border px-6 py-3">
            <div className="flex items-center gap-2">
              <span className={cn('h-2 w-2 rounded-full', conf.dot)} />
              <span className="text-[12px] font-semibold text-text-primary">{conf.label}</span>
              <span className="text-[12px] text-text-muted">— {conf.hint}</span>
            </div>
          </div>

          <div className="space-y-4 px-6 py-4">
            <div>
              <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-text-muted">
                Root cause
              </p>
              <p className="text-[13px] text-text-primary leading-relaxed">
                {bug.analysis_root_cause}
              </p>
            </div>

            {bug.analysis_commit_sha && (
              <div>
                <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-text-muted">
                  Likely commit
                </p>
                <div className="flex items-center gap-2 rounded-lg bg-white/5 px-3 py-2">
                  <span className="font-mono text-[12px] text-text-secondary">
                    {bug.analysis_commit_sha.slice(0, 7)}
                  </span>
                  <span className="text-[12px] text-text-primary truncate">
                    {bug.analysis_commit_message}
                  </span>
                  <a
                    href={`https://github.com/search?q=${bug.analysis_commit_sha}`}
                    target="_blank"
                    rel="noreferrer"
                    className="ml-auto flex-shrink-0 text-primary hover:text-primary-hover"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            )}

            {diffLines.length > 0 && (
              <div>
                <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-text-muted">
                  Proposed changes
                </p>
                <div className="overflow-hidden rounded-lg border border-border">
                  <div className="overflow-x-auto overflow-y-auto" style={{ maxHeight: '320px', background: '#0D1117' }}>
                    <table className="w-full border-collapse text-[11px] font-mono">
                      <tbody>
                        {diffLines.map((line, i) => (
                          <tr
                            key={i}
                            style={{
                              background:
                                line.type === 'removed' ? '#3d1f1f' :
                                line.type === 'added' ? '#1f3d1f' :
                                line.type === 'header' ? '#1c2128' :
                                '#0D1117',
                            }}
                          >
                            <td
                              className="w-5 select-none px-2 text-center text-[10px]"
                              style={{
                                color:
                                  line.type === 'removed' ? '#ff8080' :
                                  line.type === 'added' ? '#80ff80' :
                                  '#8b949e',
                              }}
                            >
                              {line.type === 'removed' ? '−' :
                               line.type === 'added' ? '+' :
                               line.type === 'header' ? '' : ' '}
                            </td>
                            <td
                              className="whitespace-pre px-2 py-[1px]"
                              style={{
                                color:
                                  line.type === 'removed' ? '#ff8080' :
                                  line.type === 'added' ? '#80ff80' :
                                  line.type === 'header' ? '#79c0ff' :
                                  '#8b949e',
                              }}
                            >
                              {line.text}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-border px-6 py-4">
          <button
            onClick={copy}
            className={cn(
              'flex items-center gap-2 rounded-lg px-4 py-2 text-[13px] font-semibold transition',
              copied ? 'bg-green-900/30 text-green-400' : 'bg-primary text-white hover:bg-primary-hover',
            )}
          >
            {copied ? <><Check className="h-4 w-4" />Copied ✓</> : <><Copy className="h-4 w-4" />Copy prompt for Claude Code</>}
          </button>
          <button
            onClick={resolve}
            disabled={resolving}
            className="rounded-lg border border-border px-4 py-2 text-[13px] font-semibold text-text-secondary transition hover:bg-white/5 disabled:opacity-60"
          >
            {resolving && <Loader2 className="mr-2 h-4 w-4 animate-spin inline" />}
            Mark resolved
          </button>
        </div>
      </div>
    </div>
  )
}
