-- ELITEComply — Shared Hospital-Wide Data (Universal Access for Authenticated Users)
-- Converts daily_snapshots, daily_snapshot_payloads, and import_batches from
-- strict per-user isolation to a single shared hospital-wide 45-day archive.
-- user_id is retained as an audit column recording who uploaded each record.
-- user_workspaces remains per-user for personal display name and preferences.

-- ---------------------------------------------------------------------------
-- 1. Replace per-user unique constraints with shared canonical constraints
-- ---------------------------------------------------------------------------
alter table public.daily_snapshots
  drop constraint if exists uq_daily_snapshots_user_date;

alter table public.daily_snapshots
  drop constraint if exists uq_daily_snapshots_date;
alter table public.daily_snapshots
  add constraint uq_daily_snapshots_date unique (snapshot_date);

alter table public.daily_snapshot_payloads
  drop constraint if exists uq_daily_snapshot_payloads_user_date;

alter table public.daily_snapshot_payloads
  drop constraint if exists uq_daily_snapshot_payloads_date;
alter table public.daily_snapshot_payloads
  add constraint uq_daily_snapshot_payloads_date unique (snapshot_date);

alter table public.import_batches
  drop constraint if exists uq_import_batches_user_batch;

alter table public.import_batches
  drop constraint if exists uq_import_batches_batch_id;
alter table public.import_batches
  add constraint uq_import_batches_batch_id unique (batch_id);

-- Shared ordering indexes
create index if not exists idx_daily_snapshots_date_desc
  on public.daily_snapshots (snapshot_date desc);

create index if not exists idx_import_batches_uploaded_desc
  on public.import_batches (uploaded_at desc);

-- ---------------------------------------------------------------------------
-- 2. Shared RLS policies for daily_snapshots
-- ---------------------------------------------------------------------------
drop policy if exists "daily_snapshots_select_own" on public.daily_snapshots;
drop policy if exists "daily_snapshots_insert_own" on public.daily_snapshots;
drop policy if exists "daily_snapshots_update_own" on public.daily_snapshots;
drop policy if exists "daily_snapshots_delete_own" on public.daily_snapshots;

drop policy if exists "daily_snapshots_select_authenticated" on public.daily_snapshots;
create policy "daily_snapshots_select_authenticated"
  on public.daily_snapshots for select
  to authenticated
  using (true);

drop policy if exists "daily_snapshots_insert_authenticated" on public.daily_snapshots;
create policy "daily_snapshots_insert_authenticated"
  on public.daily_snapshots for insert
  to authenticated
  with check (true);

drop policy if exists "daily_snapshots_update_authenticated" on public.daily_snapshots;
create policy "daily_snapshots_update_authenticated"
  on public.daily_snapshots for update
  to authenticated
  using (true)
  with check (true);

drop policy if exists "daily_snapshots_delete_authenticated" on public.daily_snapshots;
create policy "daily_snapshots_delete_authenticated"
  on public.daily_snapshots for delete
  to authenticated
  using (true);

-- ---------------------------------------------------------------------------
-- 3. Shared RLS policies for daily_snapshot_payloads
-- ---------------------------------------------------------------------------
drop policy if exists "daily_snapshot_payloads_select_own" on public.daily_snapshot_payloads;
drop policy if exists "daily_snapshot_payloads_insert_own" on public.daily_snapshot_payloads;
drop policy if exists "daily_snapshot_payloads_update_own" on public.daily_snapshot_payloads;
drop policy if exists "daily_snapshot_payloads_delete_own" on public.daily_snapshot_payloads;

drop policy if exists "daily_snapshot_payloads_select_authenticated" on public.daily_snapshot_payloads;
create policy "daily_snapshot_payloads_select_authenticated"
  on public.daily_snapshot_payloads for select
  to authenticated
  using (true);

drop policy if exists "daily_snapshot_payloads_insert_authenticated" on public.daily_snapshot_payloads;
create policy "daily_snapshot_payloads_insert_authenticated"
  on public.daily_snapshot_payloads for insert
  to authenticated
  with check (true);

drop policy if exists "daily_snapshot_payloads_update_authenticated" on public.daily_snapshot_payloads;
create policy "daily_snapshot_payloads_update_authenticated"
  on public.daily_snapshot_payloads for update
  to authenticated
  using (true)
  with check (true);

drop policy if exists "daily_snapshot_payloads_delete_authenticated" on public.daily_snapshot_payloads;
create policy "daily_snapshot_payloads_delete_authenticated"
  on public.daily_snapshot_payloads for delete
  to authenticated
  using (true);

-- ---------------------------------------------------------------------------
-- 4. Shared RLS policies for import_batches
-- ---------------------------------------------------------------------------
drop policy if exists "import_batches_select_own" on public.import_batches;
drop policy if exists "import_batches_insert_own" on public.import_batches;
drop policy if exists "import_batches_delete_own" on public.import_batches;

drop policy if exists "import_batches_select_authenticated" on public.import_batches;
create policy "import_batches_select_authenticated"
  on public.import_batches for select
  to authenticated
  using (true);

drop policy if exists "import_batches_insert_authenticated" on public.import_batches;
create policy "import_batches_insert_authenticated"
  on public.import_batches for insert
  to authenticated
  with check (true);

drop policy if exists "import_batches_delete_authenticated" on public.import_batches;
create policy "import_batches_delete_authenticated"
  on public.import_batches for delete
  to authenticated
  using (true);
