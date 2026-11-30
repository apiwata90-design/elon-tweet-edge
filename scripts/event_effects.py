"""Event / topic-tag effects on the next 48 h of posts — evidence for the event chips on the web page.

Reads posts (+ LLM topic, topic_tag) from Supabase with the publishable key (anon read-only), caches them in
.cache/posts_topics.json, then for every 48 h window compares the actual count with the web model's baseline
(same 48 h clock window averaged over the previous 60 days × 7d/60d trend, weight 0.5) → excess = actual − baseline.

Events are found in the data (LLM subject tags / topic shares per ICT day) or come from a fixed calendar
(US holidays). For each event: windows starting at 00:00 ICT of the event day → n, median excess, p10–p90, day ratio.

  python scripts/event_effects.py --fetch      # refresh cache from Supabase
  python scripts/event_effects.py --tags 60    # top subject tags (to design events)
  python scripts/event_effects.py              # report → reports/event_effects_<date>.md + data/event_effects.json
"""
import argparse, collections, datetime as dt, io, json, os, re, statistics, sys, urllib.request

SB_URL = "https://ahanxplktggyqxdiydfi.supabase.co"
SB_KEY = "sb_publishable_Qk4yroKbfFy6WyyCsASKkQ_0ikhMgQq"  # publishable (read-only), same as the web page
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, ".cache", "posts_topics.json")
HR, DAY, ICT = 3600, 86400, 7 * 3600
W_TREND = 0.5

def fetch():
    rows, off = [], 0
    while True:
        url = (f"{SB_URL}/rest/v1/posts?select=id,created_at,topic,topic2,topic_src,topic_tag"
               f"&order=created_at.asc&limit=1000&offset={off}")
        req = urllib.request.Request(url, headers={"apikey": SB_KEY})
        with urllib.request.urlopen(req, timeout=60) as r:
            page = json.load(r)
        rows += page
        if len(page) < 1000: break
        off += 1000
    os.makedirs(os.path.dirname(CACHE), exist_ok=True)
    json.dump(rows, io.open(CACHE, "w", encoding="utf-8"), ensure_ascii=False)
    print(f"fetched {len(rows)} posts → {CACHE}")

def ts(s): return dt.datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp()
def dstr(t): return dt.datetime.fromtimestamp(t + ICT, dt.timezone.utc).strftime("%Y-%m-%d")
def q(a, p):
    a = sorted(a)
    if not a: return float("nan")
    k = (len(a) - 1) * p; f = int(k); c = min(f + 1, len(a) - 1)
    return a[f] + (a[c] - a[f]) * (k - f)

class Data:
    def __init__(self, rows):
        self.p = [(ts(r["created_at"]), r) for r in rows]
        self.t0 = int((self.p[0][0] + ICT) // DAY * DAY - ICT)       # first ICT midnight
        self.t1 = int(self.p[-1][0] // HR * HR)                         # last full hour
        n = (self.t1 - self.t0) // HR + 1
        self.h = [0] * n
        for t, _ in self.p:
            i = int((t - self.t0) // HR)
            if 0 <= i < n: self.h[i] += 1
        self.cum = [0]
        for v in self.h: self.cum.append(self.cum[-1] + v)
        self.days = collections.defaultdict(list)                       # ICT day → rows
        for t, r in self.p: self.days[dstr(t)].append(r)

    def R(self, a, b):  # posts in [a, b) on hour boundaries
        i, j = int((a - self.t0) // HR), int((b - self.t0) // HR)
        i, j = max(0, min(i, len(self.h))), max(0, min(j, len(self.h)))
        return self.cum[j] - self.cum[i]

    def baseline(self, t, span=48 * HR):
        if t - 60 * DAY - span < self.t0: return None
        an = sum(self.R(t - k * DAY, t - k * DAY + span) for k in range(1, 61)) / 60
        l7, l60 = self.R(t - 7 * DAY, t) / 7, self.R(t - 60 * DAY, t) / 60
        L = 1 + W_TREND * ((l7 / l60 if l60 else 1) - 1)
        return an * L

    def excess(self, t, span=48 * HR):
        if t + span > self.t1: return None
        b = self.baseline(t, span)
        if b is None: return None
        return self.R(t, t + span) - b, b

    def day_start(self, d):  # 'YYYY-MM-DD' (ICT) → epoch of 00:00 ICT
        return int(dt.datetime.strptime(d, "%Y-%m-%d").replace(tzinfo=dt.timezone.utc).timestamp()) - ICT

def load():
    if not os.path.exists(CACHE): fetch()
    return Data(json.load(io.open(CACHE, encoding="utf-8")))

# ---------- events ----------
US_HOLIDAYS = {  # ICT date of the US holiday
    "Thanksgiving": ["2025-11-27", "2026-11-26"], "Christmas": ["2025-12-25"], "New Year": ["2026-01-01"],
    "MLK Day": ["2026-01-19"], "Presidents Day": ["2026-02-16"], "Memorial Day": ["2026-05-25"],
    "Juneteenth": ["2026-06-19"], "Independence Day": ["2026-07-04"], "Labor Day": ["2026-09-07"],
    "Columbus Day": ["2026-10-12"], "Veterans Day": ["2026-11-11"],
}

def tag_days(D, pattern, min_posts, topics=None):
    """ICT days with ≥ min_posts posts whose LLM subject tag matches `pattern` (optionally restricted to topics)."""
    rx, out = re.compile(pattern, re.I), []
    for d, rows in sorted(D.days.items()):
        n = sum(1 for r in rows if r.get("topic_tag") and rx.search(r["topic_tag"]) and (not topics or r.get("topic") in topics))
        if n >= min_posts: out.append((d, n))
    return out

def share_days(D, topic, min_share, min_posts=15):
    """ICT days where `topic` is ≥ min_share of the day's non-reaction posts."""
    out = []
    for d, rows in sorted(D.days.items()):
        lab = [r for r in rows if r.get("topic") and r["topic"] != "reaction"]
        if len(lab) < min_posts: continue
        s = sum(1 for r in lab if r["topic"] == topic) / len(lab)
        if s >= min_share: out.append((d, round(s, 2)))
    return out

def dedupe(days, gap=2):
    """Keep the first day of each run (events on consecutive days count once)."""
    out, last = [], None
    for d, v in days:
        t = dt.date.fromisoformat(d)
        if last is None or (t - last).days > gap: out.append((d, v))
        last = t
    return out

def effect(D, days):
    ex, r1, used = [], [], []
    for d, v in days:
        t = D.day_start(d)
        e = D.excess(t)
        b1 = D.baseline(t, DAY)
        if e is None or not b1: continue
        ex.append(e[0]); r1.append(D.R(t, t + DAY) / b1); used.append(d)
    if not ex: return None
    return {"n": len(ex), "d48": round(statistics.median(ex), 1), "mean": round(statistics.mean(ex), 1),
            "lo": round(q(ex, .1), 1), "hi": round(q(ex, .9), 1), "r1": round(statistics.median(r1), 2), "days": used}

def sweep(D, e, ks=(2, 3, 5, 8, 12)):
    """Is a tag-event additive? For each min-posts threshold k:
       total   = excess of all posts in the 48 h from 00:00 ICT of the event day (selection-biased upward)
       ev      = posts of the event itself (matching tag) in that window
       other   = total − ev + typical event posts (≈ excess of everything else; ≈ −ev means pure substitution)
       next    = excess of the 48 h starting the NEXT day (known in advance once the first posts are seen; unbiased)"""
    rx, tps = re.compile(e["pattern"], re.I), e.get("topics")
    m = lambda r: r.get("topic_tag") and rx.search(r["topic_tag"]) and (not tps or r.get("topic") in tps)
    evt = [t for t, r in D.p if m(r)]
    def evn(a, b): return sum(1 for t in evt if a <= t < b)
    lines = [f"### {e['th']} — `{e['pattern']}`", "", "| ≥ posts/day | n | total median (p10…p90) | event posts median | other median | next-day 48h median (p10…p90) |", "|---|---|---|---|---|---|"]
    for k in ks:
        days = dedupe(tag_days(D, e["pattern"], k, tps))
        tot, ev, oth, nxt = [], [], [], []
        for d, _ in days:
            t = D.day_start(d)
            x = D.excess(t)
            if not x: continue
            typ = sum(evn(t - j * DAY, t - j * DAY + 2 * DAY) for j in range(1, 61)) / 60
            n_ev = evn(t, t + 2 * DAY)
            tot.append(x[0]); ev.append(n_ev); oth.append(x[0] - n_ev + typ)
            y = D.excess(t + DAY)
            if y: nxt.append(y[0])
        if not tot: continue
        f = lambda a: f"{statistics.median(a):+.0f} ({q(a, .1):+.0f}…{q(a, .9):+.0f})" if a else "—"
        lines.append(f"| {k} | {len(tot)} | {f(tot)} | {statistics.median(ev):.0f} | {statistics.median(oth):+.0f} | {f(nxt)} |")
    return lines

def all_windows(D):
    ex = []
    d = D.t0 + 61 * DAY
    while d + 2 * DAY <= D.t1:
        e = D.excess(d)
        if e: ex.append(e[0])
        d += DAY
    return ex

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--fetch", action="store_true"); ap.add_argument("--tags", type=int, default=0)
    ap.add_argument("--sweep", action="store_true", help="threshold sweep + additive vs substitution for tag events")
    ap.add_argument("--events", default=os.path.join(ROOT, "scripts", "event_defs.json"))
    a = ap.parse_args()
    if a.fetch: fetch()
    D = load()
    lab = sum(1 for _, r in D.p if r.get("topic_src") == "llm")
    print(f"{len(D.p)} posts {dstr(D.p[0][0])} … {dstr(D.p[-1][0])} · LLM-labeled {lab}")
    if a.tags:
        c = collections.Counter((r.get("topic"), r.get("topic_tag")) for _, r in D.p if r.get("topic_tag"))
        for (tp, tg), n in c.most_common(a.tags): print(f"{n:5d}  {tp:11s} {tg}")
        return
    defs = json.load(io.open(a.events, encoding="utf-8"))
    if a.sweep:
        for e in defs:
            if e["kind"] == "tag": print("\n".join(sweep(D, e)) + "\n")
        return
    base = all_windows(D)
    res = []
    for e in defs:
        if e["kind"] == "calendar": days = [(d, name) for name, ds in US_HOLIDAYS.items() for d in ds]
        elif e["kind"] == "tag": days = dedupe(tag_days(D, e["pattern"], e.get("min_posts", 3), e.get("topics")))
        elif e["kind"] == "share": days = dedupe(share_days(D, e["topic"], e["min_share"]))
        elif e["kind"] == "share_prev":  # known in advance: yesterday's share → window starts today 00:00 ICT (no selection bias)
            days = [((dt.date.fromisoformat(d) + dt.timedelta(days=1)).isoformat(), v) for d, v in share_days(D, e["topic"], e["min_share"])]
        else: continue
        r = effect(D, sorted(days))
        if r: res.append({**{k: e[k] for k in ("type", "th", "ex")}, **r, "rule": e.get("rule", "")})
    stamp = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d")
    out = {"generated": stamp, "posts": len(D.p), "from": dstr(D.p[0][0]), "to": dstr(D.p[-1][0]),
           "all": {"n": len(base), "lo": round(q(base, .1), 1), "d48": round(statistics.median(base), 1), "hi": round(q(base, .9), 1)},
           "events": [{k: v for k, v in r.items() if k != "days"} for r in res]}
    json.dump(out, io.open(os.path.join(ROOT, "data", "event_effects.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    md = [f"# Event effects on the next 48 h — {stamp}", "",
          f"Data: {len(D.p)} posts {out['from']} … {out['to']} (Supabase posts + LLM topic / subject tag).",
          "Excess = actual posts in the 48 h from 00:00 ICT of the event day − the web model's baseline "
          "(same 48 h window averaged over the previous 60 days × 7d/60d trend, weight 0.5).",
          f"All days (no event filter): n {out['all']['n']} · median {out['all']['d48']:+} · p10–p90 {out['all']['lo']:+} … {out['all']['hi']:+}", "",
          "| event | rule | n | median | p10 … p90 | mean | day ratio | days |", "|---|---|---|---|---|---|---|---|"]
    for r in res:
        md.append(f"| {r['th']} ({r['type']}) | {r['rule']} | {r['n']} | {r['d48']:+} | {r['lo']:+} … {r['hi']:+} | {r['mean']:+} | {r['r1']}× | {', '.join(r['days'][:12])}{' …' if len(r['days']) > 12 else ''} |")
    md += ["", "## Notes", "",
           "- **Selection bias:** tag / share events are found from Elon's own posts on that day, so the day itself already has "
           "posts about it → `median` is biased upward. Unbiased: US holiday (calendar) and the `… yesterday` rows "
           "(signal known before the 48 h window starts), and the `next-day` column below.",
           "- **Additive vs substitution:** `other` = excess without the event's own posts. Near 0 or negative while the event has "
           "many posts → he only changed subject (no extra posts). Positive → the event adds posts.",
           "- The web chips show the median (used by the forecast, one number) and p10…p90 (how much it swings).", "",
           "## Threshold sweep (tag events)", ""]
    for e in defs:
        if e["kind"] == "tag": md += sweep(D, e) + [""]
    p = os.path.join(ROOT, "reports", f"event_effects_{stamp}.md")
    io.open(p, "w", encoding="utf-8").write("\n".join(md) + "\n")
    print("\n".join(md[6:])); print("→", p, "+ data/event_effects.json")

if __name__ == "__main__":
    main()
