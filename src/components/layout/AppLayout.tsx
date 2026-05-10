import { NavLink, useNavigate } from 'react-router-dom'
import { LayoutDashboard, Settings, LogOut } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'

type AppLayoutProps = {
  children: React.ReactNode
  title?: string
  actions?: React.ReactNode
}

export default function AppLayout({ children, title, actions }: AppLayoutProps) {
  const { user, signOut } = useAuth()
  const navigate = useNavigate()

  const handleSignOut = async () => {
    await signOut()
    navigate('/login')
  }

  return (
    <div className="flex h-screen bg-background text-text-primary overflow-hidden">
      {/* Sidebar */}
      <aside className="w-[220px] flex-shrink-0 bg-surface border-r border-border flex flex-col">
        <div className="px-5 py-5">
          <span className="text-primary font-bold text-xl">Pulse</span>
        </div>

        <nav className="flex-1 px-3 space-y-1">
          <NavLink
            to="/dashboard"
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2 rounded-md text-sm transition-colors ${
                isActive
                  ? 'border-l-2 border-primary bg-primary/10 text-primary -ml-px pl-[11px]'
                  : 'text-text-secondary hover:text-text-primary hover:bg-white/5'
              }`
            }
          >
            <LayoutDashboard size={16} />
            Dashboard
          </NavLink>
          <NavLink
            to="/settings"
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2 rounded-md text-sm transition-colors ${
                isActive
                  ? 'border-l-2 border-primary bg-primary/10 text-primary -ml-px pl-[11px]'
                  : 'text-text-secondary hover:text-text-primary hover:bg-white/5'
              }`
            }
          >
            <Settings size={16} />
            Settings
          </NavLink>
        </nav>

        <div className="px-4 py-4 border-t border-border">
          <p className="text-text-muted text-xs truncate mb-2">{user?.email}</p>
          <button
            onClick={handleSignOut}
            className="flex items-center gap-2 text-text-secondary hover:text-text-primary text-sm transition-colors"
          >
            <LogOut size={14} />
            Sign out
          </button>
        </div>
      </aside>

      {/* Main area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Header */}
        <header className="h-14 flex-shrink-0 border-b border-border flex items-center justify-between px-8">
          <h1 className="text-base font-semibold text-text-primary">{title}</h1>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </header>

        {/* Content */}
        <main className="flex-1 overflow-auto p-8">
          {children}
        </main>
      </div>
    </div>
  )
}
