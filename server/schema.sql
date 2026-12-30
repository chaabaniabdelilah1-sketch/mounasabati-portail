-- MOUNASABATI, espace prestataire. Safe to run again: it only creates what is missing.
create table if not exists providers (
  id text primary key, slug text not null unique, name text not null, logo_url text not null, cover_url text not null, category text not null, categories jsonb not null,
  description text not null, city text not null, address text not null, phone text not null, whatsapp text not null, email text not null, website text not null, instagram text not null, facebook text not null,
  hours jsonb not null, status text not null check (status in ('active','suspended')), verification text not null check (verification in ('not_submitted','under_review','verified','more_documents','rejected')),
  verification_note text not null, email_verified boolean not null, phone_verified boolean not null, prefs jsonb not null, is_demo boolean not null, created_at timestamptz not null
);
create table if not exists users (
  id text primary key, email text not null unique, password_hash text not null, name text not null, role text not null check (role in ('provider','admin')),
  provider_id text references providers on delete cascade, locale text not null, reset_hash text not null, reset_expires timestamptz, created_at timestamptz not null,
  check ((role = 'provider') = (provider_id is not null))
);
create table if not exists sessions (id text primary key, user_id text not null references users on delete cascade, expires_at timestamptz not null);
create table if not exists services (
  id text primary key, provider_id text not null references providers on delete cascade, title text not null, category text not null, description text not null, cover_url text not null, gallery jsonb not null,
  price integer check (price >= 0), price_type text not null check (price_type in ('fixed','from','quote')), location text not null, availability text not null, options jsonb not null,
  status text not null check (status in ('draft','pending','published','rejected')), active boolean not null, review_note text not null, created_at timestamptz not null, updated_at timestamptz not null
);
create table if not exists packages (
  id text primary key, provider_id text not null references providers on delete cascade, name text not null, description text not null, cover_url text not null, service_ids jsonb not null, extras jsonb not null,
  price integer check (price >= 0), discount integer not null check (discount between 0 and 90), valid_from date, valid_to date, conditions text not null,
  status text not null check (status in ('draft','pending','published','rejected')), active boolean not null, review_note text not null, created_at timestamptz not null, updated_at timestamptz not null
);
create table if not exists albums (id text primary key, provider_id text not null references providers on delete cascade, name text not null, position integer not null);
create table if not exists media (
  id text primary key, provider_id text not null references providers on delete cascade, album_id text references albums on delete set null, kind text not null check (kind in ('image','video')),
  url text not null, name text not null, size integer not null, is_cover boolean not null, position integer not null, created_at timestamptz not null
);
create table if not exists clients (id text primary key, provider_id text not null references providers on delete cascade, name text not null, email text not null, phone text not null, city text not null, notes text not null, created_at timestamptz not null);
create table if not exists inquiries (
  id text primary key, provider_id text not null references providers on delete cascade, client_id text references clients on delete set null, token text not null unique, customer_name text not null, customer_email text not null, customer_phone text not null,
  event_type text not null, event_date date, event_city text not null, guests integer, service_id text references services on delete set null, service_title text not null, budget integer, message text not null,
  status text not null check (status in ('new','in_progress','quote_sent','accepted','rejected','completed')), quote_amount integer, quote_text text not null, quote_until date, created_at timestamptz not null, updated_at timestamptz not null
);
create table if not exists messages (
  id text primary key, provider_id text not null references providers on delete cascade, inquiry_id text not null references inquiries on delete cascade, sender text not null check (sender in ('provider','customer')),
  kind text not null check (kind in ('message','quote')), body text not null, emailed boolean not null, seen boolean not null, created_at timestamptz not null
);
create table if not exists availability (id text primary key, provider_id text not null references providers on delete cascade, day date not null, status text not null check (status in ('blocked','booked')), note text not null, unique (provider_id, day));
create table if not exists subscriptions (
  id text primary key, provider_id text not null unique references providers on delete cascade, plan text not null check (plan in ('starter','pro','premium')), status text not null check (status in ('pending','trial','active','cancelled')),
  started_at date, renews_at date, promo_code text not null, requested_plan text check (requested_plan in ('starter','pro','premium')), cancel_at_end boolean not null, created_at timestamptz not null
);
create table if not exists invoices (id text primary key, provider_id text not null references providers on delete cascade, number text not null unique, plan text not null check (plan in ('starter','pro','premium')), amount integer not null, issued_on date not null, status text not null check (status in ('paid','due','offered')), is_demo boolean not null);
create table if not exists notifications (id text primary key, provider_id text not null references providers on delete cascade, kind text not null, params jsonb not null, link text not null, seen boolean not null, created_at timestamptz not null);
create table if not exists documents (id text primary key, provider_id text not null references providers on delete cascade, kind text not null check (kind in ('registration','identity','other')), name text not null, file_key text not null, size integer not null, created_at timestamptz not null);
create table if not exists stats (id text primary key, provider_id text not null references providers on delete cascade, day date not null, kind text not null check (kind in ('profile_view','service_view','favorite')), service_id text references services on delete cascade, city text not null, count integer not null);
create unique index if not exists stats_counter on stats (provider_id, day, kind, coalesce(service_id, ''), city);
create table if not exists activity (id text primary key, provider_id text not null references providers on delete cascade, kind text not null, params jsonb not null, created_at timestamptz not null);

create index if not exists users_reset on users (reset_hash) where reset_hash <> '';
create index if not exists users_provider on users (provider_id);
create index if not exists sessions_user on sessions (user_id);
create index if not exists inquiries_provider on inquiries (provider_id, created_at desc);
create index if not exists messages_inquiry on messages (inquiry_id, created_at);
create index if not exists notifications_provider on notifications (provider_id, created_at desc);
create index if not exists activity_provider on activity (provider_id, created_at desc);
do $$ declare t text; begin
  foreach t in array array['services','packages','albums','media','clients','messages','invoices','documents'] loop
    execute format('create index if not exists %I on %I (provider_id)', t || '_provider', t);
  end loop;
end $$;

-- Row-level security: even a mistake in the application code cannot show one provider the rows of another.
-- Each request sets app.scope, and app.provider for a provider account (see server/db.ts). Without them nothing is visible.
do $$ declare t text; rule text; begin
  foreach t in array array['providers','users','sessions','services','packages','albums','media','clients','inquiries','messages','availability','subscriptions','invoices','notifications','documents','stats','activity'] loop
    rule := case t
      when 'providers' then 'id = current_setting(''app.provider'', true)'
      when 'sessions' then 'user_id in (select id from users where provider_id = current_setting(''app.provider'', true))'
      else 'provider_id = current_setting(''app.provider'', true)' end;
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format('drop policy if exists tenant on %I', t);
    execute format('create policy tenant on %I using (current_setting(''app.scope'', true) in (''system'', ''admin'') or (current_setting(''app.scope'', true) = ''provider'' and %s))', t, rule);
  end loop;
end $$;
