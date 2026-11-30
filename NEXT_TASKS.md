# NEXT_TASKS — Elon Tweet Edge

_อัปเดต 2026-11-30 · ✅ #history deploy แล้ว · ✅ แผงแนวโน้มหัวข้อ (keyword)_

## ถัดไป
0. ✅ (30 พ.ย.) LLM จัดหมวด + backfill ครบ + ปุ่มอีเวนต์จากข้อมูลจริง + วัดความแม่นด้วย Sonnet 5.5 (Haiku 87.7%) — ไม่บังคับ: ติดป้ายเองผ่าน Label posts แล้วรัน `python scripts/eval_topics.py` อีกครั้ง · สเปกเดิม: จัดหมวดโพสต์ด้วย LLM (claude-haiku-5-5) แทน keyword (keyword = fallback) ตามสเปกของ user (30 พ.ย.): migration (posts.topic*, post_labels, RPC topic_mix) · `_shared/topic.ts` · poll จัดหมวดโพสต์ใหม่ (≤ 10 วิ) · backfill 90 วัน (แนะนำทำผ่าน Edge Function — key อยู่ใน Supabase secrets เท่านั้น) · หน้าเว็บ: แผงใช้ topic จาก DB + Realtime UPDATE, ป้ายใน feed, โหมดติดป้าย · eval หลังติดป้าย ≥ 150 · health check แจ้งเตือน Telegram เมื่อ LLM ใช้ไม่ได้ / key หมดอายุ · ชื่อปุ่มใหม่ตามกติกาใน CURRENT_STATE · secret `ANTHROPIC_API_KEY` ตั้งแล้ว
   - owner ตั้ง Vault trades_secret ถ้าจะใช้ trade log (และโหมดติดป้าย)
0b. M1 Market observer เฟส B (live) — รอ user ดูผลเฟส A (reports/market_study_2026-11-30.md) · ต้องมี P v2 / model_registry / #market-chart / signals_log ก่อนหรือทำพร้อมกัน
1. ติดตาม 🔕 ครั้งแรกใน Telegram (ตลาดเหลือ < 6 ชม. + เงียบ ≥ 2 ชม.)
2. Model v2 (silence-conditioned) คู่กับ v1 — ข้อ 4 a–f ตามสเปกของ user (29 พ.ย.): model_v1.ts / model_v2.ts, model_snapshots, agent 2x/3x × v1/v2, backtest `reports/model_v1_vs_v2_<date>.md`, scorecard · ห้ามเปลี่ยน default เป็น v2 เอง

## ติดตาม
- ไม้ live แรก: ตลาด 48h 26–28 พ.ย. checkpoint 2x T−24.5h ≈ 27 พ.ย. 23:30 ICT → ดูข้อความ Telegram และแถวใน `paper_decisions`
- settle ครั้งแรกหลังตลาดปิด + resolve → 🏁 ใน Telegram, หน้าเว็บส่วน Paper trading
- รายงาน 📒 ครั้งแรก 28 พ.ย. 08:00 ICT
- หลังสะสมไม้ live สัก 2–4 สัปดาห์: เทียบผล live กับ backtest v2 (spread จริง vs ตารางงานวิจัย)

## ค้างจากรอบก่อน
- ข้อ D (latency ในข้อความโพสต์) ยังไม่เห็นข้อความจริงจาก poll ตัวใหม่
