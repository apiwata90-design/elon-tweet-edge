// Edge Function "health" (A) — pg_cron every 5 min. Runs only while some open market has < 4 h left
// (or while the system is already marked down, so recovery is always reported).
// Checks: poll succeeded ≤ 3 min ago · xtracker 200 · gamma-api 200 ·
//         posts-table count == xtracker stats.total for the market closing soonest (mismatch must persist 2 checks)
// Normal → silent · problem → "⚠️ ระบบมีปัญหา: …" once · recovered → "✅ กลับมาปกติ (ล่มไป X นาที)"
// Body: {"force":true} ignore the 4 h window · {"simulate":"reason"} inject a fake problem (testing)
// LLM topic classifier (always, not only in the 4 h window): state.topic_llm.down (written by poll / topics) →
//   "⚠️ LLM จัดหมวดโพสต์ใช้ไม่ได้" once · back up → "✅ LLM จัดหมวดโพสต์กลับมาใช้ได้" · {"simulate_llm":"reason"} = test
// book_snap (forward plan, always): 48h market in final 6 h + no orderbook_snapshots insert > 5 min → ⚠️ once / ✅ back · {"simulate_book":"reason"}
import {
  esc, fmtMin, GM, HR, internalAuth, iso, json, loadState, Market, MIN, officialCount, saveState, sb, shortTitle, telegram, th, XT,
} from "../_shared/common.ts";

const WINDOW = 4 * HR, POLL_MAX_AGE = 3 * MIN, BOOK_WINDOW = 6 * HR, BOOK_MAX_AGE = 5 * MIN;

async function status(url: string) {
  try {
    const r = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
    await r.body?.cancel();
    return r.status;
  } catch (e) { return `ไม่ตอบ (${(e as Error).name})`; }
}

/** book_snap (forward plan): a 48h market in its final 6 h with no orderbook_snapshots insert for > 5 min →
 *  "⚠️ book_snap ไม่ได้บันทึก order book" once · back → "✅ book_snap กลับมาบันทึก (ขาดไป X นาที)" · {"simulate_book":"reason"} = test */
// deno-lint-ignore no-explicit-any
async function bookCheck(markets: Market[], h: Record<string, any>, now: number, body: any) {
  const live = markets.filter((m) => m.s <= now && m.e > now && m.e - now <= BOOK_WINDOW && Math.abs(m.e - m.s - 48 * HR) <= 2 * HR);
  const why: string[] = [];
  if (body?.simulate_book) why.push(`จำลอง: ${String(body.simulate_book).slice(0, 80)}`);
  for (const m of live) {
    const { data, error } = await sb.from("orderbook_snapshots").select("ts").eq("event_slug", m.slug)
      .order("ts", { ascending: false }).limit(1).maybeSingle();
    if (error) { why.push(`อ่าน orderbook_snapshots ไม่ได้: ${error.message}`); continue; }
    const age = data ? now - Date.parse(data.ts) : Infinity;
    if (age > BOOK_MAX_AGE) why.push(`${esc(shortTitle(m.title))}: ไม่มี snapshot มา ${data ? fmtMin(age) : "?"} นาที`);
  }
  const down = why.length > 0;
  let sent: string | null = null;
  if (down && !h.book_down) {
    sent = `⚠️ <b>book_snap ไม่ได้บันทึก order book</b> (ช่วง 6 ชม. สุดท้าย): ${why.join(" · ")}\n${th(now)} (เวลาไทย)`;
    h.book_since = now;
  } else if (!down && h.book_down) {
    sent = `✅ <b>book_snap กลับมาบันทึก</b> (ขาดไป ${Math.max(1, Math.round((now - (h.book_since ?? now)) / MIN))} นาที)\n${th(now)} (เวลาไทย)`;
    h.book_since = null;
  }
  if (sent) {
    await telegram(sent);
    h.book_down = down;
    await saveState({ health: h });
  }
}

Deno.serve(async (req) => {
  if (!(await internalAuth(req))) return json({ error: "unauthorized" }, 401);
  const body = await req.json().catch(() => ({}));
  const now = Date.now();
  try {
    const st = await loadState(["markets", "poll_ok_at", "health", "topic_llm"]);
    const h = st.health ?? { down: false };

    // LLM topic classifier (independent of the market window)
    const llm = st.topic_llm ?? {}, llmDown = !!llm.down || !!body?.simulate_llm;
    let llmSent: string | null = null;
    if (llmDown && !h.llm_alerted) {
      const why = body?.simulate_llm ? `จำลอง: ${String(body.simulate_llm).slice(0, 80)}` : `${llm.last_error?.kind ?? "?"} · ${llm.last_error?.msg ?? ""}`;
      const hint = llm.last_error?.kind === "auth" ? "\nkey ใช้ไม่ได้/หมดอายุ → สร้าง key ใหม่ แล้วรัน npx supabase secrets set ANTHROPIC_API_KEY=…"
        : llm.last_error?.kind === "credit" ? "\nเครดิตหมด → เติมเงินที่ console.anthropic.com (Billing)" : "";
      llmSent = `⚠️ <b>LLM จัดหมวดโพสต์ใช้ไม่ได้</b>: ${esc(why.slice(0, 300))}${hint}\nตอนนี้ใช้ keyword แทนชั่วคราว · ${th(now)} (เวลาไทย)`;
    } else if (!llmDown && h.llm_alerted) {
      llmSent = `✅ <b>LLM จัดหมวดโพสต์กลับมาใช้ได้</b> (ใช้ไม่ได้ไป ${Math.max(1, Math.round((now - (h.llm_since ?? now)) / MIN))} นาที)\n${th(now)} (เวลาไทย)`;
    }
    if (llmSent) {
      await telegram(llmSent);
      h.llm_alerted = llmDown;
      h.llm_since = llmDown ? now : null;
      await saveState({ health: h });
    }
    const markets: Market[] = st.markets ?? [];
    await bookCheck(markets, h, now, body);
    const open = markets.filter((m) => m.s <= now && m.e > now).sort((a, b) => a.e - b.e);
    const inWindow = open.some((m) => m.e - now < WINDOW);
    if (!inWindow && !h.down && !body?.force) return json({ ok: true, skipped: "no market < 4h" });

    const problems: string[] = [];
    if (body?.simulate) problems.push(`จำลอง: ${String(body.simulate).slice(0, 80)}`);

    const age = now - (st.poll_ok_at ?? 0);
    if (age > POLL_MAX_AGE) problems.push(`poll ไม่สำเร็จมา ${st.poll_ok_at ? fmtMin(age) : "?"} นาที`);

    const xs = await status(`${XT}/users/elonmusk/posts?platform=X&startDate=${iso(now - MIN)}&endDate=${iso(now)}`);
    if (xs !== 200) problems.push(`xtracker API ตอบ ${xs}`);
    const near = open[0] ?? markets[0];
    const gs = await status(`${GM}/events?slug=${encodeURIComponent(near?.slug ?? "")}`);
    if (gs !== 200) problems.push(`gamma-api ตอบ ${gs}`);

    let mismatch: string | null = null;
    if (open[0] && xs === 200) {
      const m = open[0];
      const [official, { count, error }] = await Promise.all([
        officialCount(m.id),
        sb.from("posts").select("id", { count: "exact", head: true }).gte("created_at", iso(m.s)).lte("created_at", iso(m.e)),
      ]);
      if (error) problems.push(`อ่านตาราง posts ไม่ได้: ${error.message}`);
      else if (official != null && count != null && official !== count) {
        mismatch = `ยอดไม่ตรง ${esc(shortTitle(m.title))}: posts ${count} vs xtracker ${official}`;
        if (h.mismatch_prev) problems.push(mismatch);
      }
    }

    const nh = { ...h, last_check: now, reasons: problems, mismatch_prev: !!mismatch, last_mismatch: mismatch };
    let sent: string | null = null;
    if (problems.length && !h.down) {
      sent = `⚠️ <b>ระบบมีปัญหา</b>: ${esc(problems.join(" · "))}\n${th(now)} (เวลาไทย)`;
      nh.down = true;
      nh.since = now;
    } else if (!problems.length && h.down) {
      sent = `✅ <b>กลับมาปกติ</b> (ล่มไป ${Math.max(1, Math.round((now - h.since) / MIN))} นาที)\n${th(now)} (เวลาไทย)`;
      nh.down = false;
      nh.since = null;
    }
    if (!problems.length) nh.last_ok = now;
    if (sent) await telegram(sent);
    await saveState({ health: nh });
    return json({ ok: true, down: nh.down, problems, mismatch, sent: !!sent, in_window: inWindow });
  } catch (e) {
    console.error(e);
    return json({ ok: false, error: String(e) }, 500);
  }
});
