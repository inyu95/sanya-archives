-- 山谷アーカイブ: Supabase スキーマ（Auth + RLS + Storage）
-- Supabase SQL Editor で実行してください。

-- ---------------------------------------------------------------------------
-- 編集者 allowlist（招待した email のみ書き込み可）
-- ---------------------------------------------------------------------------
create table if not exists public.editors (
  email text primary key,
  display_name text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 生活史ピン（旧スプレッドシート「マッピング」）
-- ---------------------------------------------------------------------------
create table if not exists public.life_pins (
  id uuid primary key default gen_random_uuid(),
  name text not null default '',
  lat double precision not null,
  lon double precision not null,
  image_folder text not null default '',
  text text not null default '',
  pointcloud integer[] not null default '{}',
  url text not null default '',
  url_label text not null default '',
  opening_year text not null default '',
  closing_year text not null default '',
  category text not null default '',
  roles text[] not null default '{}',
  photo_urls text[] not null default '{}',
  -- [{ "url": "...", "caption": "..." }, ...]  複数写真＋コメント
  photos jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id)
);

create index if not exists life_pins_lon_lat_idx on public.life_pins (lon, lat);

-- ---------------------------------------------------------------------------
-- 記憶ピン（旧スプレッドシート「過去写真」）
-- ---------------------------------------------------------------------------
create table if not exists public.memory_pins (
  id uuid primary key default gen_random_uuid(),
  title text not null default '',
  photo_path text not null default '',
  photo_url text not null default '',
  caption text not null default '',
  year text not null default '',
  provider text not null default '',
  lon double precision not null,
  lat double precision not null,
  height double precision not null default 120,
  heading double precision not null default 0,
  pitch double precision not null default -40,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id)
);

create index if not exists memory_pins_lon_lat_idx on public.memory_pins (lon, lat);

-- ---------------------------------------------------------------------------
-- カテゴリ / 生活行為マスタ（任意・移行用）
-- ---------------------------------------------------------------------------
create table if not exists public.categories (
  name text primary key,
  sort_order int not null default 0
);

create table if not exists public.roles (
  name text primary key,
  color text not null default '',
  sort_order int not null default 0
);

-- ---------------------------------------------------------------------------
-- ヘルパー: ログインユーザーが editors にいるか
-- ---------------------------------------------------------------------------
create or replace function public.is_editor()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.editors e
    where lower(e.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

revoke all on function public.is_editor() from public;
grant execute on function public.is_editor() to anon, authenticated;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.editors enable row level security;
alter table public.life_pins enable row level security;
alter table public.memory_pins enable row level security;
alter table public.categories enable row level security;
alter table public.roles enable row level security;

drop policy if exists "editors_select_self_or_editor" on public.editors;
create policy "editors_select_self_or_editor"
  on public.editors for select
  to authenticated
  using (public.is_editor() or lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));

drop policy if exists "editors_manage" on public.editors;
create policy "editors_manage"
  on public.editors for all
  to authenticated
  using (public.is_editor())
  with check (public.is_editor());

drop policy if exists "life_pins_public_read" on public.life_pins;
create policy "life_pins_public_read"
  on public.life_pins for select
  to anon, authenticated
  using (true);

drop policy if exists "life_pins_editor_write" on public.life_pins;
create policy "life_pins_editor_write"
  on public.life_pins for all
  to authenticated
  using (public.is_editor())
  with check (public.is_editor());

drop policy if exists "memory_pins_public_read" on public.memory_pins;
create policy "memory_pins_public_read"
  on public.memory_pins for select
  to anon, authenticated
  using (true);

drop policy if exists "memory_pins_editor_write" on public.memory_pins;
create policy "memory_pins_editor_write"
  on public.memory_pins for all
  to authenticated
  using (public.is_editor())
  with check (public.is_editor());

drop policy if exists "categories_public_read" on public.categories;
create policy "categories_public_read"
  on public.categories for select
  to anon, authenticated
  using (true);

drop policy if exists "categories_editor_write" on public.categories;
create policy "categories_editor_write"
  on public.categories for all
  to authenticated
  using (public.is_editor())
  with check (public.is_editor());

drop policy if exists "roles_public_read" on public.roles;
create policy "roles_public_read"
  on public.roles for select
  to anon, authenticated
  using (true);

drop policy if exists "roles_editor_write" on public.roles;
create policy "roles_editor_write"
  on public.roles for all
  to authenticated
  using (public.is_editor())
  with check (public.is_editor());

-- ---------------------------------------------------------------------------
-- Storage buckets
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('life-photos', 'life-photos', true)
on conflict (id) do update set public = excluded.public;

insert into storage.buckets (id, name, public)
values ('memory-photos', 'memory-photos', true)
on conflict (id) do update set public = excluded.public;

drop policy if exists "life_photos_public_read" on storage.objects;
create policy "life_photos_public_read"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'life-photos');

drop policy if exists "life_photos_editor_write" on storage.objects;
create policy "life_photos_editor_write"
  on storage.objects for all
  to authenticated
  using (bucket_id = 'life-photos' and public.is_editor())
  with check (bucket_id = 'life-photos' and public.is_editor());

drop policy if exists "memory_photos_public_read" on storage.objects;
create policy "memory_photos_public_read"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'memory-photos');

drop policy if exists "memory_photos_editor_write" on storage.objects;
create policy "memory_photos_editor_write"
  on storage.objects for all
  to authenticated
  using (bucket_id = 'memory-photos' and public.is_editor())
  with check (bucket_id = 'memory-photos' and public.is_editor());

-- ---------------------------------------------------------------------------
-- テーブル権限（service_role は RLS を迂回するが GRANT は必要）
-- ---------------------------------------------------------------------------
grant usage on schema public to anon, authenticated, service_role;

grant select on table public.editors to authenticated, service_role;
grant all on table public.editors to service_role;

grant select on table public.life_pins to anon, authenticated, service_role;
grant insert, update, delete on table public.life_pins to authenticated, service_role;

grant select on table public.memory_pins to anon, authenticated, service_role;
grant insert, update, delete on table public.memory_pins to authenticated, service_role;

grant select on table public.categories to anon, authenticated, service_role;
grant insert, update, delete on table public.categories to authenticated, service_role;

grant select on table public.roles to anon, authenticated, service_role;
grant insert, update, delete on table public.roles to authenticated, service_role;

-- 使い方:
-- 1. Auth > Users で編集者アカウントを作成（または招待）
-- 2. insert into public.editors (email, display_name) values ('you@example.com', 'Your Name');
