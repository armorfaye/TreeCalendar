"""
Turn scripts/out/crawl.json (+ places.json) into app/src/data/stanford-index.json.

    python3 scripts/build_stanford_index.py

Everything in the output comes from crawled page text:
- one "site" node per Stanford host, one "resource" node per notable page (funding, mentorship, ...)
- category: keyword rules over host/title/description (auto-classified, shown as such in the app)
- link edges: real hyperlinks between hosts; topic edges: TF-IDF cosine similarity
- impact tags carry the sentence that triggered them, so the app can quote its evidence
- place: only when a page names an events.stanford.edu venue near words like "located"/"address"
- deadlines: sentences with "deadline"/"due"/"apply by" and an explicit date
"""
import json, math, re, collections, datetime, pathlib, html

ROOT = pathlib.Path(__file__).resolve().parent
crawl = json.load(open(ROOT / "out/crawl.json"))
places = json.load(open(ROOT / "out/places.json"))["places"]
OUT = ROOT.parent / "app/src/data/stanford-index.json"

SKIP_HOSTS = re.compile(r"^(login|weblogin|ecmform|campus-map|healthalerts)\.", re.I)
pages = [p for p in crawl["pages"] if not SKIP_HOSTS.match(p["host"])]
BOILER = re.compile(r"(Skip to (main )?content|Skip (Secondary |Main )?Navigation|Main (navigation|content start|content)|Breadcrumb|Secondary Navigation|In this section|Show more|Back to top|Open menu|Close menu)\s*", re.I)
for p in pages:
    p["text"] = re.sub(r"\s+", " ", BOILER.sub(" ", p["text"])).strip()
for p in pages:
    p["host"] = p["host"].removeprefix("www.") if p["host"] != "www.stanford.edu" else p["host"]

STOP = set("""a an the and or of to in on for with by at from as is are was were be been being this that these those it its
we our you your they their he she his her them us i me my not no but if then than so such can could will would should may
might must do does did done have has had having also more most other some any all each every both few many much into over
under about after before during through between out up down off again further once here there when where why how what which
who whom whose while just only own same too very s t don now new one two three first last next see learn read more click
stanford university edu home page site menu main content skip search contact us information info find help visit back top
please use using used including include includes well get make take may via within across around per year years day days
student students program programs office offices campus resources resource support services service center centers
http https www com org html pdf email phone fax copyright rights reserved privacy policy terms accessibility feedback
log login sign news events event calendar apply today make view details explore join also like way need want know
jan feb mar apr jun jul aug sep sept oct nov dec january february march april june july august september october november december
monday tuesday wednesday thursday friday saturday sunday am pm et pt ca cookies cookie website websites link links""".split())

CATEGORIES = [
    ("funding", "Funding & fellowships", "#B26F16", r"financial ?aid|fellowship|scholarship|grants?\b|knight-hennessy|globalscholarships|summerfellows|stipend|funding|tuition"),
    ("research", "Research & labs", "#007C92", r"\blab\b|laborator|institute|research|hai\b|chemh|bio-?x|siepr|\bfsi\b|woods|tomkat|precourt|energy|kingcenter|digital ?economy|clinical ?trials|marlowe|sesur|super\b|ai100|ai lab"),
    ("academic", "Departments & learning", "#2D5BA8", r"department|school of|engineering|economics|education|humanities|sciences|\bcs\b|computer science|electrical|mechanical|geophysics|oceans|earth|law school|medicine|writing|rhetoric|introsem|ways|bosp|overseas|teaching|learning|tutoring|coaching|hume|\bpwr\b|oral ?comm|college|curricul|courses?"),
    ("support", "Student support", "#175E54", r"accessible education|\boae\b|vaden|counseling|\bcaps\b|well-?being|bewell|advising|student services|get ?support|medical|dean of students|first-?gen|low-?income|\bfli\b|basic needs|insurance|mind over money|health|community standards|ombuds|emergency"),
    ("community", "Community & identity", "#E04F39", r"community cent|queer|lgbt|black community|el centro|asian american|native american|markaz|women'?s community|\bwcc\b|bechtel|international|religious|spiritual|haas|public service|cardinal service|fraternit|sororit|student engagement|\bose\b|tresidder|military|veteran|belonging|diversity|inclusion|identity"),
    ("career", "Careers", "#5D4B3C", r"career|internship|job|employer|recruit|postdoc"),
    ("arts", "Arts & culture", "#E98300", r"\barts?\b|music|ccrma|museum|exhibit|cantor|theater|theatre|dance|film|creative"),
    ("library", "Libraries & data", "#6FA287", r"librar|archives|special collections|dataworks|earthworks|lane medical|data services|guides"),
]
CAT_RE = [(c, re.compile(rx, re.I)) for c, _, _, rx in CATEGORIES]

IMPACT = [
    ("financial", "Financial help", r"financial aid|emergency (fund|grant|loan|assistance)|tuition|cost of attendance|fee waiver|financial (support|assistance|need|wellness)|\bloans?\b"),
    ("fli", "First-gen & low-income", r"first[- ]gen(eration)?|low[- ]income|\bFLI\b|\bFLIP\b"),
    ("accessibility", "Accessibility", r"disabilit|accommodation|accessible education|assistive|neurodiver"),
    ("funded-research", "Funded research", r"(research|summer) (grant|funding|stipend|fellowship)|paid research|major grant|small grant|research funding|funded research|\bSURF\b|\bSUPER\b"),
    ("fellowships", "Fellowships & scholarships", r"fellowships?\b|scholarships?\b"),
    ("free", "Free", r"\bfree of charge\b|\bat no (cost|charge)\b|\bno cost\b|\bfree (to|for) (all )?(stanford )?students\b|\bfree (food|meals?|coaching|tutoring|counseling|workshops?|printing)\b"),
    ("mentorship", "Mentorship", r"mentor(ing|ship|s)?\b|peer advis|coach(ing)?\b"),
    ("food", "Food & basic needs", r"food pantry|basic needs|meal (swipe|plan|assistance)|food (insecurity|security|assistance)|groceries|pantry"),
    ("community", "Belonging & community", r"belonging|community cent|affinity|identity|welcoming|inclusive community"),
    ("wellbeing", "Wellbeing", r"mental health|counsel(ing|or)|well-?being|therapy|crisis"),
]
IMPACT_RE = [(t, re.compile(rx, re.I)) for t, _, rx in IMPACT]

RESOURCE_TITLE = re.compile(r"fund|grant|fellow|scholar|award|aid\b|mentor|pantry|emergency|accommodat|tutor|coaching|research opportunit|internship|stipend|program|peer|first-?gen|fli\b|basic needs|free", re.I)

def clean_title(t: str, host: str) -> str:
    t = html.unescape(t or "").strip()
    parts = [x.strip() for x in re.split(r"\s+[|\-–—:]\s+", t) if x.strip()]
    parts = [x for x in parts if not re.fullmatch(r"(stanford( university)?|home|welcome|homepage)", x, re.I)]
    org = [x for x in parts if re.search(r"school|center|centre|institute|department|office|program|lab\b|librar|scholars|services|council|initiative|society|college|union", x, re.I)]
    name = org[0] if org else (parts[0] if parts else "")
    if re.fullmatch(r"(www|about|for faculty and staff|overview|people|contact( us)?)", name, re.I) or name.endswith("."):
        name = ""
    if not name or len(name) > 70:
        name = host.split(".")[0].replace("-", " ").title()
    return name

def tokens(text: str):
    words = [w for w in re.findall(r"[a-z][a-z\-]{2,}", text.lower()) if w not in STOP and not w.endswith("-")]
    return words

def terms(text: str):
    w = tokens(text)
    return w + [f"{a} {b}" for a, b in zip(w, w[1:]) if a != b]

def sentences(text: str):
    return re.split(r"(?<=[.!?])\s+", text)

def evidence(text: str, rx: re.Pattern):
    for s in sentences(text):
        m = rx.search(s)
        if m and 30 <= len(s) <= 320:
            return s.strip()
    m = rx.search(text)
    if m:
        a = max(0, m.start() - 110)
        return ("…" if a else "") + text[a : m.end() + 110].strip() + "…"
    return None

# ---------- group pages by host ----------
by_host = collections.defaultdict(list)
for p in pages:
    by_host[p["host"]].append(p)

def home_of(ps):
    return min(ps, key=lambda p: len(p["url"]))

NAME_FIX = {"www.stanford.edu": "Stanford University", "vpuefacstaff.stanford.edu": "VPUE for Faculty & Staff", "undergrad.stanford.edu": "Undergraduate Education (VPUE)",
    "bases.stanford.edu": "BASES (Business Association of Stanford Entrepreneurial Students)", "globalhealth.stanford.edu": "Center for Innovation in Global Health",
    "digitaleconomy.stanford.edu": "Stanford Digital Economy Lab", "law.stanford.edu": "Stanford Law School", "med.stanford.edu": "Stanford Medicine"}
nodes, node_text = [], {}
for host, ps in by_host.items():
    home = home_of(ps)
    name = clean_title(home["h1"] if len(home["h1"] or "") > 3 and len(home["h1"]) < 60 and not re.search(r"welcome|home", home["h1"], re.I) else home["title"], host)
    if re.fullmatch(r"(stanford( university)?)", name, re.I) or len(name.split()) > 4 and not re.search(r"school|center|institute|department|office|program|lab|librar|scholars", name, re.I) or name.lower() in ("about us", "sen", "made to move"):
        name = clean_title(home["title"], host)
        if len(name.split()) > 4 and not re.search(r"school|center|institute|department|office|program|lab|librar|scholars", name, re.I):
            name = host.split(".")[0].replace("-", " ").upper() if len(host.split(".")[0]) <= 5 else host.split(".")[0].replace("-", " ").title()
    name = NAME_FIX.get(host, name)
    desc = html.unescape(home["description"] or "").strip() or next((s for s in sentences(home["text"]) if 60 < len(s) < 260), "")
    head = f"{host} {home['title']} {home['description']} {home['h1']}"
    body = " ".join(p["title"] + " " + p["text"] for p in ps)
    scores = []
    for c, rx in CAT_RE:
        scores.append((len(rx.findall(head)) * 3 + min(len(rx.findall(body)), 6) * 0.25, c))
    scores.sort(reverse=True)
    category = scores[0][1] if scores[0][0] > 0 else "academic"
    nodes.append({"id": host, "kind": "site", "name": name, "url": home["url"], "host": host, "description": desc[:300], "category": category, "pages": len(ps)})
    node_text[host] = head + " " + body

# resource nodes: notable sub-pages
res_count = 0
for host, ps in by_host.items():
    home = home_of(ps)
    for p in ps:
        if p is home or res_count >= 320:
            continue
        t = clean_title(p["title"], host)
        if not RESOURCE_TITLE.search(t) or len(t) < 6:
            continue
        rid = p["url"]
        desc = html.unescape(p["description"] or "").strip() or next((s for s in sentences(p["text"]) if 60 < len(s) < 260), "")
        site = next(n for n in nodes if n["id"] == host)
        head = f"{t} {p['description']} {p['h1']}"
        sc = sorted(((len(rx.findall(head)) * 3 + min(len(rx.findall(p["text"])), 6) * 0.25, c) for c, rx in CAT_RE), reverse=True)
        cat = sc[0][1] if sc[0][0] > 0 else site["category"]
        nodes.append({"id": rid, "kind": "resource", "name": t, "url": p["url"], "host": host, "parent": host, "description": desc[:300], "category": cat, "pages": 1})
        node_text[rid] = f"{p['title']} {p['description']} {p['text']}"
        res_count += 1

# de-duplicate resource names within a host
seen = set()
nodes = [n for n in nodes if not (n["kind"] == "resource" and ((n["host"], n["name"].lower()) in seen or seen.add((n["host"], n["name"].lower()))))]
ids = {n["id"] for n in nodes}

# ---------- TF-IDF topics ----------
docs = {n["id"]: collections.Counter(terms(node_text[n["id"]])) for n in nodes}
df = collections.Counter()
for c in docs.values():
    df.update(set(c))
N = len(docs)
vecs = {}
for nid, c in docs.items():
    v = {}
    for t, f in c.items():
        if df[t] < 2 or df[t] > N * 0.35:
            continue
        w = (1 + math.log(f)) * math.log(N / df[t]) * (1.35 if " " in t else 1)
        v[t] = w
    norm = math.sqrt(sum(x * x for x in v.values())) or 1
    vecs[nid] = {t: x / norm for t, x in v.items()}
for n in nodes:
    top = sorted(vecs[n["id"]].items(), key=lambda kv: -kv[1])
    out = []
    for t, _ in top:
        if any(t in o or o in t for o in out):
            continue
        out.append(t)
        if len(out) == 8:
            break
    n["topics"] = out

# ---------- impact tags with evidence ----------
for n in nodes:
    text = node_text[n["id"]]
    imp = []
    for tag, rx in IMPACT_RE:
        hits = len(rx.findall(text))
        if hits >= (1 if n["kind"] == "resource" else 2):
            ev = evidence(text, rx)
            if ev:
                imp.append({"tag": tag, "evidence": ev[:320]})
    n["impact"] = imp

# ---------- edges ----------
edges = collections.Counter()
inbound = collections.defaultdict(set)
for p in pages:
    for l in p["links"]:
        try:
            h = re.match(r"https?://([^/]+)", l).group(1)
        except AttributeError:
            continue
        h = h.removeprefix("www.") if h != "www.stanford.edu" else h
        if h != p["host"] and h in ids and p["host"] in ids:
            edges[(p["host"], h)] += 1
            inbound[h].add(p["host"])
        if l in ids and l != p["url"]:
            edges[(p["host"], l)] += 1
            inbound[l].add(p["host"])
edge_list = []
pairs = set()
for (s, t), w in edges.items():
    key = tuple(sorted((s, t)))
    if key in pairs:
        continue
    pairs.add(key)
    edge_list.append({"s": s, "t": t, "kind": "link", "w": w + edges.get((t, s), 0)})
# parent edges for resources
for n in nodes:
    if n["kind"] == "resource":
        key = tuple(sorted((n["id"], n["parent"])))
        if key not in pairs:
            pairs.add(key)
            edge_list.append({"s": n["parent"], "t": n["id"], "kind": "part", "w": 1})
# topic edges: each site's 2 most similar other sites (cosine > 0.12)
sites = [n for n in nodes if n["kind"] == "site"]
for a in sites:
    va = vecs[a["id"]]
    sims = []
    for b in sites:
        if b is a:
            continue
        vb = vecs[b["id"]]
        s = sum(x * vb.get(t, 0) for t, x in va.items())
        if s > 0.12:
            shared = sorted((t for t in va if t in vb), key=lambda t: -(va[t] * vb[t]))[:3]
            sims.append((s, b["id"], shared))
    for s, bid, shared in sorted(sims, reverse=True)[:2]:
        key = tuple(sorted((a["id"], bid)))
        if key in pairs:
            continue
        pairs.add(key)
        edge_list.append({"s": a["id"], "t": bid, "kind": "topic", "w": round(s, 3), "shared": shared})
for n in nodes:
    n["inbound"] = len(inbound.get(n["id"], ()))

# ---------- verified places ----------
GENERIC_PLACE = re.compile(r"^(online|tba|tbd|virtual|zoom|various|see description|stanford|main quad|campus)$", re.I)
place_names = sorted([p for p in places if len(p["name"]) >= 6 and not GENERIC_PLACE.match(p["name"])], key=lambda p: -len(p["name"]))
CONTEXT = re.compile(r"(located (on|in|at|within)|our location|our address|address:|housed in|visit us (at|in)|office is (in|at|on)|offices are (in|at|on)|find us (at|in)|(first|second|third|ground|1st|2nd|3rd) floor of( the)?)[^.!?]{0,60}$", re.I)
EVENTY = re.compile(r"\b(PST|PDT)\b|\d(:\d\d)?\s?(am|pm)\s?[-–]", re.I)
for n in nodes:
    if n["kind"] != "site":
        continue
    best = None
    for p in by_host[n["host"]]:
        txt = p["text"]
        for pl in place_names:
            if pl["name"].lower() in n["name"].lower() or n["name"].lower() in pl["name"].lower() and len(n["name"]) > 12:
                best = {"name": pl["name"], "lat": pl["lat"], "lng": pl["lng"], "address": pl["address"], "placeUrl": pl["url"], "evidence": f"Stanford's event calendar lists a venue named \u201c{pl['name']}\u201d", "pageUrl": pl["url"]}
                break
            i = txt.find(pl["name"])
            if i < 0:
                continue
            before = txt[max(0, i - 90) : i]
            window = txt[max(0, i - 90) : i + len(pl["name"]) + 60]
            own = re.search(r"\b(we|our|us)\b", before, re.I) or n["host"].split(".")[0].lower() in before.lower() or n["name"].split(" ")[0].lower() in before.lower()
            if own and CONTEXT.search(before) and not EVENTY.search(window):
                best = {"name": pl["name"], "lat": pl["lat"], "lng": pl["lng"], "address": pl["address"], "placeUrl": pl["url"], "evidence": "\u2026" + window.strip()[:240] + "\u2026", "pageUrl": p["url"]}
                break
        if best:
            break
    if best:
        n["place"] = best

# ---------- deadlines ----------
MONTHS = "January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec"
DL = re.compile(r"deadline|due\b|apply by|applications? (close|due|open)|submit by|priority date", re.I)
DATE = re.compile(rf"\b({MONTHS})\.? (\d{{1,2}})(?:st|nd|rd|th)?(?:,? (20\d\d))?", re.I)
today = datetime.date.today()
for n in nodes:
    texts = [p for p in by_host[n["host"]] if (n["kind"] == "site" or p["url"] == n["id"])]
    found = []
    for p in texts:
        for s in sentences(p["text"]):
            dl = DL.search(s) if len(s) <= 300 else None
            if not dl:
                continue
            m = DATE.search(s, dl.end())
            if not m:
                continue
            mon = datetime.datetime.strptime(m.group(1)[:3].title(), "%b").month
            year = int(m.group(3)) if m.group(3) else None
            try:
                d = datetime.date(year or today.year, mon, int(m.group(2)))
            except ValueError:
                continue
            if not year and d < today:
                d = d.replace(year=today.year + 1)
            if d < today or d > today + datetime.timedelta(days=400):
                continue
            found.append({"date": d.isoformat(), "yearStated": bool(year), "text": s.strip(), "url": p["url"]})
    uniq = {}
    for f in found:
        uniq.setdefault(f["date"], f)
    if uniq:
        n["deadlines"] = sorted(uniq.values(), key=lambda f: f["date"])[:4]

# ---------- word cloud ----------
site_df = collections.Counter()
for n in sites:
    site_df.update(set(t for t in vecs[n["id"]]))
topic_count = collections.Counter()
for n in nodes:
    topic_count.update(n["topics"])
words = [{"text": t, "count": c} for t, c in topic_count.most_common(160) if c >= 2][:130]

out = {
    "builtAt": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    "crawl": {"crawledAt": crawl["crawledAt"], "pages": len(pages), "hosts": len(by_host), "requested": crawl["stats"]["requested"], "robotsSkipped": crawl["stats"]["robots"], "userAgent": crawl["userAgent"]},
    "categories": [{"id": c, "label": l, "color": col} for c, l, col, _ in CATEGORIES],
    "impactTags": [{"id": t, "label": l} for t, l, _ in IMPACT],
    "nodes": nodes,
    "edges": edge_list,
    "words": words,
    "places": [{k: p[k] for k in ("id", "name", "lat", "lng", "address", "url", "campusMap")} for p in places],
    "placesSource": "https://events.stanford.edu/api/2/places",
}
OUT.parent.mkdir(parents=True, exist_ok=True)
json.dump(out, open(OUT, "w"), separators=(",", ":"))
kinds = collections.Counter(e["kind"] for e in edge_list)
print(f"nodes {len(nodes)} (sites {len(sites)}, resources {len(nodes)-len(sites)}), edges {dict(kinds)}, words {len(words)}")
print("placed", sum(1 for n in nodes if n.get("place")), "deadlines", sum(1 for n in nodes if n.get("deadlines")), "impact", sum(1 for n in nodes if n["impact"]))
print("categories", collections.Counter(n["category"] for n in nodes))
print("size KB", OUT.stat().st_size // 1024)
