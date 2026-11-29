# NEXT_TASKS — Elon Tweet Edge

_อัปเดต 2026-11-29 · ✅ Silence analysis (SQL + หน้าเว็บ + 🔕) · deploy แล้ว_

## ถัดไป
0. deploy #history (migration 20261129150000_history + functions history/trades) → invoke history → เปิดหน้าเว็บ #history · owner ตั้ง Vault trades_secret ถ้าจะใช้ trade log
1. ติดตาม 🔕 ครั้งแรกใน Telegram (ตลาดเหลือ < 6 ชม. + เงียบ ≥ 2 ชม.)
2. Model v2 (silence-conditioned) คู่กับ v1 — ข้อ 4 a–f ตามสเปกของ user (29 พ.ย.): model_v1.ts / model_v2.ts, model_snapshots, agent 2x/3x × v1/v2, backtest `reports/model_v1_vs_v2_<date>.md`, scorecard · ห้ามเปลี่ยน default เป็น v2 เอง

## ติดตาม
- ไม้ live แรก: ตลาด 48h 26–28 พ.ย. checkpoint 2x T−24.5h ≈ 27 พ.ย. 23:30 ICT → ดูข้อความ Telegram และแถวใน `paper_decisions`
- settle ครั้งแรกหลังตลาดปิด + resolve → 🏁 ใน Telegram, หน้าเว็บส่วน Paper trading
- รายงาน 📒 ครั้งแรก 28 พ.ย. 08:00 ICT
- หลังสะสมไม้ live สัก 2–4 สัปดาห์: เทียบผล live กับ backtest v2 (spread จริง vs ตารางงานวิจัย)

## ค้างจากรอบก่อน
- ข้อ D (latency ในข้อความโพสต์) ยังไม่เห็นข้อความจริงจาก poll ตัวใหม่
