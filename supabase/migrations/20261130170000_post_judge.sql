-- Topic accuracy check: a stronger model (claude-sonnet-5-5) labels a random sample with the same prompt as the
-- classifier (claude-haiku-5-5). scripts/eval_topics.py compares Haiku / keyword / judge (and owner labels when present).
create table if not exists public.post_judge (
  post_id    text primary key references public.posts(id) on delete cascade,
  label      text not null check (label in ('politics','grok_xai','spacex','tesla','x_platform','other','reaction')),
  label2     text,
  conf       real,
  model      text not null,
  judged_at  timestamptz not null default now()
);
alter table public.post_judge enable row level security;
drop policy if exists "read post_judge" on public.post_judge;
create policy "read post_judge" on public.post_judge for select to anon, authenticated using (true);

-- random LLM-labeled posts of the last 90 days not judged yet (Edge Function "topics" only)
create or replace function public.judge_next(n int default 60)
returns table (id text, created_at timestamptz, content text)
language sql volatile security definer set search_path = '' as $$
  select p.id, p.created_at, p.content from public.posts p
  where p.created_at > now() - interval '90 days' and p.topic_src = 'llm' and p.content is not null
    and not exists (select 1 from public.post_judge j where j.post_id = p.id)
  order by random() limit least(greatest(coalesce(n, 60), 1), 400);
$$;
revoke all on function public.judge_next(int) from public, anon, authenticated;
grant execute on function public.judge_next(int) to service_role;
