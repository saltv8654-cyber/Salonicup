-- ═══════════════════════════════════════════════════════════
-- SALONICUP ANIME STUDIO
-- Ξεχωριστοί πίνακες studio_* — ΔΕΝ αγγίζουν κανέναν υπάρχοντα πίνακα.
-- Ασφαλές να ξανατρέξει (idempotent). Τρέξ' το στο Supabase SQL Editor.
-- ═══════════════════════════════════════════════════════════

-- Χαρακτήρες: ένας ανά παίκτη (ή πρωτότυπος χωρίς παίκτη)
create table if not exists studio_characters (
  character_id    uuid primary key default gen_random_uuid(),
  player_id       uuid unique references players(player_id) on delete set null,
  team_id         uuid references teams(team_id) on delete set null,
  display_name    text not null,
  -- Συναίνεση: ναι από προεπιλογή· όταν false → πρωτότυπος χαρακτήρας, όχι το πρόσωπο του παίκτη
  likeness_consent boolean not null default true,
  consent_note    text,                       -- πώς/πότε δόθηκε ή ανακλήθηκε
  -- Φωτογραφίες αναφοράς: [{ url, match_photo_id?, crop?: {x,y,w,h} (0-1) }]
  reference_photos jsonb not null default '[]',
  -- Εμφάνιση: { hair, hair_color, facial_hair, build, skin, tattoos, distinct, notes }
  -- Μόνο ό,τι φαίνεται στις φωτογραφίες· ό,τι λείπει μένει κενό (όχι επινοήσεις)
  appearance      jsonb not null default '{}',
  role            text not null default 'supporting',  -- protagonist | rival | supporting | extra
  personality     text,                       -- ΜΥΘΟΠΛΑΣΙΑ (σειρά), όχι γεγονός
  -- Τελικό character sheet (εγκεκριμένο) που χρησιμοποιείται σε ΚΑΘΕ πλάνο για συνέπεια
  sheet_url       text,
  sheet_openart_id text,                      -- resource:<id> στο OpenArt
  sheet_prompt    text,
  status          text not null default 'draft',  -- draft | sheet_pending | approved
  version         int  not null default 1,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists studio_characters_team_idx on studio_characters(team_id);

-- Ιστορικό αλλαγών χαρακτήρα (κάθε αλλαγή εμφάνισης/sheet κρατιέται)
create table if not exists studio_character_history (
  id            bigserial primary key,
  character_id  uuid not null references studio_characters(character_id) on delete cascade,
  version       int  not null,
  snapshot      jsonb not null,
  note          text,
  created_by    uuid references profiles(id) on delete set null,
  created_at    timestamptz not null default now()
);

-- Επεισόδια
create table if not exists studio_episodes (
  episode_id    uuid primary key default gen_random_uuid(),
  number        int  not null,
  title         text not null,
  logline       text,
  theme         text,                       -- the_beginning | rivals | challenger | derby | fall | custom
  league_id     uuid references leagues(league_id) on delete set null,
  team_ids      uuid[] not null default '{}',
  match_ids     uuid[] not null default '{}',
  -- Πραγματικά γεγονότα που χρησιμοποιήθηκαν, με πηγή: [{ text, source: {table,id} }]
  facts         jsonb not null default '[]',
  -- Σενάριο: { cold_open, acts:[...], cliffhanger, fiction_notes:[...] }
  script        jsonb,
  duration_s    int  not null default 120,
  -- draft → script_ready → storyboard_approved → producing → review → final | archived
  status        text not null default 'draft',
  cost_credits  int  not null default 0,
  final_video_url text,
  poster_url    text,
  teaser_url    text,
  model_video   text not null default 'kling-3-omni',
  model_image   text not null default 'byte-plus-seedream-5-5',
  approved_by   uuid references profiles(id) on delete set null,
  approved_at   timestamptz,
  created_by    uuid references profiles(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create unique index if not exists studio_episodes_number_idx on studio_episodes(number);

-- Σκηνές / πλάνα (κάθε πλάνο = ένα clip 3–10″)
create table if not exists studio_scenes (
  scene_id      uuid primary key default gen_random_uuid(),
  episode_id    uuid not null references studio_episodes(episode_id) on delete cascade,
  idx           int  not null,
  beat          text,                       -- cold_open | act1 | ... | cliffhanger
  description   text not null,              -- τι συμβαίνει (σκηνοθετικά)
  camera        text,                       -- κίνηση κάμερας/φακός
  character_ids uuid[] not null default '{}',
  dialogue      jsonb not null default '[]', -- [{ character_id?, speaker, line, fiction: true }]
  subtitle      text,
  duration_s    int  not null default 5,
  is_fact       boolean not null default false, -- απεικονίζει πραγματικό γεγονός (π.χ. γκολ)
  fact_ref      jsonb,                       -- { table, id } αν is_fact
  prompt_image  text,
  prompt_video  text,
  -- pending → keyframe_ready → keyframe_approved → clip_ready → approved | rejected
  status        text not null default 'pending',
  keyframe_url  text,
  keyframe_openart_id text,
  clip_url      text,
  clip_openart_id text,
  credits       int  not null default 0,
  attempts      int  not null default 0,
  reject_reason text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (episode_id, idx)
);

-- Ημερολόγιο παραγωγής (κάθε generation, έγκριση, απόρριψη)
create table if not exists studio_jobs (
  id            bigserial primary key,
  episode_id    uuid references studio_episodes(episode_id) on delete cascade,
  scene_id      uuid references studio_scenes(scene_id) on delete cascade,
  character_id  uuid references studio_characters(character_id) on delete cascade,
  kind          text not null,      -- script | character_sheet | keyframe | clip | audio | assemble | approve | reject | note
  model         text,
  status        text not null default 'done',
  credits       int  not null default 0,
  duration_ms   int,
  payload       jsonb,
  created_at    timestamptz not null default now()
);
create index if not exists studio_jobs_episode_idx on studio_jobs(episode_id, created_at);

-- updated_at
create or replace function studio_touch() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
drop trigger if exists studio_characters_touch on studio_characters;
create trigger studio_characters_touch before update on studio_characters
  for each row execute function studio_touch();
drop trigger if exists studio_episodes_touch on studio_episodes;
create trigger studio_episodes_touch before update on studio_episodes
  for each row execute function studio_touch();
drop trigger if exists studio_scenes_touch on studio_scenes;
create trigger studio_scenes_touch before update on studio_scenes
  for each row execute function studio_touch();

-- RLS: μόνο admin (οι API routes του runner χρησιμοποιούν service role)
alter table studio_characters        enable row level security;
alter table studio_character_history enable row level security;
alter table studio_episodes          enable row level security;
alter table studio_scenes            enable row level security;
alter table studio_jobs              enable row level security;

drop policy if exists studio_admin on studio_characters;
create policy studio_admin on studio_characters        for all using (is_admin()) with check (is_admin());
drop policy if exists studio_admin on studio_character_history;
create policy studio_admin on studio_character_history for all using (is_admin()) with check (is_admin());
drop policy if exists studio_admin on studio_episodes;
create policy studio_admin on studio_episodes          for all using (is_admin()) with check (is_admin());
drop policy if exists studio_admin on studio_scenes;
create policy studio_admin on studio_scenes            for all using (is_admin()) with check (is_admin());
drop policy if exists studio_admin on studio_jobs;
create policy studio_admin on studio_jobs              for all using (is_admin()) with check (is_admin());

-- Storage bucket για keyframes / clips / τελικά επεισόδια (ιδιωτικό)
insert into storage.buckets (id, name, public)
values ('studio', 'studio', false)
on conflict (id) do nothing;
