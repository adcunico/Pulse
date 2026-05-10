import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { supabase } from '@/lib/supabase'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'

export default function Connect() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [repo, setRepo] = useState('')
  const [token, setToken] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')

    if (!name.trim() || !repo.trim() || !token.trim()) {
      setError('All fields are required.')
      return
    }

    const parts = repo.split('/')
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      setError('Repository must be in the format username/repository.')
      return
    }

    const [github_owner, github_repo] = parts
    setLoading(true)

    try {
      const res = await fetch(`https://api.github.com/repos/${github_owner}/${github_repo}`, {
        headers: { Authorization: `Bearer ${token}` },
      })

      if (!res.ok) {
        setError('Could not connect. Check your repository name and token.')
        setLoading(false)
        return
      }

      const { error: dbError } = await supabase.from('config').insert({
        owner_id: user!.id,
        name,
        github_owner,
        github_repo,
        github_token: token,
      })

      if (dbError) {
        setError(dbError.message)
        setLoading(false)
        return
      }

      navigate('/dashboard')

      supabase.functions.invoke('sync-github').catch(() => {})
    } catch {
      setError('Could not connect. Check your repository name and token.')
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center px-4">
      <div className="w-full max-w-md bg-surface border border-border rounded-xl p-8">
        <h1 className="text-xl font-semibold text-text-primary mb-1">Connect your GitHub repository</h1>
        <p className="text-text-secondary text-sm mb-6">
          Pulse syncs your issues and commits automatically.
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            label="Project name"
            type="text"
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="My Project"
          />
          <Input
            label="GitHub repository"
            type="text"
            value={repo}
            onChange={e => setRepo(e.target.value)}
            placeholder="username/repository"
          />
          <div className="space-y-1">
            <Input
              label="GitHub personal access token"
              type="password"
              value={token}
              onChange={e => setToken(e.target.value)}
              placeholder="ghp_..."
            />
            <p className="text-text-muted text-xs">
              GitHub → Settings → Developer Settings → Personal Access Tokens → Fine-grained → repo:read
            </p>
          </div>

          {error && <p className="text-severity-critical text-sm">{error}</p>}

          <Button type="submit" loading={loading} className="w-full">
            Connect repository
          </Button>
        </form>
      </div>
    </div>
  )
}
