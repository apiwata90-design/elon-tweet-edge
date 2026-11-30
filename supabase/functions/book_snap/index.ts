// Edge Function "book_snap" (forward plan Phase 1) — pg_cron every minute.
// 48h Elon Musk # tweets events that are not closed yet (xtracker trackings → slug.ts → gamma event):
//   final 6 h before close → snapshot every run (1 min) · otherwise every 15 min
// Yes-token books from CLOB REST (POST /books, one batch) → orderbook_snapshots (one insert per run).
// forward_meta.forward_start = set once, when snapshots have run unbroken (gap ≤ 20 min) for 24 h.
// State (state.book_snap): events cache (refreshed every 10 min) · last_snap per slug · streak_start · last_ok · last_err
// Body: {"dry":true} compute only, no insert · {"force":true} snapshot every event now
import { GM, getJSON, HR, internalAuth, iso, json, loadState, MIN, saveState, sb, XT } from "../_shared/common.ts";
import { slugCandidates } from "../_shared/slug.ts";

const CLOB = "https://clob.polymarket.com";
const FINAL = 6 * HR, SLOW = 15 * MIN, DISC_TTL = 10 * MIN, STREAK_GAP = 20 * MIN, STREAK_NEED = 24 * HR;
const is48h = (s: number, e: number) => Math.abs(e - s - 48 * HR) <= 2 * HR;

type Ev = { slug: string; s: number; e: number; buckets: { t: string; token: string }[] };
type Level = { price: string; size: string };

async function discover(now: number): Promise<Ev[]> {
  const u = await getJSON(`${XT}/users/elonmusk?platform=X`);
  // deno-lint-ignore no-explicit-any
  const tr = (u?.data?.trackings ?? []).filter((t: any) => t.isActive && Date.parse(t.endDate) > now &&
    is48h(Date.parse(t.startDate), Date.parse(t.endDate)));
  const out: Ev[] = [];
  for (const t of tr) {
    for (const c of slugCandidates(t)) {
      const ev = (await getJSON(`${GM}/events?slug=${encodeURIComponent(c)}`))?.[0];
      if (!ev) continue;
      if (ev.closed) break;
      const buckets = [];
      for (const x of ev.markets ?? []) {
        if (!x.groupItemTitle) continue;
        let tok: string[] = [];
        try { tok = JSON.parse(x.clobTokenIds || "[]"); } catch { /* skip */ }
        if (tok[0]) buckets.push({ t: String(x.groupItemTitle), token: String(tok[0]) });
      }
      out.push({ slug: c, s: Date.parse(t.startDate), e: Date.parse(t.endDate), buckets });
      break;
    }
  }
  return out;
}

const num = (v: string) => Number(v);
function summarize(bids: Level[], asks: Level[]) {
  const B = bids.map((l) => [num(l.price), num(l.size)]), A = asks.map((l) => [num(l.price), num(l.size)]);
  const bb = B.length ? Math.max(...B.map((x) => x[0])) : null;
  const ba = A.length ? Math.min(...A.map((x) => x[0])) : null;
  const eps = 1e-9;
  const depth = (L: number[][], f: (p: number) => boolean) => L.filter(([p]) => f(p)).reduce((s, [, z]) => s + z, 0);
  return {
    best_bid: bb, best_ask: ba,
    mid: bb != null && ba != null ? +((bb + ba) / 2).toFixed(6) : null,
    bid_depth_1c: bb == null ? null : +depth(B, (p) => p >= bb - 0.01 - eps).toFixed(4),
    ask_depth_1c: ba == null ? null : +depth(A, (p) => p <= ba + 0.01 + eps).toFixed(4),
    bid_depth_5c: bb == null ? null : +depth(B, (p) => p >= bb - 0.05 - eps).toFixed(4),
    ask_depth_5c: ba == null ? null : +depth(A, (p) => p <= ba + 0.05 + eps).toFixed(4),
    n_levels: B.length + A.length,
  };
}

Deno.serve(async (req) => {
  if (!(await internalAuth(req))) return json({ error: "unauthorized" }, 401);
  const body = await req.json().catch(() => ({}));
  const now = Date.now();
  const st = (await loadState(["book_snap"])).book_snap ?? {};
  try {
    let events: Ev[] = st.events ?? [];
    if (!st.disc_at || now - st.disc_at > DISC_TTL || events.some((e) => e.e <= now)) {
      events = await discover(now);
      st.events = events;
      st.disc_at = now;
    }
    const last: Record<string, number> = st.last_snap ?? {};
    const due = events.filter((e) => e.e > now && (body?.force || e.e - now <= FINAL || now - (last[e.slug] ?? 0) >= SLOW - 30_000));
    const toks = due.flatMap((e) => e.buckets.map((b) => b.token));
    const rows: Record<string, unknown>[] = [];
    if (toks.length) {
      const r = await fetch(`${CLOB}/books`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(toks.map((token_id) => ({ token_id }))),
        signal: AbortSignal.timeout(20_000),
      });
      if (!r.ok) throw new Error(`clob /books ${r.status}: ${(await r.text()).slice(0, 200)}`);
      // deno-lint-ignore no-explicit-any
      const books: any[] = await r.json();
      const byTok = new Map(books.map((b) => [String(b.asset_id), b]));
      const ts = iso(now);
      for (const e of due) {
        for (const b of e.buckets) {
          const bk = byTok.get(b.token);
          if (!bk) continue;
          rows.push({ ts, event_slug: e.slug, bucket_label: b.t, token_id: b.token, ...summarize(bk.bids ?? [], bk.asks ?? []) });
        }
      }
    }
    if (body?.dry) return json({ ok: true, dry: true, due: due.map((e) => e.slug), rows });
    if (rows.length) {
      const { error } = await sb.from("orderbook_snapshots").insert(rows);
      if (error) throw new Error(`insert: ${error.message}`);
      for (const e of due) last[e.slug] = now;
      // unbroken-collection streak → forward_start (once)
      if (!st.streak_start || now - (st.last_ok ?? 0) > STREAK_GAP) st.streak_start = now;
      st.last_ok = now;
      if (!st.forward_start && now - st.streak_start >= STREAK_NEED) {
        const { error: e2 } = await sb.from("forward_meta")
          .upsert({ key: "forward_start", value: iso(now) }, { onConflict: "key", ignoreDuplicates: true });
        if (e2) throw new Error(`forward_meta: ${e2.message}`);
        const { data } = await sb.from("forward_meta").select("value").eq("key", "forward_start").maybeSingle();
        st.forward_start = data?.value ?? iso(now);
      }
    }
    for (const k of Object.keys(last)) if (!events.some((e) => e.slug === k)) delete last[k];
    st.last_snap = last;
    st.last_rows = rows.length;
    st.last_err = null;
    await saveState({ book_snap: st });
    return json({ ok: true, events: events.map((e) => e.slug), due: due.map((e) => e.slug), rows: rows.length });
  } catch (e) {
    console.error(e);
    st.last_err = { at: now, msg: String(e).slice(0, 300) };
    await saveState({ book_snap: st }).catch(() => {});
    return json({ ok: false, error: String(e) }, 500);
  }
});
