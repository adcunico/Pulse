import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { toast } from 'sonner'
import {
  Loader2, Sparkles, Bug, Zap, Clock, Code2, Check, RefreshCw, ChevronDown, ChevronUp, Trophy,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import type { PulseConfig } from '@/types/pulse'

type ItemType = 'bug_fix' | 'feature' | 'buffer' | 'debt'

type ProposalItem = {
  type: ItemType
  title: string
  description: string
  estimated_hours: number
  priority: number
  bug_id: string | null
  rationale: string
}

type Proposal = {
  sprint_name: string
  summary: string
  velocity_assessment: string
  total_estimated_hours: number
  buffer_hours: number
  items: ProposalItem[]
}

type SprintItem = {
  id: string
  type: ItemType
  title: string
  description: string | null
  estimated_hours: number
  priority: number
  bug_id: string | null
  status: 'todo' | 'done'
  rationale: string | null
}

type Sprint = {
  id: string
  name: string
  start_date: string
  end_date: string
  summary: string | null
  velocity_assessment: string | null
  total_estimated_hours: number
  buffer_hours: number
  status: 'active' | 'completed'
  items: SprintItem[]
}

const TYPE_CONFIG: Record<ItemType, { label: string; icon: React.ElementType; color: string; bg: string }> = {
  bug_fix: { label: 'Bug Fix',  icon: Bug,   color: 'text-severity-high',    bg: 'bg-red-900/20 border-red-900/30'       },
  feature: { label: 'Feature',  icon: Zap,   color: 'text-primary',          bg: 'bg-primary/10 border-primary/20'        },
  buffer:  { label: 'Buffer',   icon: Clock, color: 'text-text-muted',       bg: 'bg-white/5 border-border'               },
  debt:    { label: 'Tech Debt',icon: Code2, color: 'text-confidence-medium', bg: 'bg-amber-900/20 border-amber-900/30'   },
}

function formatDate(iso: string) {
  return new Date(iso + 'T12:00:00Z').toLocaleDateString('en-US', { day: '2-digit', month: 'short' })
}

function daysLeft(endDate: string) {
  const diff = new Date(endDate + 'T23:59:59Z').getTime() - Date.now()
  const days = Math.ceil(diff / 86400000)
  if (days < 0) return 'ended'
  if (days === 0) return 'last day'
  return `${days} day${days !== 1 ? 's' : ''} left`
}

function ProposalItemCard({
  item,
  checked,
  onToggle,
}: {
  item: ProposalItem
  checked: boolean
  onToggle: () => void
}) {
  const cfg = TYPE_CONFIG[item.type]
  const Icon = cfg.icon
  const [expanded, setExpanded] = useState(false)

  return (
    <div className={cn('rounded-lg border p-3 transition', cfg.bg, !checked && 'opacity-50')}>
      <div className="flex items-start gap-3">
        <input
          type="checkbox"
          checked={checked}
          onChange={onToggle}
          className="mt-0.5 h-3.5 w-3.5 cursor-pointer accent-purple-500"
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={cn('flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide', cfg.color)}>
              <Icon className="h-3 w-3" />
              {cfg.label}
            </span>
            <span className="text-[10px] text-text-muted">·</span>
            <span className="text-[10px] font-semibold text-text-secondary">{item.estimated_hours}h estimated</span>
          </div>
          <p className="mt-0.5 text-[13px] font-semibold text-text-primary">{item.title}</p>
          <p className="mt-0.5 text-[11px] leading-relaxed text-text-muted">{item.description}</p>
          {item.rationale && (
            <button
              onClick={() => setExpanded((e) => !e)}
              className="mt-1 flex items-center gap-0.5 text-[10px] text-text-muted hover:text-text-secondary"
            >
              {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
              Why this?
            </button>
          )}
          {expanded && (
            <p className="mt-1 text-[11px] italic text-text-muted">{item.rationale}</p>
          )}
        </div>
      </div>
    </div>
  )
}

function ActiveItemRow({
  item,
  onToggle,
}: {
  item: SprintItem
  onToggle: (id: string, done: boolean) => void
}) {
  const cfg = TYPE_CONFIG[item.type]
  const Icon = cfg.icon
  const done = item.status === 'done'

  return (
    <div className={cn('flex items-start gap-3 rounded-lg border px-4 py-3 transition', done ? 'bg-white/5 opacity-60' : 'bg-surface border-border')}>
      <button
        onClick={() => onToggle(item.id, !done)}
        className={cn(
          'mt-0.5 flex h-4 w-4 flex-shrink-0 items-center justify-center rounded border-2 transition',
          done ? 'border-primary bg-primary' : 'border-border hover:border-primary',
        )}
      >
        {done && <Check className="h-2.5 w-2.5 text-white" strokeWidth={3} />}
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={cn('flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide', cfg.color)}>
            <Icon className="h-3 w-3" />
            {cfg.label}
          </span>
          <span className="text-[10px] text-text-muted">{item.estimated_hours}h</span>
        </div>
        <p className={cn('mt-0.5 text-[13px] font-semibold', done ? 'line-through text-text-muted' : 'text-text-primary')}>
          {item.title}
        </p>
        {item.description && !done && (
          <p className="mt-0.5 text-[11px] leading-relaxed text-text-muted">{item.description}</p>
        )}
      </div>
    </div>
  )
}

interface Props {
  config: PulseConfig
}

export function SprintView({ config }: Props) {
  const [sprint, setSprint] = useState<Sprint | null | undefined>(undefined)
  const [generating, setGenerating] = useState(false)
  const [proposal, setProposal] = useState<{ plan: Proposal; meta: { start_date: string; end_date: string } } | null>(null)
  const [selectedItems, setSelectedItems] = useState<Set<number>>(new Set())
  const [saving, setSaving] = useState(false)
  const [completing, setCompleting] = useState(false)
  const [durationDays, setDurationDays] = useState(7)

  useEffect(() => { loadSprint() }, [config.owner_id])

  async function loadSprint() {
    const { data: sprints } = await supabase
      .from('sprints')
      .select('*')
      .eq('owner_id', config.owner_id)
      .eq('status', 'active')
      .order('created_at', { ascending: false })
      .limit(1)

    if (!sprints || sprints.length === 0) { setSprint(null); return }

    const s = sprints[0]
    const { data: items } = await supabase
      .from('sprint_items')
      .select('*')
      .eq('sprint_id', s.id)
      .order('priority')

    setSprint({ ...s, items: (items ?? []) as SprintItem[] })
  }

  async function generate() {
    setGenerating(true)
    setProposal(null)
    try {
      const { data, error } = await supabase.functions.invoke('plan-sprint', {
        body: { duration_days: durationDays },
      })
      if (error) throw new Error(error.message)
      if (data.error) throw new Error(data.error)
      setProposal(data)
      setSelectedItems(
        new Set(
          data.plan.items
            .map((_: ProposalItem, i: number) => i)
            .filter((i: number) => data.plan.items[i].type !== 'buffer'),
        ),
      )
    } catch (err: any) {
      toast.error('Failed to generate sprint', { description: err.message })
    } finally {
      setGenerating(false)
    }
  }

  async function startSprint() {
    if (!proposal) return
    setSaving(true)
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) throw new Error('Not authenticated')

      await supabase
        .from('sprints')
        .update({ status: 'completed' })
        .eq('owner_id', config.owner_id)
        .eq('status', 'active')

      const { plan, meta } = proposal
      const chosenItems = plan.items.filter((_, i) => selectedItems.has(i))
      const totalH = chosenItems.reduce((s, it) => s + it.estimated_hours, 0)

      const { data: newSprint, error } = await supabase
        .from('sprints')
        .insert({
          owner_id: user.id,
          name: plan.sprint_name,
          start_date: meta.start_date,
          end_date: meta.end_date,
          summary: plan.summary,
          velocity_assessment: plan.velocity_assessment,
          total_estimated_hours: totalH,
          buffer_hours: plan.buffer_hours,
          status: 'active',
        })
        .select('id')
        .single()

      if (error) throw new Error(error.message)

      const itemRows = chosenItems.map((it, i) => ({
        sprint_id: newSprint.id,
        owner_id: user.id,
        type: it.type,
        title: it.title,
        description: it.description,
        estimated_hours: it.estimated_hours,
        priority: i + 1,
        bug_id: it.bug_id ?? null,
        status: 'todo',
        rationale: it.rationale,
      }))

      await supabase.from('sprint_items').insert(itemRows)

      toast.success('Sprint started!')
      setProposal(null)
      await loadSprint()
    } catch (err: any) {
      toast.error('Failed to save sprint', { description: err.message })
    } finally {
      setSaving(false)
    }
  }

  async function toggleItem(id: string, done: boolean) {
    await supabase
      .from('sprint_items')
      .update({ status: done ? 'done' : 'todo' })
      .eq('id', id)
    setSprint((prev) =>
      prev
        ? { ...prev, items: prev.items.map((it) => (it.id === id ? { ...it, status: done ? 'done' : 'todo' } : it)) }
        : prev,
    )
  }

  async function completeSprint() {
    if (!sprint) return
    setCompleting(true)
    await supabase
      .from('sprints')
      .update({ status: 'completed' })
      .eq('id', sprint.id)
    setSprint(null)
    toast.success('Sprint completed!')
    setCompleting(false)
  }

  if (sprint === undefined) {
    return (
      <div className="flex h-48 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    )
  }

  if (sprint && !proposal) {
    const done = sprint.items.filter((i) => i.status === 'done').length
    const total = sprint.items.length
    const pct = total > 0 ? Math.round((done / total) * 100) : 0
    const hoursLeft = sprint.items
      .filter((i) => i.status === 'todo')
      .reduce((s, i) => s + i.estimated_hours, 0)

    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <div className="rounded-xl border border-border bg-surface p-5 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-[16px] font-bold text-text-primary">{sprint.name}</h2>
              <p className="mt-0.5 text-[12px] text-text-muted">
                {formatDate(sprint.start_date)} → {formatDate(sprint.end_date)} · {daysLeft(sprint.end_date)}
              </p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => { setProposal(null); generate() }}
                disabled={generating}
                className="flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-[11px] font-medium text-text-secondary transition hover:bg-white/5"
              >
                <RefreshCw className={cn('h-3 w-3', generating && 'animate-spin')} />
                New sprint
              </button>
              <button
                onClick={completeSprint}
                disabled={completing}
                className="flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-primary-hover"
              >
                {completing ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trophy className="h-3 w-3" />}
                Complete sprint
              </button>
            </div>
          </div>

          {sprint.summary && (
            <p className="mt-3 text-[12px] leading-relaxed text-text-secondary">{sprint.summary}</p>
          )}

          <div className="mt-4">
            <div className="mb-1.5 flex items-center justify-between text-[11px]">
              <span className="font-semibold text-text-primary">{done}/{total} items done</span>
              <span className="text-text-muted">{hoursLeft > 0 ? `~${hoursLeft}h remaining` : 'All done!'}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-primary transition-all duration-500"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        </div>

        <div className="space-y-2">
          {sprint.items.map((item) => (
            <ActiveItemRow key={item.id} item={item} onToggle={toggleItem} />
          ))}
        </div>

        {sprint.velocity_assessment && (
          <p className="text-center text-[11px] italic text-text-muted">{sprint.velocity_assessment}</p>
        )}
      </div>
    )
  }

  if (proposal) {
    const { plan } = proposal
    const chosenCount = selectedItems.size
    const chosenHours = plan.items
      .filter((_, i) => selectedItems.has(i))
      .reduce((s, it) => s + it.estimated_hours, 0)

    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <div className="rounded-xl border border-primary/30 bg-primary/5 px-5 py-4">
          <div className="flex items-start gap-3">
            <Sparkles className="mt-0.5 h-4 w-4 flex-shrink-0 text-primary" />
            <div>
              <p className="text-[13px] font-semibold text-text-primary">{plan.sprint_name}</p>
              <p className="mt-0.5 text-[12px] leading-relaxed text-text-secondary">{plan.summary}</p>
              {plan.velocity_assessment && (
                <p className="mt-1 text-[11px] italic text-text-muted">{plan.velocity_assessment}</p>
              )}
            </div>
          </div>
        </div>

        <p className="text-[12px] text-text-muted">
          Select the items you want to include in this sprint. Uncheck anything that doesn't apply right now.
        </p>

        <div className="space-y-2">
          {plan.items.map((item, i) => (
            <ProposalItemCard
              key={i}
              item={item}
              checked={selectedItems.has(i)}
              onToggle={() =>
                setSelectedItems((prev) => {
                  const next = new Set(prev)
                  next.has(i) ? next.delete(i) : next.add(i)
                  return next
                })
              }
            />
          ))}
        </div>

        <div className="flex items-center justify-between rounded-lg border border-border bg-surface px-4 py-3">
          <div className="text-[12px] text-text-secondary">
            <span className="font-semibold text-text-primary">{chosenCount} items</span> selected ·{' '}
            <span className="font-semibold text-text-primary">~{chosenHours}h</span> estimated
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => setProposal(null)}
              className="rounded-lg border border-border px-3 py-1.5 text-[11px] font-medium text-text-secondary transition hover:bg-white/5"
            >
              Cancel
            </button>
            <button
              onClick={startSprint}
              disabled={saving || chosenCount === 0}
              className="flex items-center gap-1.5 rounded-lg bg-primary px-4 py-1.5 text-[11px] font-semibold text-white transition hover:bg-primary-hover disabled:opacity-60"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Zap className="h-3.5 w-3.5" />}
              Start sprint
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-lg py-16 text-center">
      <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10">
        <Sparkles className="h-7 w-7 text-primary" />
      </div>
      <h2 className="text-[18px] font-bold text-text-primary">No active sprint</h2>
      <p className="mt-2 text-[13px] leading-relaxed text-text-secondary">
        Claude will analyse your open bugs, commit velocity, and error budget to propose a realistic sprint — you just need to approve it.
      </p>

      <div className="mt-6 flex items-center justify-center gap-3">
        <div className="flex items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2">
          <span className="text-[12px] text-text-muted">Duration:</span>
          {[5, 7, 14].map((d) => (
            <button
              key={d}
              onClick={() => setDurationDays(d)}
              className={cn(
                'rounded px-2.5 py-1 text-[12px] font-semibold transition',
                durationDays === d ? 'bg-primary text-white' : 'text-text-secondary hover:bg-white/5',
              )}
            >
              {d}d
            </button>
          ))}
        </div>

        <button
          onClick={generate}
          disabled={generating}
          className="flex items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-[13px] font-semibold text-white transition hover:bg-primary-hover disabled:opacity-70"
        >
          {generating ? (
            <><Loader2 className="h-4 w-4 animate-spin" /> Analysing…</>
          ) : (
            <><Sparkles className="h-4 w-4" /> Generate sprint with AI</>
          )}
        </button>
      </div>
    </div>
  )
}
