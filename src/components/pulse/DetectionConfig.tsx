import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { toast } from 'sonner'
import { X, Loader2 } from 'lucide-react'
import type { DetectionConfig as DetectionConfigType } from '@/types/pulse'

type Config = Pick<DetectionConfigType,
  'auto_analyse_new_errors' | 'auto_analyse_spikes' | 'spike_threshold' | 'spike_window_minutes' | 'min_severity_for_auto'
>

const SEVERITY_OPTIONS: { value: Config['min_severity_for_auto']; label: string }[] = [
  { value: 'critical', label: 'Critical only' },
  { value: 'high', label: 'High and above' },
  { value: 'medium', label: 'Medium and above' },
  { value: 'low', label: 'All errors' },
]

interface Props {
  onClose: () => void
}

export function DetectionConfig({ onClose }: Props) {
  const { user } = useAuth()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [config, setConfig] = useState<Config>({
    auto_analyse_new_errors: true,
    auto_analyse_spikes: true,
    spike_threshold: 3,
    spike_window_minutes: 10,
    min_severity_for_auto: 'high',
  })

  useEffect(() => {
    if (!user) return
    supabase
      .from('detection_config')
      .select('auto_analyse_new_errors, auto_analyse_spikes, spike_threshold, spike_window_minutes, min_severity_for_auto')
      .eq('owner_id', user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (data) setConfig(data as Config)
        setLoading(false)
      })
  }, [user])

  async function save() {
    if (!user) return
    setSaving(true)
    const { error } = await supabase
      .from('detection_config')
      .upsert({ owner_id: user.id, ...config }, { onConflict: 'owner_id' })
    if (error) toast.error('Failed to save settings')
    else { toast.success('Settings saved'); onClose() }
    setSaving(false)
  }

  function set<K extends keyof Config>(key: K, value: Config[K]) {
    setConfig((prev) => ({ ...prev, [key]: value }))
  }

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end"
      style={{ background: 'rgba(0,0,0,.6)' }}
      onClick={(e) => { if (e.target === e.currentTarget) save() }}
    >
      <div className="flex h-full w-full max-w-[400px] flex-col bg-surface border-l border-border shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <h2 className="text-[15px] font-semibold text-text-primary">
            Auto-detection settings
          </h2>
          <button onClick={onClose} className="text-text-muted hover:text-text-primary">
            <X className="h-4 w-4" />
          </button>
        </div>

        {loading ? (
          <div className="flex flex-1 items-center justify-center">
            <Loader2 className="h-5 w-5 animate-spin text-primary" />
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
            <div className="space-y-4">
              <Toggle
                label="Auto-analyse new errors"
                description="Triggers analysis when a never-seen-before error appears"
                checked={config.auto_analyse_new_errors}
                onChange={(v) => set('auto_analyse_new_errors', v)}
              />
              <Toggle
                label="Auto-analyse error spikes"
                description="Triggers analysis when the same error occurs many times in a short period"
                checked={config.auto_analyse_spikes}
                onChange={(v) => set('auto_analyse_spikes', v)}
              />
            </div>

            {config.auto_analyse_spikes && (
              <div>
                <p className="mb-2 text-[12px] font-semibold text-text-secondary">Spike threshold</p>
                <div className="flex items-center gap-2 text-[13px] text-text-primary">
                  <span>Analyse when the same error occurs</span>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={config.spike_threshold}
                    onChange={(e) => set('spike_threshold', Math.max(1, parseInt(e.target.value) || 1))}
                    className="w-14 rounded border border-border bg-background px-2 py-1 text-center text-[13px] text-text-primary focus:outline-none focus:border-primary"
                  />
                  <span>times in</span>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={config.spike_window_minutes}
                    onChange={(e) => set('spike_window_minutes', Math.max(1, parseInt(e.target.value) || 1))}
                    className="w-14 rounded border border-border bg-background px-2 py-1 text-center text-[13px] text-text-primary focus:outline-none focus:border-primary"
                  />
                  <span>min</span>
                </div>
              </div>
            )}

            <div>
              <p className="mb-2 text-[12px] font-semibold text-text-secondary">
                Minimum severity for auto-analysis
              </p>
              <div className="space-y-2">
                {SEVERITY_OPTIONS.map((opt) => (
                  <label key={opt.value} className="flex cursor-pointer items-center gap-2.5">
                    <input
                      type="radio"
                      name="severity"
                      value={opt.value}
                      checked={config.min_severity_for_auto === opt.value}
                      onChange={() => set('min_severity_for_auto', opt.value)}
                      className="accent-primary"
                    />
                    <span className="text-[13px] text-text-primary">{opt.label}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="border-t border-border px-6 py-4">
          <button
            onClick={save}
            disabled={saving || loading}
            className="w-full rounded-lg bg-primary py-2 text-[13px] font-semibold text-white transition hover:bg-primary-hover disabled:opacity-60"
          >
            {saving ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : 'Save settings'}
          </button>
        </div>
      </div>
    </div>
  )
}

function Toggle({ label, description, checked, onChange }: {
  label: string; description: string; checked: boolean; onChange: (v: boolean) => void
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <p className="text-[13px] font-medium text-text-primary">{label}</p>
        <p className="mt-0.5 text-[11px] text-text-muted">{description}</p>
      </div>
      <button
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 h-5 w-9 flex-shrink-0 rounded-full transition-colors ${checked ? 'bg-primary' : 'bg-white/20'}`}
      >
        <span
          className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-4' : 'translate-x-0.5'}`}
        />
      </button>
    </div>
  )
}
