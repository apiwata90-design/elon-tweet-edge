-- Forward plan Phase 1: order book snapshots (Edge Function "book_snap")
-- Scope (user, 2026-12-01): 48h Elon events only · every 1 min in an event's final 6 h, every 15 min otherwise
-- Depth columns are in shares (Yes token): sum of size within 1¢ / 5¢ of the best price on that side.
create table if not exists public.orderbook_snapshots (
  ts           timestamptz not null,   -- run time (same for every row of one snapshot run)
  event_slug   text not null,
  bucket_label text not null,          -- gamma groupItemTitle
  token_id     text not null,          -- Yes token (clobTokenIds[0])
  best_bid     numeric,
  best_ask     numeric,
  mid          numeric,                -- (best_bid + best_ask) / 2, null if one side is empty
  bid_depth_1c numeric,
  ask_depth_1c numeric,
  bid_depth_5c numeric,
  ask_depth_5c numeric,
  n_levels     int                     -- bid levels + ask levels
);
create index if not exists orderbook_snapshots_event_ts_idx on public.orderbook_snapshots (event_slug, ts);
create index if not exists orderbook_snapshots_ts_idx on public.orderbook_snapshots using brin (ts);
alter table public.orderbook_snapshots enable row level security;
drop policy if exists "read orderbook_snapshots" on public.orderbook_snapshots;
create policy "read orderbook_snapshots" on public.orderbook_snapshots for select to anon, authenticated using (true);
revoke insert, update, delete, truncate on public.orderbook_snapshots from anon, authenticated;
grant select on public.orderbook_snapshots to anon, authenticated;

-- forward_meta: forward_start is written once by book_snap after 24 h of unbroken collection
create table if not exists public.forward_meta (
  key   text primary key,
  value text
);
alter table public.forward_meta enable row level security;
drop policy if exists "read forward_meta" on public.forward_meta;
create policy "read forward_meta" on public.forward_meta for select to anon, authenticated using (true);
revoke insert, update, delete, truncate on public.forward_meta from anon, authenticated;
grant select on public.forward_meta to anon, authenticated;

-- every minute (the function itself decides 1-min vs 15-min per event)
select cron.schedule('elon-book-snap', '* * * * *', $cmd$ select private.invoke_fn('book_snap'); $cmd$);
-- retention 120 days
select cron.schedule('elon-book-retention', '23 3 * * *',
  $cmd$ delete from public.orderbook_snapshots where ts < now() - interval '120 days'; $cmd$);
