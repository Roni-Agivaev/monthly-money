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

-- Monthly target: applies from month_from until a later target replaces it.
create table if not exists public.targets (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  month_from text not null check (month_from ~ '^\d{4}-\d{2}$'),
  amount numeric not null check (amount > 0),
  primary key (user_id, month_from)
);

-- "Worth it?" ratings, keyed by the transaction id (stable across re-imports).
create table if not exists public.ratings (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  tx_id text not null,
  worth boolean not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, tx_id)
);

alter table public.targets enable row level security;
alter table public.ratings enable row level security;

drop policy if exists "own targets" on public.targets;
create policy "own targets" on public.targets
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "own ratings" on public.ratings;
create policy "own ratings" on public.ratings
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Next month plans: pots, extras and buffer; the total is also saved as that month's target.
create table if not exists public.plans (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  month text not null check (month ~ '^\d{4}-\d{2}$'),
  pots jsonb not null default '[]',
  extras jsonb not null default '[]',
  buffer numeric not null default 0 check (buffer >= 0),
  total numeric not null check (total > 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, month)
);

-- What the app predicted when the plan was saved, so later forecasts learn from the miss.
alter table public.plans add column if not exists forecast numeric check (forecast >= 0);

alter table public.plans enable row level security;

drop policy if exists "own plans" on public.plans;
create policy "own plans" on public.plans
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
