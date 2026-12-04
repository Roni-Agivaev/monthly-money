-- Run once in Supabase → SQL Editor.
create table if not exists public.transactions (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  id text not null,
  date date not null,
  month text not null,
  billing_date date,
  merchant text not null,
  category text not null,
  category_he text not null default '',
  card text not null default '',
  tx_type text not null default '',
  amount_ils numeric,
  original_amount numeric not null,
  original_currency text not null,
  status text not null check (status in ('charged', 'refund', 'pending')),
  notes text,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.merchant_rules (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  merchant text not null,
  subscription boolean not null,
  primary key (user_id, merchant)
);

alter table public.transactions enable row level security;
alter table public.merchant_rules enable row level security;

drop policy if exists "own transactions" on public.transactions;
create policy "own transactions" on public.transactions
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "own merchant rules" on public.merchant_rules;
create policy "own merchant rules" on public.merchant_rules
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
