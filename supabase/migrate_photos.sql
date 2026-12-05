-- 生活史ピン: 複数写真＋コメント（既存 photo_urls から移行）
-- Supabase SQL Editor で実行してください。

alter table public.life_pins
  add column if not exists photos jsonb not null default '[]'::jsonb;

update public.life_pins
set photos = coalesce((
  select jsonb_agg(jsonb_build_object('url', u, 'caption', ''))
  from unnest(coalesce(photo_urls, '{}'::text[])) as u
  where nullif(trim(u), '') is not null
), '[]'::jsonb)
where coalesce(photos, '[]'::jsonb) = '[]'::jsonb
  and photo_urls is not null
  and cardinality(photo_urls) > 0;
