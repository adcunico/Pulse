import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { supabase } from '@/lib/supabase'

export default function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth()
  const [hasConfig, setHasConfig] = useState<boolean | null>(null)

  useEffect(() => {
    if (!user) return
    supabase
      .from('config')
      .select('id')
      .eq('owner_id', user.id)
      .maybeSingle()
      .then(({ data }) => setHasConfig(!!data))
  }, [user])

  if (loading || (user && hasConfig === null)) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <svg className="animate-spin h-8 w-8 text-primary" viewBox="0 0 24 24" fill="none">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
        </svg>
      </div>
    )
  }

  if (!user) return <Navigate to="/login" replace />
  if (!hasConfig) return <Navigate to="/connect" replace />

  return <>{children}</>
}
