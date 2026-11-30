"""Topic accuracy: Haiku (posts.topic, LLM) and keyword rules vs a reference.
Reference = post_judge (claude-sonnet-5-5, same prompt) and, when present, post_labels (owner labels = ground truth).
Reads Supabase with the publishable key (anon read-only). Output: reports/topic_eval_<date>.md

  python scripts/eval_topics.py
"""
import collections, datetime as dt, io, json, os, re, urllib.parse, urllib.request

SB_URL = "https://ahanxplktggyqxdiydfi.supabase.co"
SB_KEY = "sb_publishable_Qk4yroKbfFy6WyyCsASKkQ_0ikhMgQq"  # publishable (read-only), same as the web page
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
T = ["politics", "grok_xai", "spacex", "tesla", "x_platform", "other", "reaction"]

def get(path):
    out, off = [], 0
    while True:
        sep = "&" if "?" in path else "?"
        req = urllib.request.Request(f"{SB_URL}/rest/v1/{path}{sep}limit=1000&offset={off}", headers={"apikey": SB_KEY})
        with urllib.request.urlopen(req, timeout=60) as r: page = json.load(r)
        out += page
        if len(page) < 1000: return out
        off += 1000

# keyword rules: same as supabase/functions/_shared/topic.ts (fallback classifier)
KW = [
    ("politics", r"\b(usaid|doge|democrat|republican|gop|trump|biden|harris|vote|voting|election|senate|congress|govern|judge|court|epstein|soros|leftists?|the left\b|radical left|woke|dei|immigra|illegal|border|migrant|censor|free speech|legacy media|washington post|new york times|nyt|cnn|msnbc|journalists?|propaganda|fraud|regime|europe|eu\b|uk\b|britain|starmer|germany|afd|communis|socialis|racis|white people|genocide|police|crime|tax(es)?|nato|ukraine|russia|china|iran|israel|gaza)"),
    ("grok_xai", r"\b(grok|xai|x\.ai|imagine|grokbot|grok bot|bot\b|ai\b|a\.i\.|agi|llm|ai models?|language models?|openai|chatgpt|gpt|claude|anthropic|gemini|superintelligen|artificial intelligence|colossus|neural|agent|coding|vibe.?cod)"),
    ("spacex", r"\b(spacex|starship|starlink|falcon|rocket|launch|orbit|mars|moon|booster|raptor|super heavy|chopsticks?|tower catch|spcx|satellite|nasa)"),
    ("tesla", r"\b(tesla|tsla|fsd|full self.driving|robotaxi|cybercab|optimus|cybertruck|model [3ysx]\b|megapack|supercharg|gigafactory)"),
    ("x_platform", r"(\b(x\.com|twitter|community notes?|x premium|x money|xchat|x chat|this platform|on 𝕏)\b|𝕏)"),
]
KW = [(k, re.compile(p, re.I)) for k, p in KW]
def keyword(c):
    t = re.sub(r"https?:\S+", "", c or "").strip()
    t = re.sub(r"^RT @\w+:\s*", "", t, flags=re.I)
    if len(re.sub(r"[\W_]", "", t)) < 12: return "reaction"
    sc = sorted(((len(rx.findall(t)), k) for k, rx in KW), reverse=True)
    return sc[0][1] if sc[0][0] > 0 else "other"

def acc(pairs): return sum(a == b for a, b in pairs) / len(pairs) if pairs else float("nan")

def confusion(pairs, rname, cname):
    m = collections.Counter(pairs)
    lines = [f"| {rname} ↓ / {cname} → | " + " | ".join(T) + " | n | recall |", "|---" * (len(T) + 3) + "|"]
    for r in T:
        row = [m[(r, c)] for c in T]; n = sum(row)
        lines.append(f"| **{r}** | " + " | ".join(str(v) if v else "·" for v in row) + f" | {n} | {(m[(r, r)] / n if n else float('nan')):.0%} |")
    prec = []
    for c in T:
        col = sum(m[(r, c)] for r in T); prec.append(f"{m[(c, c)] / col:.0%}" if col else "—")
    lines.append("| precision | " + " | ".join(prec) + " | | |")
    return lines

def section(title, ref, refname, posts):
    ids = [i for i in ref if i in posts]
    hk = [(ref[i], posts[i]["topic"]) for i in ids]
    kw = [(ref[i], keyword(posts[i]["content"])) for i in ids]
    hi = [(ref[i], posts[i]["topic"]) for i in ids if (posts[i].get("topic_conf") or 0) >= 0.7]
    lo = [(ref[i], posts[i]["topic"]) for i in ids if (posts[i].get("topic_conf") or 0) < 0.7]
    L = [f"## {title} (n = {len(ids)})", "",
         f"| classifier | accuracy vs {refname} |", "|---|---|",
         f"| **Haiku 5.5 (LLM)** | **{acc(hk):.1%}** |", f"| keyword rules | {acc(kw):.1%} |",
         f"| Haiku, conf ≥ 0.7 (n {len(hi)}) | {acc(hi):.1%} |", f"| Haiku, conf < 0.7 (n {len(lo)}) | {acc(lo):.1%} |", "",
         f"### Confusion — {refname} vs Haiku", ""] + confusion(hk, refname, "Haiku") + ["",
         f"### Confusion — {refname} vs keyword", ""] + confusion(kw, refname, "keyword") + [""]
    wrong = [i for i in ids if ref[i] != posts[i]["topic"]]
    wrong.sort(key=lambda i: -(posts[i].get("topic_conf") or 0))
    L += [f"### Haiku ≠ {refname}: top 20 (highest Haiku confidence first)", "",
          f"| {refname} | Haiku (conf) | tag | post |", "|---|---|---|---|"]
    for i in wrong[:20]:
        p = posts[i]; txt = re.sub(r"\s+", " ", p["content"] or "")[:140].replace("|", "\\|")
        L.append(f"| {ref[i]} | {p['topic']} ({p.get('topic_conf') or 0:.2f}) | {p.get('topic_tag') or ''} | {txt} |")
    return L + [""], acc(hk), acc(kw)

def main():
    judge = {r["post_id"]: r["label"] for r in get("post_judge?select=post_id,label,model")}
    owner = {r["post_id"]: r["label"] for r in get("post_labels?select=post_id,label")}
    want = sorted(set(judge) | set(owner)); posts = {}
    for k in range(0, len(want), 150):
        q = urllib.parse.quote(",".join(f'"{i}"' for i in want[k:k + 150]))
        for p in get(f"posts?select=id,content,topic,topic_conf,topic_src,topic_tag&id=in.({q})"): posts[p["id"]] = p
    stamp = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d")
    md = [f"# Topic accuracy — {stamp}", "",
          "Haiku 5.5 = `posts.topic` (classifier in production) · keyword = fallback rules · reference = "
          "Sonnet 5.5 with the **same prompt** (`post_judge`, random LLM-labeled posts of the last 90 days)"
          + (" and owner labels (`post_labels`)" if owner else "") + ".",
          "Agreement with Sonnet is not ground truth: both models share the prompt, so prompt blind spots are not visible here.", ""]
    s, a_h, a_k = section("Haiku vs Sonnet 5.5 (judge)", judge, "Sonnet", posts); md += s
    summary = [f"Sonnet judge n {len(judge)}: Haiku {a_h:.1%} · keyword {a_k:.1%}"]
    if len(owner) >= 30:
        s2, b_h, b_k = section("Haiku vs owner labels (ground truth)", owner, "owner", posts); md += s2
        summary.append(f"owner n {len(owner)}: Haiku {b_h:.1%} · keyword {b_k:.1%}")
    elif owner:
        md += [f"Owner labels: {len(owner)} (≥ 30 needed for a section).", ""]
    md.insert(3, "**Summary:** " + " · ".join(summary) + ("  → below 85%: propose prompt changes" if a_h < 0.85 else "  → ≥ 85%: keep the prompt"))
    md.insert(4, "")
    p = os.path.join(ROOT, "reports", f"topic_eval_{stamp}.md")
    io.open(p, "w", encoding="utf-8").write("\n".join(md) + "\n")
    print("\n".join(md[:16])); print("→", p)

if __name__ == "__main__":
    main()
