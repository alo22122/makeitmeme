-- ============================================================================
-- MemeKlasse (Make it Meme Copy) - Supabase Datenbank-Schema
-- Kopiere dieses komplette Skript in deinen Supabase SQL Editor und klicke RUN.
-- ============================================================================

-- 1. Räume (Lobbies & Spielstatus)
create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  host_id uuid not null,
  status text not null default 'lobby' check (status in ('lobby', 'creating', 'voting', 'round_end', 'podium')),
  mode text not null default 'normal' check (mode in ('normal', 'same_meme', 'relaxed')),
  round_time integer not null default 60,
  total_rounds integer not null default 3,
  current_round integer not null default 1,
  phase_ends_at timestamptz,
  shared_template_id text,
  current_meme_index integer not null default 0,
  max_rerolls integer not null default 1,
  is_public boolean not null default true,
  anon_voting boolean not null default true,
  disabled_templates jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

-- Falls die Tabelle schon existiert, Spalten nachrüsten:
alter table public.rooms add column if not exists disabled_templates jsonb not null default '[]'::jsonb;
alter table public.rooms add column if not exists max_rerolls integer not null default 1;
alter table public.rooms add column if not exists is_public boolean not null default true;
alter table public.rooms add column if not exists anon_voting boolean not null default true;

-- 2. Spieler in einem Raum
create table if not exists public.players (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  name text not null,
  avatar text not null default '😎',
  score integer not null default 0,
  is_host boolean not null default false,
  is_ready boolean not null default false,
  kicked boolean not null default false,
  joined_at timestamptz not null default now()
);

-- 3. Erstellte Memes pro Runde
create table if not exists public.memes (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  round integer not null,
  player_id uuid not null references public.players(id) on delete cascade,
  template_id text not null,
  image_url text not null,
  top_text text not null default '',
  bottom_text text not null default '',
  caption_style text not null default 'classic',
  font_size integer not null default 32,
  skipped boolean not null default false,
  created_at timestamptz not null default now(),
  unique (room_id, round, player_id)
);

-- 4. Abstimmungen pro Meme
create table if not exists public.votes (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  round integer not null,
  meme_id uuid not null references public.memes(id) on delete cascade,
  voter_id uuid not null references public.players(id) on delete cascade,
  points integer not null default 0,
  reaction text not null default 'meh' check (reaction in ('like', 'meh', 'dislike', 'buddy')),
  created_at timestamptz not null default now(),
  unique (meme_id, voter_id)
);

-- 5. Eigene hochgeladene / externe Meme-Vorlagen pro Raum
create table if not exists public.custom_templates (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  name text not null,
  image_url text not null,
  boxes jsonb,
  created_by text not null default 'Klasse',
  created_at timestamptz not null default now()
);

alter table public.custom_templates add column if not exists boxes jsonb;

-- Indizes für schnelle Abfragen
create index if not exists idx_rooms_code on public.rooms(code);
create index if not exists idx_players_room on public.players(room_id);
create index if not exists idx_memes_room_round on public.memes(room_id, round);
create index if not exists idx_votes_meme on public.votes(meme_id);
create index if not exists idx_custom_templates_room on public.custom_templates(room_id);

-- ============================================================================
-- Row Level Security (RLS) aktivieren & für anonymes Klassenspiel öffnen
-- ============================================================================
alter table public.rooms enable row level security;
alter table public.players enable row level security;
alter table public.memes enable row level security;
alter table public.votes enable row level security;
alter table public.custom_templates enable row level security;

drop policy if exists "Public rooms access" on public.rooms;
create policy "Public rooms access" on public.rooms for all using (true) with check (true);

drop policy if exists "Public players access" on public.players;
create policy "Public players access" on public.players for all using (true) with check (true);

drop policy if exists "Public memes access" on public.memes;
create policy "Public memes access" on public.memes for all using (true) with check (true);

drop policy if exists "Public votes access" on public.votes;
create policy "Public votes access" on public.votes for all using (true) with check (true);

drop policy if exists "Public custom_templates access" on public.custom_templates;
create policy "Public custom_templates access" on public.custom_templates for all using (true) with check (true);

-- ============================================================================
-- Supabase Realtime für alle Spiel-Tabellen aktivieren
-- ============================================================================
alter table public.rooms replica identity full;
alter table public.players replica identity full;
alter table public.memes replica identity full;
alter table public.votes replica identity full;
alter table public.custom_templates replica identity full;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'rooms'
  ) then
    alter publication supabase_realtime add table public.rooms;
  end if;
  if not exists (
    select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'players'
  ) then
    alter publication supabase_realtime add table public.players;
  end if;
  if not exists (
    select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'memes'
  ) then
    alter publication supabase_realtime add table public.memes;
  end if;
  if not exists (
    select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'votes'
  ) then
    alter publication supabase_realtime add table public.votes;
  end if;
  if not exists (
    select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'custom_templates'
  ) then
    alter publication supabase_realtime add table public.custom_templates;
  end if;
end $$;
