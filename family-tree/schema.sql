-- Eri-Fam: PostgreSQL / Supabase schema (BLUEPRINT — not yet wired into the app).
-- The app currently stores everything in data/db.json. This is the target layout for the
-- move to Postgres; every collection in server.js / social.js / extra.js maps to a table below.
-- Use Supabase Row Level Security or keep all access behind the Node API.

create table trees   (id uuid primary key default gen_random_uuid());
create table users (
  id uuid primary key default gen_random_uuid(),
  email text unique not null, name text not null, pass text not null,
  tree_id uuid not null references trees, person_id uuid,
  verified boolean not null default false, onboarded boolean not null default false,
  avatar text, discoverable boolean not null default false, city text default '', bio text default '',
  created_at timestamptz not null default now());
create table people (
  id uuid primary key default gen_random_uuid(), tree_id uuid not null references trees,
  name text not null, gender text, birth_year int, death_year int, birth_place text, notes text,
  father_id uuid references people on delete set null, mother_id uuid references people on delete set null,
  spouse_id uuid references people on delete set null, claimed_by uuid references users on delete set null);
alter table users add foreign key (person_id) references people;
create index on people (tree_id);
create extension if not exists pg_trgm;                       -- fuzzy name search
create index people_name_trgm on people using gin (name gin_trgm_ops);
create table history (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references users on delete cascade,
  kind text not null check (kind in ('school','place')), name text not null, city text, from_year int, to_year int);
create index history_name_trgm on history using gin (name gin_trgm_ops);
create table connections (
  id uuid primary key default gen_random_uuid(), from_id uuid not null references users on delete cascade,
  to_id uuid not null references users on delete cascade, kind text, note text,
  status text not null default 'pending', created_at timestamptz default now(), unique (from_id, to_id));
create table messages (
  id uuid primary key default gen_random_uuid(), from_id uuid not null references users on delete cascade,
  to_id uuid not null references users on delete cascade, body text not null, read boolean default false, created_at timestamptz default now());
create index on messages (to_id, read);
create table posts (
  id uuid primary key default gen_random_uuid(), author_id uuid not null references users on delete cascade,
  body text, photo text, audience text not null default 'family', created_at timestamptz default now());
create index on posts (created_at desc);
create table post_likes (post_id uuid references posts on delete cascade, user_id uuid references users on delete cascade, primary key (post_id, user_id));
create table post_comments (
  id uuid primary key default gen_random_uuid(), post_id uuid not null references posts on delete cascade,
  author_id uuid not null references users on delete cascade, body text not null, created_at timestamptz default now());
create table memories (
  id uuid primary key default gen_random_uuid(), tree_id uuid not null references trees, person_id uuid not null references people on delete cascade,
  author_id uuid references users on delete set null, body text, photo text, created_at timestamptz default now());
create table notifications (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references users on delete cascade,
  type text, body text, link text, read boolean default false, created_at timestamptz default now());
create table merge_requests (
  id uuid primary key default gen_random_uuid(), from_user uuid not null references users on delete cascade,
  to_user uuid not null references users on delete cascade, message text, status text default 'pending', created_at timestamptz default now());
create table blocks  (user_id uuid references users on delete cascade, blocked_id uuid references users on delete cascade, primary key (user_id, blocked_id));
create table reports (id uuid primary key default gen_random_uuid(), reporter_id uuid references users on delete set null, target_id uuid references users on delete set null, reason text, open boolean default true, created_at timestamptz default now());
create table tokens  (hash text primary key, user_id uuid not null references users on delete cascade, type text not null, expires_at timestamptz not null);
create table dismissed_duplicates (a uuid, b uuid, primary key (a, b));
