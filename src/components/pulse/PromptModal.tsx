import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { toast } from 'sonner'
import { X, Check, Copy, Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Bug } from '@/types/pulse'

interface Props {
  bug: Bug
  onClose: () => void
  onResolved: (id: string) => void
}

type ContextMeta = {
  has_stack: boolean
  commits_found: number
}

export function PromptModal({ bug, onClose, onResolved }: Props) {
  const [prompt, setPrompt] = useState<string | null>(null)
  const [meta, setMeta] = useState<ContextMeta | null>(null)
  const [loading, setLoading] = useState(true)
  const [copied, setCopied] = useState(false)
  const [resolving, setResolving] = useState(false)

  useEffect(() => {
    supabase.functions
      .invoke('generate-prompt', { body: { bug_id: bug.id } })
      .then(({ data, error }) => {
        if (error || !data?.prompt) {
          toast.error('Failed to generate prompt')
          onClose()
          return
        }
        setPrompt(data.prompt as string)
        setMeta(data.context_used as ContextMeta)
      })
      .finally(() => setLoading(false))
  }, [bug.id])

  async function copy() {
    if (!prompt) return
    await navigator.clipboard.writeText(prompt)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  async function resolve() {
    setResolving(true)
    const { error } = await supabase
      .from('bugs')
      .update({ status: 'resolved', resolved_at: new Date().toISOString() })
      .eq('id', bug.id)
    if (error) {
      toast.error('Failed to mark as resolved')
    } else {
      onResolved(bug.id)
      onClose()
    }
    setResolving(false)
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(0,0,0,.7)' }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="flex w-full max-w-[680px] flex-col rounded-xl bg-surface border border-border shadow-2xl" style={{ maxHeight: '80vh' }}>
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
              Prompt for Claude Code
            </p>
            <p className="mt-0.5 truncate text-[14px] font-semibold text-text-primary">{bug.title}</p>
          </div>
          <button onClick={onClose} className="ml-4 flex-shrink-0 text-text-muted hover:text-text-primary">
            <X className="h-4 w-4" />
          </button>
        </div>

        {loading ? (
          <div className="flex flex-1 items-center justify-center py-16">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
          </div>
        ) : (
          <>
            {meta && (
              <div className="flex items-center gap-3 border-b border-border px-6 py-3">
                <span className="text-[11px] font-medium text-text-muted">Context included:</span>
                <ContextBadge active={meta.has_stack} label="Stack trace" />
                <ContextBadge active={meta.commits_found > 0} label={`${meta.commits_found} commits`} />
                <ContextBadge active={!!bug.module} label="Module" />
              </div>
            )}

            <div className="flex-1 overflow-y-auto">
              <pre
                className="min-h-0 p-6 text-[12px] font-mono leading-relaxed text-[#C9D1D9] whitespace-pre-wrap"
                style={{ background: '#0D1117' }}
              >
                {prompt}
              </pre>
            </div>

            <div className="flex items-center justify-between border-t border-border px-6 py-4">
              <button
                onClick={copy}
                className={cn(
                  'flex items-center gap-2 rounded-lg px-4 py-2 text-[13px] font-semibold transition',
                  copied ? 'bg-green-900/30 text-green-400' : 'bg-primary text-white hover:bg-primary-hover',
                )}
              >
                {copied ? <><Check className="h-4 w-4" />Copied ✓</> : <><Copy className="h-4 w-4" />Copy to clipboard</>}
              </button>
              <button
                onClick={resolve}
                disabled={resolving}
                className="flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-[13px] font-semibold text-text-secondary transition hover:bg-white/5 disabled:opacity-60"
              >
                {resolving && <Loader2 className="h-4 w-4 animate-spin" />}
                Mark resolved
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

function ContextBadge({ active, label }: { active: boolean; label: string }) {
  return (
    <span className={cn(
      'flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium',
      active ? 'bg-green-900/30 text-green-400' : 'bg-white/10 text-text-muted line-through',
    )}>
      {active && <Check className="h-3 w-3" />}
      {label}
    </span>
  )
}
