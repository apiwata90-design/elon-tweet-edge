-- History section ("ประวัติ 3 วัน + What went wrong")
-- 1) Edge Function "history" every 15 min: markets closing in [now − 4.5 d, now + 30 h] → state.history_markets
--    + CLOB prices-history (fidelity 5) of the winning / current bucket ± 2 → price_cache
select cron.schedule('elon-history', '*/15 * * * *', $cmd$ select private.invoke_fn('history'); $cmd$);

-- 2) personal trade log — written / read ONLY through Edge Function "trades" (service_role) after a secret check.
--    No anon / authenticated access at all (not even read).
create table if not exists public.my_trades (
  id          bigint generated always as identity primary key,
  ts          timestamptz not null,                       -- when the trade happened
  market_slug text not null,
  bucket      text not null,
  side        text not null check (side in ('yes', 'no')),
  action      text not null check (action in ('buy', 'sell')),
  price       numeric not null check (price > 0 and price < 1),   -- per share, 0–1
  shares      numeric not null check (shares > 0),
  note        text,
  created_at  timestamptz not null default now()
);
create index if not exists my_trades_idx on public.my_trades (ts);
alter table public.my_trades enable row level security;
revoke all on public.my_trades from anon, authenticated;

-- secret check for "trades": compares with Vault secret 'trades_secret' (set by the owner, never in the repo):
--   select vault.create_secret('<your passphrase>', 'trades_secret');
create or replace function public.trades_auth(p text)
returns boolean
language sql stable security definer set search_path = '' as $$
  select length(coalesce(p, '')) >= 12 and exists (
    select 1 from vault.decrypted_secrets where name = 'trades_secret' and decrypted_secret = p);
$$;
revoke all on function public.trades_auth(text) from public, anon, authenticated;
grant execute on function public.trades_auth(text) to service_role;
