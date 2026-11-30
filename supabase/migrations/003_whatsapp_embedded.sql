-- ربط الواتساب لكل معمل برقمه الخاص (Meta Embedded Signup)
-- شغّل الملف ده في SQL Editor بعد 002.

create table if not exists public.whatsapp_accounts (
  lab_id uuid primary key references public.labs(id) on delete cascade,
  waba_id text not null,
  phone_number_id text not null,
  display_phone text,
  -- التوكن متشفر (AES-256-GCM) بمفتاح WHATSAPP_TOKEN_KEY في السيرفر
  access_token_enc text not null,
  connected_at timestamptz not null default now()
);

-- RLS مفعّل من غير أي policy: المستخدمين مش بيقروا الجدول ده خالص.
-- السيرفر بيقراه بالـ service role بس، فالتوكن مبيوصلش للمتصفح أبداً.
alter table public.whatsapp_accounts enable row level security;
