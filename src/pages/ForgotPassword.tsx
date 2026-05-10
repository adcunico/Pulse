import { useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'

export default function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    const { error } = await supabase.auth.resetPasswordForEmail(email)
    setLoading(false)
    if (error) {
      setError(error.message)
    } else {
      setSent(true)
    }
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center px-4">
      <div className="w-full max-w-sm bg-surface border border-border rounded-xl p-8">
        <div className="text-center mb-8">
          <span className="text-primary font-bold text-2xl">Pulse</span>
        </div>
        {sent ? (
          <div className="text-center space-y-4">
            <p className="text-text-primary">Check your email for a reset link.</p>
            <Link to="/login" className="text-sm text-primary hover:underline">Back to login</Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              label="Email"
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
            {error && <p className="text-severity-critical text-sm">{error}</p>}
            <Button type="submit" loading={loading} className="w-full">
              Send reset link
            </Button>
            <div className="text-center">
              <Link to="/login" className="text-sm text-text-secondary hover:text-text-primary">
                Back to login
              </Link>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
