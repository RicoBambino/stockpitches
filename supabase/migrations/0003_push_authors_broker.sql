-- Phone notifications, author accounts and read-only broker links. Run after 0002.
-- Everything here is reached through the site's own server and nothing else: no policy and no grant is
-- given to signed-in readers, because these rows hold push addresses, broker secrets and proof codes.
-- Safe to run more than once.

-- ---------------------------------------------------------------------------------------------
-- Phone notifications: one row for each browser or phone that said yes
-- ---------------------------------------------------------------------------------------------

create table if not exists stockpitches.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null check (char_length(endpoint) <= 1000),
  p256dh text not null check (char_length(p256dh) <= 200),
  auth text not null check (char_length(auth) <= 100),
  created_at timestamptz not null default now(),
  constraint push_subscriptions_endpoint_key unique (endpoint)
);
create index if not exists push_subscriptions_user_idx on stockpitches.push_subscriptions (user_id);

-- Kept apart from email, so either one can fail without silencing the other.
create table if not exists stockpitches.push_deliveries (
  user_id uuid not null references auth.users(id) on delete cascade,
  event_key text not null,
  sent_at timestamptz not null default now(),
  constraint push_deliveries_user_event_key unique (user_id, event_key)
);

-- ---------------------------------------------------------------------------------------------
-- Author accounts. Nothing in these tables is read when a call is scored.
-- ---------------------------------------------------------------------------------------------

create table if not exists stockpitches.author_owners (
  id uuid primary key default gen_random_uuid(),
  author_slug text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  -- Placed by the author on their own site, which is how we know it is them.
  proof_code text not null,
  proof_url text,
  created_at timestamptz not null default now(),
  verified_at timestamptz,
  constraint author_owners_author_user_key unique (author_slug, user_id)
);
create unique index if not exists author_owners_verified_key
  on stockpitches.author_owners (author_slug) where verified_at is not null;
create index if not exists author_owners_user_idx on stockpitches.author_owners (user_id);

create table if not exists stockpitches.author_notes (
  id uuid primary key default gen_random_uuid(),
  author_slug text not null,
  call_id text not null,
  kind text not null check (kind in ('reply', 'exit', 'claim')),
  -- The claim a verdict is about, or empty.
  claim_id text not null default '',
  body text not null default '' check (char_length(body) <= 600),
  verdict text check (verdict in ('right', 'wrong')),
  sold_on date,
  -- What someone wrote leaves with their account.
  written_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  hidden_at timestamptz,
  constraint author_notes_one_each unique (author_slug, call_id, kind, claim_id)
);

-- ---------------------------------------------------------------------------------------------
-- Broker links
-- ---------------------------------------------------------------------------------------------

create table if not exists stockpitches.broker_links (
  user_id uuid primary key references auth.users(id) on delete cascade,
  -- Our own random name for the reader at the broker service. It says nothing about who they are.
  service_user_id text not null,
  -- Encrypted by the site before it is stored. The key is never in the database.
  service_secret text not null,
  created_at timestamptz not null default now(),
  last_synced_at timestamptz
);

-- ---------------------------------------------------------------------------------------------
-- Access
-- ---------------------------------------------------------------------------------------------

do $$
declare
  item text;
begin
  foreach item in array array['push_subscriptions', 'push_deliveries', 'author_owners', 'author_notes', 'broker_links'] loop
    execute format('alter table stockpitches.%I enable row level security', item);
    execute format('revoke all on stockpitches.%I from public, anon, authenticated', item);
    execute format('grant all on stockpitches.%I to service_role', item);
  end loop;
end;
$$;
