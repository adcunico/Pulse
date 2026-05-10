-- Drop the simple sprint_items from 001 and replace with sprint-aware schema
drop table if exists sprint_items;

-- Sprints
create table sprints (
  id uuid default gen_random_uuid() primary key,
  owner_id uuid references auth.users(id) on delete cascade,
  name text not null,
  start_date date not null,
  end_date date not null,
  summary text,
  velocity_assessment text,
  total_estimated_hours numeric default 0,
  buffer_hours numeric default 0,
  status text check (status in ('active', 'completed')) default 'active',
  created_at timestamptz default now()
);

alter table sprints enable row level security;

create policy "owner only" on sprints
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

-- Sprint items (linked to a sprint)
create table sprint_items (
  id uuid default gen_random_uuid() primary key,
  sprint_id uuid references sprints(id) on delete cascade,
  owner_id uuid references auth.users(id) on delete cascade,
  bug_id uuid references bugs(id) on delete set null,
  type text check (type in ('bug_fix', 'feature', 'buffer', 'debt')) default 'bug_fix',
  title text not null,
  description text,
  estimated_hours numeric default 0,
  priority integer default 0,
  status text check (status in ('todo', 'done')) default 'todo',
  rationale text,
  created_at timestamptz default now()
);

alter table sprint_items enable row level security;

create policy "owner only" on sprint_items
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());
