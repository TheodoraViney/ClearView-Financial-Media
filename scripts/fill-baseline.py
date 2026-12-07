#!/usr/bin/env python3
"""Write the legacy status, title, meta and canonical of every baseline URL.

Reads the URL list from baseline.csv and writes baseline-seo.csv.gz next to it:
columns url, status, title, meta, canonical, one row per baseline URL in the
same order, header row included. The gzip is written deterministically (no file
name, mtime 0, level 9), so an unchanged re-run is byte-identical.

No network. Every value comes from an export, never from a guess; a cell the
data cannot back stays empty. See docs/migration-baseline.md section 4.

Editorial articles (three legacy domains):
  title      the legacy database title of the article the URL serves today:
             `?id=N` serves N; a slug serves its oldest published edition when
             the address is reused. Legacy prints the title as stored, so the
             value is the raw title, trailing spaces included.
  meta       the one description each editorial domain prints on every article,
             written only where the status is 200: where the page answering is
             unknown or is an error, nothing backs it, and an existing value is
             cleared.
  canonical  empty: the legacy article template prints none.
  status     200, except: listed in --status-400 -> 400. Addresses the apex
             redirect is known to break (see APEX below) stay empty unless a
             per-URL list covers them.
Editorial non-article pages: left empty (not captured).
clearviewpublishing.com: from the WordPress SEO export (--yoast). Event and
  resource pages print no <title> element, so their title stays empty.

Non-empty values already in --out are kept, by URL, where this script computes
nothing, so values from another source survive; a computed value replaces them.

    python3 -I scripts/fill-baseline.py --export DIR --yoast FILE \\
        [--baseline baseline.csv] [--out baseline-seo.csv.gz] [--sample DIR] [--status-400 FILE]
"""

import argparse, base64, csv, glob, gzip, io, json, os, re, sys
from collections import Counter, defaultdict
from urllib.parse import parse_qs, unquote

DATA = os.path.expanduser("~/wb-archive-data")
COLUMNS = ("status", "title", "meta", "canonical")
OUT_HEADER = ("url", *COLUMNS)
EDITORIAL = ("wealthbriefing.com", "wealthbriefingasia.com", "familywealthreport.com")
ARTICLE_PATH = {
    "wealthbriefing.com": re.compile(r"^/html/article\.php(?:/(.*))?$", re.I),
    "wealthbriefingasia.com": re.compile(r"^/article\.php(?:/(.*))?$", re.I),
    "familywealthreport.com": re.compile(r"^/article\.php(?:/(.*))?$", re.I),
}

# The description each legacy editorial domain prints on every article page,
# exactly as printed (the WealthBriefing one starts with a space).
META = {
    "wealthbriefing.com": " WealthBriefing provides news, features and information for the wealth management and private banking industries.In-depth industry profiles and authoritative commentary ensures that WealthBriefing is the premier supplier of news, content and analysis for wealth managers and private client professionals. Owned by ClearView Publishing, the leading supplier of information about alternative investment, asset management,tax, hedge funds and the high net worth markets",
    "wealthbriefingasia.com": "WealthBriefingAsia - Exclusive Asian Wealth Management and Private Banking Intelligence",
    "familywealthreport.com": "FamilyWealthReport - Exclusive Intelligence for the family office community",
}

# Every sitemap URL is on the apex, and the apex -> www 301 percent-decodes the
# path. A decoded character IIS rejects gives a 400; a decoded `?` or `#` cuts
# the path short, so another page answers. Both kinds are known only as counts,
# so their status and title stay empty unless --status-400 lists the URL.
APEX_REJECTED = re.compile(r"%(?:22|3C|3E|7C|60)", re.I)
APEX_TRUNCATED = re.compile(r"%(?:3F|23)", re.I)

# WordPress single templates that print no <title> element.
NO_TITLE_ELEMENT = {"event", "resource"}


# ------------------------------------------------------------------ inputs

def read_export(directory):
    """articles-N.json from phpMyAdmin, merged by article_id, later files win."""
    files = sorted(glob.glob(os.path.join(directory, "articles-*.json")),
                   key=lambda p: int(re.search(r"(\d+)\.json$", p).group(1)))
    if not files:
        sys.exit(f"no articles-*.json in {directory}")
    rows = {}
    for path in files:
        with open(path, encoding="utf-8") as fh:
            parsed = json.load(fh)
        table = next((x for x in parsed if isinstance(x, dict) and x.get("type") == "table"), None)
        data = table["data"] if table else [x for x in parsed if isinstance(x, dict) and "article_id" in x]
        for r in data:
            rows.setdefault(int(r["article_id"]), {}).update(r)
    articles = {}
    for aid, r in rows.items():
        d = str(r.get("article_date") or "")
        articles[aid] = {
            "id": aid,
            "title": r.get("title") or "",
            "date": d[:10] if re.match(r"\d{4}-\d{2}-\d{2}", d) and not d.startswith("0000") else "",
            "published": str(r.get("is_published")) == "1",
        }
    return articles


def read_url_list(path):
    """One URL per line, or a CSV whose header has a `url` column."""
    with open(path, encoding="utf-8", newline="") as fh:
        first = fh.readline()
        fh.seek(0)
        if "url" in [c.strip() for c in first.split(",")]:
            return {r["url"] for r in csv.DictReader(fh) if r.get("url")}
        return {line.strip() for line in fh if line.strip()}


# ---------------------------------------------------- legacy URL resolution

def legacy_slugs(raw):
    """Slug variants legacy derives from a title: [wealthbriefing.com, others]."""
    dashed = raw.replace("-", "_dash_")
    if re.search(r"[^\x00-\x7f]", dashed):
        wb = re.sub(r"[^\x00-\x7f]", "", dashed.replace("?", ""))
    else:
        wb = dashed
    wb = wb.lower().replace(" ", "-")
    other = dashed.replace(" ", "-").lower()
    return [wb] if wb == other else [wb, other]


TIERS = ("case", "own", "cross", "nbsp", "trim")


def variants(raw, domain):
    slugs = legacy_slugs(raw)
    wb, other = slugs[0], slugs[-1]
    own, cross = (wb, other) if domain == "wealthbriefing.com" else (other, wb)
    nb = raw.replace(" ", " ")
    return {
        "case": [] if domain == "wealthbriefing.com" else [raw.replace("-", "_dash_").replace(" ", "-")],
        "own": [own],
        "cross": [cross],
        "nbsp": legacy_slugs(nb),
        "trim": legacy_slugs(raw.strip()) + legacy_slugs(nb.strip()),
    }


def fold(key):
    """Legacy matches a title ignoring trailing spaces, which the slug spells as trailing `-`."""
    return key.rstrip("-")


def build_index(articles):
    """domain -> tier -> folded slug key -> {published ids}.

    The tiers are the lookup of scripts/archive/redirects.mjs. Unlike that map,
    which picks one article per address, this one collects every edition legacy
    would match, so keys are folded: measured on the cached pages, an address
    ending in `--` serves an edition whose title has no trailing spaces.
    """
    index = {d: {t: defaultdict(set) for t in TIERS} for d in EDITORIAL}
    for a in articles.values():
        if not a["published"]:
            continue
        for d in EDITORIAL:
            for t, keys in variants(a["title"], d).items():
                for k in {fold(k) for k in keys}:
                    if k:
                        index[d][t][k].add(a["id"])
    return index


def safe_decode(s):
    try:
        return unquote(s, errors="strict")
    except UnicodeDecodeError:
        return unquote(s, errors="surrogateescape")


def split_url(url):
    m = re.match(r"^(https?)://([^/?#]+)([^?#]*)(?:\?([^#]*))?", url.strip(), re.I)
    if not m:
        return None
    host = re.sub(r"^www\.", "", m.group(2).lower()).split(":")[0]
    return host, m.group(3) or "/", m.group(4)


def served_id(articles, index, host, path, query):
    """The id legacy serves for an article URL requested as is on www, or None."""
    m = ARTICLE_PATH[host].match(path)
    if not m:
        return None
    if query is not None:
        ids = parse_qs(query).get("id")
        if ids and ids[0].isdigit():
            a = articles.get(int(ids[0]))
            return a["id"] if a and a["published"] else None
    slug = fold(safe_decode(m.group(1) or ""))
    if not slug:
        return None

    def oldest(tiers):
        for t in tiers:
            hit = index[host][t].get(slug if t == "case" else slug.lower())
            if hit:
                # A reused address serves its oldest edition: earliest date, then lowest id.
                return min(hit, key=lambda i: (articles[i]["date"] or "9999", i))
        return None

    # Whether legacy tells titles apart by case is not measured. Where the answer
    # would change the title shown, the served article is unknown.
    exact, folded = oldest(TIERS), oldest(TIERS[1:])
    if exact != folded and (exact is None or folded is None or articles[exact]["title"] != articles[folded]["title"]):
        return None
    return exact


# ----------------------------------------------------------------- filling

def fill_article(url, host, articles, index, status_400):
    """(status, title, meta, canonical, note) for one editorial article URL."""
    meta = META[host]
    if url in status_400:
        return "400", "", "", "", "listed-400"
    parts = split_url(url)
    path, query = parts[1], parts[2]
    if APEX_REJECTED.search(path):
        return "", "", "", "", "apex-400-unlisted"
    if APEX_TRUNCATED.search(path):
        return "", "", "", "", "apex-truncated"
    aid = served_id(articles, index, host, path, query)
    if aid is None:
        return "200", "", meta, "", "served-article-unknown"
    return "200", articles[aid]["title"], meta, "", "ok"


def fill_cvp(row, yoast):
    e = yoast.get(row["url"])
    if e is None:
        return None
    title = "" if row["family"] in NO_TITLE_ELEMENT else (e.get("title") or "")
    return (str(e.get("status") or ""), title, e.get("description") or "", e.get("canonical") or "")


# ------------------------------------------------------ cached-page check

def sample_urls(sample):
    """URLs of a scripts/archive/check-legacy-sample.mjs run, from its report.json."""
    with open(os.path.join(sample, "report.json"), encoding="utf-8") as fh:
        results = json.load(fh)["results"]
    urls = [r["url"] for r in results["content"]]
    urls += [re.sub(r"^https://(?!www\.)", "https://www.", r["legacy"]) for r in results["redirects"]]
    return urls


def check_pages(sample, articles, index):
    """Compare our title and meta with the <title> and description of cached legacy pages."""
    stats = Counter()
    diffs = []
    for url in sample_urls(sample):
        # check-legacy-sample.mjs names each page after the URL, cut to 200 characters.
        name = base64.urlsafe_b64encode(url.encode("utf-8")).decode("ascii").rstrip("=")[:200] + ".html"
        path_ = os.path.join(sample, "pages", name)
        if not os.path.exists(path_):
            stats["not-cached"] += 1
            continue
        with open(path_, "rb") as fh:
            page = fh.read().decode("utf-8")
        t = re.search(r"<title>(.*?)</title>", page, re.S | re.I)
        d = re.search(r'<meta\s+name="description"\s+content="([^"]*)"', page, re.I)
        host, path, query = split_url(url)
        aid = served_id(articles, index, host, path, query)
        stats["pages"] += 1
        ours = articles[aid]["title"] if aid else None
        theirs = t.group(1) if t else None
        if ours is not None and ours == theirs:
            stats["title-exact"] += 1
        else:
            diffs.append((url, ours, theirs))
        if d and d.group(1) == META[host]:
            stats["meta-exact"] += 1
    return stats, diffs


# -------------------------------------------------------------------- main

def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--baseline", default="baseline.csv")
    ap.add_argument("--out", default="baseline-seo.csv.gz", help="gzipped CSV of url + the four columns")
    ap.add_argument("--export", default=os.path.join(DATA, "export"), help="dir with articles-N.json")
    ap.add_argument("--yoast", required=True, help="WordPress SEO export, JSON list of {url, status, title, description, canonical}")
    ap.add_argument("--sample", help="a check-legacy-sample.mjs output dir (report.json + pages/) to check titles and meta against")
    ap.add_argument("--status-400", help="URLs known to answer 400, one per line or a CSV with a url column")
    args = ap.parse_args()

    articles = read_export(args.export)
    index = build_index(articles)
    with open(args.yoast, encoding="utf-8") as fh:
        yoast = {e["url"]: e for e in json.load(fh)}
    status_400 = read_url_list(args.status_400) if args.status_400 else set()

    with open(args.baseline, encoding="utf-8", newline="") as fh:
        reader = csv.DictReader(fh)
        header = reader.fieldnames
        missing = [c for c in ("url", "domain", "family") if c not in header]
        if missing:
            sys.exit(f"{args.baseline}: missing columns {missing}")
        rows = [{"url": r["url"], "domain": r["domain"], "family": r["family"]} for r in reader]

    # Start from the values of the previous run, by URL.
    previous = {}
    if os.path.exists(args.out):
        with gzip.open(args.out, "rt", encoding="utf-8", newline="") as fh:
            for old in csv.DictReader(fh):
                previous[old["url"]] = old
    for row in rows:
        old = previous.get(row["url"], {})
        for col in COLUMNS:
            row[col] = old.get(col) or ""

    notes = Counter()
    filled = defaultdict(Counter)
    cvp_missing = []
    for row in rows:
        domain, family = row["domain"], row["family"]
        values = None
        if domain in EDITORIAL and family == "article":
            *values, note = fill_article(row["url"], domain, articles, index, status_400)
            notes[(domain, note)] += 1
        elif domain == "clearviewpublishing.com":
            values = fill_cvp(row, yoast)
            if values is None:
                cvp_missing.append(row["url"])
        else:
            notes[(domain, f"not-captured {family}")] += 1
        if values:
            for col, v in zip(COLUMNS, values):
                if v:
                    row[col] = v
        if domain in EDITORIAL and family == "article" and row["status"] != "200":
            # The article description is printed only by a page that answers 200.
            row["meta"] = ""
        for col in COLUMNS:
            if row[col]:
                filled[(domain, family)][col] += 1

    out = args.out
    tmp = out + ".tmp"
    with open(tmp, "wb") as raw:
        with gzip.GzipFile(filename="", mode="wb", fileobj=raw, compresslevel=9, mtime=0) as gz:
            with io.TextIOWrapper(gz, encoding="utf-8", newline="") as fh:
                w = csv.writer(fh)  # \r\n line terminator, as baseline.csv
                w.writerow(OUT_HEADER)
                for row in rows:
                    w.writerow([row[c] for c in OUT_HEADER])
    os.replace(tmp, out)

    totals = Counter()
    print(f"{out}: {len(rows)} rows")
    print(f"  {'domain / family':<48} {'rows':>7} " + " ".join(f"{c:>9}" for c in COLUMNS))
    by = Counter((r["domain"], r["family"]) for r in rows)
    for key in sorted(by):
        f = filled[key]
        print(f"  {key[0] + ' ' + key[1]:<48} {by[key]:>7} " + " ".join(f"{f[c]:>9}" for c in COLUMNS))
        for c in COLUMNS:
            totals[c] += f[c]
    print(f"  {'total':<48} {len(rows):>7} " + " ".join(f"{totals[c]:>9}" for c in COLUMNS))
    print("\nEditorial article rows by outcome:")
    for (d, n), v in sorted(notes.items()):
        print(f"  {d:<26} {n:<28} {v:>7}")
    if cvp_missing:
        print(f"\nclearviewpublishing.com rows not in the WordPress SEO export ({len(cvp_missing)}):")
        for u in cvp_missing:
            print("  " + u)
    if not status_400:
        print("\nNo --status-400 list: apex-broken addresses keep an empty status.")

    if args.sample:
        stats, diffs = check_pages(args.sample, articles, index)
        print(f"\nCached legacy pages: {stats['pages']} (not cached {stats['not-cached']}); <title> == our title: {stats['title-exact']}; "
              f"description == domain constant: {stats['meta-exact']}")
        for url, ours, theirs in diffs[:20]:
            print(f"  DIFF {url}\n    ours   {ours!r}\n    legacy {theirs!r}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
