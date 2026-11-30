// ความเสี่ยงช่วงเงียบ (forward plan Phase 2) — same lookup as renderSilRisk() in template.html.
// Data: silence_risk_v3.json (copy of data/silence_risk_v3.json — keep both identical)
//   R4 = P(current silence spans the next 12:00 ET close) by elapsed silence row (2/3/4/6/8 h) × hours-left bin × US DST regime
//   R5 = P(next counted post within 1 h) by elapsed silence (2..10 h)
import SR from "./silence_risk_v3.json" with { type: "json" };

const HR = 3_600_000;
const FMT = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York", hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric",
  hour: "numeric", minute: "numeric", second: "numeric",
});
/** ET offset (ms, e.g. −5 h in winter) at instant ms */
export function etOff(ms: number) {
  const p = Object.fromEntries(FMT.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(ms / 1e3) * 1e3;
}
/** next 12:00 America/New_York strictly after now */
export function nextCloseET(now: number) {
  const o = etOff(now), w = new Date(now + o);
  const at = (d: number) => { const t = Date.UTC(w.getUTCFullYear(), w.getUTCMonth(), w.getUTCDate() + d, 12); return t - etOff(t - o); };
  const t = at(0);
  return t > now ? t : at(1);
}
export const regime = (now: number): "std" | "dst" => (etOff(now) === -4 * HR ? "dst" : "std");
export const binOf = (r: number) => r < 1 ? "0-1h" : r < 2 ? "1-2h" : r < 4 ? "2-4h" : r < 6 ? "4-6h" : r < 10 ? "6-10h" : null;

export type SilRisk = {
  y: number; r: number; close: number; reg: "std" | "dst";
  row: number | null; bin: string | null; p: number | null; n: number | null;
  r5h: number | null; p5: number | null; n5: number | null;
};
/** y = hours silent · r = hours to next 12:00 ET · p/p5 in % (null when y < 2 or no cell) */
export function silRisk(lastPost: number, now: number): SilRisk {
  const y = (now - lastPost) / HR, close = nextCloseET(now), r = (close - now) / HR, reg = regime(now);
  const out: SilRisk = { y, r, close, reg, row: null, bin: null, p: null, n: null, r5h: null, p5: null, n5: null };
  if (y < 2) return out;
  out.row = [8, 6, 4, 3, 2].find((h) => h <= y)!;
  out.bin = binOf(r);
  // deno-lint-ignore no-explicit-any
  const R4 = (SR as any).R4, R5 = (SR as any).R5;
  const c = out.bin ? R4?.[`silent_${out.row}h`]?.[reg]?.[out.bin] : null;
  if (c) { out.p = c.p; out.n = c.n; }
  out.r5h = Math.min(10, Math.floor(y));
  const c5 = R5?.[reg]?.[`${out.r5h}h`];
  if (c5) { out.p5 = c5.p_post_next_1h; out.n5 = c5.n; }
  return out;
}
