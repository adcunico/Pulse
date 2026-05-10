import { useEffect, useState } from 'react'
import AppLayout from '@/components/layout/AppLayout'
import { useAuth } from '@/contexts/AuthContext'
import { supabase } from '@/lib/supabase'
import { BugBoard } from '@/components/pulse/BugBoard'
import { SprintView } from '@/components/pulse/SprintView'
import { cn } from '@/lib/utils'
import { Loader2 } from 'lucide-react'
import type { PulseConfig } from '@/types/pulse'

type Tab = 'board' | 'sprint'

export default function Dashboard() {
  const { user } = useAuth()
  const [config, setConfig] = useState<PulseConfig | null | undefined>(undefined)
  const [tab, setTab] = useState<Tab>('board')

  useEffect(() => {
    if (!user) return
    supabase
      .from('config')
      .select('*')
      .eq('owner_id', user.id)
      .maybeSingle()
      .then(({ data }) => setConfig((data as PulseConfig) ?? null))
  }, [user])

  if (config === undefined) {
    return (
      <AppLayout>
        <div className="flex h-48 items-center justify-center">
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
        </div>
      </AppLayout>
    )
  }

  if (config === null) {
    return (
      <AppLayout>
        <div className="flex h-48 items-center justify-center">
          <p className="text-[13px] text-text-muted">No config found. Please reconnect your project.</p>
        </div>
      </AppLayout>
    )
  }

  return (
    <AppLayout>
      <div className="mb-6 flex gap-1 border-b border-border">
        {(['board', 'sprint'] as Tab[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={cn(
              'px-4 py-2 text-[13px] font-semibold transition border-b-2 -mb-px',
              tab === t
                ? 'border-primary text-primary'
                : 'border-transparent text-text-muted hover:text-text-secondary',
            )}
          >
            {t === 'board' ? 'Board' : 'Sprint'}
          </button>
        ))}
      </div>

      {tab === 'board' && <BugBoard config={config} />}
      {tab === 'sprint' && <SprintView config={config} />}
    </AppLayout>
  )
}
