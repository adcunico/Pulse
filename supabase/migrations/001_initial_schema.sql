-- Profiles
create table profiles (
  id uuid references auth.users(id) primary key,
  email text,
  full_name text,
  plan text check (plan in ('free', 'pro', 'team')) default 'free',
  created_at timestamptz default now()
);

alter table profiles enable row level security;

create policy "owner only" on profiles
  using (id = auth.uid())
  with check (id = auth.uid());

-- Config
create table config (
  id uuid default gen_random_uuid() primary key,
  owner_id uuid references auth.users(id) unique,
  name text,
  github_owner text,
  github_repo text,
  github_token text,
  created_at timestamptz default now()
);

alter table config enable row level security;

create policy "owner only" on config
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

-- Bugs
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

alter table bugs enable row level security;

create policy "owner only" on bugs
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

-- Error events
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

alter table error_events enable row level security;

create policy "owner only" on error_events
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

-- Commits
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

alter table commits enable row level security;

create policy "owner only" on commits
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

-- Detection config
create table detection_config (
  id uuid default gen_random_uuid() primary key,
  owner_id uuid references auth.users(id) unique,
  auto_analyse_new_errors boolean default true,
  auto_analyse_spikes boolean default true,
  spike_threshold integer default 3,
  spike_window_minutes integer default 10,
  min_severity_for_auto text default 'medium'
);

alter table detection_config enable row level security;

create policy "owner only" on detection_config
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

-- Sprint items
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

alter table sprint_items enable row level security;

create policy "owner only" on sprint_items
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

-- Auto-create profile and detection_config on signup
create or replace function handle_new_user()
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
