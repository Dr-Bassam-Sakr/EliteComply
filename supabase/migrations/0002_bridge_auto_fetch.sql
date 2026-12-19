-- ELITEComply — Android Bridge Auto-Fetch Schema & Storage Bucket
-- Supports shared hospital-wide 6-hour Occupancy .xlsx exports from on-prem Power BI,
-- remote schedule adjustment, SHA-256 deduplication, and 45-day rolling retention.

-- ---------------------------------------------------------------------------
-- 1. Bridge Sync Control & Heartbeat (singleton row: id = 'default')
-- ---------------------------------------------------------------------------
create table if not exists public.bridge_sync_config (
  id text primary key default 'default' check (id = 'default'),
  enabled boolean not null default true,
  schedule_hours integer[] not null default '{0,6,12,18}'
    check (
      array_length(schedule_hours, 1) between 1 and 24
      and schedule_hours <@ array[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23]
    ),
  retention_days integer not null default 45 check (retention_days between 1 and 90),
  run_now_request_id bigint not null default 0 check (run_now_request_id >= 0),
  last_heartbeat_at timestamptz,
  last_fetch_at timestamptz,
  last_status text not null default 'idle' check (char_length(last_status) <= 64),
  last_error text,
  runner_id text,
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_bridge_sync_config_updated_at on public.bridge_sync_config;
create trigger trg_bridge_sync_config_updated_at
  before update on public.bridge_sync_config
  for each row execute function public.set_updated_at();

insert into public.bridge_sync_config (id, enabled, schedule_hours, retention_days)
values ('default', true, '{0,6,12,18}', 45)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- 2. Shared Hospital-Wide Auto-Fetched Occupancy Feeds (45-day rolling log)
-- ---------------------------------------------------------------------------
create table if not exists public.bridge_occupancy_feeds (
  id uuid primary key default gen_random_uuid(),
  cairo_date date not null,
  slot_label text not null check (char_length(slot_label) between 1 and 32),
  storage_bucket text not null default 'occupancy-exports' check (char_length(storage_bucket) between 1 and 64),
  storage_path text not null unique check (char_length(storage_path) between 1 and 256),
  file_name text not null check (char_length(file_name) between 1 and 200),
  sha256 text not null check (char_length(sha256) = 64),
  byte_size integer not null check (byte_size >= 0),
  row_count integer not null default 0 check (row_count >= 0),
  column_mode text not null default 'elite_comply'
    check (column_mode in ('elite_comply', 'standard_40', 'fallback_visual')),
  status text not null default 'ready'
    check (status in ('ready', 'unchanged', 'failed')),
  error_message text,
  fetched_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists idx_bridge_occupancy_feeds_date_fetched
  on public.bridge_occupancy_feeds (cairo_date desc, fetched_at desc);

create index if not exists idx_bridge_occupancy_feeds_sha256
  on public.bridge_occupancy_feeds (sha256);

-- ---------------------------------------------------------------------------
-- 3. Row-Level Security (Shared Hospital-Wide Read for Authenticated Users)
--    Bridge writes with service_role key (bypasses RLS).
-- ---------------------------------------------------------------------------
alter table public.bridge_sync_config enable row level security;
alter table public.bridge_occupancy_feeds enable row level security;

drop policy if exists "bridge_sync_config_select_authenticated" on public.bridge_sync_config;
create policy "bridge_sync_config_select_authenticated"
  on public.bridge_sync_config for select
  to authenticated
  using (true);

drop policy if exists "bridge_sync_config_update_authenticated" on public.bridge_sync_config;
create policy "bridge_sync_config_update_authenticated"
  on public.bridge_sync_config for update
  to authenticated
  using (true)
  with check (true);

drop policy if exists "bridge_occupancy_feeds_select_authenticated" on public.bridge_occupancy_feeds;
create policy "bridge_occupancy_feeds_select_authenticated"
  on public.bridge_occupancy_feeds for select
  to authenticated
  using (true);

grant select, update on public.bridge_sync_config to authenticated;
grant select on public.bridge_occupancy_feeds to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Private Storage Bucket for Raw Occupancy .xlsx Snapshots
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'occupancy-exports',
  'occupancy-exports',
  false,
  20971520, -- 20 MB max per export
  array[
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/octet-stream'
  ]
)
on conflict (id) do nothing;

drop policy if exists "occupancy_exports_select_authenticated" on storage.objects;
create policy "occupancy_exports_select_authenticated"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'occupancy-exports');
