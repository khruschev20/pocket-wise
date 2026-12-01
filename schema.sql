-- Pocketwise cloud backup table
-- Run this once in the Supabase SQL Editor for your project.
-- This table stores one JSON backup per authenticated user.
-- Row Level Security ensures users can only access their own row.

create table if not exists public.budget_data (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  updated_at timestamptz not null default now()
);

alter table public.budget_data enable row level security;

-- Re-create the policies safely if this script is run again.
drop policy if exists "Users can read their own Pocketwise backup" on public.budget_data;
drop policy if exists "Users can create their own Pocketwise backup" on public.budget_data;
drop policy if exists "Users can update their own Pocketwise backup" on public.budget_data;
drop policy if exists "Users can delete their own Pocketwise backup" on public.budget_data;

create policy "Users can read their own Pocketwise backup"
  on public.budget_data for select
  to authenticated
  using (auth.uid() = user_id);

create policy "Users can create their own Pocketwise backup"
  on public.budget_data for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "Users can update their own Pocketwise backup"
  on public.budget_data for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can delete their own Pocketwise backup"
  on public.budget_data for delete
  to authenticated
  using (auth.uid() = user_id);

-- Grant only authenticated users access. RLS still restricts every row to its owner.
revoke all on public.budget_data from anon;
grant select, insert, update, delete on public.budget_data to authenticated;
