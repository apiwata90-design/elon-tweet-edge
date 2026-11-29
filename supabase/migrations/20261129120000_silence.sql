-- Silence analysis (ช่วงเงียบ): gaps between consecutive posts in public.posts.
-- Read-only, callable by anon (web page via publishable key) and by Edge Functions (poll / telegram).

-- every gap between two consecutive posts whose later post is within the last `days` days
-- (the ongoing silence since the latest post is NOT included — it has no end yet)
create or replace function public.silence_gaps(days int, min_hours numeric default 0)
returns table (start_ts timestamptz, end_ts timestamptz, hours numeric)
language sql stable set search_path = '' as $$
  select s, e, round((extract(epoch from e - s) / 3600)::numeric, 4)
  from (select lag(created_at) over (order by created_at) as s, created_at as e
        from public.posts where created_at >= now() - $1 * interval '1 day') q
  where s is not null and extract(epoch from e - s) >= $2 * 3600
  order by s;
$$;
grant execute on function public.silence_gaps(int, numeric) to anon, authenticated, service_role;

-- summary JSON for the web card + Telegram 🔕 (all hours in ICT = Asia/Bangkok)
--   daily    : longest stretch without a post per day (day = 08:00 → 08:00 ICT), complete days only, windows 30/90/365
--   slots    : silences ≥ 1 h by ICT start slot (3 h): n, p50, p75, p90, P(≥6h), P(≥9h) — windows 90/365
--   cont     : silent for y = 1..10 h → P(silent ≥ y+1 … y+4 h | ≥ y h) — windows 90/365
--   hist6    : ICT start / end hour of silences ≥ 6 h — windows 90/365
--   monthly8 : silences ≥ 8 h (and ≥ 10 h) per ICT month of start
--   top      : 15 longest silences
--   surv     : survival counts S[i] = #gaps with length ≥ i × 10 min, per window × start slot ('0'..'7', 'all')
--              → P(silent ≥ y + r | silent ≥ y) = S(y + r) / S(y)  (interpolated; last bin = ≥ 36 h)
create or replace function public.silence_stats()
returns jsonb
language sql stable set search_path = '' as $$
with
g as (
  select start_ts as s, end_ts as e, hours::float8 as h,
         floor(extract(hour from start_ts at time zone 'Asia/Bangkok') / 3)::int as slot
  from public.silence_gaps(366)
),
lp as (select max(created_at) as t from public.posts),
t0 as (select (date_trunc('day', now() at time zone 'Asia/Bangkok' - interval '8 hours') + interval '8 hours')
              at time zone 'Asia/Bangkok' as today),
w3 as (select unnest(array[30, 90, 365]) as w),
w2 as (select unnest(array[90, 365]) as w),

-- (1) longest stretch per day: gaps clipped to each 08:00 ICT day (+ the ongoing silence for the last complete day)
gall as (select s, e from g union all select t, now() from lp where t is not null),
dl as (
  select x.ds, max(extract(epoch from least(ga.e, x.ds + interval '1 day') - greatest(ga.s, x.ds)) / 3600)::float8 as h
  from gall ga
  cross join lateral generate_series(
    (date_trunc('day', ga.s at time zone 'Asia/Bangkok' - interval '8 hours') + interval '8 hours') at time zone 'Asia/Bangkok',
    (date_trunc('day', ga.e at time zone 'Asia/Bangkok' - interval '8 hours') + interval '8 hours') at time zone 'Asia/Bangkok',
    interval '1 day') as x(ds)
  where ga.e - ga.s >= interval '15 minutes'
  group by x.ds
),
dlc as (select ds, h from dl where ds >= (select min(s) from g) and ds < (select today from t0)),
daily as (
  select jsonb_object_agg(w, o) as j from (
    select w3.w, jsonb_build_object(
      'days', count(d.h),
      'p25', round(percentile_cont(.25) within group (order by d.h)::numeric, 2),
      'p50', round(percentile_cont(.50) within group (order by d.h)::numeric, 2),
      'p75', round(percentile_cont(.75) within group (order by d.h)::numeric, 2),
      'p90', round(percentile_cont(.90) within group (order by d.h)::numeric, 2),
      'max', round(max(d.h)::numeric, 2),
      'ge8', round(avg((d.h >= 8)::int)::numeric, 4),
      'ge10', round(avg((d.h >= 10)::int)::numeric, 4)) as o
    from w3 left join dlc d on d.ds >= (select today from t0) - w3.w * interval '1 day'
    group by w3.w) q
),

-- (2) silences ≥ 1 h by start slot
slot_rows as (
  select w2.w, k.k, count(g.h) as n,
         percentile_cont(.50) within group (order by g.h) as p50,
         percentile_cont(.75) within group (order by g.h) as p75,
         percentile_cont(.90) within group (order by g.h) as p90,
         avg((g.h >= 6)::int) as ge6, avg((g.h >= 9)::int) as ge9
  from w2 cross join generate_series(0, 7) as k(k)
  left join g on g.slot = k.k and g.h >= 1 and g.s >= now() - w2.w * interval '1 day'
  group by w2.w, k.k
),
slots as (
  select jsonb_object_agg(w, arr) as j from (
    select w, jsonb_agg(jsonb_build_object('slot', k, 'n', n,
      'p50', round(p50::numeric, 2), 'p75', round(p75::numeric, 2), 'p90', round(p90::numeric, 2),
      'ge6', round(ge6::numeric, 4), 'ge9', round(ge9::numeric, 4)) order by k) as arr
    from slot_rows group by w) q
),

-- (3) continuation: already silent y h → P(≥ y + 1..4 h)
cont_rows as (
  select w2.w, y.y, count(g.h) as n,
         count(g.h) filter (where g.h >= y.y + 1)::float8 / nullif(count(g.h), 0) as p1,
         count(g.h) filter (where g.h >= y.y + 2)::float8 / nullif(count(g.h), 0) as p2,
         count(g.h) filter (where g.h >= y.y + 3)::float8 / nullif(count(g.h), 0) as p3,
         count(g.h) filter (where g.h >= y.y + 4)::float8 / nullif(count(g.h), 0) as p4
  from w2 cross join generate_series(1, 10) as y(y)
  left join g on g.h >= y.y and g.s >= now() - w2.w * interval '1 day'
  group by w2.w, y.y
),
cont as (
  select jsonb_object_agg(w, arr) as j from (
    select w, jsonb_agg(jsonb_build_object('y', y, 'n', n,
      'p1', round(p1::numeric, 4), 'p2', round(p2::numeric, 4), 'p3', round(p3::numeric, 4), 'p4', round(p4::numeric, 4)) order by y) as arr
    from cont_rows group by w) q
),

-- (4) start / end hour of silences ≥ 6 h · monthly count ≥ 8 h · top 15
hist_rows as (
  select w2.w, hh.hh,
         count(g.h) filter (where extract(hour from g.s at time zone 'Asia/Bangkok') = hh.hh) as st,
         count(g.h) filter (where extract(hour from g.e at time zone 'Asia/Bangkok') = hh.hh) as en
  from w2 cross join generate_series(0, 23) as hh(hh)
  left join g on g.h >= 6 and g.s >= now() - w2.w * interval '1 day'
  group by w2.w, hh.hh
),
hist6 as (
  select jsonb_object_agg(w, jsonb_build_object('start', st, 'end', en)) as j from (
    select w, jsonb_agg(st order by hh) as st, jsonb_agg(en order by hh) as en from hist_rows group by w) q
),
monthly8 as (
  select jsonb_agg(jsonb_build_object('m', m, 'n', n, 'n10', n10, 'days', days) order by m) as j from (
    select to_char(s at time zone 'Asia/Bangkok', 'YYYY-MM') as m,
           count(*) filter (where h >= 8) as n, count(*) filter (where h >= 10) as n10,
           count(distinct (s at time zone 'Asia/Bangkok')::date) as days
    from g group by 1) q
),
top as (
  select jsonb_agg(jsonb_build_object('s', s, 'e', e, 'h', round(h::numeric, 2)) order by h desc) as j
  from (select s, e, h from g order by h desc limit 15) q
),

-- survival grid (10-min bins) for P(no post until close)
bins as (
  select w2.w, g.slot::text as k, least(floor(g.h * 6)::int, 216) as b, count(*)::bigint as c
  from w2 join g on g.s >= now() - w2.w * interval '1 day'
  group by 1, 2, 3
),
bk as (
  select w, k, b, c from bins
  union all
  select w, 'all', b, sum(c)::bigint from bins group by w, b
),
grid as (
  select q.w, q.k, i.i
  from (select w, k, max(b) as mb from bk group by w, k) q
  cross join lateral generate_series(0, q.mb) as i(i)
),
sv as (
  select gr.w, gr.k, gr.i,
         sum(coalesce(bk.c, 0)) over (partition by gr.w, gr.k order by gr.i desc) as s
  from grid gr left join bk on bk.w = gr.w and bk.k = gr.k and bk.b = gr.i
),
surv as (
  select jsonb_object_agg(w, o) as j from (
    select w, jsonb_object_agg(k, arr) as o from (
      select w, k, jsonb_agg(s order by i) as arr from sv group by w, k) a
    group by w) b
)

select jsonb_build_object(
  'at', now(),
  'last_post', (select t from lp),
  'daily', (select j from daily),
  'slots', (select j from slots),
  'cont', (select j from cont),
  'hist6', (select j from hist6),
  'monthly8', (select j from monthly8),
  'top', (select j from top),
  'surv', (select j from surv),
  'surv_step_min', 10,
  'surv_cap_h', 36);
$$;
grant execute on function public.silence_stats() to anon, authenticated, service_role;
