-- OAuth Navigator initial schema. Runs on Supabase Postgres or any Postgres >= 14.
create extension if not exists pgcrypto;

create table if not exists apps (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  website_url text,
  developer_portal_url text,
  logo_url text,
  category text not null default 'Uncategorized',
  oauth_supported text not null default 'unknown' check (oauth_supported in ('supported','unsupported','unknown')),
  managed_oauth_status text not null default 'unknown' check (managed_oauth_status in ('available','unavailable','unknown')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists guides (
  id uuid primary key default gen_random_uuid(),
  app_id uuid not null references apps(id) on delete cascade,
  -- Unique, permanent, shareable. Every version gets its own slug; `<app>` points at the latest.
  slug text not null unique,
  version integer not null,
  status text not null default 'published' check (status in ('published','partial','superseded')),
  is_latest boolean not null default true,
  use_case text not null,
  distribution_type text not null check (distribution_type in ('internal','public','marketplace','unspecified')),
  requested_scopes text[] not null default '{}',
  -- Normalised key used to decide if an existing guide satisfies a new request.
  context_key text not null,
  difficulty_score numeric(5,1),
  difficulty_label text not null,
  difficulty_breakdown jsonb not null,
  active_setup_effort jsonb not null,
  time_to_test_connection jsonb not null,
  approval_wait jsonb not null,
  time_to_production jsonb not null,
  approval_requirements jsonb not null,
  guide_content_json jsonb not null,
  evidence_coverage numeric(5,1) not null,
  generated_by text not null check (generated_by in ('manual_research','ai_pipeline')),
  last_verified_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (app_id, context_key, version)
);
create index if not exists guides_app_latest_idx on guides (app_id, context_key) where is_latest;
create index if not exists guides_label_idx on guides (difficulty_label);
create index if not exists guides_verified_idx on guides (last_verified_at desc);

create table if not exists sources (
  id uuid primary key default gen_random_uuid(),
  guide_id uuid not null references guides(id) on delete cascade,
  source_key text not null,           -- e.g. S1, referenced from guide content
  title text not null,
  url text not null,
  source_type text not null,
  retrieved_excerpt text,
  accessed_at timestamptz not null,
  unique (guide_id, source_key)
);
create index if not exists sources_guide_idx on sources (guide_id);

create table if not exists research_runs (
  id uuid primary key default gen_random_uuid(),
  query text not null,
  use_case text,
  distribution_type text not null default 'unspecified',
  requested_permissions text[] not null default '{}',
  app_id uuid references apps(id) on delete set null,
  guide_id uuid references guides(id) on delete set null,
  refresh_of_slug text,
  status text not null default 'queued'
    check (status in ('queued','running','needs_input','completed','partial','failed','unsupported')),
  current_stage text not null default 'discovery',
  -- Accumulated, non-secret intermediate state between stages (discovery output, notes, retrieved sources).
  state jsonb not null default '{}'::jsonb,
  -- Simple lease to prevent two requests from executing the same stage concurrently.
  locked_until timestamptz,
  attempt integer not null default 0,
  error_message text,
  requester_hash text,
  started_at timestamptz not null default now(),
  completed_at timestamptz
);
create index if not exists research_runs_started_idx on research_runs (started_at desc);
create index if not exists research_runs_requester_idx on research_runs (requester_hash, started_at desc);

create table if not exists research_events (
  id bigserial primary key,
  research_run_id uuid not null references research_runs(id) on delete cascade,
  stage text not null,
  action text not null,
  status text not null check (status in ('started','completed','blocked','failed','info','warning')),
  source_url text,
  observation text,
  human_action text,
  created_at timestamptz not null default now()
);
create index if not exists research_events_run_idx on research_events (research_run_id, id);

-- Supabase: enable RLS and allow anonymous READ of public guide data only.
-- The app connects server-side with a privileged connection string; browsers never talk to the DB.
alter table apps enable row level security;
alter table guides enable row level security;
alter table sources enable row level security;
alter table research_runs enable row level security;
alter table research_events enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where policyname = 'public read apps') then
    create policy "public read apps" on apps for select using (true);
    create policy "public read guides" on guides for select using (true);
    create policy "public read sources" on sources for select using (true);
  end if;
end $$;
