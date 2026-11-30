// Post topic classifier: Claude (claude-haiku-5-5) with keyword fallback.
// Key: Supabase secret ANTHROPIC_API_KEY (never in the repo). ≤ 20 posts per request, JSON-only answer (structured outputs).
import Anthropic from "npm:@anthropic-ai/sdk@1";

export const TOPICS = ["politics", "grok_xai", "spacex", "tesla", "x_platform", "other", "reaction"] as const;
export type Topic = typeof TOPICS[number];
export type TopicRow = { id: string; topic: Topic; topic2: Topic | null; topic_conf: number | null; topic_src: "llm" | "keyword"; topic_at: string; topic_tag: string | null };
export type PostIn = { id: string; created_at: string; content: string | null };
export type Usage = { requests: number; input_tokens: number; output_tokens: number };

export const MODEL = "claude-haiku-5-5";
export const JUDGE_MODEL = "claude-sonnet-5-5";  // accuracy check only (same prompt)
export const BATCH = 20;

/* ---------- keyword rules (fallback; same rules as the web page's client-side fallback) ---------- */
const KW: [Topic, RegExp][] = [
  ["politics", /\b(usaid|doge|democrat|republican|gop|trump|biden|harris|vote|voting|election|senate|congress|govern|judge|court|epstein|soros|leftists?|the left\b|radical left|woke|dei|immigra|illegal|border|migrant|censor|free speech|legacy media|washington post|new york times|nyt|cnn|msnbc|journalists?|propaganda|fraud|regime|europe|eu\b|uk\b|britain|starmer|germany|afd|communis|socialis|racis|white people|genocide|police|crime|tax(es)?|nato|ukraine|russia|china|iran|israel|gaza)/gi],
  ["grok_xai", /\b(grok|xai|x\.ai|imagine|grokbot|grok bot|bot\b|ai\b|a\.i\.|agi|llm|ai models?|language models?|openai|chatgpt|gpt|claude|anthropic|gemini|superintelligen|artificial intelligence|colossus|neural|agent|coding|vibe.?cod)/gi],
  ["spacex", /\b(spacex|starship|starlink|falcon|rocket|launch|orbit|mars|moon|booster|raptor|super heavy|chopsticks?|tower catch|spcx|satellite|nasa)/gi],
  ["tesla", /\b(tesla|tsla|fsd|full self.driving|robotaxi|cybercab|optimus|cybertruck|model [3ysx]\b|megapack|supercharg|gigafactory)/gi],
  ["x_platform", /(\b(x\.com|twitter|community notes?|x premium|x money|xchat|x chat|this platform|on 𝕏)\b|𝕏)/gi],
];
export function stripText(c: string | null) {
  return String(c ?? "").replace(/https?:\S+/g, "").trim();
}
export function keywordTopic(c: string | null): { topic: Topic; topic2: Topic | null } {
  const t = stripText(c).replace(/^RT @\w+:\s*/i, "");
  if (t.replace(/[^\p{L}\p{N}]/gu, "").length < 12) return { topic: "reaction", topic2: null };
  const sc = KW.map(([k, re]) => [k, (t.match(re) ?? []).length] as [Topic, number]).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]);
  return { topic: sc[0]?.[0] ?? "other", topic2: sc[1]?.[0] ?? null };
}

/* ---------- LLM ---------- */
const SYSTEM = `You label posts by Elon Musk on X with one topic each. Answer only with the JSON the schema asks for.

Topics:
- politics: government, elections, policy, courts, immigration, mainstream media, USAID, DOGE, geopolitics, wars, culture-war issues
- grok_xai: Grok, xAI, Grok Bot / Imagine / Build, AI models and agents, comparisons with OpenAI / Claude / Gemini
- spacex: SpaceX, Starship, Starlink, Falcon, space, $SPCX
- tesla: Tesla, FSD, Robotaxi, Optimus, electric cars, $TSLA
- x_platform: the X platform itself (features, ads, user numbers, Community Notes)
- reaction: a short reply with nothing to interpret ("Yes", "Exactly", "!!", emoji only, a bare link)
- other: everything else (family, memes, history, general science, ...)

Rules:
- "RT @user: ..." is a repost: label the reposted text.
- Pick the main topic that caused the post. Example: "Iran blocked Starlink" → topic politics, topic2 spacex.
- topic2 is a clear second topic, or "none".
- Posts in other languages: translate first, then label.
- conf is your confidence 0–1. When unsure, give a low conf; do not guess with high conf.
- tag: the specific subject in 1–4 English words, Title Case (e.g. "Starship Launch", "DOGE", "UK Grooming Gangs", "Grok Imagine", "Tesla Earnings", "Election Fraud", "Free Speech"). Use the same wording every time for the same subject. For reaction posts use "Reaction".
- Return one result per input id, with the id copied exactly.`;

const SCHEMA = {
  type: "object",
  properties: {
    results: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          topic: { type: "string", enum: [...TOPICS] },
          topic2: { type: "string", enum: [...TOPICS, "none"] },
          conf: { type: "number" },
          tag: { type: "string" },
        },
        required: ["id", "topic", "topic2", "conf", "tag"],
        additionalProperties: false,
      },
    },
  },
  required: ["results"],
  additionalProperties: false,
};

export class LlmError extends Error {
  constructor(public kind: "auth" | "credit" | "rate" | "timeout" | "server" | "refusal" | "parse" | "config" | "other", msg: string) { super(msg); }
}

let client: Anthropic | null = null;
function getClient() {
  const key = Deno.env.get("ANTHROPIC_API_KEY");
  if (!key) throw new LlmError("config", "ANTHROPIC_API_KEY not set");
  return client ??= new Anthropic({ apiKey: key, maxRetries: 0 });
}

/** One request (≤ 20 posts). Throws LlmError. */
export async function llmBatch(posts: PostIn[], timeoutMs: number, retries = 0, model: string = MODEL) {
  const c = getClient();
  const input = posts.map((p) => ({ id: p.id, text: String(p.content ?? "").slice(0, 1200) }));
  let res: Anthropic.Message;
  try {
    res = await c.messages.create({
      model,
      max_tokens: 6000,
      system: SYSTEM,
      output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
      messages: [{ role: "user", content: JSON.stringify(input) }],
    }, { timeout: timeoutMs, maxRetries: retries });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw new LlmError("auth", `${e.status} ${e.message}`);
    if (e instanceof Anthropic.RateLimitError) throw new LlmError("rate", `429 ${e.message}`);
    if (e instanceof Anthropic.APIConnectionTimeoutError) throw new LlmError("timeout", `timeout ${timeoutMs} ms`);
    if (e instanceof Anthropic.BadRequestError) {
      const credit = /credit|billing|balance/i.test(e.message);
      throw new LlmError(credit ? "credit" : "other", `${e.status} ${e.message}`);
    }
    if (e instanceof Anthropic.APIConnectionError) throw new LlmError("server", `connection ${e.message}`);
    if (e instanceof Anthropic.APIError) throw new LlmError((e.status ?? 0) >= 500 ? "server" : "other", `${e.status} ${e.message}`);
    throw new LlmError("other", String(e));
  }
  const usage = { input_tokens: res.usage.input_tokens, output_tokens: res.usage.output_tokens };
  if (res.stop_reason === "max_tokens") throw new LlmError("parse", "max_tokens reached");
  if (res.stop_reason === "refusal") throw new LlmError("refusal", `refusal ${res.stop_details?.category ?? ""}`);
  const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  let parsed: { results?: { id: string; topic: Topic; topic2: string; conf: number; tag?: string }[] };
  try { parsed = JSON.parse(text); } catch { throw new LlmError("parse", `bad JSON (stop ${res.stop_reason})`); }
  const out = new Map<string, { topic: Topic; topic2: Topic | null; conf: number; tag: string }>();
  for (const r of parsed.results ?? []) {
    if (!(TOPICS as readonly string[]).includes(r.topic)) continue;
    const t2 = (TOPICS as readonly string[]).includes(r.topic2) && r.topic2 !== r.topic ? (r.topic2 as Topic) : null;
    const tag = String(r.tag ?? "").replace(/\s+/g, " ").trim().slice(0, 40) || "Misc";
    out.set(String(r.id), { topic: r.topic, topic2: t2, conf: Math.max(0, Math.min(1, Number(r.conf) || 0)), tag });
  }
  return { out, usage };
}

/** Write topic rows back to posts (upsert by id; created_at is needed for the insert path, content is untouched). */
// deno-lint-ignore no-explicit-any
export async function saveTopicRows(rows: TopicRow[], src: PostIn[], db?: any) {
  if (!rows.length) return 0;
  const sb = db ?? (await import("./common.ts")).sb;
  const ca = new Map(src.map((p) => [p.id, p.created_at]));
  const { error } = await sb.from("posts").upsert(rows.map((r) => ({ ...r, created_at: ca.get(r.id) })), { onConflict: "id" });
  if (error) throw error;
  return rows.length;
}

/** state.topic_llm after one classify run: down = auth / credit / config error, or ≥ 3 failed runs in a row. */
// deno-lint-ignore no-explicit-any
export function llmState(prev: any, r: { usage: Usage; error: LlmError | null }, now: number) {
  const day = new Date(now + 7 * 3_600_000).toISOString().slice(0, 10);  // ICT day
  const u = prev?.usage?.day === day ? prev.usage : { day, requests: 0, input_tokens: 0, output_tokens: 0 };
  const usage = { day, requests: u.requests + r.usage.requests, input_tokens: u.input_tokens + r.usage.input_tokens, output_tokens: u.output_tokens + r.usage.output_tokens };
  if (!r.error) return r.usage.requests ? { down: false, fails: 0, last_ok: now, last_try: now, usage, last_error: prev?.last_error ?? null } : { ...prev, usage };
  const fails = (prev?.fails ?? 0) + 1, hard = ["auth", "credit", "config"].includes(r.error.kind);
  return { down: hard || fails >= 3, fails, last_ok: prev?.last_ok ?? null, last_try: now, usage,
    last_error: { kind: r.error.kind, msg: r.error.message.slice(0, 300), at: now }, since: prev?.down ? prev.since : now };
}

/**
 * Classify posts in batches of 20 until `deadline` (ms epoch). LLM first; a post the LLM skipped, or every post of a
 * failed batch, gets the keyword label (topic_src 'keyword') — unless keywordOnError is false (then left unlabeled).
 * Posts not reached before the deadline are left out (next run continues).
 */
export async function classifyPosts(posts: PostIn[], o: { deadline: number; useLlm: boolean; keywordOnError?: boolean; retries?: number; maxTimeout?: number }) {
  const rows: TopicRow[] = [], usage: Usage = { requests: 0, input_tokens: 0, output_tokens: 0 };
  let error: LlmError | null = null, llmOk = 0;
  const kwRow = (p: PostIn): TopicRow => ({ id: p.id, ...keywordTopic(p.content), topic_conf: null, topic_src: "keyword", topic_at: new Date().toISOString(), topic_tag: null });
  for (let i = 0; i < posts.length; i += BATCH) {
    const batch = posts.slice(i, i + BATCH), left = o.deadline - Date.now();
    if (o.useLlm && !error && left > 2500) {
      try {
        const { out, usage: u } = await llmBatch(batch, Math.min(o.maxTimeout ?? 30_000, left - 500), o.retries ?? 0);
        usage.requests++; usage.input_tokens += u.input_tokens; usage.output_tokens += u.output_tokens;
        for (const p of batch) {
          const r = out.get(p.id);
          if (r) { rows.push({ id: p.id, topic: r.topic, topic2: r.topic2, topic_conf: r.conf, topic_src: "llm", topic_at: new Date().toISOString(), topic_tag: r.tag }); llmOk++; }
          else rows.push(kwRow(p));
        }
        continue;
      } catch (e) { error = e instanceof LlmError ? e : new LlmError("other", String(e)); }
    }
    if (!o.useLlm || error) {
      if (o.keywordOnError === false && o.useLlm) break;
      for (const p of batch) rows.push(kwRow(p));
    } else break;  // out of time: leave the rest for the next run
  }
  return { rows, usage, error, llmOk };
}
