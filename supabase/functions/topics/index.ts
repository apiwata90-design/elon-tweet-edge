// Edge Function "topics" — one-off / repeatable backfill of post topics (internal: x-poll-secret, via private.invoke_fn).
// Body {"backfill":{"days":400,"limit":360,"parallel":3}} → newest posts without topic / topic_tag in the last `days`, ≤ `limit`
// per call, ≤ 45 s (pg_net waits 55 s). Errors leave posts unlabeled (run again). Returns tokens used + posts still to do.
// Body {"usage":true} → totals so far (state.topic_backfill).
// Body {"judge":{"n":100,"parallel":5}} → claude-sonnet-5-5 labels n random LLM-labeled posts (90 days) → post_judge.
import { HR, internalAuth, iso, json, loadState, saveState, sb } from "../_shared/common.ts";
import { classifyPosts, JUDGE_MODEL, llmBatch, llmState, MODEL, saveTopicRows } from "../_shared/topic.ts";

const DAY = 24 * HR, BUDGET_MS = 45_000;

Deno.serve(async (req) => {
  if (!(await internalAuth(req))) return json({ error: "unauthorized" }, 401);
  // deno-lint-ignore no-explicit-any
  const body: any = await req.json().catch(() => ({}));
  const t0 = Date.now();
  try {
    const st = await loadState(["topic_backfill", "topic_llm", "topic_judge"]);
    if (body?.usage) return json({ ok: true, model: MODEL, backfill: st.topic_backfill ?? null, llm: st.topic_llm ?? null });
    if (body?.judge) {
      // accuracy check: JUDGE_MODEL labels random LLM-labeled posts (same prompt) → post_judge · parallel chunks of 20, ≤ 45 s
      const n = Math.min(Math.max(Number(body.judge.n) || 100, 1), 200), par = Math.min(Math.max(Number(body.judge.parallel) || 5, 1), 8);
      const { data, error } = await sb.rpc("judge_next", { n });
      if (error) throw error;
      const todo: { id: string; created_at: string; content: string }[] = data ?? [];
      const chunks = [...Array(Math.ceil(todo.length / 20))].map((_, i) => todo.slice(i * 20, i * 20 + 20));
      const usage = { requests: 0, input_tokens: 0, output_tokens: 0 }, errs: string[] = [], rows: Record<string, unknown>[] = [];
      for (let i = 0; i < chunks.length && Date.now() - t0 < 30_000; i += par) {
        await Promise.all(chunks.slice(i, i + par).map(async (ch) => {
          try {
            const r = await llmBatch(ch, Math.max(5_000, BUDGET_MS - (Date.now() - t0)), 1, JUDGE_MODEL);
            usage.requests++; usage.input_tokens += r.usage.input_tokens; usage.output_tokens += r.usage.output_tokens;
            for (const [id, v] of r.out) rows.push({ post_id: id, label: v.topic, label2: v.topic2, conf: v.conf, model: JUDGE_MODEL });
          } catch (e) { errs.push(String((e as Error).message ?? e).slice(0, 160)); }  // refused / failed chunk: skipped (no fallback model — keeps the judge consistent)
        }));
      }
      if (rows.length) { const { error: we } = await sb.from("post_judge").upsert(rows, { onConflict: "post_id" }); if (we) throw we; }
      const { count } = await sb.from("post_judge").select("post_id", { count: "exact", head: true });
      const tot = st.topic_judge ?? { requests: 0, input_tokens: 0, output_tokens: 0 };
      const nt = { requests: tot.requests + usage.requests, input_tokens: tot.input_tokens + usage.input_tokens, output_tokens: tot.output_tokens + usage.output_tokens };
      await saveState({ topic_judge: nt });
      return json({ ok: !errs.length, model: JUDGE_MODEL, picked: todo.length, judged: rows.length, total_judged: count, usage, total: nt, errors: errs.slice(0, 3), ms: Date.now() - t0 });
    }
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
