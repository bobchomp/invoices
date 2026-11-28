-- =====================================================================
-- Invoices app – database schema
-- Paste this whole file into the Supabase SQL Editor and click "Run".
-- It is safe to run more than once.
-- =====================================================================


-- ---------------------------------------------------------------------
-- Helper triggers
-- ---------------------------------------------------------------------

-- Every synced table has:
--   updated_at         – set by the client when the row is edited (used for last-write-wins)
--   server_updated_at  – set by the server on every write (used as the sync cursor)
create or replace function public.sync_touch()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'UPDATE' then
    -- Last write wins: ignore an update that is older than what we already have.
    if new.updated_at is not null and old.updated_at is not null
       and new.updated_at < old.updated_at then
      return old;
    end if;
    -- Never let a client move a row to another user.
    new.user_id := old.user_id;
    new.created_at := old.created_at;
  end if;
  if new.updated_at is null then
    new.updated_at := now();
  end if;
  new.server_updated_at := clock_timestamp();
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------

create table if not exists public.business_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  server_updated_at timestamptz not null default now(),
  deleted boolean not null default false,

  is_default boolean not null default false,
  name text not null default '',
  email text,
  phone text,
  website text,
  address text,
  company_number text,
  tax_number text,
  logo text,                                 -- small data: URL (png/jpeg)
  accent_color text not null default '#4f46e5',
  bank_details text,
  default_currency text not null default 'GBP',
  default_payment_terms_days integer not null default 30,
  default_notes text,
  default_footer text,

  email_from_name text,
  email_from_address text,
  email_reply_to text,
  invoice_email_subject text,
  invoice_email_body text,
  quote_email_subject text,
  quote_email_body text,
  reminder_email_subject text,
  reminder_email_body text,

  reminders_enabled boolean not null default true,
  reminder_offsets integer[] not null default '{-3,0,7,14}',
  reminder_attach_pdf boolean not null default true
);

create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  server_updated_at timestamptz not null default now(),
  deleted boolean not null default false,

  name text not null default '',
  contact_name text,
  email text,
  cc_emails text,
  phone text,
  address text,
  tax_number text,
  currency text,
  payment_terms_days integer,
  notes text
);

create table if not exists public.catalogue_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  server_updated_at timestamptz not null default now(),
  deleted boolean not null default false,

  name text not null default '',
  description text,
  unit text,
  unit_price numeric(14,2) not null default 0,
  tax_rate numeric(6,3) not null default 0
);

create table if not exists public.tax_rates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  server_updated_at timestamptz not null default now(),
  deleted boolean not null default false,

  name text not null default '',
  rate numeric(6,3) not null default 0
);

create table if not exists public.recurring_invoices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  server_updated_at timestamptz not null default now(),
  deleted boolean not null default false,

  name text not null default '',
  profile_id uuid references public.business_profiles(id),
  client_id uuid references public.clients(id),
  active boolean not null default true,
  frequency text not null default 'monthly' check (frequency in ('weekly','monthly','quarterly','yearly')),
  interval_count integer not null default 1 check (interval_count >= 1),
  next_issue_date date not null default current_date,
  end_date date,
  auto_send boolean not null default false,
  currency text not null default 'GBP',
  lines jsonb not null default '[]'::jsonb,
  notes text,
  footer text,
  payment_terms_days integer not null default 30,
  reminders_enabled boolean not null default true,
  last_run_date date
);

-- Invoices and quotes share one table (kind = 'invoice' | 'quote').
create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  server_updated_at timestamptz not null default now(),
  deleted boolean not null default false,

  kind text not null default 'invoice' check (kind in ('invoice','quote')),
  number text,                 -- assigned by the server, e.g. 2026-001 / Q2026-001
  year integer,
  sequence integer,
  status text not null default 'draft'
    check (status in ('draft','sent','partial','paid','void','accepted','declined','converted')),
  profile_id uuid references public.business_profiles(id),
  client_id uuid references public.clients(id),
  issue_date date not null default current_date,
  due_date date,               -- "valid until" for quotes
  currency text not null default 'GBP',
  lines jsonb not null default '[]'::jsonb,
  subtotal numeric(14,2) not null default 0,
  discount_total numeric(14,2) not null default 0,
  tax_total numeric(14,2) not null default 0,
  total numeric(14,2) not null default 0,
  amount_paid numeric(14,2) not null default 0,
  notes text,
  footer text,
  payment_terms_days integer,
  reminders_enabled boolean not null default true,
  sent_at timestamptz,
  paid_at timestamptz,
  quote_id uuid,               -- invoice created from this quote
  invoice_id uuid,             -- quote converted into this invoice
  recurring_id uuid references public.recurring_invoices(id) on delete set null
);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  server_updated_at timestamptz not null default now(),
  deleted boolean not null default false,

  document_id uuid not null references public.documents(id) on delete cascade,
  amount numeric(14,2) not null default 0,
  paid_on date not null default current_date,
  method text default 'Bank transfer',
  reference text,
  note text
);

-- Written only by the server (edge functions). Clients can read it.
create table if not exists public.email_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  server_updated_at timestamptz not null default now(),
  deleted boolean not null default false,

  document_id uuid references public.documents(id) on delete cascade,
  type text not null check (type in ('invoice','quote','reminder')),
  reminder_offset integer,
  to_email text,
  subject text,
  status text not null default 'sent' check (status in ('sent','failed')),
  provider_id text,
  error text
);

-- Per-user counters for document numbers. Not synced.
create table if not exists public.document_counters (
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  year integer not null,
  last_value integer not null default 0,
  primary key (user_id, kind, year)
);

-- ---------------------------------------------------------------------
-- Document numbering: [year]-[3 digits], resets every January.
-- Quotes use Q[year]-[3 digits].
-- ---------------------------------------------------------------------
create or replace function public.assign_document_number()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_year integer;
  v_next integer;
begin
  if tg_op = 'UPDATE' then
    -- Clients that were offline may send rows without a number: keep the server's.
    if new.number is null then
      new.number := old.number;
      new.year := old.year;
      new.sequence := old.sequence;
    end if;
    return new;
  end if;

  -- INSERT (an upsert of an existing row also fires this, so check first)
  if new.number is not null or exists (select 1 from public.documents d where d.id = new.id) then
    return new;
  end if;

  v_year := extract(year from coalesce(new.issue_date, current_date))::integer;

  insert into public.document_counters as c (user_id, kind, year, last_value)
  values (new.user_id, new.kind, v_year, 1)
  on conflict (user_id, kind, year) do update set last_value = c.last_value + 1
  returning last_value into v_next;

  new.year := v_year;
  new.sequence := v_next;
  new.number := case when new.kind = 'quote' then 'Q' else '' end
                || v_year::text || '-' || lpad(v_next::text, 3, '0');
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['business_profiles','clients','catalogue_items','tax_rates',
                           'recurring_invoices','documents','payments','email_log']
  loop
    execute format('drop trigger if exists %I_touch on public.%I', t, t);
    execute format('create trigger %I_touch before insert or update on public.%I
                    for each row execute function public.sync_touch()', t, t);
  end loop;
end $$;

drop trigger if exists documents_number on public.documents;
create trigger documents_number before insert or update on public.documents
  for each row execute function public.assign_document_number();

-- ---------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------
create index if not exists business_profiles_sync_idx on public.business_profiles (user_id, server_updated_at);
create index if not exists clients_sync_idx on public.clients (user_id, server_updated_at);
create index if not exists catalogue_items_sync_idx on public.catalogue_items (user_id, server_updated_at);
create index if not exists tax_rates_sync_idx on public.tax_rates (user_id, server_updated_at);
create index if not exists recurring_invoices_sync_idx on public.recurring_invoices (user_id, server_updated_at);
create index if not exists documents_sync_idx on public.documents (user_id, server_updated_at);
create index if not exists payments_sync_idx on public.payments (user_id, server_updated_at);
create index if not exists email_log_sync_idx on public.email_log (user_id, server_updated_at);
create index if not exists email_log_document_idx on public.email_log (document_id, type, reminder_offset);
create index if not exists documents_due_idx on public.documents (status, due_date) where kind = 'invoice' and not deleted;

-- ---------------------------------------------------------------------
-- Row level security: every user only ever sees their own rows.
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['business_profiles','clients','catalogue_items','tax_rates',
                           'recurring_invoices','documents','payments']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "own rows" on public.%I', t);
    execute format('create policy "own rows" on public.%I for all to authenticated
                    using (user_id = (select auth.uid()))
                    with check (user_id = (select auth.uid()))', t);
  end loop;
end $$;

alter table public.email_log enable row level security;
drop policy if exists "read own email log" on public.email_log;
create policy "read own email log" on public.email_log for select to authenticated
  using (user_id = (select auth.uid()));

alter table public.document_counters enable row level security;
-- (no policies: only the numbering trigger, which runs as the table owner, touches it)
