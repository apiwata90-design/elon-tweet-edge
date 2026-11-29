// Silence analysis helpers (silence_stats() RPC → P(no post until market close)).
// The same algorithm runs on the web page (template.html: silP / survAt).
const HR = 3_600_000, ICT = 7 * HR;

// deno-lint-ignore no-explicit-any
export type SilenceStats = Record<string, any> & {
  surv: Record<string, Record<string, number[]>>;
  surv_step_min: number;
  surv_cap_h: number;
};

/** ICT 3-hour slot (0 = 00–03 … 7 = 21–24) of a timestamp */
export const slotOf = (ms: number) => Math.floor((((ms + ICT) % (24 * HR)) + 24 * HR) % (24 * HR) / (3 * HR));
export const slotLabel = (k: number) => `${String(k * 3).padStart(2, "0")}–${String(k * 3 + 3).padStart(2, "0")} น.`;

/** S(h) = #gaps ≥ h hours, linear between 10-min bins · last bin (cap) = "≥ cap" so it stays flat beyond */
export function survAt(arr: number[] | undefined, hours: number, stepMin: number, capH: number) {
  if (!arr?.length) return 0;
  const capI = Math.round(capH * 60 / stepMin), x = Math.max(0, hours * 60 / stepMin), i = Math.floor(x);
  const v = (j: number) => (j < arr.length ? arr[j] : arr.length - 1 >= capI ? arr[arr.length - 1] : 0);
  return v(i) + (v(i + 1) - v(i)) * (x - i);
}

export type SilP = { p: number; n: number; w: string; slot: number | null; enough: boolean };

/**
 * P(no post from now until close | silent since lastPost) = S(y + r) / S(y)
 * basis order: same ICT start slot 90 d → same slot 365 d → all slots 90 d → all slots 365 d,
 * first with n = S(y) ≥ minN; otherwise the basis with the largest n (enough = false).
 */
export function silP(st: SilenceStats, lastPost: number, now: number, close: number, minN = 30): SilP | null {
  const y = Math.max(0, (now - lastPost) / HR), r = Math.max(0, (close - now) / HR), k = slotOf(lastPost);
  const cands: [string, string, number | null][] = [["90", String(k), k], ["365", String(k), k], ["90", "all", null], ["365", "all", null]];
  let best: SilP | null = null;
  for (const [w, key, slot] of cands) {
    const arr = st.surv?.[w]?.[key];
    const n = survAt(arr, y, st.surv_step_min, st.surv_cap_h);
    if (!(n > 0)) continue;
    const res = { p: r <= 0 ? 1 : Math.min(1, survAt(arr, y + r, st.surv_step_min, st.surv_cap_h) / n), n, w, slot, enough: n >= minN };
    if (res.enough) return res;
    if (!best || n > best.n) best = res;
  }
  return best;
}

/** p75 of silences ≥ 1 h that started in slot k (90 d) */
export const slotP75 = (st: SilenceStats, k: number): number | null =>
  // deno-lint-ignore no-explicit-any
  st.slots?.["90"]?.find((x: any) => x.slot === k)?.p75 ?? null;

export const basisText = (s: SilP) =>
  `${s.slot == null ? "ทุกช่วงเวลา" : `ช่วงเงียบที่เริ่ม ${slotLabel(s.slot)}`} · ${s.w} วัน · n = ${Math.round(s.n)}${s.enough ? "" : " (ตัวอย่างน้อย)"}`;
