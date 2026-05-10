-- Extra bug fields for regression tracking
alter table bugs
  add column if not exists discarded_at timestamptz,
  add column if not exists is_regression boolean default false,
  add column if not exists regressed_from_bug_id uuid references bugs(id) on delete set null,
  add column if not exists regressed_from_resolved_at timestamptz;

-- Error budget fields on detection_config
alter table detection_config
  add column if not exists daily_error_budget integer default 10,
  add column if not exists weekly_error_budget integer default 50,
  add column if not exists monthly_error_budget integer default 150;

-- Health scores table
create table if not exists health_scores (
  id uuid default gen_random_uuid() primary key,
  owner_id uuid references auth.users(id) on delete cascade,
  score integer not null,
  error_rate_score integer default 0,
  resolution_score integer default 0,
  recurring_score integer default 0,
  commit_quality_score integer default 0,
  error_count_7d integer default 0,
  error_count_prev_7d integer default 0,
  bugs_resolved_7d integer default 0,
  avg_resolution_hours integer default 0,
  recurring_count integer default 0,
  calculated_at timestamptz default now()
);

alter table health_scores enable row level security;

create policy "owner only" on health_scores
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());
