"""Real-life ticker stories from the spreadsheets, into src/data/realLife/stories.json.

    python tools/gen_real_life.py "Historical Notes - Current.xlsx" ["Light Stories.xlsx" ...]

The first workbook is the Historical Notes (sheet CurrentList). Any others hold light stories:
a first row of column names, then one story a row. Columns used (others are ignored):
    Ticker Headline | News Article (or Summary, or Description) | Why It Is Important (optional)
    Date                          only its year counts: the story can run any time that year
    Earliest Year | Latest Year   instead of Date, the years it fits; blank = no limit
    Month (optional)              1-12, only when the season matters
    Football (optional)           yes = "In Real-Life Football", else "In Real Life"
    ID (optional)                 stable id; made from the headline when blank

Rows the game simulates itself (Gameplay Developments) are left out. Needs openpyxl.
"""
import datetime as dt
import json
import re
import sys
from pathlib import Path

import openpyxl

OUT = Path(__file__).resolve().parent.parent / "src/data/realLife/stories.json"
MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
# Stories about deaths and disasters come up less often and never as a look back.
GRIM = re.compile(
    r"\b(kill\w*|massacre|bomb\w*|attacks?|assassinat\w*|dies|dead|deaths?|deadly|terror\w*|wars?|shot (in|down)|president garfield shot|shooting|crashes|genocide|disaster|holocaust|holodomor|riots?|lynch\w*|murder\w*|executed|famine|hostages?|flood|earthquake|hurricane|explo(des|sion)|sinks|invades?|erupts)\b",
    re.I,
)


def rows(path, sheet=None):
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    ws = wb[sheet] if sheet else wb.worksheets[0]
    it = ws.iter_rows(values_only=True)
    head = [re.sub(r"\s+", " ", str(h or "")).strip() for h in next(it)]
    for r in it:
        if any(c is not None for c in r):
            yield {h: c for h, c in zip(head, r) if h}


def col(row, start):
    return next((v for k, v in row.items() if k.lower().startswith(start.lower())), None)


def clean(v):
    return re.sub(r"\s+", " ", str(v or "")).strip()


def when(row, text):
    """ISO date as precisely as it is known: a day, a month ("1927-05") or a year ("1927")."""
    d = col(row, "Standardized Date")
    if isinstance(d, str):
        m, day, y = map(int, d.split("/"))
        d = dt.datetime(y, m, day)
    if clean(col(row, "Date Precision")) == "Year":
        return str(d.year)
    # The sheet sorts many events on the 1st; the text often names the real day.
    m = re.search(rf"\b{MONTHS[d.month - 1]} (\d{{1,2}})\b(?!\d)", text)
    if m and 1 <= int(m[1]) <= 31:
        return f"{d.year}-{d.month:02d}-{int(m[1]):02d}"
    if clean(col(row, "Date Precision")) == "Exact" and d.day != 1:
        return d.date().isoformat()
    return f"{d.year}-{d.month:02d}"


def year_of(v):
    """The year of a Date cell: a date, "01/05/1891" (Excel has no dates before 1900) or a plain year."""
    if hasattr(v, "year"):
        return v.year
    m = re.search(r"\b(1[89]\d\d|20\d\d)\b", clean(v))
    return int(m[1]) if m else None


def slug(text):
    return re.sub(r"[^A-Z0-9]+", "_", text.upper()).strip("_")[:60]


def main():
    out, ids = [], set()

    def add(s):
        if s["id"] in ids:
            print("skipped duplicate id", s["id"])
            return
        ids.add(s["id"])
        out.append({k: v for k, v in s.items() if v not in (None, "", False)})

    for r in rows(sys.argv[1], "CurrentList"):
        if not r.get("ID") or clean(col(r, "Include")) != "Include":
            continue
        if clean(col(r, "Master Historical Catalog")) == "Gameplay Developments":
            continue
        head, body, why = clean(r["Ticker Headline"]), clean(r["Summary"]), clean(col(r, "Why It Is"))
        add({
            "id": clean(r["ID"]), "date": when(r, body), "headline": head, "body": body, "why": why,
            "football": "Football" in clean(col(r, "Historical Domain")),
            "importance": int(float(col(r, "Historical Importance") or 20)),
            "grim": clean(col(r, "Historical Domain")) == "External World" and bool(GRIM.search(f"{head} {clean(r['Headline'])}")),
        })
    for path in sys.argv[2:]:
        for r in rows(path):
            head = clean(col(r, "Ticker Headline") or col(r, "Headline"))
            if not head:
                continue
            num = lambda v: int(float(v)) if clean(v) else None
            year = year_of(col(r, "Date"))
            body = col(r, "News Article") or col(r, "Summary") or col(r, "Description")
            add({
                "id": clean(r.get("ID")) or "LIGHT_" + (f"{year}_" if year else "") + slug(head), "light": True, "headline": head,
                "body": clean(body), "why": clean(col(r, "Why It Is")),
                "from": num(col(r, "Earliest")) or year, "to": num(col(r, "Latest")) or year, "month": num(col(r, "Month")),
                "football": clean(col(r, "Football")).lower() in ("yes", "y", "true", "1", "x"), "importance": 20,
            })
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text("[\n" + ",\n".join(json.dumps(s, ensure_ascii=False) for s in out) + "\n]\n", encoding="utf-8")
    print(len(out), "stories,", sum("light" in s for s in out), "light,", sum("grim" in s for s in out), "grim,", OUT.stat().st_size // 1024, "KB")


main()
