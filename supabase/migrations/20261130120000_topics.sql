-- Post topics: LLM classifier (claude-haiku-5-5) with keyword fallback, owner labels, topic_mix() RPC
-- Categories: politics | grok_xai | spacex | tesla | x_platform | other | reaction

-- 1) topic columns on posts (written by Edge Functions "poll" / "topics" with service_role)
alter table public.posts
  add column if not exists topic      text,
  add column if not exists topic2     text,
  add column if not exists topic_conf real,
  add column if not exists topic_src  text,
  add column if not exists topic_at   timestamptz;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'posts_topic_chk') then
    alter table public.posts add constraint posts_topic_chk check (
      (topic  is null or topic  in ('politics','grok_xai','spacex','tesla','x_platform','other','reaction')) and
      (topic2 is null or topic2 in ('politics','grok_xai','spacex','tesla','x_platform','other','reaction')) and
      (topic_src is null or topic_src in ('llm','keyword')));
  end if;
end $$;
-- poll picks unclassified posts newest first
create index if not exists posts_topic_todo_idx on public.posts (created_at desc) where topic is null or topic_src = 'keyword';

-- 2) owner labels (ground truth for scripts/eval_topics.ts) — anon may read, writes only via Edge Function "labels"
create table if not exists public.post_labels (
  post_id    text primary key references public.posts(id) on delete cascade,
  label      text not null check (label in ('politics','grok_xai','spacex','tesla','x_platform','other','reaction')),
  labeled_at timestamptz not null default now()
);
alter table public.post_labels enable row level security;
drop policy if exists "read post_labels" on public.post_labels;
create policy "read post_labels" on public.post_labels for select to anon, authenticated using (true);

-- labeling mode: one random unlabeled post of the last 90 days (Edge Function "labels" only — no anon access)
create or replace function public.label_next()
returns table (id text, created_at timestamptz, content text)
language sql volatile security definer set search_path = '' as $$
  select p.id, p.created_at, p.content from public.posts p
  where p.created_at > now() - interval '90 days' and p.content is not null
    and not exists (select 1 from public.post_labels l where l.post_id = p.id)
  order by random() limit 1;
$$;
revoke all on function public.label_next() from public, anon, authenticated;
grant execute on function public.label_next() to service_role;

-- 3) topic_mix(hours): per topic, posts in the last `hours` + share (reaction / unclassified excluded)
--    + typical = average count in the same clock window over the previous 60 days + rate = n / typical.
--    Row '_all' = all posts (rate vs 60-day norm). Topics of old posts come from the backfill.
create or replace function public.topic_mix(hours int default 6)
returns table (topic text, n bigint, share numeric, typical numeric, rate numeric, llm bigint)
language sql stable security definer set search_path = '' as $$
  with w as (select least(greatest(coalesce(hours, 6), 1), 168) as h),
  cur as (
    select coalesce(p.topic, 'unclassified') as topic, count(*) as n, count(*) filter (where p.topic_src = 'llm') as llm
    from public.posts p, w
    where p.created_at >= now() - make_interval(hours => w.h) and p.created_at < now()
    group by 1),
  hist as (
    select coalesce(p.topic, 'unclassified') as topic, count(*)::numeric / 60 as typ
    from generate_series(1, 60) as g(k)
    cross join w
    join public.posts p on p.created_at >= now() - make_interval(days => g.k, hours => w.h)
                       and p.created_at <  now() - make_interval(days => g.k)
    group by 1),
  tot as (select coalesce(sum(n) filter (where topic not in ('reaction', 'unclassified')), 0) as nn from cur),
  rows as (
    select t.topic, coalesce(c.n, 0) as n,
           case when tot.nn > 0 and t.topic not in ('reaction', 'unclassified') then round(coalesce(c.n, 0) / tot.nn, 3) end as share,
           round(coalesce(h.typ, 0), 2) as typical,
           case when h.typ > 0 then round(coalesce(c.n, 0) / h.typ, 2) end as rate,
           coalesce(c.llm, 0) as llm
    from (select topic from cur union select topic from hist) t
    left join cur c using (topic) left join hist h using (topic) cross join tot)
  select * from rows
  union all
  select '_all', (select coalesce(sum(n), 0) from cur), null,
         round((select coalesce(sum(typ), 0) from hist), 2),
         case when (select sum(typ) from hist) > 0 then round((select coalesce(sum(n), 0) from cur) / (select sum(typ) from hist), 2) end,
         (select coalesce(sum(llm), 0) from cur)
  order by 2 desc;
$$;
grant execute on function public.topic_mix(int) to anon, authenticated;
