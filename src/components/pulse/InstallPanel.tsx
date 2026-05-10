import { useState } from 'react'
import { X, Check, Copy } from 'lucide-react'
import type { PulseConfig } from '@/types/pulse'

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string

interface Props {
  config: PulseConfig
  onClose: () => void
}

export function InstallPanel({ config, onClose }: Props) {
  const [copied, setCopied] = useState(false)

  const snippet = `<script
  src="${window.location.origin}/tracker.js"
  data-project="${config.id}"
  data-endpoint="${SUPABASE_URL}/functions/v1/receive-error">
</script>`

  async function copy() {
    await navigator.clipboard.writeText(snippet)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end"
      style={{ background: 'rgba(0,0,0,.6)' }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="flex h-full w-full max-w-[480px] flex-col bg-surface border-l border-border shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <h2 className="text-[15px] font-semibold text-text-primary">Install tracker</h2>
          <button onClick={onClose} className="text-text-muted hover:text-text-primary">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          <p className="text-[13px] text-text-secondary">
            Add this snippet before <code className="rounded bg-white/10 px-1 font-mono text-[12px]">&lt;/body&gt;</code> in your app.
            Uncaught errors and unhandled promise rejections will automatically appear as new cards on the board.
          </p>

          <div className="relative rounded-lg bg-[#0D1117] p-4">
            <pre className="overflow-x-auto text-[11px] font-mono leading-relaxed text-[#C9D1D9] whitespace-pre-wrap break-all">
              {snippet}
            </pre>
            <button
              onClick={copy}
              className="absolute right-3 top-3 flex items-center gap-1 rounded-md bg-white/10 px-2 py-1 text-[11px] font-medium text-white/70 transition hover:bg-white/20"
            >
              {copied ? <><Check className="h-3 w-3" />Copied</> : <><Copy className="h-3 w-3" />Copy</>}
            </button>
          </div>

          <div className="rounded-lg border border-amber-700/40 bg-amber-900/20 p-4">
            <p className="text-[12px] text-amber-300">
              <strong>Note:</strong> the tracker sends errors without authentication.
              The endpoint accepts any request with a valid <code className="font-mono">project_id</code>.
              Keep your project ID confidential.
            </p>
          </div>

          <div className="space-y-2 text-[12px] text-text-muted">
            <p className="font-semibold text-text-secondary">What is captured:</p>
            <ul className="list-disc pl-4 space-y-1">
              <li>Uncaught JavaScript errors (<code className="font-mono">window.onerror</code>)</li>
              <li>Unhandled promise rejections (<code className="font-mono">unhandledrejection</code>)</li>
              <li>URL where the error occurred</li>
              <li>Full stack trace</li>
            </ul>
          </div>

          <div className="space-y-1 text-[12px] text-text-muted">
            <p className="font-semibold text-text-secondary">What is NOT captured:</p>
            <ul className="list-disc pl-4 space-y-1">
              <li>Errors handled in <code className="font-mono">try/catch</code></li>
              <li>User data or sensitive information</li>
              <li>Network errors (fetch failures)</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  )
}
