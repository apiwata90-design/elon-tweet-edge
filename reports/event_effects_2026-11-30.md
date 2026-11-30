# Event effects on the next 48 h — 2026-11-30

Data: 15505 posts 2025-11-01 … 2026-11-30 (Supabase posts + LLM topic / subject tag).
Excess = actual posts in the 48 h from 00:00 ICT of the event day − the web model's baseline (same 48 h window averaged over the previous 60 days × 7d/60d trend, weight 0.5).
All days (no event filter): n 331 · median -3.8 · p10–p90 -32.9 … +34.3

| event | rule | n | median | p10 … p90 | mean | day ratio | days |
|---|---|---|---|---|---|---|---|
| Starship launch (Starship launch) | วันที่มีโพสต์ tag Starship launch/flight ≥ 3 · โพสต์เรื่องอื่นลดลงพอๆ กัน (แทนที่ ไม่เพิ่ม) | 10 | -0.0 | -15.6 … +21.9 | +2.4 | 1.14× | 2026-02-02, 2026-05-22, 2026-07-17, 2026-07-25, 2026-08-01, 2026-09-16, 2026-09-25, 2026-09-28, 2026-11-07, 2026-11-13 |
| ข่าว Starlink (Starlink news) | วันที่มีโพสต์ tag Starlink ≥ 3 · เรื่องอื่นเพิ่มเล็กน้อย (≥ 8/วัน +69 แต่ n = 4) | 36 | +10.2 | -22.2 … +64.0 | +14.8 | 1.18× | 2026-01-09, 2026-01-15, 2026-01-22, 2026-01-30, 2026-02-02, 2026-02-09, 2026-02-15, 2026-02-20, 2026-02-27, 2026-03-14, 2026-03-30, 2026-04-12 … |
| เปิดตัวใหญ่ (≥ 12 โพสต์/วัน) (Product launch (Musk co.)) | tag เปิดตัว Grok/Tesla ≥ 12 โพสต์/วัน | 17 | +19.9 | +1.2 … +73.0 | +30.3 | 1.62× | 2026-01-04, 2026-01-10, 2026-01-28, 2026-02-18, 2026-03-07, 2026-03-10, 2026-03-17, 2026-04-03, 2026-07-09, 2026-08-12, 2026-08-19, 2026-09-03 … |
| เปิดตัวทั่วไป (Product launch (minor)) | tag เปิดตัว Grok/Tesla ≥ 3 โพสต์/วัน (ส่วนใหญ่แทนที่เรื่องอื่น) | 28 | -6.4 | -31.7 … +26.7 | -2.2 | 1.12× | 2026-01-03, 2026-01-14, 2026-01-26, 2026-02-18, 2026-02-22, 2026-02-25, 2026-03-02, 2026-03-24, 2026-04-17, 2026-04-25, 2026-05-01, 2026-05-13 … |
| ปล่อยโมเดล Grok ใหม่ (Grok model release) | วันที่มีโพสต์ tag Grok <เลขรุ่น> ≥ 2 · เรื่องอื่นเพิ่มด้วย | 11 | +17.2 | -15.9 … +58.4 | +22.1 | 1.04× | 2026-04-18, 2026-05-01, 2026-05-14, 2026-07-09, 2026-07-18, 2026-07-21, 2026-07-24, 2026-07-30, 2026-08-12, 2026-08-19, 2026-09-21 |
| งบ Tesla (Tesla earnings) | วันที่มีโพสต์ tag งบ/ผู้ถือหุ้น Tesla ≥ 1 (เขาแทบไม่โพสต์เรื่องนี้) | 6 | -4.6 | -29.1 … +24.7 | -3.0 | 0.75× | 2026-01-29, 2026-03-26, 2026-04-23, 2026-07-03, 2026-07-23, 2026-10-24 |
| IPO / ตลาดทุน (IPO / capital markets) | วันที่มีโพสต์ tag IPO/valuation ≥ 2 | 2 | +4.1 | -4.1 … +12.3 | +4.1 | 1.17× | 2026-06-05, 2026-06-12 |
| ข่าวฉาว/fraud (≥ 8 โพสต์/วัน) (Scandal / fraud storm) | tag USAID/DOGE/fraud/Epstein ≥ 8 โพสต์/วัน · เรื่องอื่นเพิ่มด้วย | 5 | +16.3 | -21.0 … +68.5 | +21.5 | 1.21× | 2026-01-06, 2026-02-02, 2026-02-09, 2026-06-23, 2026-11-25 |
| การเมือง/ขัดแย้งกับรัฐ (Political / regulatory clash) | การเมือง ≥ 60% ของโพสต์ในวันนั้น (≥ 15 โพสต์) | 10 | +7.8 | -26.9 … +63.4 | +15.1 | 1.21× | 2026-01-08, 2026-01-14, 2026-01-20, 2026-02-04, 2026-02-10, 2026-04-22, 2026-06-02, 2026-06-08, 2026-06-23, 2026-06-27 |
| เมื่อวานการเมืองเด่น (Politics-heavy yesterday) | เมื่อวานการเมือง ≥ 60% → วัด 48h เริ่มวันนี้ (ไม่มี selection bias) | 16 | +1.0 | -33.8 … +54.3 | +8.3 | 1.0× | 2026-01-03, 2026-01-09, 2026-01-15, 2026-01-17, 2026-01-21, 2026-01-22, 2026-02-05, 2026-02-11, 2026-04-23, 2026-06-03, 2026-06-04, 2026-06-09 … |
| เมื่อวาน Grok เด่น (Grok-heavy yesterday) | เมื่อวาน Grok/xAI ≥ 30% → วัด 48h เริ่มวันนี้ | 105 | -2.2 | -29.9 … +42.7 | +2.7 | 1.03× | 2026-01-05, 2026-01-07, 2026-01-08, 2026-01-12, 2026-01-29, 2026-01-30, 2026-01-31, 2026-02-06, 2026-02-07, 2026-02-08, 2026-02-19, 2026-02-20 … |
| วันหยุดสหรัฐฯ (US holiday) | ปฏิทินวันหยุดสหรัฐฯ (ไม่มี selection bias) | 9 | -22.7 | -43.0 … -9.9 | -25.9 | 0.57× | 2026-01-19, 2026-02-16, 2026-05-25, 2026-06-19, 2026-07-04, 2026-09-07, 2026-10-12, 2026-11-11, 2026-11-26 |

## Notes

- **Selection bias:** tag / share events are found from Elon's own posts on that day, so the day itself already has posts about it → `median` is biased upward. Unbiased: US holiday (calendar) and the `… yesterday` rows (signal known before the 48 h window starts), and the `next-day` column below.
- **Additive vs substitution:** `other` = excess without the event's own posts. Near 0 or negative while the event has many posts → he only changed subject (no extra posts). Positive → the event adds posts.
- The web chips show the median (used by the forecast, one number) and p10…p90 (how much it swings).

## Threshold sweep (tag events)

### Starship launch — `starship (launch|flight|catch|orbital|liftoff)|^starship$|flight 1[0-9]`

| ≥ posts/day | n | total median (p10…p90) | event posts median | other median | next-day 48h median (p10…p90) |
|---|---|---|---|---|---|
| 2 | 16 | +2 (-25…+40) | 4 | -2 | -2 (-28…+37) |
| 3 | 10 | -0 (-16…+22) | 8 | -9 | -4 (-15…+10) |
| 5 | 6 | +4 (-4…+44) | 14 | -1 | -4 (-19…+10) |
| 8 | 4 | +10 (-5…+38) | 18 | -8 | -3 (-18…+24) |
| 12 | 2 | +8 (-3…+19) | 22 | -12 | +6 (-18…+30) |

### ข่าว Starlink — `starlink`

| ≥ posts/day | n | total median (p10…p90) | event posts median | other median | next-day 48h median (p10…p90) |
|---|---|---|---|---|---|
| 2 | 36 | +2 (-22…+46) | 5 | +2 | +7 (-38…+42) |
| 3 | 36 | +10 (-22…+64) | 6 | +9 | +10 (-31…+52) |
| 5 | 19 | +2 (-34…+87) | 7 | -1 | -8 (-54…+64) |
| 8 | 4 | +69 (+21…+99) | 15 | +49 | +23 (+10…+49) |
| 12 | 2 | +54 (+21…+87) | 28 | +31 | +15 (+7…+23) |

### เปิดตัวใหญ่ (≥ 12 โพสต์/วัน) — `^grok \d|release|launch|unveil|grok (build|imagine|voice|bot)$|roadster|cybercab|robotaxi`

| ≥ posts/day | n | total median (p10…p90) | event posts median | other median | next-day 48h median (p10…p90) |
|---|---|---|---|---|---|
| 2 | 20 | -2 (-18…+53) | 6 | +0 | +9 (-30…+40) |
| 3 | 28 | -6 (-32…+27) | 8 | -6 | -13 (-40…+25) |
| 5 | 34 | +4 (-25…+42) | 12 | +2 | -6 (-43…+29) |
| 8 | 30 | +15 (-22…+51) | 17 | +6 | +1 (-32…+31) |
| 12 | 17 | +20 (+1…+73) | 27 | +9 | +13 (-19…+56) |

### เปิดตัวทั่วไป — `^grok \d|release|launch|unveil|grok (build|imagine|voice|bot)$|roadster|cybercab|robotaxi`

| ≥ posts/day | n | total median (p10…p90) | event posts median | other median | next-day 48h median (p10…p90) |
|---|---|---|---|---|---|
| 2 | 20 | -2 (-18…+53) | 6 | +0 | +9 (-30…+40) |
| 3 | 28 | -6 (-32…+27) | 8 | -6 | -13 (-40…+25) |
| 5 | 34 | +4 (-25…+42) | 12 | +2 | -6 (-43…+29) |
| 8 | 30 | +15 (-22…+51) | 17 | +6 | +1 (-32…+31) |
| 12 | 17 | +20 (+1…+73) | 27 | +9 | +13 (-19…+56) |

### ปล่อยโมเดล Grok ใหม่ — `^grok \d(\.\d)?( release)?$`

| ≥ posts/day | n | total median (p10…p90) | event posts median | other median | next-day 48h median (p10…p90) |
|---|---|---|---|---|---|
| 2 | 11 | +17 (-16…+58) | 4 | +10 | +16 (-20…+45) |
| 3 | 6 | +39 (-7…+79) | 10 | +22 | +19 (-4…+52) |
| 5 | 5 | +11 (-9…+45) | 13 | +0 | -14 (-19…+10) |
| 8 | 3 | +25 (+14…+52) | 24 | +3 | +5 (-14…+12) |
| 12 | 2 | +42 (+28…+55) | 24 | +19 | +9 (+6…+12) |

### งบ Tesla — `tesla earnings|shareholder`

| ≥ posts/day | n | total median (p10…p90) | event posts median | other median | next-day 48h median (p10…p90) |
|---|---|---|---|---|---|
| 2 | 1 | +14 (+14…+14) | 2 | +12 | +57 (+57…+57) |

### IPO / ตลาดทุน — `ipo|valuation`

| ≥ posts/day | n | total median (p10…p90) | event posts median | other median | next-day 48h median (p10…p90) |
|---|---|---|---|---|---|
| 2 | 2 | +4 (-4…+12) | 8 | -4 | -11 (-33…+11) |
| 3 | 1 | -6 (-6…-6) | 14 | -20 | -39 (-39…-39) |
| 5 | 1 | -6 (-6…-6) | 14 | -20 | -39 (-39…-39) |
| 8 | 1 | -6 (-6…-6) | 14 | -20 | -39 (-39…-39) |

### ข่าวฉาว/fraud (≥ 8 โพสต์/วัน) — `usaid|doge|fraud|scandal|corruption|epstein`

| ≥ posts/day | n | total median (p10…p90) | event posts median | other median | next-day 48h median (p10…p90) |
|---|---|---|---|---|---|
| 2 | 21 | +14 (-31…+31) | 3 | +13 | +8 (-39…+34) |
| 3 | 11 | +12 (-31…+46) | 8 | +18 | -10 (-39…+40) |
| 5 | 7 | -2 (-23…+61) | 15 | -10 | +16 (-36…+56) |
| 8 | 5 | +16 (-21…+69) | 17 | +6 | +40 (-32…+59) |
| 12 | 3 | +62 (+49…+75) | 25 | +53 | +40 (-7…+64) |

