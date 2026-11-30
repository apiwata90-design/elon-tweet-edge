-- Short free-text subject per post from the LLM (e.g. 'Starship launch', 'DOGE', 'Grok Imagine') —
-- used to find useful topic groups / event tags (reports/event_effects_<date>.md). Keyword-labeled posts: null.
alter table public.posts add column if not exists topic_tag text;
