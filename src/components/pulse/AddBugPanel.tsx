import { useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { toast } from 'sonner'
import { X } from 'lucide-react'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import Label from '@/components/ui/Label'
import type { Bug } from '@/types/pulse'

interface Props {
  onClose: () => void
  onCreated: (bug: Bug) => void
}

export function AddBugPanel({ onClose, onCreated }: Props) {
  const { user } = useAuth()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [module, setModule] = useState('')
  const [severity, setSeverity] = useState<Bug['severity']>('medium')
  const [issueUrl, setIssueUrl] = useState('')
  const [saving, setSaving] = useState(false)

  async function save() {
    if (!user || !title.trim()) return
    setSaving(true)
    try {
      const issueMatch = issueUrl.match(/\/issues\/(\d+)/)
      const { data, error } = await supabase
        .from('bugs')
        .insert({
          owner_id: user.id,
          title: title.trim(),
          description: description.trim() || null,
          module: module.trim() || null,
          severity,
          source: 'manual',
          github_issue_url: issueUrl.trim() || null,
          github_issue_number: issueMatch ? parseInt(issueMatch[1]) : null,
        })
        .select('*')
        .single()
      if (error) throw error
      toast.success('Bug added')
      onCreated(data as Bug)
      onClose()
    } catch (err: any) {
      toast.error('Failed to save bug', { description: err.message })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end"
      style={{ background: 'rgba(0,0,0,.6)' }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="flex h-full w-full max-w-[420px] flex-col bg-surface border-l border-border shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <h2 className="text-[15px] font-semibold text-text-primary">Add bug</h2>
          <button onClick={onClose} className="text-text-muted hover:text-text-primary">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          <Input
            label="Title"
            placeholder="Briefly describe the bug"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />

          <div>
            <Label>Description</Label>
            <textarea
              rows={4}
              placeholder="Additional context, steps to reproduce…"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-[13px] text-text-primary placeholder:text-text-muted focus:outline-none focus:border-primary resize-none"
            />
          </div>

          <Input
            label="Module"
            placeholder="e.g. auth, billing, api"
            value={module}
            onChange={(e) => setModule(e.target.value)}
          />

          <div>
            <Label htmlFor="severity">Severity</Label>
            <select
              id="severity"
              value={severity}
              onChange={(e) => setSeverity(e.target.value as Bug['severity'])}
              className="mt-1 w-full rounded-md border border-border bg-surface px-3 py-2 text-[13px] text-text-primary focus:outline-none focus:border-primary"
            >
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </div>

          <Input
            label="GitHub Issue URL (optional)"
            placeholder="https://github.com/…/issues/42"
            value={issueUrl}
            onChange={(e) => setIssueUrl(e.target.value)}
          />
        </div>

        <div className="border-t border-border px-6 py-4">
          <Button className="w-full" onClick={save} loading={saving} disabled={!title.trim()}>
            Add bug
          </Button>
        </div>
      </div>
    </div>
  )
}
