// Edge Function "topics" — one-off / repeatable backfill of post topics (internal: x-poll-secret, via private.invoke_fn).
// Body {"backfill":{"days":400,"limit":360,"parallel":3}} → newest posts without topic / topic_tag in the last `days`, ≤ `limit`
// per call, ≤ 45 s (pg_net waits 55 s). Errors leave posts unlabeled (run again). Returns tokens used + posts still to do.
// Body {"usage":true} → totals so far (state.topic_backfill).
import { HR, internalAuth, iso, json, loadState, saveState, sb } from "../_shared/common.ts";
import { classifyPosts, llmState, MODEL, saveTopicRows } from "../_shared/topic.ts";

const DAY = 24 * HR, BUDGET_MS = 45_000;

Deno.serve(async (req) => {
  if (!(await internalAuth(req))) return json({ error: "unauthorized" }, 401);
  // deno-lint-ignore no-explicit-any
  const body: any = await req.json().catch(() => ({}));
  const t0 = Date.now();
  try {
    const st = await loadState(["topic_backfill", "topic_llm"]);
    if (body?.usage) return json({ ok: true, model: MODEL, backfill: st.topic_backfill ?? null, llm: st.topic_llm ?? null });
    const b = body?.backfill;
    if (!b) return json({ ok: false, error: "body needs backfill or usage" }, 400);
    const days = Math.min(Math.max(Number(b.days) || 1, 0.04), 400), limit = Math.min(Math.max(Number(b.limit) || 360, 1), 600);
    const par = Math.min(Math.max(Number(b.parallel) || 3, 1), 5);
    // to do = no topic, or no topic_tag (keyword-labeled and pre-tag LLM rows)
    const since = iso(t0 - days * DAY), filt = "topic.is.null,topic_tag.is.null";
    const { data, error } = await sb.from("posts").select("id,created_at,content").gte("created_at", since).or(filt)
      .order("created_at", { ascending: false }).limit(limit);
    if (error) throw error;
    const todo = data ?? [], per = Math.ceil(todo.length / par) || 1;
    const parts = await Promise.all([...Array(par)].map((_, i) => todo.slice(i * per, (i + 1) * per)).filter((x) => x.length)
      .map((chunk) => classifyPosts(chunk, { deadline: t0 + BUDGET_MS, useLlm: true, keywordOnError: false, retries: 2, maxTimeout: 30_000 })));
    const r = {
      rows: parts.flatMap((p) => p.rows), llmOk: parts.reduce((s, p) => s + p.llmOk, 0), error: parts.find((p) => p.error)?.error ?? null,
      usage: parts.reduce((s, p) => ({ requests: s.requests + p.usage.requests, input_tokens: s.input_tokens + p.usage.input_tokens, output_tokens: s.output_tokens + p.usage.output_tokens }),
        { requests: 0, input_tokens: 0, output_tokens: 0 }),
    };
    const saved = await saveTopicRows(r.rows, todo);
    const { count: left } = await sb.from("posts").select("id", { count: "exact", head: true }).gte("created_at", since).or(filt);
    const tot = st.topic_backfill ?? { requests: 0, input_tokens: 0, output_tokens: 0, posts: 0, runs: 0 };
    const nt = { requests: tot.requests + r.usage.requests, input_tokens: tot.input_tokens + r.usage.input_tokens,
      output_tokens: tot.output_tokens + r.usage.output_tokens, posts: tot.posts + r.llmOk, runs: tot.runs + 1, last_at: Date.now() };
    // rate limits / timeouts during a bulk backfill are not "LLM down" (no health alert); hard errors and successes are recorded
    const soft = r.error && ["rate", "timeout", "server"].includes(r.error.kind);
    await saveState({ topic_backfill: nt, ...((r.usage.requests && !r.error) || (r.error && !soft) ? { topic_llm: llmState(st.topic_llm, r, Date.now()) } : {}) });
    return json({ ok: !r.error, model: MODEL, days, picked: todo.length, saved, llm: r.llmOk, keyword: saved - r.llmOk, left,
      usage: r.usage, total: nt, ms: Date.now() - t0, error: r.error ? `${r.error.kind}: ${r.error.message}`.slice(0, 300) : undefined });
  } catch (e) {
    console.error(e);
    return json({ ok: false, error: String(e) }, 500);
  }
});
