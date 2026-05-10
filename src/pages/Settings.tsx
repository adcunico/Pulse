import { useEffect, useState } from 'react'
import AppLayout from '@/components/layout/AppLayout'
import { useAuth } from '@/contexts/AuthContext'
import { supabase } from '@/lib/supabase'
import { DetectionConfig } from '@/components/pulse/DetectionConfig'
import Input from '@/components/ui/Input'
import Button from '@/components/ui/Button'
import { toast } from 'sonner'
import { GitBranch, Copy, Check, Loader2, RefreshCw, Settings as SettingsIcon } from 'lucide-react'
import type { PulseConfig } from '@/types/pulse'

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  function copy() {
    navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }
  return (
    <button
      onClick={copy}
      className="flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-[11px] font-medium text-text-secondary transition hover:bg-white/5"
    >
      {copied ? <Check className="h-3 w-3 text-confidence-high" /> : <Copy className="h-3 w-3" />}
      {copied ? 'Copied' : 'Copy'}
    </button>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-6 shadow-sm">
      <h2 className="mb-4 text-[14px] font-semibold text-text-primary">{title}</h2>
      {children}
    </div>
  )
}

export default function Settings() {
  const { user } = useAuth()
  const [config, setConfig] = useState<PulseConfig | null>(null)
  const [loading, setLoading] = useState(true)
  const [syncing, setSyncing] = useState(false)
  const [showDetectionConfig, setShowDetectionConfig] = useState(false)

  // GitHub edit state
  const [editing, setEditing] = useState(false)
  const [repo, setRepo] = useState('')
  const [token, setToken] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!user) return
    supabase
      .from('config')
      .select('*')
      .eq('owner_id', user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (data) {
          setConfig(data as PulseConfig)
          setRepo(`${data.github_owner}/${data.github_repo}`)
          setToken(data.github_token)
        }
        setLoading(false)
      })
  }, [user])

  async function saveGitHub() {
    if (!config) return
    const parts = repo.trim().split('/')
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      toast.error('Use the format username/repository')
      return
    }
    setSaving(true)
    const { error } = await supabase
      .from('config')
      .update({
        github_owner: parts[0],
        github_repo: parts[1],
        github_token: token.trim(),
      })
      .eq('id', config.id)
    if (error) {
      toast.error('Failed to save', { description: error.message })
    } else {
      setConfig((prev) => prev ? { ...prev, github_owner: parts[0], github_repo: parts[1], github_token: token.trim() } : prev)
      toast.success('GitHub connection updated')
      setEditing(false)
    }
    setSaving(false)
  }

  async function syncGitHub() {
    if (!config) return
    setSyncing(true)
    try {
      const { error } = await supabase.functions.invoke('sync-github', { body: { config_id: config.id } })
      if (error) throw new Error(error.message)
      toast.success('GitHub synced successfully')
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unknown error'
      toast.error('Sync failed', { description: msg })
    } finally {
      setSyncing(false)
    }
  }

  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string
  const trackerSnippet = config
    ? `<script\n  src="${window.location.origin}/tracker.js"\n  data-project="${config.id}"\n  data-endpoint="${supabaseUrl}/functions/v1/receive-error">\n</script>`
    : ''

  if (loading) {
    return (
      <AppLayout>
        <div className="flex h-48 items-center justify-center">
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
        </div>
      </AppLayout>
    )
  }

  return (
    <AppLayout>
      <div className="mx-auto max-w-2xl space-y-5">
        {/* GitHub connection */}
        <Section title="GitHub Connection">
          {config && !editing ? (
            <div className="space-y-3">
              <div className="flex items-center gap-3 rounded-lg border border-border bg-background px-4 py-3">
                <GitBranch className="h-4 w-4 flex-shrink-0 text-text-muted" />
                <span className="text-[13px] font-medium text-text-primary">
                  {config.github_owner}/{config.github_repo}
                </span>
              </div>
              <div className="flex gap-2">
                <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
                  Edit connection
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  loading={syncing}
                  onClick={syncGitHub}
                >
                  <RefreshCw className="mr-1.5 h-3 w-3" />
                  Sync now
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <Input
                label="Repository"
                placeholder="username/repository"
                value={repo}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setRepo(e.target.value)}
              />
              <Input
                label="GitHub Token"
                type="password"
                placeholder="ghp_..."
                value={token}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setToken(e.target.value)}
              />
              <div className="flex gap-2">
                <Button loading={saving} onClick={saveGitHub} size="sm">
                  Save
                </Button>
                {editing && (
                  <Button variant="secondary" size="sm" onClick={() => setEditing(false)}>
                    Cancel
                  </Button>
                )}
              </div>
            </div>
          )}
        </Section>

        {/* Error tracker */}
        {config && (
          <Section title="Error Tracker">
            <p className="mb-3 text-[12px] text-text-secondary">
              Add this snippet before <code className="rounded bg-white/10 px-1 text-primary">&lt;/body&gt;</code> in your app to start capturing errors automatically.
            </p>
            <div className="relative rounded-lg border border-border bg-background">
              <div className="absolute right-2 top-2">
                <CopyButton text={trackerSnippet} />
              </div>
              <pre className="overflow-x-auto p-4 pr-20 text-[11px] leading-relaxed text-text-secondary">
                <code>{trackerSnippet}</code>
              </pre>
            </div>
            <p className="mt-2 text-[11px] text-text-muted">
              Project ID: <code className="text-primary">{config.id}</code>
            </p>
          </Section>
        )}

        {/* Detection config */}
        <Section title="Auto-Detection Settings">
          <p className="mb-3 text-[12px] text-text-secondary">
            Configure when Claude should automatically analyse errors.
          </p>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setShowDetectionConfig(true)}
          >
            <SettingsIcon className="mr-1.5 h-3 w-3" />
            Configure auto-detection
          </Button>
        </Section>
      </div>

      {showDetectionConfig && (
        <DetectionConfig onClose={() => setShowDetectionConfig(false)} />
      )}
    </AppLayout>
  )
}
