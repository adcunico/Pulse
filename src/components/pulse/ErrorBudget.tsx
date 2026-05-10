import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { Loader2, Settings, AlertTriangle, Check, X } from 'lucide-react'
import { cn } from '@/lib/utils'

type Budget = {
  daily_error_budget: number
  weekly_error_budget: number
  monthly_error_budget: number
}

type Counts = { today: number; week: number; month: number }

function getTimeRanges() {
  const now = new Date()
  const todayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString()
  const daysToMonday = now.getUTCDay() === 0 ? 6 : now.getUTCDay() - 1
  const weekStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - daysToMonday)).toISOString()
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString()
  return { todayStart, weekStart, monthStart }
}

function BudgetBar({ label, used, limit }: { label: string; used: number; limit: number }) {
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0
  const barColor = pct >= 90 ? 'bg-confidence-low' : pct >= 70 ? 'bg-confidence-medium' : 'bg-confidence-high'
  const textColor = pct >= 90 ? 'text-confidence-low' : pct >= 70 ? 'text-confidence-medium' : 'text-confidence-high'

  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="text-[11px] text-text-muted">{label}</span>
        <span className={cn('text-[11px] font-bold tabular-nums', textColor)}>
          {used}/{limit}
          <span className="ml-1 font-normal text-text-muted">({pct}%)</span>
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
        <div className={cn('h-full rounded-full transition-all duration-500', barColor)} style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

interface Props {
  ownerId: string
}

export function ErrorBudget({ ownerId }: Props) {
  const [budget, setBudget] = useState<Budget | null>(null)
  const [counts, setCounts] = useState<Counts | null>(null)
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<Budget>({ daily_error_budget: 10, weekly_error_budget: 50, monthly_error_budget: 150 })
  const [saving, setSaving] = useState(false)

  useEffect(() => { load() }, [ownerId])

  async function load() {
    const { todayStart, weekStart, monthStart } = getTimeRanges()

    const [configRes, todayRes, weekRes, monthRes] = await Promise.all([
      supabase.from('detection_config').select('daily_error_budget, weekly_error_budget, monthly_error_budget').eq('owner_id', ownerId).maybeSingle(),
      supabase.from('error_events').select('*', { count: 'exact', head: true }).eq('owner_id', ownerId).gte('captured_at', todayStart),
      supabase.from('error_events').select('*', { count: 'exact', head: true }).eq('owner_id', ownerId).gte('captured_at', weekStart),
      supabase.from('error_events').select('*', { count: 'exact', head: true }).eq('owner_id', ownerId).gte('captured_at', monthStart),
    ])

    const cfg: Budget = (configRes.data as Budget) ?? { daily_error_budget: 10, weekly_error_budget: 50, monthly_error_budget: 150 }
    setBudget(cfg)
    setDraft(cfg)
    setCounts({ today: todayRes.count ?? 0, week: weekRes.count ?? 0, month: monthRes.count ?? 0 })
    setLoading(false)
  }

  async function save() {
    if (!budget) return
    setSaving(true)
    await supabase.from('detection_config').update({
      daily_error_budget: draft.daily_error_budget,
      weekly_error_budget: draft.weekly_error_budget,
      monthly_error_budget: draft.monthly_error_budget,
    }).eq('owner_id', ownerId)
    setBudget(draft)
    setSaving(false)
    setEditing(false)
  }

  if (loading) {
    return (
      <div className="mb-5 flex h-[80px] items-center justify-center rounded-xl border border-border bg-surface shadow-sm">
        <Loader2 className="h-4 w-4 animate-spin text-primary" />
      </div>
    )
  }

  if (!budget || !counts) return null

  const todayPct = budget.daily_error_budget > 0 ? (counts.today / budget.daily_error_budget) * 100 : 0
  const weekPct = budget.weekly_error_budget > 0 ? (counts.week / budget.weekly_error_budget) * 100 : 0
  const monthPct = budget.monthly_error_budget > 0 ? (counts.month / budget.monthly_error_budget) * 100 : 0
  const worstPct = Math.max(todayPct, weekPct, monthPct)
  const worstLabel = todayPct === worstPct ? 'daily' : weekPct === worstPct ? 'weekly' : 'monthly'
  const isCritical = worstPct >= 90
  const isWarning = worstPct >= 70 && !isCritical

  return (
    <div className={cn('mb-5 overflow-hidden rounded-xl border bg-surface shadow-sm', isCritical ? 'border-severity-critical/50' : isWarning ? 'border-severity-medium/50' : 'border-border')}>
      {(isWarning || isCritical) && (
        <div className={cn('flex items-center gap-2 px-5 py-2 text-[12px] font-semibold', isCritical ? 'bg-red-900/20 text-severity-critical' : 'bg-amber-900/20 text-severity-medium')}>
          <AlertTriangle className="h-3.5 w-3.5 flex-shrink-0" />
          {isCritical ? `${worstLabel} budget exhausted — you've exceeded the configured limit.` : `Warning: ${worstLabel} budget almost at the limit.`}
        </div>
      )}

      <div className="px-5 py-4">
        <div className="mb-3 flex items-center justify-between">
          <span className="text-[13px] font-semibold text-text-primary">Error Budget</span>
          <button
            onClick={() => { setEditing((e) => !e); setDraft(budget) }}
            className="flex items-center gap-1 text-[11px] text-text-muted transition hover:text-text-primary"
          >
            {editing ? <X className="h-3 w-3" /> : <Settings className="h-3 w-3" />}
            {editing ? 'Close' : 'Configure'}
          </button>
        </div>

        {editing ? (
          <div className="space-y-2">
            {([
              { key: 'daily_error_budget', label: 'Daily limit' },
              { key: 'weekly_error_budget', label: 'Weekly limit' },
              { key: 'monthly_error_budget', label: 'Monthly limit' },
            ] as { key: keyof Budget; label: string }[]).map(({ key, label }) => (
              <div key={key} className="flex items-center gap-3">
                <label className="w-28 flex-shrink-0 text-[11px] text-text-muted">{label}</label>
                <input
                  type="number"
                  min={1}
                  value={draft[key]}
                  onChange={(e) => setDraft((d) => ({ ...d, [key]: Math.max(1, parseInt(e.target.value) || 1) }))}
                  className="w-20 rounded border border-border bg-background px-2 py-1 text-[12px] text-text-primary focus:outline-none focus:border-primary"
                />
                <span className="text-[11px] text-text-muted">errors</span>
              </div>
            ))}
            <div className="flex gap-2 pt-1">
              <button
                onClick={save}
                disabled={saving}
                className="flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-primary-hover disabled:opacity-60"
              >
                {saving ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
                Save
              </button>
              <button
                onClick={() => { setEditing(false); setDraft(budget) }}
                className="rounded-md border border-border px-3 py-1.5 text-[11px] font-medium text-text-secondary transition hover:bg-white/5"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            <BudgetBar label="Today" used={counts.today} limit={budget.daily_error_budget} />
            <BudgetBar label="This week" used={counts.week} limit={budget.weekly_error_budget} />
            <BudgetBar label="This month" used={counts.month} limit={budget.monthly_error_budget} />
          </div>
        )}
      </div>
    </div>
  )
}
