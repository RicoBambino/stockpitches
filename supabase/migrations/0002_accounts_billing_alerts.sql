-- Accounts, billing, alerts, weekly email and API keys. This project also serves another live app, so
-- nothing outside the `stockpitches` schema is created or changed, and none of its users are copied:
-- a profile is made by the site when somebody signs in to StockPitches.
-- Safe to run more than once, and on a database where some of these tables were created by hand.

create schema if not exists stockpitches;

-- ---------------------------------------------------------------------------------------------
-- Tables the engine writes to
-- ---------------------------------------------------------------------------------------------

create table if not exists stockpitches.insider_trades (
  id text primary key,
  company_id text not null references stockpitches.companies(id) on delete cascade,
  insider_name text not null,
  insider_role text not null default '',
  transaction_date date not null,
  transaction_type text not null check (transaction_type in ('buy', 'sell')),
  shares numeric(18,4) not null default 0,
  price_per_share numeric(14,4),
  value_usd numeric(18,2) not null default 0,
  filing_url text not null default '',
  accession_number text not null,
  created_at timestamptz not null default now()
);
alter table stockpitches.insider_trades add column if not exists price_per_share numeric(14,4);

-- The engine upserts on these three columns, which needs a matching unique index.
create unique index if not exists insider_trades_filing_key
  on stockpitches.insider_trades (accession_number, transaction_date, transaction_type);
create index if not exists insider_trades_company_idx
  on stockpitches.insider_trades (company_id, transaction_date desc);

create table if not exists stockpitches.engine_runs (
  id text primary key,
  trigger_source text not null default 'manual',
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  status text not null default 'completed',
  sources_scanned integer not null default 0,
  pitches_discovered integer not null default 0,
  pitches_inserted integer not null default 0,
  prices_updated integer not null default 0,
  scores_recomputed integer not null default 0,
  duration_ms integer not null default 0,
  log_summary text not null default '',
  details jsonb not null default '[]'::jsonb
);
alter table stockpitches.engine_runs add column if not exists details jsonb not null default '[]'::jsonb;

-- ---------------------------------------------------------------------------------------------
-- Billing
-- ---------------------------------------------------------------------------------------------

alter table stockpitches.profiles add column if not exists plan text;
alter table stockpitches.profiles add column if not exists billing_interval text;
alter table stockpitches.profiles add column if not exists price_cents integer;
alter table stockpitches.profiles add column if not exists current_period_end timestamptz;
alter table stockpitches.profiles add column if not exists trial_ends_at timestamptz;
alter table stockpitches.profiles add column if not exists trial_used_at timestamptz;
alter table stockpitches.profiles add column if not exists cancel_at_period_end boolean not null default false;
alter table stockpitches.profiles add column if not exists has_payment_method boolean not null default false;
-- When we last read the subscription from Stripe. Stops a slow, older read from overwriting a newer one.
alter table stockpitches.profiles add column if not exists subscription_synced_at timestamptz;
-- Holds a founding seat while its checkout page is open.
alter table stockpitches.profiles add column if not exists founding_reserved_until timestamptz;

create index if not exists profiles_founding_idx on stockpitches.profiles (plan) where plan = 'founding';

create table if not exists stockpitches.stripe_events (
  event_id text primary key,
  event_type text not null
);
alter table stockpitches.stripe_events add column if not exists received_at timestamptz not null default now();
-- Null until the event has been handled, so a failed one is picked up again when Stripe retries.
alter table stockpitches.stripe_events add column if not exists completed_at timestamptz;
alter table stockpitches.stripe_events add column if not exists attempts integer not null default 0;
alter table stockpitches.stripe_events add column if not exists last_error text;

-- ---------------------------------------------------------------------------------------------
-- What a reader owns
-- ---------------------------------------------------------------------------------------------

create table if not exists stockpitches.user_portfolios (
  user_id uuid primary key references auth.users(id) on delete cascade,
  doc jsonb not null default '{"positions": [], "theses": [], "follows": []}'::jsonb,
  updated_at timestamptz not null default now(),
  constraint user_portfolios_doc_shape check (jsonb_typeof(doc) = 'object' and octet_length(doc::text) <= 1000000)
);

create table if not exists stockpitches.alert_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  instant_alerts boolean not null default false,
  weekly_digest boolean not null default false,
  -- Nothing that happened before this moment is ever emailed.
  instant_alerts_since timestamptz,
  unsubscribe_token text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  last_digest_on date,
  updated_at timestamptz not null default now()
);
create unique index if not exists alert_preferences_unsubscribe_key
  on stockpitches.alert_preferences (unsubscribe_token);

create table if not exists stockpitches.alert_deliveries (
  user_id uuid not null references auth.users(id) on delete cascade,
  event_key text not null,
  sent_at timestamptz not null default now(),
  constraint alert_deliveries_user_event_key unique (user_id, event_key)
);

create table if not exists stockpitches.api_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  key_hash text not null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
alter table stockpitches.api_keys add column if not exists name text not null default '';
alter table stockpitches.api_keys add column if not exists prefix text not null default '';
alter table stockpitches.api_keys add column if not exists last_used_at timestamptz;
alter table stockpitches.api_keys add column if not exists revoked_at timestamptz;
alter table stockpitches.api_keys drop constraint if exists api_keys_user_id_fkey;
alter table stockpitches.api_keys add constraint api_keys_user_id_fkey
  foreign key (user_id) references auth.users(id) on delete cascade;
create unique index if not exists api_keys_key_hash_key on stockpitches.api_keys (key_hash);
create index if not exists api_keys_user_idx on stockpitches.api_keys (user_id);

create table if not exists stockpitches.api_key_usage (
  key_id uuid not null references stockpitches.api_keys(id) on delete cascade,
  day date not null,
  requests integer not null default 0,
  primary key (key_id, day)
);

-- ---------------------------------------------------------------------------------------------
-- Weekly email
-- ---------------------------------------------------------------------------------------------

create table if not exists stockpitches.newsletter_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  confirmed boolean not null default false,
  verification_token text,
  created_at timestamptz not null default now()
);
alter table stockpitches.newsletter_subscribers add column if not exists frequency text not null default 'weekly';
alter table stockpitches.newsletter_subscribers add column if not exists confirmed_at timestamptz;
alter table stockpitches.newsletter_subscribers add column if not exists unsubscribed_at timestamptz;
alter table stockpitches.newsletter_subscribers add column if not exists last_sent_at timestamptz;
alter table stockpitches.newsletter_subscribers add column if not exists last_digest_on date;
-- A keyed hash of the signup address, never the address itself. Only used to slow down abuse.
alter table stockpitches.newsletter_subscribers add column if not exists signup_ip_hash text;
alter table stockpitches.newsletter_subscribers add column if not exists unsubscribe_token text not null
  default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
alter table stockpitches.newsletter_subscribers alter column verification_token drop not null;
create unique index if not exists newsletter_subscribers_email_key
  on stockpitches.newsletter_subscribers (email);
create unique index if not exists newsletter_subscribers_unsubscribe_key
  on stockpitches.newsletter_subscribers (unsubscribe_token);
create index if not exists newsletter_subscribers_ip_idx
  on stockpitches.newsletter_subscribers (signup_ip_hash, last_sent_at);

-- ---------------------------------------------------------------------------------------------
-- Functions
-- ---------------------------------------------------------------------------------------------

create or replace function stockpitches.alert_preferences_stamp()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.instant_alerts and (tg_op = 'INSERT' or not old.instant_alerts) then
    new.instant_alerts_since := now();
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create or replace trigger alert_preferences_stamp
  before insert or update on stockpitches.alert_preferences
  for each row execute function stockpitches.alert_preferences_stamp();

-- Counting and reserving happen under one lock, so two people cannot both take the last seat.
create or replace function stockpitches.reserve_founding_seat(p_user_id uuid, p_seats integer, p_minutes integer)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  taken integer;
begin
  perform pg_catalog.pg_advisory_xact_lock(7205126150331);
  select count(*) into taken
  from stockpitches.profiles
  where id <> p_user_id
    and (
      (plan = 'founding' and subscription_status in ('active', 'trialing', 'past_due'))
      or founding_reserved_until > now()
    );
  if taken >= p_seats then
    return false;
  end if;
  update stockpitches.profiles
  set founding_reserved_until = now() + make_interval(mins => p_minutes)
  where id = p_user_id;
  return found;
end;
$$;

create or replace function stockpitches.count_api_request(p_key_id uuid)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  used integer;
begin
  insert into stockpitches.api_key_usage as u (key_id, day, requests)
  values (p_key_id, (now() at time zone 'utc')::date, 1)
  on conflict (key_id, day) do update set requests = u.requests + 1
  returning u.requests into used;
  update stockpitches.api_keys set last_used_at = now() where id = p_key_id;
  return used;
end;
$$;

-- Returns 'send' with a saved token, 'skip' when no email is due, or 'limited' for a busy connection.
create or replace function stockpitches.request_newsletter_confirmation(p_email text, p_ip_hash text)
returns table (outcome text, token text)
language plpgsql
set search_path = ''
as $$
declare
  fresh text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  saved text;
begin
  if p_ip_hash is not null and (
    select count(*) from stockpitches.newsletter_subscribers s
    where s.signup_ip_hash = p_ip_hash and s.last_sent_at > now() - interval '1 hour'
  ) >= 5 then
    return query select 'limited'::text, null::text;
    return;
  end if;

  insert into stockpitches.newsletter_subscribers as s (email, verification_token, last_sent_at, signup_ip_hash)
  values (lower(p_email), fresh, now(), p_ip_hash)
  on conflict (email) do update
    set verification_token = excluded.verification_token,
        last_sent_at = excluded.last_sent_at,
        signup_ip_hash = excluded.signup_ip_hash
    where not s.confirmed and (s.last_sent_at is null or s.last_sent_at < now() - interval '2 minutes')
  returning s.verification_token into saved;

  return query select case when saved is null then 'skip' else 'send' end, saved;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Access. Start from nothing, then grant only what a signed-in reader needs.
-- The site reads market and research data from its own snapshot, so the public key gets none of it:
-- those tables hold licensed prices and paid research.
-- ---------------------------------------------------------------------------------------------

do $$
declare
  item record;
begin
  for item in select tablename, policyname from pg_policies where schemaname = 'stockpitches' loop
    execute format('drop policy %I on stockpitches.%I', item.policyname, item.tablename);
  end loop;
  for item in select tablename from pg_tables where schemaname = 'stockpitches' loop
    execute format('alter table stockpitches.%I enable row level security', item.tablename);
  end loop;
end;
$$;

revoke all on schema stockpitches from public, anon, authenticated;
revoke all on all tables in schema stockpitches from public, anon, authenticated;
revoke all on all sequences in schema stockpitches from public, anon, authenticated;
revoke all on all functions in schema stockpitches from public, anon, authenticated;
alter default privileges in schema stockpitches revoke all on tables from anon, authenticated;
alter default privileges in schema stockpitches revoke all on sequences from anon, authenticated;
alter default privileges in schema stockpitches revoke all on functions from anon, authenticated;

grant usage on schema stockpitches to authenticated, service_role;
grant all on all tables in schema stockpitches to service_role;
grant all on all sequences in schema stockpitches to service_role;
grant execute on all functions in schema stockpitches to service_role;
alter default privileges in schema stockpitches grant all on tables to service_role;
alter default privileges in schema stockpitches grant all on sequences to service_role;

-- Plan, status, role and Stripe ids are readable by their owner and writable by nobody but the server.
grant select on stockpitches.profiles to authenticated;
grant update (full_name) on stockpitches.profiles to authenticated;
create policy "Readers see their own profile" on stockpitches.profiles
  for select to authenticated using ((select auth.uid()) = id);
create policy "Readers edit their own name" on stockpitches.profiles
  for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

-- Saving goes through the site, which checks the plan limits; a direct write would skip them.
grant select, delete on stockpitches.user_portfolios to authenticated;
create policy "Readers own their portfolio" on stockpitches.user_portfolios
  for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

grant select (user_id, instant_alerts, weekly_digest, instant_alerts_since, updated_at)
  on stockpitches.alert_preferences to authenticated;
grant insert (user_id, instant_alerts, weekly_digest) on stockpitches.alert_preferences to authenticated;
grant update (instant_alerts, weekly_digest) on stockpitches.alert_preferences to authenticated;
create policy "Readers own their email choices" on stockpitches.alert_preferences
  for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- The hash column is left out on purpose.
grant select (id, user_id, name, prefix, created_at, last_used_at, revoked_at)
  on stockpitches.api_keys to authenticated;
create policy "Readers see their own API keys" on stockpitches.api_keys
  for select to authenticated using ((select auth.uid()) = user_id);
