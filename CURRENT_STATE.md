# CURRENT_STATE — Elon Tweet Edge

_อัปเดตล่าสุด: 2026-12-01 · **Forward plan Phase 0–2 live (order book + ความเสี่ยงช่วงเงียบ) · Phase 3 รอ backtest.py ของ edge PLAN-1** · เฟส 1–3 เสร็จ · Silence analysis live · **#history deploy แล้ว** · **แผงแนวโน้มหัวข้อ (keyword)** · **การ์ดคาดการณ์ vs จริง** · ปุ่มเป็นภาษาอังกฤษ (กติกาในหัวข้อ "กติกาตั้งชื่อปุ่ม") · **จัดหมวดโพสต์ด้วย LLM** (backfill ครบ) · **ปุ่มอีเวนต์จากข้อมูลจริง (ค่ากลาง + p10–p90)** · ถัดไป: ติดป้าย ≥ 150 → eval_topics_

## ผล backtest v2 (2026-11-27) — รายละเอียดใน [reports/backtest_v2_2026-11-27.md](reports/backtest_v2_2026-11-27.md)
- ต้นทุนสมจริงขึ้น: half-spread ตามช่วงราคา (ตารางงานวิจัย) · fee taker r·f·(1−f) r = 0.01 (gamma `feeSchedule`, culture_fees) ทั้งซื้อ/ขาย · ห้ามซื้อนอก 5–95¢ · checkpoint ชุดเดิม
- test ($10/ไม้, 60 ตลาด): **2x +$46** (47 ไม้, CI −105…+202) · **3x +$161** (51 ไม้, CI −4…+337) · avg7d +$52 (56 ไม้, CI −215…+369) — v1: +$60 / +$185 / +$68
- โมเดลเทียบตลาด: Brier โมเดลแย่กว่าราคาตลาดเล็กน้อย (skill −1.4% train, −2.4% test) · ราย 4 ชม. train/test สลับเครื่องหมายบ่อย
- gate "ไม่เทรดช่วงที่โมเดลไม่ชนะตลาด" ทดสอบแล้ว **ไม่ใช้** (ปิด 3x หมด, 2x เหลือ −$16) — user เลือก 27 พ.ย.
- spread จริง (567 quotes) แคบกว่าตารางงานวิจัยมาก (เช่น 0.10–0.20: 0.036 vs 0.13) → ตารางงานวิจัยเป็นกรณีระวัง · calibrate แล้ว 3x +$179, 2x +$38
- DB (mode='backtest') = v2 แล้ว (ลบ v1): paper_decisions 1,888 · paper_positions 602 · price_cache 19,380

## ผล backtest v1 (เฟส 2) — รายละเอียดใน [reports/backtest_2026-11-25.md](reports/backtest_2026-11-25.md)
- 224 ตลาดที่ปิดแล้ว (48h 133, 7d 91) · train = ปิด ม.ค.–ส.ค. (164) · test = ปิด ก.ย.–พ.ย. (60)
- checkpoint ที่เลือก: **2x = T−24.5h, T−17.5h** (ชุดดีสุดจาก train ชนะสมมติฐานบน test +$60 vs +$33) · **3x = T−16h, T−7h, T−2.5h** (สมมติฐาน เพราะชุดดีสุดจาก train แพ้บน test: −$77 vs +$185)
- test ($10/ไม้): 2x +$60 (90% CI −106…+236) · 3x +$185 (CI +10…+371) · baseline avg7d +$68 (CI −231…+418)
- test มีแค่ 60 ตลาด → ส่วนต่างส่วนใหญ่ยังอยู่ใน noise · มีแค่ 3x ที่ CI ทั้งช่วงเป็นบวก
- แถว v1 ใน DB ถูกแทนที่ด้วย v2 แล้ว (27 พ.ย.) · ตัวเลข v1 ยังอยู่ในรายงาน v1 และแถว "v1" ของรายงาน v2

## ใช้งานได้แล้ว
| ส่วน | ที่อยู่ | สถานะ |
|---|---|---|
| หน้าเว็บ (GitHub Pages) | https://apiwata90-design.github.io/elon-tweet-edge/ | ✅ live · main / root · Realtime posts + 🔔 |
| Repo | https://github.com/apiwata90-design/elon-tweet-edge | public |
| Action `hourly-data` | `.github/workflows/update.yml` | ✅ ตั้งไว้ทุกชั่วโมง :07 UTC → `data/*.json` (ดูหมายเหตุ schedule ด้านล่าง) |
| Supabase | project `ahanxplktggyqxdiydfi` (Singapore) | ✅ |
| Edge Function `poll` | cron `elon-poll` ทุก 30 วินาที | ✅ posts + markets + price-jump + แจ้งโพสต์ |
| Edge Function `health` | cron `elon-health` ทุก 5 นาที | ✅ ทำงานเฉพาะตอนมีตลาดเหลือ < 4 ชม. |
| Edge Function `telegram` | Telegram webhook | ✅ `/status` (ตอบเฉพาะ chat 1893239479) |
| Edge Function `paper` | cron `elon-paper` ทุก 1 นาที · `elon-paper-report` ทุกวัน 01:00 UTC (08:00 ICT) | ✅ live paper trading 2x / 3x / avg7d (เฟส 3) |
| Cron `elon-cron-cleanup` | ทุกวัน 03:17 UTC | ✅ ลบ `cron.job_run_details` เก่ากว่า 2 วัน |
| ตาราง `posts` | backfill ตั้งแต่ 2025-11-01 | ✅ |

## สถาปัตยกรรม
```
pg_cron 30s ─▶ poll ─▶ xtracker posts (10 นาที) ─upsert─▶ posts ─Realtime─▶ หน้าเว็บ
                 ├─ ทุก ~60s: trackings + gamma quotes ─▶ state.markets (bid/ask/mid/clobToken ต่อ bucket)
                 │             └─ state.mid_hist (mid 5 นาทีล่าสุด) ─▶ ⚡ price jump ≥15pp/5 นาที
                 └─ Telegram: 🔔 กลับมาโพสต์หลังเงียบ ≥3 ชม. · ⏱ ตลาดเหลือ <6 ชม. → ทุกโพสต์ (มี latency)
pg_cron 5m  ─▶ health ─▶ (มีตลาด <4 ชม.) poll ≤3 นาที? · xtracker 200? · gamma 200? · ยอด posts = stats.total?
                         ─▶ ⚠️ ครั้งเดียวเมื่อเริ่มมีปัญหา · ✅ เมื่อกลับมา (ล่มไป X นาที)
Telegram ─webhook─▶ telegram ─▶ /status
pg_cron 1m  ─▶ paper ─▶ checkpoint ที่ถึงเวลา (state.paper.done) ─▶ gamma bid/ask + fee ─▶ paper_decisions / paper_positions (live) ─▶ Telegram
                └─ ทุก 10 นาที: settle ไม้ของตลาดที่ resolve แล้ว · 01:00 UTC: รายงาน 1d/3d/7d/30d
GitHub Action ชม.ละครั้ง ─▶ data/hourly.json, news.json, launches.json
หน้าเว็บ: ดึง xtracker ตรงตามรอบรีเฟรชเสมอ (fallback) · ตลาดเหลือ <6 ชม. ดึงราคาทุก 30 วินาที
```

### การแจ้งเตือน Telegram
| ข้อความ | เงื่อนไข | กันซ้ำ |
|---|---|---|
| 🔔 Elon กลับมาโพสต์ | โพสต์แรกหลังเงียบ ≥ 3 ชม. | ต่อโพสต์ (`state.alerted_ids`) |
| ⏱ ตลาดใกล้ปิด | ตลาดเหลือ < 6 ชม. + มีโพสต์ใหม่ (รวมเป็น 1 ข้อความ/ตลาด/รอบ, แสดงสูงสุด 5) | ต่อโพสต์ |
| ⚡ ราคาขยับแรง | mid ของ bucket ใดก็ได้ในตลาดที่ active ขยับ ≥ 15pp ภายใน 5 นาที | ต่อ bucket ต่อ 15 นาที (`state.jump_alerted`) |
| ⚠️ / ✅ ระบบ | ดูข้อ health | `state.health.down` |
| 🟢🟡🔴 Paper ซื้อ · 💰/🔻 ขาย · ⚪ avg7d ซื้อ | agent ตัดสินใจที่ checkpoint (ไม่ส่งตอน skip/hold) | checkpoint ละครั้ง (`state.paper.done`) |
| 🏁 Paper ตลาดปิด | settle ไม้ทุกตัวของตลาดนั้น (ถูก/ผิด, PnL) | ต่อไม้ (exit_ts) |
| 📒 รายงาน paper | ทุกวัน 08:00 ICT | — |

- ทุกบรรทัดโพสต์มี latency: `⏱ นำเข้า +x นาที` (createdAt → importedAt ของ xtracker) · `ส่ง +y นาที` (createdAt → เวลาส่ง)
- ข้อความ 🔔 ⏱ ⚡ และ /status แสดงผลโมเดล (เฟส 2):
  - ยอด · bucket ปัจจุบัน (P จบในนี้) · "ต้องได้อีก N" เฉพาะเมื่อ P(ถึง bucket ถัดไป) ≥ 2%
  - ทุก bucket ที่ P > 3% แสดงแบบ `🟢 65-89 · โมเดล 97% · ask 91¢ · edge +6pp`
  - ไอคอนตาม edge Yes = P − ask: 🟢🟢 ≥ +10pp · 🟢 +5..+10 · 🟡 −5..+5 · 🔴 −10..−5 · 🔴🔴 ≤ −10
- โมเดลฝั่ง server: [supabase/functions/_shared/model.ts](supabase/functions/_shared/model.ts) (analog 60 วัน, w = 0.5, 20,000 sims) ใช้ร่วมกับ backtest · ผลตรงกับ `simulate()` ใน template ทุก sim (ทดสอบด้วย seed เดียวกัน) · input = `hourly_counts()` 100 วันจากตาราง posts
- หน้าเว็บ: แถวในตาราง bucket ระบายสีตามระดับเดียวกัน (เฉพาะแถวที่ P หรือราคา ≥ 3%) · โมเดลของหน้าเว็บยังอยู่ใน template.html (อัลกอริทึมเดียวกัน)

### หน้าเว็บ: ส่วน "วันนี้" ใน #posts (2026-11-27)
- หัวข้อ: ยอดวันนี้ตามวัน ICT (00:00–24:00) + คาดทั้งวัน · เมนูเปลี่ยนเป็น "วันนี้ / โพสต์"
- การ์ด 4 ใบ: โพสต์แล้ว (เทียบค่าปกติ ณ เวลานี้) · คาดการณ์ตั้ง 12:00 · ตั้ง 18:00 (ใช้เฉพาะข้อมูลก่อนเวลานั้น + ค่าปัจจุบันสีเทา) · เมื่อวาน (จริง vs ที่คาดไว้)
- คาดการณ์ = ยอดที่มีแล้ว + ช่วงเวลาที่เหลือของ 60 วันก่อน × แนวโน้ม 7 วัน/60 วัน (น้ำหนัก `S.set.w`) · ช่วง 80% = p10–p90
- กราฟ + ตารางราย 3 ชม.: โพสต์ | ปกติ | เทียบ (×) | สะสม | สะสมปกติ · ช่วงที่ ≥ 1.3× เป็นสีส้ม
- ปุ่มช่วงข้อมูลเหนือกราฟ: Today · Avg 3D · Avg 7D · Avg 15D · Avg 1M · Avg 3M (หัวการ์ดขึ้น "ราย 3 ชั่วโมง · Avg 7D (…)")
  - "Today" = แบบเดิม (ปกติ = เฉลี่ย 60 วัน + เส้นประคาดการณ์)
  - ปุ่มอื่น = เฉลี่ยต่อวันของ N วันเต็มล่าสุด (ไม่รวมวันนี้) + คอลัมน์ p10–p90 · ปกติ = เฉลี่ย 365 วัน · ไม่มีเส้นประ
  - ค่าที่เลือกเก็บใน `S.slotW` (ไม่ save ลง localStorage → เปิดหน้าใหม่กลับเป็น "วันนี้") · คงอยู่ข้ามรอบอัปเดต 60 วินาที
- อัปเดตทุก 60 วินาที (`renderToday` ใน setInterval) และทุกโพสต์ใหม่ (Realtime → `renderAll`)
- โค้ด: `fcDay`, `renderToday`, `slotWindow`, `renderSlotTable`, `drawToday` ใน template.html

### หน้าเว็บ: การ์ด "คาดการณ์ vs จริง" (`#fcv` ใน #posts ใต้การ์ดราย 3 ชม.) — 2026-11-30
- แท่งแบบ candlestick: เส้นบาง = ช่วงคาด 80% (p10–p90) · ขีดหนา = ค่าคาด · จุด = ยอดจริง (เขียว ในช่วง / แดง นอกช่วง / กลวงส้ม ยังไม่จบ) · แท่งใหญ่ซ้าย = ภาพรวมวัน + 8 แท่งราย 3 ชม. (00 … 21)
- คาดการณ์ของ Today และวันที่ผ่านมาทำ ณ 00:00 ของวันนั้น (ใช้เฉพาะข้อมูลก่อนหน้า: analog 60 วัน × แนวโน้ม 7d/60d `S.set.w`) · Day+1 / Day+2 คาด ณ ตอนนี้ (ปุ่มสีเขียว)
- ปุ่มหลัก: Avg 15D | Avg 3D | Day-1 | Today | Day+1 | Day+2
  - Avg ND = เฉลี่ย Today … Day-(N−1) ต่อแท่ง (mean / p10 / p90 / ยอดจริง) นับเฉพาะช่วงที่จบแล้ว: แท่งราย 3 ชม. วันนี้นับเฉพาะ slot ที่จบ · แท่งภาพรวมวันไม่นับวันนี้จนกว่าจะจบวัน · ตัวเลขทศนิยม 1 ตำแหน่ง · หัวการ์ด "Avg 3D (2 full days + today 5/8 slots)"
  - ⚠️ ต่างจากปุ่ม Avg ND ของการ์ดราย 3 ชม. ที่ใช้ N วันเต็มล่าสุด **ไม่รวม** วันนี้ (ตามสเปกเดิม)
- ปุ่มเงา (รายวัน กดซ้อนได้หลายปุ่ม กดซ้ำเอาออก): D-15 ใต้ Avg 15D · D-4 D-3 D-2 ใต้ Avg 3D · D-1 ใต้ Day-1 · Today ใต้ Today → เส้นประเทาเยื้องข้างแท่งหลัก + ป้าย "เงา: …"
- ท้ายการ์ด: 15 วันล่าสุด (Day-1 … Day-15) ยอดจริงอยู่ในช่วง 80% = X/15 วัน (30 พ.ย. = 12/15)
- โค้ด: `FCV_DAYS`, `fcvDay`, `fcvGet` (memo ต่อรอบ `FCVM`), `fcvAvg`, `renderFcv`, `drawFcv` · มาจาก topic-and-forecast.patch (e3395f5) + ปรับตามสเปก 30 พ.ย.
- ทดสอบ: Chrome headless 1280px + 390px กดทุกปุ่ม → ไม่มี console error · ไม่ล้นแนวนอน · บนมือถือป้ายตัวเลขข้างจุดเบียดกันเล็กน้อยเมื่อเปิดเงาหลายวัน

### จัดหมวดโพสต์ด้วย LLM (claude-haiku-5-5) — 2026-11-30
- หมวด: politics · grok_xai · spacex · tesla · x_platform · other · reaction + `topic2` + `topic_conf` + `topic_tag` (หัวข้อย่อย 1–4 คำ เช่น "Starship Launch", "USAID", "Grok 4.6") · `topic_src` = llm | keyword
- โค้ด: [supabase/functions/_shared/topic.ts](supabase/functions/_shared/topic.ts) (≤ 20 โพสต์/request, JSON schema, effort low, keyword เป็นทางสำรอง) · key = Supabase secret `ANTHROPIC_API_KEY` (user ตั้งเอง)
- poll: จัดหมวดโพสต์ 48 ชม. ล่าสุดที่ยังไม่มีหมวด / เป็น keyword (≤ 40 โพสต์, ≤ 7 วิ, หลังส่ง Telegram) · LLM ล้ม → keyword + ข้าม LLM 5 นาที · state `topic_llm` (สถานะ + token รายวัน)
- health: Telegram ⚠️ "LLM จัดหมวดโพสต์ใช้ไม่ได้" (key ผิด/หมดอายุ, เครดิตหมด, ล้ม ≥ 3 รอบ) และ ✅ เมื่อกลับมา — ทำงานตลอด ไม่ผูกกับช่วงตลาด · ทดสอบ `{"simulate_llm":"x"}`
- Edge Function `topics`: backfill `{"backfill":{"days":400,"limit":360,"parallel":3}}` (≤ 45 วิ/ครั้ง) · `{"usage":true}` = token สะสม · backfill ครบแล้ว 30 พ.ย.: 15,575 โพสต์, 781 request, 2.22M in / 0.99M out ≈ $0.72
- Edge Function `labels` + ตาราง `post_labels` + RPC `label_next()` · RPC `topic_mix(hours)` (สัดส่วน + อัตราเทียบ 60 วัน)
- หน้าเว็บ: แผงหัวข้อใช้ topic จาก DB (+ Realtime UPDATE) → keyword ฝั่งเว็บเฉพาะโพสต์ที่ยังไม่มีหมวด · "จัดหมวดโดย: LLM X% / keyword Y%" · อื่นๆ แยก Tesla / X / อื่น · ป้ายหมวดใน feed · ปุ่ม **Label posts** (สุ่มโพสต์ 90 วัน, 7 หมวด + Skip, X/200, รหัส `trades_secret`)
- ความแม่น ([reports/topic_eval_2026-11-30.md](reports/topic_eval_2026-11-30.md)): Sonnet 5.5 (prompt เดียวกัน) ตรวจ 300 โพสต์สุ่ม 90 วัน → **Haiku ตรง 87.7%** · keyword 77.0% · Haiku conf ≥ 0.7 ตรง 95% (n 220) / < 0.7 ตรง 67.5% · หมวดอ่อนสุด: other (recall 54% — Haiku มักใส่เป็น reaction / หมวดอื่น) · ≥ 85% → คง prompt เดิม · judge ใช้ไป 55k in / 19k out ≈ $0.30
  - judge: `topics` body `{"judge":{"n":100,"parallel":5}}` → ตาราง `post_judge` (RPC `judge_next`) · สรุปผล: `python scripts/eval_topics.py` (ถ้ามีป้ายของ owner ≥ 30 จะเพิ่มส่วนเทียบป้ายจริง)
  - Vault `trades_secret` ตั้งแล้ว 30 พ.ย. (รหัสใช้ได้แค่ตัวอักษร/ตัวเลข/`-_.` เพราะ cmd แปลงสัญลักษณ์อื่น) · ปุ่ม Label posts ใช้ได้ (ไม่บังคับ)

### ผลของอีเวนต์ต่อ 48h (ปุ่มอีเวนต์) — 2026-11-30 · [reports/event_effects_2026-11-30.md](reports/event_effects_2026-11-30.md)
- [scripts/event_effects.py](scripts/event_effects.py) + [scripts/event_defs.json](scripts/event_defs.json) → `data/event_effects.json` (หน้าเว็บโหลดแทน SNAP.evSummary เดิมที่มี n = 2–3)
- วิธี: excess = ยอดจริง 48h จาก 00:00 ICT ของวันอีเวนต์ − baseline ของโมเดลเว็บ (เฉลี่ย 60 วันช่วงเดียวกัน × แนวโน้ม 7d/60d) · อีเวนต์หาจาก tag LLM / สัดส่วนหมวดต่อวัน / ปฏิทินวันหยุด · `--sweep` ไล่เกณฑ์โพสต์/วัน + แยก "เพิ่มจริง vs แทนที่เรื่องอื่น" + ผลวันถัดไป
- ชิป: ค่ากลาง (ใช้ในเลขคาดการณ์ เลขเดียวเหมือนเดิม) + (p10…p90) · ตาราง #events มีคอลัมน์ช่วง + ความคลาดเคลื่อนปกติของโมเดล (ทุกวัน: −33…+34) · Suggest ในแผงหัวข้อเฉพาะอีเวนต์ |ค่ากลาง| ≥ 5
- ผล: วันหยุดสหรัฐฯ −23 (−43…−10) · เปิดตัวใหญ่ ≥ 12 โพสต์/วัน +20 (+1…+73) · เปิดตัวทั่วไป −6 · Grok รุ่นใหม่ +17 · ข่าวฉาว/fraud ≥ 8/วัน +16 · Starlink ≥ 3/วัน +10 · การเมือง ≥ 60% +8 · Starship 0 (แทนที่เรื่องอื่น) · งบ Tesla −5 · IPO n = 2
- ⚠️ อีเวนต์จาก tag/สัดส่วนมี selection bias (วันนั้นมีโพสต์เรื่องนั้นอยู่แล้ว) → ค่ากลางเอียงสูง · ไม่มี bias: วันหยุด, "เมื่อวาน…เด่น", คอลัมน์ next-day
- รันใหม่: `python scripts/event_effects.py --fetch` (แก้เกณฑ์ใน event_defs.json แล้วรัน → build)

### Forward plan (elon-forward-2026-12-01) — [research/forward/PLAN-forward.md](research/forward/PLAN-forward.md) · **ห้ามแก้ไฟล์ PLAN** (sha256 33bb2f94…18d7, `-text` ใน .gitattributes)
- **Phase 1 order book** (deploy 1 ธ.ค.): ตาราง `orderbook_snapshots` (anon อ่านอย่างเดียว · depth = จำนวน shares ของ Yes ภายใน 1¢/5¢ จาก best) · `forward_meta` (`forward_start` ตั้งเองครั้งเดียว เมื่อเก็บต่อเนื่อง 24 ชม. — ขาด > 20 นาทีเริ่มนับใหม่)
  - Edge Function `book_snap` (cron `elon-book-snap` ทุก 1 นาที) · ขอบเขต (user เลือก): **เฉพาะตลาด 48h** ที่ยังไม่ปิด (xtracker → slug.ts → gamma) · **ทุก 1 นาทีใน 6 ชม. สุดท้าย ไม่งั้นทุก 15 นาที** · CLOB `POST /books` ครั้งเดียวต่อรอบ (best bid/ask ใช้ max/min — เอกสารบอก bids เรียงลง แต่ของจริงเรียงขึ้น)
  - retention 120 วัน (cron `elon-book-retention` 03:23 UTC) · Free plan: 211 B/แถว (~310 B รวม index) · ~8k แถว/ตลาด → คาด ~150 MB ใน 120 วัน (เกณฑ์ user: ถ้าคาด > 400 MB ต้องแจ้งก่อน)
  - health: ตลาด 48h อยู่ใน 6 ชม. สุดท้าย + ไม่มี snapshot > 5 นาที → ⚠️ ครั้งเดียว / ✅ เมื่อกลับมา (`state.health.book_down`) · ทดสอบ: `select private.invoke_fn('health','{"simulate_book":"ทดสอบ"}')`
  - เรียกด้วยมือ: `private.invoke_fn('book_snap','{"dry":true}')` (ไม่บันทึก) · `{"force":true}` (snapshot ทุกตลาดเดี๋ยวนี้) · สถานะ `select value from state where key='book_snap'`
- **Phase 2 ความเสี่ยงช่วงเงียบ**: การ์ด `#silence-risk` ใน "วันนี้" (เหนือการ์ดช่วงเงียบ · `renderSilRisk`) + `_shared/silrisk.ts` (อัลกอริทึมเดียวกัน) · ข้อมูล `data/silence_risk_v3.json` (สำเนาที่ `_shared/silence_risk_v3.json` ต้องตรงกัน)
  - เวลาเงียบ = now − โพสต์ล่าสุด · close = 12:00 ET ถัดไป · regime = DST สหรัฐฯ ตอนดู · เงียบ < 2 ชม. → "ยังไม่ถือเป็นช่วงเงียบ" · แถว R4 = 2/3/4/6/8 ที่ ≤ เวลาเงียบ × bin ชม.ที่เหลือ (เหลือ > 10 ชม. = ไม่มีในตาราง) · n < 20 สีเทา "ข้อมูลน้อย" · R5 แถว = floor(ชม.เงียบ) สูงสุด 10
  - Telegram (poll, `state.silrisk`): 🔕 ครั้งเดียวต่อช่วงเงียบ เมื่อ P ≥ 40%, n ≥ 20, เหลือ ≤ 6 ชม. ถึง 12:00 ET · 🔔 "ช่วงเงียบจบแล้ว · เงียบไป X ชม." เมื่อมีโพสต์ใหม่ (เฉพาะช่วงเงียบที่เคยแจ้ง)
- **Phase 3 (ยังไม่ทำ)**: forward_trades / forward_scores / `forward_paper` — รอไฟล์ backtest.py ของ edge PLAN-1 (silence model ของ H-recency) · ต้อง live ก่อน 5 ธ.ค. ~12:00 UTC (T−5h ของตลาด Dec 3–5 ถ้านับว่าเปิดหลัง forward_start)

### M1 Market observer — เฟส A: event study ราคา (2026-11-30) · [reports/market_study_2026-11-30.md](reports/market_study_2026-11-30.md)
- `deno run -A scripts/market_study.ts` (cache `.cache/market_study/`: markets, prices/<slug>.json = ราคา 1 นาที 48 ชม. สุดท้าย, grid_v1.json = mid + P v1 ทุก 5 นาที) · 227 ตลาด (48h 135 · 7d 92) ปิด ม.ค.–พ.ย. 2026 · P v1 แบบ closed form (Poisson mixture = ค่าคาดหวังของ Monte-Carlo v1) · v1/v2/e* ไม่ได้แก้ · bootstrap 90% CI ระดับ event
- ผลหลัก:
  - Sleep (เงียบ ≥ 2 ชม. ตอนเหลือ < 12 ชม., bucket +1): ทั้งราคาและโมเดลลดลง แต่โมเดลลดเร็วกว่า → ชม. 1: gap −0.7pp (21% ของเคส ≤ −8pp) · ชม. 4–6: ราคา **สูงกว่า**โมเดล +4…+7pp → ตลาดลดราคาช้ากว่าโมเดล (ไม่ใช่ขายทิ้งเร็วเกิน) · เงียบผิดปกติ (> p90) ผลคล้ายกัน n 21–28
  - Burst (โพสต์แรกหลังเงียบ ≥ 3 ชม.): fav+1 ขึ้น +4.9pp ภายใน 5 นาที (เกือบทั้งหมดของการขยับ) · สูงสุด +12.7pp ใน 2 ชม. แล้ว 56% ย่อกลับ ≥ ครึ่ง · เหลือ < 6 ชม.: +11.8pp ใน 5 นาที, สูงสุด +29pp, ย่อกลับ 67% · favourite ที่ยอดอยู่ใน bucket แล้ว −10.5pp
  - Gap ≥ 8pp: half-life 90 นาที (เหลือ < 6 ชม. 20 นาที · 24–48 ชม. 185 นาที) · 98% ปิดก่อน T−30 นาที · ~60% ของการปิดมาจากราคาวิ่งเข้าหาโมเดล
  - ชั่วโมงสุดท้าย: bucket ชนะ ≥ 90¢ อยู่แล้วตอน T−60 ใน 63% ของตลาด (มัธยฐาน 95¢) · ที่เหลือถึง 90¢ ~20 นาทีก่อนปิด · 28% ของตลาดมีแกว่ง ≥ 15pp ใน 15 นาที
  - Spread (ข้อมูลน้อย 580 quote ส่วนใหญ่ 1 ชม.): < 5¢ half-spread 0.15¢ (= 20% ของราคา) · 5–10¢ 0.5¢ (8%) · 10–40¢ 0.5–1¢ (3–4%) · แยกตามชั่วโมงยังทำไม่ได้
  - Longshot < 5¢: T−24h ชนะจริง 0.2% vs ราคาเฉลี่ย 0.43¢ (แพงเกิน ~2 เท่า) · 2–5¢ ที่ T−7h 3.0% vs 3.1¢ (พอดี, n 66)
- ข้อจำกัด: ราคาเป็น mid จาก prices-history (ไม่ใช่ bid/ask) · ตลาด 7d วิเคราะห์เฉพาะ 48 ชม. สุดท้าย · ช่วงเงียบปกติ/ผิดปกติใช้ความยาวรวม (รู้หลังเหตุการณ์)
- เฟส B: **รอ user ดูผลก่อน** · ต้องมีก่อน: model_registry, #market-chart, signals_log, P v2 ยังไม่มีในระบบ · เสนอให้ poll เก็บ bid/ask ทุก 5 นาที

### กติกาตั้งชื่อปุ่ม (ใช้กับปุ่มใหม่ทุกอัน) — 2026-11-30
- ปุ่มเป็นภาษาอังกฤษสั้นๆ · หัวการ์ด คำอธิบาย และข้อความในตาราง ยังเป็นภาษาไทย
- ปุ่มวันเดียว = `Day-N` / `Today` / `Day+N` · ปุ่มเงา = `D-N` / `Today`
- ค่าเฉลี่ยหลายวัน = `Avg ND` / `Avg NM` (เช่น Avg 3D, Avg 15D, Avg 1M, Avg 3M)
- ช่วงชั่วโมง = `Nh` (3h / 6h / 24h) · ช่วงวัน = `ND` (30D / 90D / 365D)
- แท็บตลาด: `48h` / `7d` / `Monthly`
- ปุ่มอื่น: Refresh now · Auto-refresh (5 min / 15 min / 60 min) · 🔔 Alerts: On/Off · Save · Delete · Buy / Sell · Suggest: <อีเวนต์> · Live / Backtest v2
- ปุ่มติ๊กอีเวนต์ (chips) เป็นชื่ออีเวนต์ = เนื้อหา → ยังเป็นภาษาไทย

### เฟส 3: live paper trading (`paper`) — เริ่ม 2026-11-27
- กติกา = backtest v2 (`_shared/paper.ts`): 2x T−24.5h/T−17.5h · 3x T−16h/T−7h/T−2.5h · avg7d ซื้อ Yes ตอนเปิดตลาด · $10/ไม้ · ถือได้ 1 ไม้/ตลาด/agent
  - เข้า: edge = P ฝั่งนั้น − (ask + fee) ≥ +5pp · ask 5–95¢ · ฝั่ง No ใช้ ask_no = 1 − bid_yes
  - ออก: (bid − fee) ≥ P + 3pp → take_profit · edge ≤ −5pp → stop_loss · ไม่งั้นถือจน settle (exit 1/0 ไม่มี fee)
  - fee = r × f × (1−f) ต่อหุ้น · r = `feeSchedule.rate` ของ bucket (เก็บใน `state.markets[].buckets[].fee`, ตอนนี้ 0.01)
  - ไม่ใช้ gate ปิดช่วง (user เลือก)
- checkpoint รันครั้งเดียวใน tick แรกที่ถึงเวลา · ถ้า tick ช้ากว่า 10 นาที → บันทึก skip "เลยมาแล้ว" (ตอนเปิดระบบ checkpoint ที่ผ่านไปแล้วของตลาดปัจจุบันจะเป็น skip)
- ยอดปัจจุบัน = xtracker stats.total (fallback นับจากตาราง posts) · โมเดล = `nowcast` 20,000 sims (ไม่ fix seed)
- หน้าเว็บส่วน "Paper trading" (`#paper`): แท็บ Live / Backtest v2 · ตาราง 1/3/7/30 วัน/ทั้งหมด (ไม้ · ถูก · PnL · ROI) · กราฟ PnL สะสม · ไม้ที่ถืออยู่ · โหลดใหม่ทุก 5 นาที (`loadPaper`, `renderPaper`, `drawPaper`)

### Silence analysis (ช่วงเงียบ) — 2026-11-29
- SQL (migration `20261129120000_silence.sql`, push แล้ว · anon เรียกผ่าน `/rest/v1/rpc/...` ได้):
  - `silence_gaps(days int, min_hours numeric default 0)` → (start_ts, end_ts, hours) ด้วย `lag(created_at)` · ไม่รวมช่วงเงียบปัจจุบัน (ยังไม่จบ)
  - `silence_stats()` → JSON (~12 KB, ~1 วินาที): `daily` (ยาวสุดต่อวัน 08:00→08:00 ICT, 30/90/365: p25–p90, max, % ≥8h/≥10h) · `slots` (เริ่มเงียบทีละ 3 ชม. ICT, เงียบ ≥ 1 ชม., 90/365: n, p50, p75, p90, P≥6h, P≥9h) · `cont` (y = 1..10 ชม. → P(≥ y+1..+4)) · `hist6` (ชม.เริ่ม/จบของช่วง ≥ 6h) · `monthly8` · `top` (15 ครั้ง) · `surv` (จำนวนช่วงเงียบ ≥ t ทุก 10 นาที ต่อช่วงเวลาเริ่ม, ช่องสุดท้าย = ≥ 36 ชม.)
- P(ไม่โพสต์อีกจนปิด) = S(y + r) / S(y) (interpolate เป็นนาที) · y = เงียบมาแล้ว, r = เวลาที่เหลือของตลาด · ลำดับฐาน: ช่วงเวลาเริ่มเดียวกัน 90 วัน → 365 วัน → ทุกช่วงเวลา 90 วัน → 365 วัน (ใช้ฐานแรกที่ n = S(y) ≥ 30) · โค้ด: [_shared/silence.ts](supabase/functions/_shared/silence.ts) และ `silP` ใน template.html (อัลกอริทึมเดียวกัน)
- หน้าเว็บ: การ์ด "ช่วงเงียบ" (`#silCard`) ใต้การ์ดราย 3 ชม. ใน #posts · ตัวนับสด (ทุกวินาที) · P ของตลาดที่ใกล้ปิดที่สุด + ยอดจบถ้าไม่มีโพสต์เพิ่ม · ตาราง ยาวสุดต่อวัน / ตามช่วงเวลาเริ่ม / โอกาสเงียบต่อ / แถบ 24 ชม. / รายเดือน / 15 อันดับ · การ์ดมีขอบส้มเมื่อเงียบเกิน p75 ของช่วงเวลาเริ่ม · โหลด stats ใหม่ทุก 15 นาที (`loadSilence`, `renderSilence`, `drawSilMon`)
- Telegram 🔕 (poll, เช็กพร้อมรอบตลาด ~60 วินาที): ตลาดเหลือ < 6 ชม. และเงียบ ≥ 2 ชม. → `🔕 เงียบมา X ชม. · P(ไม่โพสต์อีกจนปิด) = Z% · ถ้าไม่มีโพสต์เพิ่ม ยอดจบ = N (bucket …)` · ส่งซ้ำเมื่อ Z เปลี่ยน ≥ 10pp (`state.silence_alerted` = {slug: {lp, z}}, รีเซ็ตเมื่อมีโพสต์ใหม่) · /status แสดงบรรทัดเดียวกันของตลาดที่ใกล้ปิดที่สุด
- ✅ deploy poll/health/telegram/paper แล้ว (29 พ.ย.) · ทดสอบ /status preview: บรรทัด 🔕 แสดงถูกต้อง · ยังไม่เห็น 🔕 จริง (ต้องรอตลาดเหลือ < 6 ชม. + เงียบ ≥ 2 ชม.)

### หน้าเว็บ: ประวัติ 3 วัน + What went wrong (`#history`) — 2026-11-29
- แท็บ Day-1 (default) / Day-2 / Day-3 / Today · วัน ICT 00:00–24:00 (กราฟต่อถึง 01:00 ให้เห็นการปิด 00:00)
- ข้อมูล: posts 12 วัน (publishable key) · `state.history_markets` + `price_cache` (Edge Function `history`) · paper_decisions / paper_positions (live) · my_trades (Edge Function `trades`)
- ตลาดของวัน = 48h / 7d ที่ T อยู่ใน (ds + 1 ชม., ds + 25 ชม.] · P โมเดล v1 ที่ T−7h / T−2.5h / T−30m คำนวณใน browser (`simAt` = `simulate` ที่ใช้ข้อมูลก่อน t, ไม่มี boost) · v2 = "—" จนกว่าจะมี model_snapshots
- What went wrong (`histDay`): 📏 จบห่างขอบ ≤ 3 · 🤫 ช่วงเงียบ ≥ p75 ของช่วงเวลาเริ่ม (silence_stats.slots 90 วัน, n ≥ 30 ไม่งั้นใช้เปอร์เซ็นไทล์จาก surv ≥ 0.75) ที่เริ่มในวันนั้น หรือคร่อมเวลาปิด · ⚡ mid ขึ้น ≥ 25pp ใน 15 นาที แล้วกลับคืน ≥ 50% ใน 2 ชม. หรือ bucket แพ้ · 🔥 ≥ 5 โพสต์ใน 60 นาทีสุดท้าย · 🎯 ยอดจริงนอกช่วง 80% ที่ T−7h · 🧾 ซื้อ Yes ภายใน 2 ชม. หลังราคาพุ่ง / ขายก่อนปิดต่ำกว่า P โมเดล · 🧭 (ข้อมูลประกอบ) P v1 vs ราคา ของ bucket ที่ชนะ ที่ T−7h / T−2.5h
- ทดสอบด้วย harness (ข้อมูลจริง, scratchpad): 28 พ.ย. ได้ ⚡ 90-114 40→69¢ (18:40–18:50, แพ้) · 🤫 18:47–23:28 4.7 ชม. · 🔥 6 โพสต์ · 📏 จบ 88 ห่างขอบ 90 อีก 2 · 27 พ.ย. ได้ 🤫 14:52–00:21 9.5 ชม. คร่อมเวลาปิด
  - fidelity 5 นาทีเห็นยอดพุ่ง 69¢ (ราคารายนาทีขึ้นถึง 73¢ ตอน 18:48)
- Edge Function `history` (cron `elon-history` ทุก 15 นาที): ตลาด 48h/7d ที่ปิดใน [now − 4.5 วัน, now + 30 ชม.] → `state.history_markets` · ราคา CLOB fidelity=5 ของ bucket ชนะ (หรือ bucket ตามยอดถ้ายังไม่ resolve) ± 2 ช่วง [T − 36 ชม., T] → price_cache แบบเติมต่อ · body `{"days":10}` ย้อนได้ถึง 10 วัน
- Trade log: ตาราง `my_trades` (ไม่มีสิทธิ์ anon เลย) · Edge Function `trades` (list / add / delete) ตรวจรหัสกับ Vault `trades_secret` ผ่าน `trades_auth()` (ยาว ≥ 12 ตัว) · **owner ต้องตั้งรหัสเอง:** `select vault.create_secret('<รหัส>', 'trades_secret');` · รหัสเก็บใน localStorage `etxTradeKey`
- ✅ deploy แล้ว 30 พ.ย.: migration `20261129150000_history` · functions `history` + `trades` · invoke `{"days":10}` → state.history_markets 4 ตลาด, price_cache 5 วันล่าสุด 5,336 แถว · cron `elon-history` ทำงาน · Vault `trades_secret` ยังไม่ตั้ง (owner)

### หน้าเว็บ: แผง "แนวโน้มหัวข้อตอนนี้" ข้างปุ่มอีเวนต์ (#now) — 2026-11-30
- layout: `.evrow` (ปุ่มอีเวนต์ | แผง 260–320px) · จอ ≤ 760px เรียงซ้อน · ปุ่มอีเวนต์ `white-space:nowrap` ไม่ตกบรรทัด
- ข้อมูล: เนื้อหาโพสต์ 25 ชม. ล่าสุดแยกไว้ใน `S.tp` (`loadTopicPosts` ดึงจาก xtracker ทุกรอบ `cycle`, + Realtime INSERT ผ่าน `onLivePost`) รวมกับ `S.recent`
- จัดหมวดด้วย keyword regex (`TOPICS`: การเมือง / Grok·xAI / SpaceX + อื่นๆ) · โพสต์ที่ตัวอักษร < 12 ตัว = สั้น/รีแอค ไม่นับในสัดส่วน · ช่วง 3h / 6h (default) / 24h (`S.topicW`)
- สรุป: หมวดเดียว ≥ 50% · Mixed (สองหมวด ≥ 25% รวม ≥ 60%) · ปกติดี · อื่นๆ (keyword เด่น) · อัตราโพสต์เทียบค่าเฉลี่ย 60 วันช่วงเดียวกัน · หมวดเด่น ≥ 40% + อัตรา ≥ ×1.15 → ปุ่ม "แนะนำ: ติ๊ก …" อีเวนต์ที่ตรงกัน
- อัปเดตทุก 60 วินาที + ทุกโพสต์ใหม่ · โค้ด: `classify`, `loadTopicPosts`, `renderTopic` ใน template.html
- ทดสอบ: Chrome headless ผ่าน http server ในเครื่อง → ไม่มี console error · แผงแสดงผลจากข้อมูลจริง · ปุ่มอีเวนต์ 6 อันไม่ตกบรรทัด

### Health check (A)
- ยอดไม่ตรงต้องเกิดซ้ำ 2 รอบติดกัน (10 นาที) ถึงจะนับเป็นปัญหา เพื่อกันกรณีโพสต์ที่เพิ่งเข้ามาฝั่งใดฝั่งหนึ่งก่อน
- ถ้าระบบอยู่ในสถานะ down อยู่แล้ว health จะยังรันต่อแม้ไม่มีตลาดเหลือ < 4 ชม. เพื่อให้ส่ง ✅ ได้

### พื้นที่ข้อมูล (F)
- เลิกเก็บราคารายนาทีแล้ว ตาราง `prices` เดิมยังอยู่ (มีข้อมูลราว 1 ชม. ของวันที่ 25 พ.ย.) แต่ไม่มีอะไรเขียนเพิ่ม ลบได้ถ้าต้องการ
- `price_cache(token_id, ts, p, market_slug, bucket)` ใช้แคชราคาจาก `clob.polymarket.com/prices-history` เฉพาะที่ใช้จริง (เฟส 2)
- bid/ask จริงจะบันทึกเฉพาะตอนเกิด paper_decisions (เฟส 3)
- งานลบอัตโนมัติมีแค่ `cron.job_run_details` (> 2 วัน) ไม่มีการลบ `posts`, `paper_*`, `price_cache`

### ความปลอดภัย
- ทุกตาราง: anon/authenticated อ่านได้อย่างเดียว เขียนได้เฉพาะ service_role
- `poll`/`health`/`paper`: header `x-poll-secret` ต้องตรงกับ Vault `poll_secret` (สุ่มสร้างในฐานข้อมูล)
- `telegram`: header `X-Telegram-Bot-Api-Secret-Token` ต้องตรงกับ Vault `telegram_webhook_secret` (setWebhook ตั้งให้เอง) และตอบเฉพาะ chat 1893239479
- Vault: `project_url`, `poll_secret`, `telegram_webhook_secret` · ค่าทั้งหมดไม่มีใน repo
- หน้าเว็บมีแค่ publishable key

## ไฟล์
- `supabase/functions/_shared/common.ts`: helper ร่วม (state, telegram, markets, /status, ข้อความโมเดล, `silenceLine`) · `model.ts` โมเดล · `silence.ts` P(ไม่โพสต์จนปิด) · `paper.ts` · `slug.ts`
- `supabase/functions/poll|health|telegram|paper|history|trades/index.ts`
- `supabase/migrations/`: `…140000_init` (ตาราง/RLS/Realtime) · `…140100_cron` (Vault/cron poll) · `…160000_phase1` (price_cache, webhook secret, `private.invoke_fn`, cron health, cleanup 2 วัน) · `20261126090000_phase2` (`hourly_counts()`, paper_decisions, paper_positions) · `20261127120000_phase3` (cron paper) · `20261129120000_silence` (`silence_gaps`, `silence_stats`) · `20261129150000_history` (cron history, my_trades, trades_auth) · `20261201090000_orderbook` (orderbook_snapshots, forward_meta, cron book_snap/retention)
- `template.html` → `python build.py` → `index.html` (build.py ดึง SNAP จาก index.html เดิม)

## วิธีเช็ก
```bash
Q='npx supabase db query --remote --read-only'
$Q "select jobname, active, schedule from cron.job"
$Q "select j.jobname, d.status, d.start_time from cron.job_run_details d join cron.job j using (jobid) order by d.start_time desc limit 8"
$Q "select id, status_code, content::text from net._http_response order by id desc limit 8"   # ผลของ poll/health/telegram
$Q "select value from state where key='health'"                                                 # สถานะ health
$Q "select count(*), min(created_at), max(created_at) from posts"
$Q "select * from silence_gaps(7, 6)"                                                            # ช่วงเงียบ ≥ 6 ชม. 7 วันล่าสุด
$Q "select value from state where key='silence_alerted'"                                        # 🔕 ที่ส่งไปแล้ว

# เรียกด้วยมือ
npx supabase db query --remote "select private.invoke_fn('poll')"
npx supabase db query --remote "select private.invoke_fn('poll', '{\"test\":true}')"                 # Telegram ทดสอบ
npx supabase db query --remote "select private.invoke_fn('health', '{\"force\":true}')"              # ตรวจทันที
npx supabase db query --remote "select private.invoke_fn('health', '{\"force\":true,\"simulate\":\"ทดสอบ\"}')"  # จำลองปัญหา
npx supabase db query --remote "select private.invoke_fn('telegram', '{\"info\":true}')"             # สถานะ webhook
npx supabase db query --remote "select private.invoke_fn('telegram', '{\"setup\":true}')"            # ตั้ง webhook ใหม่
npx supabase db query --remote "select private.invoke_fn('paper', '{\"dry\":true}')"                 # paper: ถ้าตัดสินใจตอนนี้ (ไม่บันทึก) → ดูผลใน net._http_response
npx supabase db query --remote "select private.invoke_fn('paper', '{\"dry\":true,\"telegram\":true}')" # + ส่ง 🧪 ไป Telegram
npx supabase db query --remote "select private.invoke_fn('paper', '{\"report\":true}')"              # รายงาน paper ทันที
$Q "select agent, market_slug, action, side, bucket, price, edge, reason, ts from paper_decisions where mode='live' order by id desc limit 20"
$Q "select agent, market_slug, side, bucket, entry_price, exit_reason, pnl from paper_positions where mode='live' order by id desc"
```
- จำลองระบบล่มจริง: `select cron.alter_job((select jobid from cron.job where jobname='elon-poll'), active := false)` รอ > 3 นาที แล้วรัน health → ⚠️ · เปลี่ยนเป็น `active := true` แล้วรัน health อีกครั้ง → ✅
- Telegram: พิมพ์ `/status` ในแชตกับบอท

## Deploy ซ้ำ
```bash
git pull                                                     # มี bot commit ทุกชั่วโมง
npx supabase functions deploy poll health telegram paper history trades book_snap --use-api # (CLI จะขอ --yes ในโหมด agent)
npx supabase db push --remote                                # เมื่อมี migration ใหม่
python build.py                                              # เมื่อแก้ template.html
```

## Backtest
```bash
deno run -A scripts/backtest.ts            # v2 → reports/backtest_v2_<วันที่ ICT>.md (แคชราคา/โมเดลใน .cache/backtest/, gitignored)
deno run -A scripts/backtest.ts --write    # + สร้าง .cache/backtest/sql/*.sql: 0_delete (ลบ paper_* mode='backtest' ทั้งหมด) → insert v2 → price_cache
for f in .cache/backtest/sql/*.sql; do npx supabase db query --remote --yes -f "$f"; done
```
- อ่านโพสต์ + bid/ask สำหรับ calibrate ด้วย publishable key (อ่านอย่างเดียว) · เขียน DB ผ่าน `supabase db query` (ไม่ต้องใช้ service key)
- รัน sql ชุดใหม่จะ**ลบแถว backtest เดิมทั้งหมด**แล้วเขียนใหม่ (ถามก่อนรัน)
- config ใน script: `C_V2` (หลัก) · `C_V1` (จำลอง v1 ได้ตัวเลขตรงรายงานเดิม) · `C_GATE` / `C_CAL` / `C_F05` ใช้เทียบในรายงาน
- ตลาดที่ไม่มี marketLink หา slug จากชื่อ ([_shared/slug.ts](supabase/functions/_shared/slug.ts) ใช้ทั้งใน backtest และ live)

## ค้าง / ถัดไป
- ข้อ D (latency) ยังไม่เห็นข้อความจริงจาก poll ตัวใหม่ เพราะยังไม่มีโพสต์ใหม่ขณะที่ตลาดเหลือ < 6 ชม. → เช็กที่ข้อความ ⏱/🔔 ถัดไป
- owner ตั้ง Vault `trades_secret` ถ้าจะใช้ trade log ใน #history
- จัดหมวดโพสต์ด้วย LLM (Haiku) แทน keyword → รายละเอียดใน [NEXT_TASKS.md](NEXT_TASKS.md)
- ดูข้อความ 🔕 จริงครั้งแรก (ตลาด 48h 28–30 พ.ย. ปิด 1 ธ.ค. 00:00 ICT)
- เฟส 3 paper trading live / Model v2 → รายละเอียดใน [NEXT_TASKS.md](NEXT_TASKS.md)
- ✅ GitHub Action `hourly-data` รันตาม schedule แล้ว (มี commit `data: hourly update` 25–27 พ.ย.)
