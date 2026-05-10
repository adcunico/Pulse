We are building Pulse as a standalone app extracted from Drova. The audit is complete. There are exactly 3 Drova dependencies to replace and the rest is clean.
Here is the full dependency map from the audit:
3 hard Drova ties to replace:

@/integrations/supabase/client → replace with src/lib/supabase.ts
@/contexts/AuthContext → replace with src/contexts/AuthContext.tsx
@/components/layout/AppLayout → replace with src/components/layout/AppLayout.tsx

Shadcn UI components to recreate:

Button, Input, Label — simple components, build from scratch with Tailwind

npm packages to install (no changes needed, already work):

sonner — toast notifications
lucide-react — icons
@dnd-kit/core — drag and drop on the sprint board

One internal fix needed:

PulseConfig type is imported across multiple files from PulsePage.tsx — move it to src/types/pulse.ts before anything else


PHASE 1 — Initialise project
bashnpm create vite@latest pulse-app -- --template react-ts
cd pulse-app
npm install @supabase/supabase-js react-router-dom lucide-react sonner
npm install @dnd-kit/core @dnd-kit/sortable @dnd-kit/utilities
npm install -D tailwindcss postcss autoprefixer
npx tailwindcss init -p
Tailwind config:
javascriptexport default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        background: '#0F0F14',
        surface: '#1C1C24',
        border: '#2A2A3A',
        primary: '#7C3AED',
        'primary-hover': '#6D28D9',
        'text-primary': '#F0F0F5',
        'text-secondary': '#8B8BA0',
        'text-muted': '#5A5A70',
        'severity-critical': '#EF4444',
        'severity-high': '#F97316',
        'severity-medium': '#F59E0B',
        'severity-low': '#22C55E',
        'confidence-high': '#22C55E',
        'confidence-medium': '#F59E0B',
        'confidence-low': '#EF4444',
      }
    }
  }
}
Add to index.css:
css@tailwind base;
@tailwind components;
@tailwind utilities;

body {
  background-color: #0F0F14;
  color: #F0F0F5;
}

PHASE 2 — Types file
Create src/types/pulse.ts immediately before copying any component files.
Move the PulseConfig type here and add all other Pulse types. This replaces the circular import from PulsePage.tsx:
typescriptexport type PulseConfig = {
  id: string
  owner_id: string
  name: string
  github_owner: string
  github_repo: string
  github_token: string
  created_at: string
}

export type BugSeverity = 'critical' | 'high' | 'medium' | 'low'
export type BugStatus = 'open' | 'in_progress' | 'resolved'
export type BugSource = 'manual' | 'error_tracker' | 'github_issue'
export type AnalysisStatus = 'pending' | 'analysing' | 'complete' | 'failed'
export type AnalysisConfidence = 'high' | 'medium' | 'low'

export type Bug = {
  id: string
  owner_id: string
  title: string
  description: string | null
  module: string | null
  severity: BugSeverity
  status: BugStatus
  source: BugSource
  github_issue_number: number | null
  github_issue_url: string | null
  error_signature: string | null
  error_count: number
  error_stack: string | null
  analysis_status: AnalysisStatus | null
  analysis_confidence: AnalysisConfidence | null
  analysis_root_cause: string | null
  analysis_diff: string | null
  analysis_commit_sha: string | null
  analysis_commit_message: string | null
  analysis_triggered_by: string | null
  analysed_at: string | null
  auto_detected: boolean
  first_seen_at: string
  last_seen_at: string
  resolved_at: string | null
}

export type Commit = {
  id: string
  owner_id: string
  sha: string
  message: string | null
  type: string | null
  module: string | null
  author: string | null
  committed_at: string | null
  files_changed: string[] | null
}

export type DetectionConfig = {
  owner_id: string
  auto_analyse_new_errors: boolean
  auto_analyse_spikes: boolean
  spike_threshold: number
  spike_window_minutes: number
  min_severity_for_auto: BugSeverity
}

export type HealthScore = {
  score: number
  trend: 'up' | 'down' | 'stable'
  breakdown: {
    error_rate: number
    resolution_speed: number
    recurring_ratio: number
    commit_quality: number
  }
}

export type SprintItem = {
  id: string
  bug_id: string | null
  title: string
  type: 'bug' | 'feature'
  estimated_hours: number | null
  status: 'todo' | 'in_progress' | 'done'
  priority: number
}
Every Pulse component must import types from src/types/pulse.ts — never from another component file.

PHASE 3 — Supabase client
Create src/lib/supabase.ts:
typescriptimport { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Missing Supabase environment variables')
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey)
Create src/lib/utils.ts:
typescriptimport { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
Install the utilities:
bashnpm install clsx tailwind-merge

PHASE 4 — Auth context
Create src/contexts/AuthContext.tsx:
typescriptimport { createContext, useContext, useEffect, useState } from 'react'
import { User, Session } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'

type AuthContextType = {
  user: User | null
  session: Session | null
  loading: boolean
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>
  signUp: (email: string, password: string, name: string) => Promise<{ error: Error | null }>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | null>(null)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session)
      setUser(session?.user ?? null)
      setLoading(false)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        setSession(session)
        setUser(session?.user ?? null)
        setLoading(false)
      }
    )

    return () => subscription.unsubscribe()
  }, [])

  const signIn = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    return { error }
  }

  const signUp = async (email: string, password: string, name: string) => {
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: name } }
    })
    return { error }
  }

  const signOut = async () => {
    await supabase.auth.signOut()
  }

  return (
    <AuthContext.Provider value={{ user, session, loading, signIn, signUp, signOut }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within AuthProvider')
  return context
}
No role system. Every authenticated user has full access to their own data.

PHASE 5 — App layout
Create src/components/layout/AppLayout.tsx:
typescript// Sidebar 220px + main content area
// Sidebar contains:
//   - Pulse logo top left (text "Pulse" in primary purple, bold)
//   - Navigation items:
//     - Dashboard (LayoutDashboard icon) → /dashboard
//     - Settings (Settings icon) → /settings
//   - Bottom: user email + Sign out button
// Header 56px:
//   - Page title (passed as prop)
//   - Right slot (passed as children or prop — for action buttons)
// Main: scrollable, 32px padding

type AppLayoutProps = {
  children: React.ReactNode
  title: string
  actions?: React.ReactNode
}
Active nav item styling: left border 2px primary purple, background rgba(124, 58, 237, 0.1), text primary purple.

PHASE 6 — Shadcn replacements
Build these three components from scratch. They are simple wrappers — do not install shadcn in the standalone app.
src/components/ui/Button.tsx:
typescript// Variants: default (primary purple), secondary (surface bg), ghost (transparent), destructive (red)
// Sizes: sm, md (default), lg
// Props: variant, size, loading (shows spinner), disabled, onClick, children, className, type
// Loading state: shows spinner + disables button
src/components/ui/Input.tsx:
typescript// Props: label (optional, shown above), error (optional, shown below in red), 
//        placeholder, value, onChange, type, disabled, className
// Focus: border changes to primary purple
// Error: border red, error message below in red text 12px
src/components/ui/Label.tsx:
typescript// Simple label wrapper
// Props: children, htmlFor, required (adds * in red), className
// Style: 13px, weight 500, text-primary colour

PHASE 7 — Database tables
Create these tables in the new Pulse Supabase project:
sqlcreate table profiles (
  id uuid references auth.users(id) primary key,
  email text,
  full_name text,
  plan text check (plan in ('free', 'pro', 'team')) default 'free',
  created_at timestamptz default now()
);

create table config (
  id uuid default gen_random_uuid() primary key,
  owner_id uuid references auth.users(id) unique,
  name text,
  github_owner text,
  github_repo text,
  github_token text,
  created_at timestamptz default now()
);

create table bugs (
  id uuid default gen_random_uuid() primary key,
  owner_id uuid references auth.users(id) on delete cascade,
  title text not null,
  description text,
  module text,
  severity text check (severity in ('critical', 'high', 'medium', 'low')) default 'medium',
  status text check (status in ('open', 'in_progress', 'resolved')) default 'open',
  source text check (source in ('manual', 'error_tracker', 'github_issue')) default 'manual',
  github_issue_number integer,
  github_issue_url text,
  error_signature text,
  error_count integer default 1,
  error_stack text,
  analysis_status text check (analysis_status in ('pending', 'analysing', 'complete', 'failed')),
  analysis_confidence text check (analysis_confidence in ('high', 'medium', 'low')),
  analysis_root_cause text,
  analysis_diff text,
  analysis_commit_sha text,
  analysis_commit_message text,
  analysis_triggered_by text check (analysis_triggered_by in ('manual', 'auto_new_error', 'auto_spike', 'auto_deploy')),
  analysed_at timestamptz,
  auto_detected boolean default false,
  first_seen_at timestamptz default now(),
  last_seen_at timestamptz default now(),
  resolved_at timestamptz
);

create table error_events (
  id uuid default gen_random_uuid() primary key,
  owner_id uuid references auth.users(id) on delete cascade,
  bug_id uuid references bugs(id) on delete set null,
  error_message text,
  error_stack text,
  error_signature text,
  url text,
  captured_at timestamptz default now()
);

create table commits (
  id uuid default gen_random_uuid() primary key,
  owner_id uuid references auth.users(id) on delete cascade,
  sha text not null,
  message text,
  type text,
  module text,
  author text,
  committed_at timestamptz,
  files_changed text[],
  unique(owner_id, sha)
);

create table detection_config (
  id uuid default gen_random_uuid() primary key,
  owner_id uuid references auth.users(id) unique,
  auto_analyse_new_errors boolean default true,
  auto_analyse_spikes boolean default true,
  spike_threshold integer default 3,
  spike_window_minutes integer default 10,
  min_severity_for_auto text default 'medium'
);

create table sprint_items (
  id uuid default gen_random_uuid() primary key,
  owner_id uuid references auth.users(id) on delete cascade,
  bug_id uuid references bugs(id) on delete set null,
  title text not null,
  type text check (type in ('bug', 'feature')) default 'bug',
  estimated_hours numeric,
  status text check (status in ('todo', 'in_progress', 'done')) default 'todo',
  priority integer default 0,
  created_at timestamptz default now()
);
Enable RLS on all tables:
sql-- Apply to every table: profiles, config, bugs, error_events, commits, detection_config, sprint_items
create policy "owner only" on {table}
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

-- profiles uses id not owner_id:
create policy "owner only" on profiles
  using (id = auth.uid())
  with check (id = auth.uid());
Auto-create profile and detection_config on signup:
sqlcreate or replace function handle_new_user()
returns trigger as $$
begin
  insert into profiles (id, email, full_name)
  values (new.id, new.email, new.raw_user_meta_data->>'full_name');
  
  insert into detection_config (owner_id)
  values (new.id);
  
  return new;
end;
$$ language plpgsql security definer;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

PHASE 8 — Routing
Create src/App.tsx:
typescriptimport { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider } from '@/contexts/AuthContext'
import { Toaster } from 'sonner'
import ProtectedRoute from '@/components/auth/ProtectedRoute'
import Login from '@/pages/Login'
import Signup from '@/pages/Signup'
import ForgotPassword from '@/pages/ForgotPassword'
import Connect from '@/pages/Connect'
import Dashboard from '@/pages/Dashboard'
import Settings from '@/pages/Settings'

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Signup />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/connect" element={
            <ProtectedRoute><Connect /></ProtectedRoute>
          } />
          <Route path="/dashboard" element={
            <ProtectedRoute><Dashboard /></ProtectedRoute>
          } />
          <Route path="/settings" element={
            <ProtectedRoute><Settings /></ProtectedRoute>
          } />
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </BrowserRouter>
      <Toaster position="top-right" theme="dark" />
    </AuthProvider>
  )
}
ProtectedRoute component:
typescript// If loading: centred spinner
// If no user: <Navigate to="/login" replace />
// If user but no config row exists: <Navigate to="/connect" replace />
// Otherwise: render children
// Check config existence with: supabase.from('config').select('id').eq('owner_id', user.id).maybeSingle()

PHASE 9 — Auth pages
Login (src/pages/Login.tsx):

Dark card centred on #0F0F14 background
"Pulse" logo text top of card in primary purple
Email + password inputs
"Sign in" button (full width, primary)
"Forgot password?" link
"Don't have an account? Sign up" link
On error: inline error message below button
On success: navigate to /dashboard

Signup (src/pages/Signup.tsx):

Same card design
Name + email + password inputs
"Create account" button
"Already have an account? Sign in" link
On success: navigate to /connect

Forgot password (src/pages/ForgotPassword.tsx):

Email input
"Send reset link" button
Success state: "Check your email for a reset link"
Back to login link


PHASE 10 — Connect page
Route: /connect — shown when user has no config row.
typescript// Single card, centred
// Heading: "Connect your GitHub repository"
// Subheading: "Pulse syncs your issues and commits automatically."
// 
// Fields:
//   - Project name (text)
//   - GitHub repository (text, placeholder: "username/repository")
//   - GitHub personal access token (password input)
//
// Help text below token field:
//   "GitHub → Settings → Developer Settings → Personal Access Tokens → Fine-grained → repo:read"
//
// "Connect repository" button:
//   1. Validate fields not empty
//   2. Test GitHub API: GET https://api.github.com/repos/{owner}/{repo}
//      Authorization: Bearer {token}
//   3. If fails: show "Could not connect. Check your repository name and token."
//   4. If succeeds: save to config table, navigate to /dashboard
//   5. After navigating, trigger sync-github edge function in background (fire and forget)

PHASE 11 — Copy and adapt Pulse components
Now copy all Pulse component files from Drova into src/components/ and pages into src/pages/.
For every file, make exactly these replacements — nothing else:
Old importNew import@/integrations/supabase/client@/lib/supabase@/contexts/AuthContext@/contexts/AuthContext (same path, different file)@/lib/utils@/lib/utils (same path, recreated)@/components/layout/AppLayout@/components/layout/AppLayout (same path, recreated)@/components/ui/button@/components/ui/Button@/components/ui/input@/components/ui/Input@/components/ui/label@/components/ui/LabelPulseConfig from PulsePagePulseConfig from @/types/pulse
Remove all Drova role checks. The useAuth hook in the standalone app returns { user, session, loading, signIn, signUp, signOut } — no userRole, no isAdmin. Delete any code that references these.
Remove pulse_ prefix from all Supabase table names in queries:

pulse_bugs → bugs
pulse_commits → commits
pulse_error_events → error_events
pulse_config → config
pulse_detection_config → detection_config

Rename component files — remove Pulse prefix:

PulseBugBoard.tsx → BugBoard.tsx
PulseBugCard.tsx → BugCard.tsx
PulseHealthScore.tsx → HealthScore.tsx
etc.

Update all internal imports between components to match the new filenames.

PHASE 12 — Edge functions
Copy all edge functions from Drova into supabase/functions/, removing the pulse- prefix.
In every function:

Update all table names (remove pulse_ prefix)
Verify Supabase client is initialised with Deno.env.get('SUPABASE_URL') and Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
Verify Anthropic API key is read from Deno.env.get('ANTHROPIC_API_KEY')

Functions to copy and rename:

pulse-sync-github → sync-github
pulse-analyse-bug → analyse-bug
pulse-receive-error → receive-error
pulse-generate-prompt → generate-prompt
pulse-deploy-monitor → deploy-monitor


PHASE 13 — Dashboard page
Create src/pages/Dashboard.tsx:
typescript// Wraps AppLayout with title="Dashboard"
// Actions: SyncGitHub button + AddBug button + InstallTracker button
// Main content: BugBoard component
// On mount: fetch bugs from Supabase for current user
// Pass bugs and refresh callback down to BugBoard

PHASE 14 — Settings page
Create src/pages/Settings.tsx with three sections:
GitHub connection:

Display current config.github_owner/config.github_repo
Re-enter token field (masked, shows asterisks)
"Test connection" button
"Sync now" button — calls sync-github edge function

Error tracker:
Add to your app before </body>:

<script
  src="https://your-pulse-domain.vercel.app/tracker.js"
  data-project="{user.id}"
  data-endpoint="https://{supabase-project-ref}.supabase.co/functions/v1/receive-error">
</script>
Copy button for the snippet. The Supabase URL comes from import.meta.env.VITE_SUPABASE_URL.
Detection config:

Toggle: auto-analyse new errors
Toggle: auto-analyse spikes
Number input: spike threshold
Number input: spike window (minutes)
Select: minimum severity

Save button — updates detection_config row for current user.

PHASE 15 — Tracker.js
Copy public/pulse-tracker.js to public/tracker.js.
No changes needed to the tracker logic. The data-endpoint is provided by the developer when they install it — it's not hardcoded.

PHASE 16 — Environment variables
Create .env.local:
VITE_SUPABASE_URL=https://your-new-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
Add to .gitignore:
.env.local
.env
supabase/.env
For edge functions, set in Supabase dashboard → Edge Functions → Secrets:
ANTHROPIC_API_KEY
SUPABASE_SERVICE_ROLE_KEY

PHASE 17 — Definition of done

 npm run build completes with zero errors
 Zero imports from Drova anywhere in the codebase — run grep -r "integrations/supabase\|@/contexts/Auth\|AppLayout" src/ and confirm no results
 Zero references to pulse_ prefixed tables — run grep -r "pulse_bugs\|pulse_commits\|pulse_config" src/ supabase/ and confirm no results
 New user can sign up, connect GitHub, and see bugs in under 5 minutes
 Bug analysis triggers automatically on new errors
 "Fix it →" button works and shows diff
 Tracker.js installed in another app sends errors as bug cards
 Settings page saves GitHub token and detection config correctly
 RLS verified — query bugs from another user's owner_id returns empty
 No console errors on any page
 App works at 1280px and is usable at 768px