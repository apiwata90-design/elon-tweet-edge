// M1 "Market observer" — phase A: event study of price behaviour (separate from the post-count models; v1/v2/e* untouched).
//   deno run -A scripts/market_study.ts            → reports/market_study_<date>.md
// Data: posts (Supabase, publishable key) · closed 48h + 7d markets (xtracker + gamma) ·
//       clob prices-history fidelity=1 for the LAST 48 h of every market (all buckets) · bid/ask: prices table, paper_decisions (live), state.markets
// P_model = model v1 (nowcast: 60 analog windows × 7d/60d trend, w 0.5) computed in closed form (Poisson mixture = the expectation
//   of v1's Monte-Carlo, no sampling noise) every 5 min from T − 48 h to T, using only posts before t.  gap = mid − P_model.
// Every number: n (events) + 90% CI from a bootstrap over events (2,000 resamples) · n < 15 → "ตัวอย่างน้อย".
import { DAY, HR } from "../supabase/functions/_shared/model.ts";
import { slugCandidates } from "../supabase/functions/_shared/slug.ts";

const ROOT = new URL("../", import.meta.url);
const CACHE = new URL(".cache/market_study/", ROOT);
const T0 = Date.UTC(2025, 10, 1), FROM = Date.UTC(2026, 0, 1);
const MIN = 60_000, STEP = 5 * MIN, WIN = 48 * HR, K = WIN / STEP;       // grid k = 0 … K  ↔  t = T − 48 h + k·5 min
const XT = "https://xtracker.polymarket.com/api", GM = "https://gamma-api.polymarket.com", CLOB = "https://clob.polymarket.com";
const ICT = 7 * HR, PP = 0.08;

// ---------- utils ----------
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
// deno-lint-ignore no-explicit-any
async function getJSON(url: string, tries = 6): Promise<any> {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { headers: { Accept: "application/json", "User-Agent": "elon-tweet-edge-study/1.0" }, signal: AbortSignal.timeout(60_000) });
      if (r.status === 429 || r.status >= 500) throw new Error(`HTTP ${r.status}`);
      if (!r.ok) throw new Error(`HTTP ${r.status} ${url}`);
      return await r.json();
    } catch (e) { if (i >= tries - 1) throw e; await sleep(1000 * 2 ** i); }
  }
}
async function cached<T>(name: string, fn: () => Promise<T>): Promise<T> {
  const f = new URL(name, CACHE);
  try { return JSON.parse(await Deno.readTextFile(f)); } catch { /* miss */ }
  const v = await fn();
  await Deno.mkdir(new URL(".", f), { recursive: true });
  await Deno.writeTextFile(f, JSON.stringify(v));
  return v;
}
async function pool<T, R>(items: T[], n: number, fn: (x: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length); let k = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (k < items.length) { const i = k++; out[i] = await fn(items[i], i); } }));
  return out;
}
const lb = (a: number[], v: number) => { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < v) lo = m + 1; else hi = m; } return lo; };
const parseBucket = (raw: string) => {
  const t = raw.replace(/,/g, "").trim(), n = (t.match(/\d+/g) || []).map(Number);
  if (t.startsWith("<")) return { lo: 0, hi: n[0] - 1 };
  if (t.includes("+")) return { lo: n[0], hi: 1e9 };
  return { lo: n[0], hi: n[1] ?? n[0] };
};
const quant = (a: number[], q: number) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y), k = (s.length - 1) * q, f = Math.floor(k), c = Math.min(f + 1, s.length - 1); return s[f] + (s[c] - s[f]) * (k - f); };
const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
let seed = 12345;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
/** bootstrap over events: stat(sample) → [lo, hi] 90% */
function boot<T>(ev: T[], stat: (s: T[]) => number, B = 2000): [number, number] {
  if (ev.length < 2) return [NaN, NaN];
  const v: number[] = [];
  for (let b = 0; b < B; b++) { const s: T[] = []; for (let i = 0; i < ev.length; i++) s.push(ev[(rnd() * ev.length) | 0]); const x = stat(s); if (Number.isFinite(x)) v.push(x); }
  return [quant(v, 0.05), quant(v, 0.95)];
}
const small = (n: number) => (n < 15 ? " ⚠️ ตัวอย่างน้อย" : "");
const fpp = (x: number) => (Number.isFinite(x) ? `${x >= 0 ? "+" : "−"}${Math.abs(x * 100).toFixed(1)}pp` : "—");
const fpc = (x: number) => (Number.isFinite(x) ? `${(x * 100).toFixed(0)}%` : "—");
const fmin = (x: number) => (Number.isFinite(x) ? `${Math.round(x)} นาที` : "—");
/** "value (lo…hi) · n" with the formatter f */
function cell<T>(ev: T[], stat: (s: T[]) => number, f: (x: number) => string) {
  const v = stat(ev), [lo, hi] = boot(ev, stat);
  return `${f(v)} (${f(lo)}…${f(hi)}) · n ${ev.length}${small(ev.length)}`;
}

// ---------- 1. posts ----------
const SB_URL = "https://ahanxplktggyqxdiydfi.supabase.co";
const SB_KEY = (await Deno.readTextFile(new URL("template.html", ROOT))).match(/sb_publishable_[A-Za-z0-9_-]+/)![0];
async function sbGet(path: string) {
  const out: unknown[] = [];
  for (let off = 0; ; off += 1000) {
    const sep = path.includes("?") ? "&" : "?";
    const r = await fetch(`${SB_URL}/rest/v1/${path}${sep}limit=1000&offset=${off}`, { headers: { apikey: SB_KEY } });
    if (!r.ok) throw new Error(`${path} ${r.status}`);
    const rows = await r.json(); out.push(...rows);
    if (rows.length < 1000) return out;
  }
}
console.log("posts …");
const times = ((await sbGet("posts?select=created_at&order=created_at.asc,id.asc")) as { created_at: string }[]).map((x) => Date.parse(x.created_at)).sort((a, b) => a - b);
const countIn = (a: number, b: number) => lb(times, b) - lb(times, a);     // [a, b)
const NH = Math.floor((Date.now() - T0) / HR) + 2, H = new Array<number>(NH).fill(0);
for (const t of times) if (t >= T0) H[Math.floor((t - T0) / HR)]++;
const PF = new Float64Array(NH + 1); for (let i = 0; i < NH; i++) PF[i + 1] = PF[i] + H[i];
/** R(a, b) as model v1 sees it at time t: full hours before t + the partial current hour, linear inside an hour */
function Rat(t: number) {
  const it = Math.floor((t - T0) / HR), cp = countIn(T0 + it * HR, t);
  const at = (ms: number) => {
    const x = (ms - T0) / HR;
    if (x <= 0) return 0;
    if (x >= it + 1) return PF[it] + cp;
    const i = Math.floor(x);
    return i < it ? PF[i] + H[i] * (x - i) : PF[it] + cp * (x - it);
  };
  return (a: number, b: number) => at(b) - at(a);
}
console.log(`  ${times.length} posts`);

// ---------- 2. markets ----------
type B = { t: string; lo: number; hi: number; token: string; win: boolean };
type M = { slug: string; title: string; type: "48h" | "7d"; s: number; e: number; T: number; buckets: B[] };
const markets: M[] = await cached("markets.json", async () => {
  const u = await getJSON(`${XT}/users/elonmusk?platform=X`);
  // deno-lint-ignore no-explicit-any
  const tr = u.data.trackings.filter((t: any) => {
    const s = Date.parse(t.startDate), e = Date.parse(t.endDate), d = (e - s) / DAY;
    return e >= FROM && e + 1000 <= Date.now() - HR && (d < 3 || (d > 6 && d < 8));
  });
  // deno-lint-ignore no-explicit-any
  const out = await pool(tr, 6, async (t: any) => {
    // deno-lint-ignore no-explicit-any
    let ev: any = null, slug = "";
    for (const c of slugCandidates(t)) { ev = (await getJSON(`${GM}/events?slug=${encodeURIComponent(c)}`))?.[0]; if (ev) { slug = c; break; } }
    if (!ev) return null;
    const buckets: B[] = [];
    for (const x of ev.markets ?? []) {
      if (!x.groupItemTitle) continue;
      const op = JSON.parse(x.outcomePrices || "[]"), tok = JSON.parse(x.clobTokenIds || "[]");
      buckets.push({ t: x.groupItemTitle, ...parseBucket(x.groupItemTitle), token: tok[0], win: Number(op[0]) === 1 });
    }
    buckets.sort((a, b) => a.lo - b.lo);
    if (buckets.filter((b) => b.win).length !== 1) return null;
    const s = Date.parse(t.startDate), e = Date.parse(t.endDate);
    return { slug, title: t.title, type: (e - s) / DAY < 3 ? "48h" : "7d", s, e, T: e + 1000, buckets } as M;
  });
  return out.filter(Boolean).sort((a, b) => a!.T - b!.T) as M[];
});
console.log(`markets: ${markets.length} (48h ${markets.filter((m) => m.type === "48h").length} · 7d ${markets.filter((m) => m.type === "7d").length})`);

// ---------- 3. minute prices (last 48 h) → 5-min grid + per-minute lookup ----------
type Hist = number[][];   // [[t_ms, p], …] sorted
let done = 0;
const HISTS: Record<string, Hist>[] = await pool(markets, 3, async (m) => {
  const r = await cached(`prices/${m.slug}.json`, async () => {
    const out: Record<string, [number, number][]> = {};
    await pool(m.buckets, 6, async (b) => {
      const j = await getJSON(`${CLOB}/prices-history?market=${b.token}&startTs=${Math.floor((m.T - WIN - 30 * MIN) / 1000)}&endTs=${Math.ceil(m.T / 1000)}&fidelity=1`);
      // deno-lint-ignore no-explicit-any
      const h = ((j?.history ?? []) as any[]).map((x) => [x.t * 1000, Math.round(x.p * 1000) / 1000] as [number, number]).sort((a, b) => a[0] - b[0]);
      if (h.length) out[b.token] = h;
    });
    return out;
  });
  if (++done % 25 === 0) console.log(`  prices ${done}/${markets.length}`);
  return r;
});
const at = (h: Hist | undefined, t: number) => {   // last price at or before t
  if (!h || !h.length || h[0][0] > t) return null;
  let lo = 0, hi = h.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (h[m][0] <= t) lo = m; else hi = m - 1; }
  return h[lo][1];
};
const maxIn = (h: Hist | undefined, a: number, b: number) => { let v = -1; if (h) for (const [t, p] of h) { if (t > b) break; if (t > a && p > v) v = p; } return v < 0 ? null : v; };

// ---------- 4. model v1 P on the 5-min grid (closed form) ----------
function poisCdfArr(l: number, kmax: number) {   // F[k] = P(X ≤ k), k = 0 … kmax
  const F = new Float64Array(kmax + 1);
  if (l <= 0) { F.fill(1); return F; }
  let lp = -l, s = 0;                              // log pmf
  for (let k = 0; k <= kmax; k++) { if (k > 0) lp += Math.log(l / k); s += Math.exp(lp); F[k] = Math.min(1, s); }
  return F;
}
function modelP(m: M, t: number): number[] {
  const cur = countIn(m.s, t), R = Rat(t), from = Math.max(t, m.s);
  if (m.e - from <= 0) return m.buckets.map((b) => (cur >= b.lo && cur <= b.hi ? 1 : 0));
  const kmin = Math.ceil((m.e - t) / DAY), an: number[] = [];
  for (let k = kmin; k < kmin + 60; k++) if (from - k * DAY >= T0) an.push(R(from - k * DAY, m.e - k * DAY));
  const l7 = R(t - 7 * DAY, t) / 7, l60 = R(t - 60 * DAY, t) / 60, L = 1 + 0.5 * ((l60 ? l7 / l60 : 1) - 1);
  if (!an.length) return m.buckets.map((b) => (cur >= b.lo && cur <= b.hi ? 1 : 0));
  const finiteHi = Math.max(...m.buckets.map((b) => (b.hi < 1e8 ? b.hi : b.lo))) - cur + 1;
  const P = new Array(m.buckets.length).fill(0);
  for (const a of an) {
    const l = Math.max(0, a * L), F = poisCdfArr(l, Math.max(0, finiteHi));
    const Fk = (k: number) => (k < 0 ? 0 : k >= F.length ? 1 : F[k]);
    m.buckets.forEach((b, i) => { P[i] += (b.hi >= 1e8 ? 1 : Fk(b.hi - cur)) - Fk(b.lo - cur - 1); });
  }
  return P.map((v) => Math.max(0, v / an.length));
}
console.log("model v1 grid …");
// G[mi] = { mid[b][k], P[b][k], cur[k] }
type Grid = { mid: (number | null)[][]; P: number[][]; cur: number[] };
const GRID: Grid[] = await cached("grid_v1.json", async () => {
  const t0 = performance.now();
  return markets.map((m, mi) => {
    const hs = HISTS[mi], mid: (number | null)[][] = m.buckets.map(() => []), P: number[][] = m.buckets.map(() => []), cur: number[] = [];
    for (let k = 0; k <= K; k++) {
      const t = m.T - WIN + k * STEP, p = modelP(m, t);
      cur.push(countIn(m.s, t));
      m.buckets.forEach((b, i) => { mid[i].push(at(hs[b.token], t)); P[i].push(Math.round(p[i] * 1000) / 1000); });
    }
    if ((mi + 1) % 25 === 0) console.log(`  grid ${mi + 1}/${markets.length} (${((performance.now() - t0) / 1000).toFixed(0)}s)`);
    return { mid, P, cur };
  });
});
const bIdx = (m: M, c: number) => m.buckets.findIndex((b) => c >= b.lo && c <= b.hi);
const kOf = (m: M, t: number) => Math.round((t - (m.T - WIN)) / STEP);

// ---------- silence percentiles (all ≥ 2 h gaps since Nov 2025, by ICT 3-h start slot) ----------
const gapsAll: { s: number; len: number; slot: number }[] = [];
for (let i = 1; i < times.length; i++) { const g = times[i] - times[i - 1]; if (g >= 2 * HR) gapsAll.push({ s: times[i - 1], len: g, slot: Math.floor(((times[i - 1] + ICT) % DAY) / (3 * HR)) }); }
const slotPct = [...Array(8)].map((_, s) => { const a = gapsAll.filter((g) => g.slot === s).map((g) => g.len); return { p75: quant(a, 0.75), p90: quant(a, 0.9), n: a.length }; });

const md: string[] = [];
const stamp = new Date().toISOString().slice(0, 10);
md.push(`# M1 Market observer — เฟส A: event study ราคา (${stamp})`, "",
  `ข้อมูล: ${markets.length} ตลาดที่ปิดแล้ว (48h ${markets.filter((m) => m.type === "48h").length} · 7d ${markets.filter((m) => m.type === "7d").length}, ปิด ${new Date(markets[0].T).toISOString().slice(0, 10)} … ${new Date(markets.at(-1)!.T).toISOString().slice(0, 10)}) · ราคา CLOB fidelity=1 เฉพาะ **48 ชม. สุดท้าย** ของแต่ละตลาด · P_model = v1 (closed form, ทุก 5 นาที, ใช้เฉพาะโพสต์ก่อน t) · v2 ยังไม่มี`,
  "gap = mid − P_model · bucket +1 / +2 = bucket ถัดขึ้นไปจาก bucket ของยอดปัจจุบัน · ตัวเลขทุกตัว = ค่า (90% CI bootstrap ระดับ event) · n = จำนวน event · ⚠️ ตัวอย่างน้อย = n < 15", "");

// ---------- A1. sleep discount ----------
type SleepEv = { cls: "normal" | "abnormal" | "mid"; rows: { h: number; side: 1 | 2; gap: number; dmid: number; dP: number }[] };
const sleepEv: SleepEv[] = [];
markets.forEach((m, mi) => {
  const g = GRID[mi];
  for (const gp of gapsAll) {
    if (gp.s < m.T - 12 * HR || gp.s >= m.T || gp.s < m.T - WIN) continue;
    const pc = slotPct[gp.slot], cls = gp.len <= pc.p75 ? "normal" : gp.len > pc.p90 ? "abnormal" : "mid";
    const k0 = Math.ceil((gp.s - (m.T - WIN)) / STEP), c = g.cur[Math.min(K, k0)], bi = bIdx(m, c);
    if (bi < 0) continue;
    const ev: SleepEv = { cls, rows: [] };
    for (let h = 1; gp.s + h * HR <= Math.min(gp.s + gp.len, m.T); h++) {
      const k = kOf(m, gp.s + h * HR);
      for (const side of [1, 2] as const) {
        const b = bi + side; if (b >= m.buckets.length) continue;
        const md0 = g.mid[b][k0], mdk = g.mid[b][k]; if (md0 == null || mdk == null) continue;
        ev.rows.push({ h, side, gap: mdk - g.P[b][k], dmid: mdk - md0, dP: g.P[b][k] - g.P[b][k0] });
      }
    }
    if (ev.rows.length) sleepEv.push(ev);
  }
});
md.push("## 1. Sleep discount — ช่วงเงียบ ≥ 2 ชม. ที่เริ่มเมื่อตลาดเหลือ < 12 ชม.", "",
  `เงียบปกติ = ความยาว ≤ p75 ของช่วงเงียบที่เริ่มในช่วง 3 ชม. เดียวกัน (ICT) · ผิดปกติ = > p90 · p75/p90 ต่อช่วง: ${slotPct.map((p, s) => `${String(s * 3).padStart(2, "0")}h ${(p.p75 / HR).toFixed(1)}/${(p.p90 / HR).toFixed(1)}`).join(" · ")} ชม.`, "",
  "| ประเภท | bucket | ชม. ที่เงียบ | gap เฉลี่ย (mid − P) | Δmid จากต้นช่วงเงียบ | ΔP_model | % gap ≤ −8pp |", "|---|---|---|---|---|---|---|");
for (const cls of ["normal", "abnormal"] as const) for (const side of [1, 2] as const) for (const h of [1, 2, 3, 4, 6]) {
  const evs = sleepEv.filter((e) => e.cls === cls).map((e) => e.rows.find((r) => r.h === h && r.side === side)).filter(Boolean) as SleepEv["rows"];
  if (!evs.length) continue;
  md.push(`| ${cls === "normal" ? "ปกติ (≤ p75)" : "ผิดปกติ (> p90)"} | +${side} | ${h} | ${cell(evs, (s) => mean(s.map((r) => r.gap)), fpp)} | ${fpp(mean(evs.map((r) => r.dmid)))} | ${fpp(mean(evs.map((r) => r.dP)))} | ${cell(evs, (s) => mean(s.map((r) => (r.gap <= -PP ? 1 : 0))), fpc)} |`);
}
md.push("");

// ---------- A2. burst reaction ----------
type BurstEv = { side: 0 | 1; left: number; need: number; d: Record<number, number>; peak: number; retrace: boolean | null };
const burst: BurstEv[] = [];
markets.forEach((m, mi) => {
  const hs = HISTS[mi];
  for (let i = 1; i < times.length; i++) {
    const tp = times[i];
    if (tp - times[i - 1] < 3 * HR || tp < m.T - WIN || tp >= m.T - 5 * MIN || tp < m.s) continue;
    const c = countIn(m.s, tp + 1), kp = Math.max(0, Math.floor((tp - (m.T - WIN)) / STEP));
    const Pk = m.buckets.map((_, i) => GRID[mi].P[i][kp]), fav = Pk.indexOf(Math.max(...Pk));   // favourite just before the post
    for (const side of [0, 1] as const) {
      const b = m.buckets[fav + side]; if (!b || b.hi < c) continue;
      const pre = at(hs[b.token], tp - MIN); if (pre == null) continue;
      const d: Record<number, number> = {};
      for (const dt of [5, 15, 60, 120]) { const v = tp + dt * MIN <= m.T ? at(hs[b.token], tp + dt * MIN) : null; if (v != null) d[dt] = v - pre; }
      const pk = maxIn(hs[b.token], tp, Math.min(m.T, tp + 120 * MIN)), peak = pk == null ? 0 : pk - pre;
      const end = d[120];
      burst.push({ side, left: (m.T - tp) / HR, need: Math.max(0, b.lo - c), d, peak, retrace: peak >= 0.03 && end != null ? peak - end >= 0.5 * peak : null });
    }
  }
});
md.push("## 2. Burst reaction — โพสต์แรกหลังเงียบ ≥ 3 ชม.", "", "bucket ที่วัด: **favourite** = bucket ที่ P_model สูงสุดก่อนโพสต์ · **fav+1** = bucket ถัดขึ้นไป (โพสต์เพิ่ม → ราคามักย้ายจาก favourite ไป fav+1) · ต้องได้อีก = โพสต์ที่ต้องได้เพิ่มถึงขอบล่างของ bucket นั้น", "",
  "| กลุ่ม | Δmid +5 นาที | +15 นาที | +60 นาที | +120 นาที | จุดสูงสุดใน 2 ชม. | % ย่อลง ≥ ครึ่งของที่ขึ้น |", "|---|---|---|---|---|---|---|");
const burstRow = (name: string, ev: BurstEv[]) => {
  if (!ev.length) return;
  const dc = (dt: number) => { const e = ev.filter((x) => x.d[dt] != null); return cell(e, (s) => mean(s.map((x) => x.d[dt])), fpp); };
  const rt = ev.filter((x) => x.retrace != null);
  md.push(`| ${name} | ${dc(5)} | ${dc(15)} | ${dc(60)} | ${dc(120)} | ${cell(ev, (s) => mean(s.map((x) => x.peak)), fpp)} | ${cell(rt, (s) => mean(s.map((x) => (x.retrace ? 1 : 0))), fpc)} |`);
};
for (const side of [0, 1] as const) {
  const bs = burst.filter((x) => x.side === side), nm = side ? "fav+1" : "favourite";
  burstRow(`${nm} · ทั้งหมด`, bs);
  burstRow(`${nm} · เหลือ < 6 ชม.`, bs.filter((x) => x.left < 6));
  burstRow(`${nm} · เหลือ 6–24 ชม.`, bs.filter((x) => x.left >= 6 && x.left < 24));
  burstRow(`${nm} · เหลือ 24–48 ชม.`, bs.filter((x) => x.left >= 24));
  burstRow(`${nm} · ต้องได้อีก 0 (อยู่ใน bucket แล้ว)`, bs.filter((x) => x.need === 0));
  burstRow(`${nm} · ต้องได้อีก 1–5`, bs.filter((x) => x.need >= 1 && x.need <= 5));
  burstRow(`${nm} · ต้องได้อีก 6–15`, bs.filter((x) => x.need > 5 && x.need <= 15));
  burstRow(`${nm} · ต้องได้อีก > 15`, bs.filter((x) => x.need > 15));
}
md.push("", "จุดสูงสุด = mid สูงสุดภายใน 2 ชม. − mid ก่อนโพสต์ · % ย่อลง = เฉพาะเคสที่ขึ้น ≥ 3pp", "");

// ---------- A3. gap mean reversion ----------
type GapEv = { sign: 1 | -1; left: number; g0: number; half: number | null; closed: boolean; byMid: number | null };
const gapEv: GapEv[] = [];
markets.forEach((m, mi) => {
  const g = GRID[mi];
  const KE = K - 6;   // T − 30 min: after this, price and model both converge to 0/1 (resolution), not informative
  m.buckets.forEach((_, b) => {
    let k = 1;
    while (k <= K - 12) {
      const md0 = g.mid[b][k], gp = md0 == null ? 0 : md0 - g.P[b][k], prev = g.mid[b][k - 1] == null ? 0 : g.mid[b][k - 1]! - g.P[b][k - 1];
      if (md0 == null || md0 < 0.03 || md0 > 0.97 || Math.abs(gp) < PP || Math.abs(prev) >= PP) { k++; continue; }
      let half: number | null = null, closed = false, byMid: number | null = null, j = k + 1;
      for (; j <= KE; j++) {
        const mj = g.mid[b][j]; if (mj == null) continue;
        const gj = mj - g.P[b][j];
        if (half == null && Math.abs(gj) <= Math.abs(gp) / 2) {
          half = (j - k) * 5;
          const dm = Math.abs(mj - md0), dP = Math.abs(g.P[b][j] - g.P[b][k]);
          byMid = dm + dP > 0 ? dm / (dm + dP) : null;
        }
        if (Math.abs(gj) < 0.02 || Math.sign(gj) !== Math.sign(gp)) { closed = true; break; }
      }
      gapEv.push({ sign: gp > 0 ? 1 : -1, left: (K - k) * 5 / 60, g0: gp, half, closed, byMid });
      k = j + 1;
    }
  });
});
md.push("## 3. Gap mean reversion — จุดที่ |gap| ≥ 8pp (mid 3–97¢, เริ่มนับเมื่อข้ามเกณฑ์)", "", "ไม่นับ event ที่เริ่มใน 60 นาทีสุดท้าย · ติดตามถึง T − 30 นาทีเท่านั้น (หลังจากนั้นราคาและโมเดลวิ่งไป 0/1 พร้อมกันเพราะตลาดปิด ไม่ใช่การกลับสู่ค่าเฉลี่ย)", "",
  "| กลุ่ม | half-life (มัธยฐาน, เคสที่ถึงครึ่ง) | % ถึงครึ่งใน 1 ชม. | % ถึงครึ่งใน 6 ชม. | % gap ปิด (< 2pp หรือกลับข้าง) ก่อน T−30 นาที | ส่วนที่ปิดด้วยราคาขยับ (vs โมเดลขยับ) |", "|---|---|---|---|---|---|");
const gapRow = (name: string, ev: GapEv[]) => {
  if (!ev.length) return;
  const hv = ev.filter((x) => x.half != null), bm = ev.filter((x) => x.byMid != null);
  md.push(`| ${name} | ${cell(hv, (s) => quant(s.map((x) => x.half!), 0.5), fmin)} | ${cell(ev, (s) => mean(s.map((x) => (x.half != null && x.half <= 60 ? 1 : 0))), fpc)} | ${fpc(mean(ev.map((x) => (x.half != null && x.half <= 360 ? 1 : 0))))} | ${cell(ev, (s) => mean(s.map((x) => (x.closed ? 1 : 0))), fpc)} | ${fpc(mean(bm.map((x) => x.byMid!)))} |`);
};
gapRow("ทั้งหมด", gapEv);
gapRow("ราคาสูงกว่าโมเดล (gap +)", gapEv.filter((x) => x.sign > 0));
gapRow("ราคาต่ำกว่าโมเดล (gap −)", gapEv.filter((x) => x.sign < 0));
gapRow("เหลือ < 6 ชม.", gapEv.filter((x) => x.left < 6));
gapRow("เหลือ 6–24 ชม.", gapEv.filter((x) => x.left >= 6 && x.left < 24));
gapRow("เหลือ 24–48 ชม.", gapEv.filter((x) => x.left >= 24));
md.push("", "ส่วนที่ปิดด้วยราคาขยับ = |Δmid| / (|Δmid| + |ΔP_model|) ณ จุดถึงครึ่ง · ใกล้ 100% = ตลาดวิ่งเข้าหาโมเดล · ใกล้ 0% = โมเดลวิ่งเข้าหาตลาด", "");

// ---------- A4. last hour ----------
type LastEv = { pre90: boolean; pre95: boolean; at60: number; cross90: number | null; cross95: number | null; loserTo10: number | null; swings: number; maxSwing: number };
const lastEv: LastEv[] = [];
markets.forEach((m, mi) => {
  const hs = HISTS[mi], wb = m.buckets.find((b) => b.win)!, h = hs[wb.token];
  if (!h) return;
  const a = m.T - 60 * MIN, firstAt = (tok: string, ok: (p: number) => boolean) => {   // minutes before T when it first reaches and stays
    const hh = hs[tok]; if (!hh) return null;
    let last: number | null = null;
    for (let t = a; t <= m.T; t += MIN) { const p = at(hh, t); if (p != null && ok(p)) { if (last == null) last = t; } else last = null; }
    return last == null ? null : (m.T - last) / MIN;
  };
  const losers = m.buckets.filter((b) => !b.win && hs[b.token]).map((b) => ({ b, p: at(hs[b.token], a) ?? 0 })).sort((x, y) => y.p - x.p);
  let swings = 0, maxSwing = 0;
  for (const b of m.buckets) {
    const hh = hs[b.token]; if (!hh) continue;
    for (let t = a; t + 15 * MIN <= m.T; t += 15 * MIN) {
      const p0 = at(hh, t); if (p0 == null) continue;
      let lo = p0, hi = p0;
      for (const [tt, p] of hh) { if (tt <= t) continue; if (tt > t + 15 * MIN) break; lo = Math.min(lo, p); hi = Math.max(hi, p); }
      const sw = hi - lo; maxSwing = Math.max(maxSwing, sw); if (sw >= 0.15) swings++;
    }
  }
  const p60 = at(h, a) ?? 0;
  lastEv.push({ pre90: p60 >= 0.9, pre95: p60 >= 0.95, at60: p60, cross90: firstAt(wb.token, (p) => p >= 0.9), cross95: firstAt(wb.token, (p) => p >= 0.95), loserTo10: losers[0] && losers[0].p > 0.1 ? firstAt(losers[0].b.token, (p) => p <= 0.1) : null, swings, maxSwing });
});
md.push("## 4. ชั่วโมงสุดท้าย (60 นาทีก่อนปิด)", "",
  `| ตัวชี้วัด | ค่า |`, "|---|---|",
  `| bucket ที่ชนะ: ราคาตอน T−60 (มัธยฐาน) | ${cell(lastEv, (s) => quant(s.map((x) => x.at60), 0.5), (v) => (Number.isFinite(v) ? `${(v * 100).toFixed(0)}¢` : "—"))} |`,
  `| % ที่ bucket ชนะ ≥ 90¢ อยู่แล้วตอน T−60 | ${cell(lastEv, (s) => mean(s.map((x) => (x.pre90 ? 1 : 0))), fpc)} |`,
  `| ที่เหลือ (ยัง < 90¢ ตอน T−60): ขึ้นถึง ≥ 90¢ และค้างไว้ กี่นาทีก่อนปิด | ${cell(lastEv.filter((x) => !x.pre90 && x.cross90 != null), (s) => quant(s.map((x) => x.cross90!), 0.5), fmin)} |`,
  `| ที่เหลือ (ยัง < 95¢ ตอน T−60): ถึง ≥ 95¢ กี่นาทีก่อนปิด | ${cell(lastEv.filter((x) => !x.pre95 && x.cross95 != null), (s) => quant(s.map((x) => x.cross95!), 0.5), fmin)} |`,
  `| % ตลาดที่ bucket ชนะยังไม่ถึง 90¢ จนปิด | ${cell(lastEv, (s) => mean(s.map((x) => (x.cross90 == null ? 1 : 0))), fpc)} |`,
  `| bucket แพ้ที่แพงสุดตอน T−60 (> 10¢): ลงถึง ≤ 10¢ กี่นาทีก่อนปิด | ${cell(lastEv.filter((x) => x.loserTo10 != null), (s) => quant(s.map((x) => x.loserTo10!), 0.5), fmin)} |`,
  `| จำนวนครั้งที่ราคาแกว่ง ≥ 15pp ใน 15 นาที ต่อตลาด (เฉลี่ย, ทุก bucket) | ${cell(lastEv, (s) => mean(s.map((x) => x.swings)), (x) => (Number.isFinite(x) ? x.toFixed(2) : "—"))} |`,
  `| % ตลาดที่มีการแกว่ง ≥ 15pp อย่างน้อย 1 ครั้ง | ${cell(lastEv, (s) => mean(s.map((x) => (x.swings > 0 ? 1 : 0))), fpc)} |`, "");

// ---------- A5. spread / cost ----------
const quotes: { t: number; b: number; a: number; src: string }[] = [];
for (const x of (await sbGet("prices?select=ts,bid,ask&bid=not.is.null&ask=not.is.null")) as { ts: string; bid: number; ask: number }[]) quotes.push({ t: Date.parse(x.ts), b: +x.bid, a: +x.ask, src: "prices" });
for (const x of (await sbGet("paper_decisions?select=ts,bid,ask&mode=eq.live&bid=not.is.null&ask=not.is.null")) as { ts: string; bid: number; ask: number }[]) quotes.push({ t: Date.parse(x.ts), b: +x.bid, a: +x.ask, src: "paper" });
try {
  const st = (await sbGet("state?key=eq.markets&select=value,updated_at")) as { value: { buckets: { bid: number; ask: number }[] }[]; updated_at: string }[];
  for (const mk of st[0]?.value ?? []) for (const k of mk.buckets ?? []) if (k.bid != null && k.ask != null) quotes.push({ t: Date.parse(st[0].updated_at), b: +k.bid, a: +k.ask, src: "state" });
} catch { /* not readable */ }
const BANDS: [string, number, number][] = [["< 5¢", 0, 0.05], ["5–10¢", 0.05, 0.1], ["10–20¢", 0.1, 0.2], ["20–40¢", 0.2, 0.4], ["40–95¢", 0.4, 0.95], ["> 95¢", 0.95, 1.01]];
const qv = quotes.filter((q) => q.a > q.b && q.b > 0);
md.push("## 5. Spread / ต้นทุน (bid/ask จริงที่เก็บไว้)", "",
  `แหล่ง: ตาราง prices ${qv.filter((q) => q.src === "prices").length} quote (1 ชม. วันที่ 25 พ.ย.) · paper live ${qv.filter((q) => q.src === "paper").length} · state.markets ${qv.filter((q) => q.src === "state").length} (ตอนนี้) → **ข้อมูลน้อย** ใช้เป็นภาพคร่าวๆ`, "",
  "| ระดับราคา (mid) | half-spread มัธยฐาน (¢) | half-spread / ราคา | n |", "|---|---|---|---|");
for (const [name, lo, hi] of BANDS) {
  const e = qv.filter((q) => { const m = (q.a + q.b) / 2; return m >= lo && m < hi; });
  if (!e.length) continue;
  md.push(`| ${name} | ${cell(e, (s) => quant(s.map((q) => (q.a - q.b) / 2 * 100), 0.5), (x) => (Number.isFinite(x) ? x.toFixed(2) : "—"))} | ${fpc(quant(e.map((q) => (q.a - q.b) / 2 / ((q.a + q.b) / 2)), 0.5))} | ${e.length}${small(e.length)} |`);
}
md.push("", "| ช่วงเวลา (ICT) | half-spread มัธยฐาน (¢) | n |", "|---|---|---|");
for (let s = 0; s < 8; s++) {
  const e = qv.filter((q) => Math.floor(((q.t + ICT) % DAY) / (3 * HR)) === s);
  if (e.length) md.push(`| ${String(s * 3).padStart(2, "0")}–${String(s * 3 + 3).padStart(2, "0")} | ${quant(e.map((q) => (q.a - q.b) / 2 * 100), 0.5).toFixed(2)} | ${e.length}${small(e.length)} |`);
}
md.push("", "แยกตามชั่วโมงยังสรุปไม่ได้: quote ส่วนใหญ่มาจากชั่วโมงเดียว · ถ้าต้องการตัวเลขนี้จริง ต้องให้ poll เก็บ bid/ask ทุก 5 นาที (เสนอในเฟส B)", "");

// ---------- A6. longshot ----------
type LsEv = { p: number; win: number; mi: number };
md.push("## 6. Longshot — bucket ที่ mid < 5¢", "", "| จุดเวลา | ช่วงราคา | ราคาเฉลี่ย | % ที่ชนะจริง | n (bucket) |", "|---|---|---|---|---|");
for (const x of [24, 7]) {
  const all: LsEv[] = [];
  markets.forEach((m, mi) => { for (const b of m.buckets) { const p = at(HISTS[mi][b.token], m.T - x * HR); if (p != null && p > 0 && p < 0.05) all.push({ p, win: b.win ? 1 : 0, mi }); } });
  for (const [name, lo, hi] of [["< 1¢", 0, 0.01], ["1–2¢", 0.01, 0.02], ["2–5¢", 0.02, 0.05], ["รวม < 5¢", 0, 0.05]] as [string, number, number][]) {
    const e = all.filter((q) => q.p >= lo && q.p < hi); if (!e.length) continue;
    md.push(`| T−${x}h | ${name} | ${(mean(e.map((q) => q.p)) * 100).toFixed(2)}¢ | ${cell(e, (s) => mean(s.map((q) => q.win)), (v) => (Number.isFinite(v) ? `${(v * 100).toFixed(1)}%` : "—"))} | ${e.length} |`);
  }
}
md.push("", "% ที่ชนะจริง < ราคาเฉลี่ย = longshot แพงเกินจริง (ขาย No / ไม่ซื้อ Yes ได้เปรียบ) · CI ระดับ bucket", "");

md.push("## ข้อจำกัด", "",
  "- ราคาเป็นราคากลางจาก prices-history (ไม่ใช่ bid/ask ที่ซื้อขายได้จริง) และมีเฉพาะ 48 ชม. สุดท้ายของแต่ละตลาด (ตลาด 7d: ช่วงก่อนหน้านั้นไม่ได้วิเคราะห์)",
  "- P_model = v1 แบบ closed form (ค่าคาดหวังของ Monte-Carlo เดิม) · ใช้เฉพาะโพสต์ก่อน t ไม่มี look-ahead · v2 ยังไม่มี",
  "- event ในตลาดที่เปิดซ้อนกัน (48h กับ 7d) ใช้ช่วงเงียบเดียวกัน → ไม่อิสระกันทั้งหมด (CI อาจแคบเกินจริงเล็กน้อย)",
  "- ช่วงเงียบปกติ/ผิดปกติใช้ความยาวรวมของช่วงเงียบ (รู้หลังเหตุการณ์) — เฟส B ต้องใช้ P(เงียบต่อ) แบบ real-time แทน", "");
const out = new URL(`reports/market_study_${stamp}.md`, ROOT);
await Deno.writeTextFile(out, md.join("\n") + "\n");
console.log(md.join("\n"));
console.log("→", out.pathname);
