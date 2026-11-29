// Edge Function "history" — pg_cron every 15 min (header x-poll-secret, checked against Vault).
// For the web section #history ("ประวัติ 3 วัน + What went wrong"):
//   markets (48h / 7d) that close in [now − 4.5 d, now + 30 h] → state.history_markets
//     { at, markets: [{ id, slug, title, type, s, e, T, buckets: [{t, lo, hi, token, mid}], win, final, resolved }] }
//     win = index of the resolved bucket (gamma outcomePrices = 1) · else bucket of the official count (final)
//   CLOB prices-history (fidelity = 5 min) of buckets win ± 2 over [T − 36 h, min(T, now)] → price_cache (incremental)
// Body {"days": n} widens the window back (≤ 10 days, for a manual backfill).
import { DAY } from "../_shared/model.ts";
import {
  getJSON, GM, HR, internalAuth, iso, json, loadState, MIN, officialCount, parseBucket, saveState, sb, XT,
} from "../_shared/common.ts";
import { slugCandidates } from "../_shared/slug.ts";

const CLOB = "https://clob.polymarket.com";
const SPAN = 36 * HR;     // price window before the close
const AROUND = 2;         // buckets on each side of the winner / current bucket

type HB = { t: string; lo: number; hi: number; token: string | null; mid: number | null };
type HM = {
  id: string; slug: string; title: string; type: "48h" | "7d"; s: number; e: number; T: number;
  buckets: HB[]; win: number | null; final: number | null; resolved: boolean; cached?: Record<string, number>;
};

async function lastCached(token: string, from: number) {
  const { data, error } = await sb.from("price_cache").select("ts").eq("token_id", token).gte("ts", iso(from))
    .order("ts", { ascending: false }).limit(1);
  if (error) throw error;
  return data?.length ? Date.parse(data[0].ts) : null;
}

async function cachePrices(m: HM, now: number) {
  if (m.win == null) return 0;
  const a0 = m.T - SPAN, b = Math.min(m.T, now);
  let n = 0;
  const idx = m.buckets.map((_, i) => i).filter((i) => Math.abs(i - m.win!) <= AROUND);
  for (const i of idx) {
    const bk = m.buckets[i];
    if (!bk.token) continue;
    const last = await lastCached(bk.token, a0);
    const a = last ? last + MIN : a0;
    if (b - a < 4 * MIN) continue;
    const j = await getJSON(`${CLOB}/prices-history?market=${bk.token}&startTs=${Math.floor(a / 1000)}&endTs=${Math.ceil(b / 1000)}&fidelity=5`);
    const rows = ((j?.history ?? []) as { t: number; p: number }[])
      .filter((x) => x.t * 1000 >= a && x.t * 1000 <= b)
      .map((x) => ({ token_id: bk.token, ts: iso(x.t * 1000), p: x.p, market_slug: m.slug, bucket: bk.t }));
    for (let k = 0; k < rows.length; k += 500) {
      const { error } = await sb.from("price_cache").upsert(rows.slice(k, k + 500), { onConflict: "token_id,ts", ignoreDuplicates: true });
      if (error) throw error;
    }
    n += rows.length;
  }
  return n;
}

Deno.serve(async (req) => {
  if (!(await internalAuth(req))) return json({ error: "unauthorized" }, 401);
  const body = await req.json().catch(() => ({}));
  const now = Date.now(), back = Math.min(10, Math.max(4.5, Number(body?.days) || 4.5)) * DAY;
  const out: Record<string, unknown> = {};
  try {
    const prev: HM[] = (await loadState(["history_markets"])).history_markets?.markets ?? [];
    const u = await getJSON(`${XT}/users/elonmusk?platform=X`);
    // deno-lint-ignore no-explicit-any
    const tr = (u?.data?.trackings ?? []).filter((t: any) => {
      const s = Date.parse(t.startDate), e = Date.parse(t.endDate), d = (e - s) / DAY;
      return (d < 3 || (d > 6 && d < 8)) && e >= now - back && e <= now + 30 * HR;
    });
    const markets: HM[] = [], errs: string[] = [];
    let cachedRows = 0;
    for (const t of tr) {
      try {
        const s = Date.parse(t.startDate), e = Date.parse(t.endDate);
        const old = prev.find((x) => x.id === t.id);
        let m: HM;
        if (old?.resolved && old.final != null && now - old.T > 2 * HR) {
          m = old;  // closed + resolved: metadata no longer changes
        } else {
          // deno-lint-ignore no-explicit-any
          let ev: any = null, slug = slugCandidates(t)[0];
          for (const c of slugCandidates(t)) { ev = (await getJSON(`${GM}/events?slug=${encodeURIComponent(c)}`))?.[0]; if (ev) { slug = c; break; } }
          const buckets: HB[] = [];
          for (const x of ev?.markets ?? []) {
            if (!x.groupItemTitle) continue;
            const arr = (v: string) => { try { return JSON.parse(v || "[]"); } catch { return []; } };
            const op = arr(x.outcomePrices), tok = arr(x.clobTokenIds);
            buckets.push({ ...parseBucket(x.groupItemTitle), t: x.groupItemTitle, token: tok[0] ?? null, mid: op.length ? Number(op[0]) : null });
          }
          buckets.sort((a, b) => a.lo - b.lo);
          const final = s <= now ? await officialCount(t.id) : 0;
          const wins = buckets.map((b, i) => (b.mid === 1 ? i : -1)).filter((i) => i >= 0);
          const resolved = e + 1000 <= now && wins.length === 1;
          const byCount = final == null ? -1 : buckets.findIndex((b) => final >= b.lo && final <= b.hi);
          m = {
            id: t.id, slug, title: t.title, type: (e - s) / DAY < 3 ? "48h" : "7d", s, e, T: e + 1000, buckets,
            win: resolved ? wins[0] : byCount >= 0 ? byCount : null, final, resolved,
          };
        }
        cachedRows += await cachePrices(m, now);
        markets.push(m);
      } catch (err) { errs.push(`${t.title}: ${String(err)}`); }
    }
    markets.sort((a, b) => a.T - b.T);
    await saveState({ history_markets: { at: now, markets } });
    Object.assign(out, { markets: markets.length, cached_rows: cachedRows });
    if (errs.length) out.errors = errs;
    return json({ ok: true, ...out });
  } catch (e) {
    console.error(e);
    return json({ ok: false, error: String(e), ...out }, 500);
  }
});
