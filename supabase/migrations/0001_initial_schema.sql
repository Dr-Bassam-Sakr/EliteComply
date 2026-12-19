-- ELITEComply — Supabase Postgres Schema & Row-Level Security
-- Migrated from Firebase/Firestore (rolling 45-day inpatient audit archive)

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. Helper trigger for updated_at timestamps
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. User Workspaces (hospital metadata & governance settings)
-- ---------------------------------------------------------------------------
create table if not exists public.user_workspaces (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Hospital Auditor' check (char_length(display_name) <= 120),
  hospital_name_en text not null default 'Elite Hospital' check (char_length(hospital_name_en) <= 160),
  hospital_name_ar text not null default 'مستشفى إيليت' check (char_length(hospital_name_ar) <= 160),
  vte_start_rule text not null default 'next_day' check (vte_start_rule in ('next_day', 'admission_day')),
  retention_days integer not null default 45 check (retention_days between 1 and 45),
  overall_compliance_target numeric(5, 2) not null default 90 check (overall_compliance_target between 0 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_user_workspaces_updated_at on public.user_workspaces;
create trigger trg_user_workspaces_updated_at
  before update on public.user_workspaces
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 3. Daily Snapshots (lightweight 45-day KPI headers for calendar & trends)
-- ---------------------------------------------------------------------------
create table if not exists public.daily_snapshots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  snapshot_date date not null,
  batch_id text not null check (char_length(batch_id) between 1 and 128),
  file_name text not null default '' check (char_length(file_name) <= 200),
  uploaded_at timestamptz not null default now(),
  total_rows_parsed integer not null default 0 check (total_rows_parsed between 0 and 20000),
  core_inpatient_count integer not null default 0 check (core_inpatient_count between 0 and 5000),
  excluded_count integer not null default 0 check (excluded_count between 0 and 5000),
  patient_keys text[] not null default '{}',
  metrics_next_day jsonb not null default '{}'::jsonb,
  metrics_admission_day jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uq_daily_snapshots_user_date unique (user_id, snapshot_date)
);

create index if not exists idx_daily_snapshots_user_date_desc
  on public.daily_snapshots (user_id, snapshot_date desc);

drop trigger if exists trg_daily_snapshots_updated_at on public.daily_snapshots;
create trigger trg_daily_snapshots_updated_at
  before update on public.daily_snapshots
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 4. Daily Snapshot Payloads (full BedOccupancyRecord[] fetched on demand)
-- ---------------------------------------------------------------------------
create table if not exists public.daily_snapshot_payloads (
  snapshot_id uuid primary key references public.daily_snapshots(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  snapshot_date date not null,
  records jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  constraint uq_daily_snapshot_payloads_user_date unique (user_id, snapshot_date)
);

create index if not exists idx_daily_snapshot_payloads_user_date
  on public.daily_snapshot_payloads (user_id, snapshot_date);

drop trigger if exists trg_daily_snapshot_payloads_updated_at on public.daily_snapshot_payloads;
create trigger trg_daily_snapshot_payloads_updated_at
  before update on public.daily_snapshot_payloads
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 5. Import Batches (immutable upload audit history, pruned after 45 days)
-- ---------------------------------------------------------------------------
create table if not exists public.import_batches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  batch_id text not null check (char_length(batch_id) between 1 and 128),
  report_type text not null check (report_type in ('bed_occupancy', 'discharge', 'drg')),
  cadence text not null check (cadence in ('daily', 'weekly', 'monthly')),
  file_name text not null default '' check (char_length(file_name) <= 200),
  reporting_period_start date,
  reporting_period_end date,
  uploaded_at timestamptz not null default now(),
  total_rows_parsed integer not null default 0 check (total_rows_parsed between 0 and 20000),
  inpatient_core_rows integer not null default 0 check (inpatient_core_rows between 0 and 20000),
  excluded_rows integer not null default 0 check (excluded_rows between 0 and 20000),
  header_row_number integer not null default 3 check (header_row_number between 1 and 20),
  created_at timestamptz not null default now(),
  constraint uq_import_batches_user_batch unique (user_id, batch_id)
);

create index if not exists idx_import_batches_user_uploaded_desc
  on public.import_batches (user_id, uploaded_at desc);

-- ---------------------------------------------------------------------------
-- 6. Row-Level Security (RLS) — strict per-user isolation
-- ---------------------------------------------------------------------------
alter table public.user_workspaces enable row level security;
alter table public.daily_snapshots enable row level security;
alter table public.daily_snapshot_payloads enable row level security;
alter table public.import_batches enable row level security;

-- user_workspaces policies
drop policy if exists "user_workspaces_select_own" on public.user_workspaces;
create policy "user_workspaces_select_own"
  on public.user_workspaces for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "user_workspaces_insert_own" on public.user_workspaces;
create policy "user_workspaces_insert_own"
  on public.user_workspaces for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "user_workspaces_update_own" on public.user_workspaces;
create policy "user_workspaces_update_own"
  on public.user_workspaces for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "user_workspaces_delete_own" on public.user_workspaces;
create policy "user_workspaces_delete_own"
  on public.user_workspaces for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- daily_snapshots policies
drop policy if exists "daily_snapshots_select_own" on public.daily_snapshots;
create policy "daily_snapshots_select_own"
  on public.daily_snapshots for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "daily_snapshots_insert_own" on public.daily_snapshots;
create policy "daily_snapshots_insert_own"
  on public.daily_snapshots for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "daily_snapshots_update_own" on public.daily_snapshots;
create policy "daily_snapshots_update_own"
  on public.daily_snapshots for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "daily_snapshots_delete_own" on public.daily_snapshots;
create policy "daily_snapshots_delete_own"
  on public.daily_snapshots for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- daily_snapshot_payloads policies
drop policy if exists "daily_snapshot_payloads_select_own" on public.daily_snapshot_payloads;
create policy "daily_snapshot_payloads_select_own"
  on public.daily_snapshot_payloads for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "daily_snapshot_payloads_insert_own" on public.daily_snapshot_payloads;
create policy "daily_snapshot_payloads_insert_own"
  on public.daily_snapshot_payloads for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "daily_snapshot_payloads_update_own" on public.daily_snapshot_payloads;
create policy "daily_snapshot_payloads_update_own"
  on public.daily_snapshot_payloads for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "daily_snapshot_payloads_delete_own" on public.daily_snapshot_payloads;
create policy "daily_snapshot_payloads_delete_own"
  on public.daily_snapshot_payloads for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- import_batches policies (append + prune only; no updates)
drop policy if exists "import_batches_select_own" on public.import_batches;
create policy "import_batches_select_own"
  on public.import_batches for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "import_batches_insert_own" on public.import_batches;
create policy "import_batches_insert_own"
  on public.import_batches for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "import_batches_delete_own" on public.import_batches;
create policy "import_batches_delete_own"
  on public.import_batches for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- Explicit role grants for Supabase Data API
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.user_workspaces to authenticated;
grant select, insert, update, delete on public.daily_snapshots to authenticated;
grant select, insert, update, delete on public.daily_snapshot_payloads to authenticated;
grant select, insert, delete on public.import_batches to authenticated;
