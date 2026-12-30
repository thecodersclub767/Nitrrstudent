#!/usr/bin/env python3
"""Poll official NIT Raipur announcement pages and maintain updates.json.

No credentials are required. Only nitrr.ac.in pages are accepted. The collector
is deliberately conservative: unparseable/ambiguous links go to review_queue.
"""
from __future__ import annotations
import hashlib, json, os, re, sys, time
from datetime import datetime, timezone
from pathlib import Path
from urllib.robotparser import RobotFileParser
from urllib.parse import urljoin, urlparse, urldefrag
import requests
from bs4 import BeautifulSoup

BASE = "https://www.nitrr.ac.in/"
SOURCES = [
    ("Homepage announcements", BASE),
    ("Notice and Circulars", urljoin(BASE, "notice.php")),
    ("Student Circulars", urljoin(BASE, "circulars.php")),
    ("Examination notices", urljoin(BASE, "exam_notice.php")),
    ("Academic notices and calendars", urljoin(BASE, "acad_downloads.php")),
    ("Examination timetable", urljoin(BASE, "timetable.php")),
    ("Admission notices", urljoin(BASE, "admission.php")),
    ("Results", urljoin(BASE, "results.php")),
]
OUT = Path("updates.json")
ADMIN = Path("tracker-admin.json")
HEADERS = {"User-Agent": "StudentCornerNITRRUpdatesBot/1.0 (GitHub Actions; public notice index; contact: website repository)"}
TIMEOUT = 25
MAX_LINKS_PER_PAGE = 250
DATE_PATTERNS = [
    re.compile(r"\b(\d{1,2})[/-](\d{1,2})[/-](20\d{2})\b"),
    re.compile(r"\b(20\d{2})[/-](\d{1,2})[/-](\d{1,2})\b"),
    re.compile(r"\b(\d{1,2})\s+(January|February|March|April|May|June|July|August|September|October|November|December)\s+(20\d{2})\b", re.I),
]
MONTHS = {m.lower(): i for i,m in enumerate(("January February March April May June July August September October November December").split(),1)}

def now_iso():
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00","Z")

def official_url(raw, page):
    u = urldefrag(urljoin(page, raw.strip()))[0]
    p = urlparse(u)
    if p.scheme not in ("http","https") or p.hostname not in ("nitrr.ac.in","www.nitrr.ac.in"):
        return None
    return u

def normalize_date(text):
    if not text: return None
    for pat in DATE_PATTERNS:
        m = pat.search(text)
        if not m: continue
        try:
            if pat is DATE_PATTERNS[0]:
                d,mo,y = map(int,m.groups())
            elif pat is DATE_PATTERNS[1]:
                y,mo,d = map(int,m.groups())
            else:
                d,month,y=m.groups(); mo=MONTHS[month.lower()]; d=int(d); y=int(y)
            return datetime(int(y),int(mo),int(d)).date().isoformat()
        except (ValueError, TypeError):
            continue
    return None

def classify(title, section):
    t=(title+" "+section).lower()
    rules=[
      ("Important Notices",r"\bimportant\b|\burgent\b|mandatory notice"),
      ("Results",r"\bresult\b|merit list|shortlist|selected candidates"),
      ("Examination",r"exam|examination|timetable|time table|mid.sem|end.sem|supplementary"),
      ("Registration / MIS",r"mis|registration|enrolment|enrollment|choice filling"),
      ("Scholarships",r"scholarship|tuition fee reimbursement|post matric"),
      ("Admissions",r"admission|counselling|counseling|jo?saa|ccmt|ccmn"),
      ("Internships",r"internship|summer training|industrial training"),
      ("Events",r"event|festival|fest|workshop|seminar|conference"),
      ("Academic",r"academic|calendar|holiday|open elective|course|semester|class"),
    ]
    for cat,pat in rules:
        if re.search(pat,t): return cat
    return "Other Updates"

def content_hash(title, pdf, publication_date, section):
    # URL-independent where possible: catches the same notice linked from two official indexes.
    identity = title.strip().lower() + "|" + (publication_date or "") + "|" + (pdf or "")
    if not publication_date and not pdf:
        identity += "|" + section.strip().lower()
    return hashlib.sha256(identity.encode()).hexdigest()

def read_json(path, default):
    try: return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError): return default

DOC = (".pdf", ".doc", ".docx", ".xls", ".xlsx")
def extract_page(session, label, url):
    r=session.get(url, timeout=TIMEOUT, headers=HEADERS)
    r.raise_for_status()
    soup=BeautifulSoup(r.content,"html.parser")
    found=[]
    for a in soup.find_all("a",href=True):
        title=" ".join(a.get_text(" ",strip=True).split())
        href=official_url(a["href"],url)
        if not href or not title or title.startswith("\u25cf"): continue
        href=href.replace("://nitrr.ac.in","://www.nitrr.ac.in").replace("http://","https://").replace(" ","%20")
        path=urlparse(href).path.lower()
        parts=path.split("/")
        # Notices live in /downloads/<folder>/...; menu and footer documents sit elsewhere.
        if not path.endswith(DOC) or len(parts)<4 or parts[1]!="downloads" or parts[2]=="book_by_the_chairman": continue
        # A date counts only if it belongs to this link alone and is labelled as a date.
        row=a.find_parent(["li","tr"])
        text=row.get_text(" ",strip=True) if row and len(row.find_all("a"))==1 else title
        m=re.search(r"\bdate[d]?\s*[:.\-]?\s*(.{6,20})",text,re.I)
        pub=normalize_date(m.group(1)) if m else None
        pdf=href if path.endswith(".pdf") else None
        found.append({"title":title,"publication_date":pub,"category":classify(title,label),
          "official_url":href,"pdf_url":pdf,"source_section":label,"source_page":url,
          "detected_at":now_iso(),"fingerprint":content_hash(title,href,pub,label),"status":"verified"})
    return found

def allowed_by_robots(session, url):
    try:
        r=session.get(urljoin(url,"/robots.txt"),timeout=TIMEOUT,headers=HEADERS)
        if r.status_code>=400: return True
        rp=RobotFileParser(); rp.parse(r.text.splitlines())
        return rp.can_fetch(HEADERS["User-Agent"],url)
    except Exception:
        return True

def apply_admin(updates, review, admin):
    cfg=admin if isinstance(admin,dict) else {}
    actions=cfg.get("items",{}) if isinstance(cfg.get("items",{}),dict) else {}
    kept=[]
    for item in updates:
        key=item.get("id") or item.get("fingerprint")
        action=actions.get(key,{})
        if action.get("remove") or action.get("hide"):
            item["status"]="hidden" if action.get("hide") else "removed"
            item["admin_note"]=action.get("note","")
        else:
            item["status"]="verified"
            item["pinned"]=bool(action.get("pin",False))
            item["important"]=bool(action.get("important",False))
            item["admin_note"]=action.get("note","")
        # Retain every record in the historical JSON, including hidden/removed rows.
        kept.append(item)
    review_actions=cfg.get("review",{})
    unresolved=[]
    for item in review:
        key=item.get("fingerprint")
        if key in review_actions and review_actions[key].get("approve"):
            item["status"]="verified"; item["pinned"]=bool(review_actions[key].get("pin",False))
            item["important"]=bool(review_actions[key].get("important",False))
            kept.append(item)
        else: unresolved.append(item)
    return kept, unresolved

def main():
    session=requests.Session()
    old=read_json(OUT,{"schema_version":1,"generated_at":None,"updates":[],"review_queue":[],"source_status":{}})
    existing=old.get("updates",[]) if isinstance(old.get("updates"),list) else []
    # The checked-in starter JSON is explicitly demo-only; never publish its sample row.
    if old.get("demo_data") is True:
        existing=[]
    else:
        existing=[x for x in existing if x.get("fingerprint") != "demo-not-a-real-notice"]
    existing_at_start=len(existing)
    by_url={x.get("official_url"):x for x in existing if x.get("official_url")}
    by_fp={x.get("fingerprint"):x for x in existing if x.get("fingerprint")}
    review=[]; source_status={}; discovered=[]
    for label,url in SOURCES:
        try:
            if not allowed_by_robots(session,url): raise ValueError("Blocked by robots.txt")
            records=extract_page(session,label,url)
            source_status[url]={"status":"ok" if records else "no_items","checked_at":now_iso(),"items_seen":len(records)}
            discovered.extend(records)
        except Exception as e:
            source_status[url]={"status":"error","checked_at":now_iso(),"error":str(e)[:300]}
            print(f"WARN {url}: {e}",file=sys.stderr)
        time.sleep(1.0)  # courteous interval between official pages
    for item in discovered:
        prior=by_url.get(item["official_url"])
        if prior:
            # Existing URL is stable identity; record changed title/PDF fingerprints as revisions.
            if prior.get("fingerprint") != item["fingerprint"]:
                history=prior.setdefault("revision_history",[])
                history.append({"detected_at":item["detected_at"],"title":item["title"],"pdf_url":item["pdf_url"],"fingerprint":item["fingerprint"]})
                prior.update({k:v for k,v in item.items() if k not in ("detected_at","publication_date")})
                prior["last_changed_at"]=item["detected_at"]
            if not prior.get("publication_date") and item.get("publication_date"):
                prior["publication_date"]=item["publication_date"]
            continue
        if item["fingerprint"] in by_fp: continue
        # Conservative review: link has no clear notice/document destination or generic title.
        if len(item["title"])<8 or re.search(r"^(click here|read more|more|image|download)$",item["title"],re.I):
            item["status"]="needs_review"; item["review_reason"]="Ambiguous link label"
            review.append(item)
        else:
            item["id"]=hashlib.sha256(item["official_url"].encode()).hexdigest()[:16]
            item["is_new"]=bool(existing_at_start)
            existing.append(item); by_url[item["official_url"]]=item; by_fp[item["fingerprint"]]=item
    # Carry forward all prior review items and de-duplicate them.
    old_review=old.get("review_queue",[]) if isinstance(old.get("review_queue"),list) else []
    rev_by={x.get("fingerprint"):x for x in old_review if x.get("fingerprint")}
    for x in review: rev_by[x["fingerprint"]]=x
    admin=read_json(ADMIN,{})
    all_updates,remaining_review=apply_admin(existing,list(rev_by.values()),admin)
    # Keep historical rows (including hidden/removed) in JSON, but frontend excludes them.
    payload={
      "schema_version":1,"demo_data":False,"generated_at":now_iso(),"updates":all_updates,
      "review_queue":remaining_review,"source_status":source_status,
      "monitoring":{"interval_minutes":30,"official_domain":"nitrr.ac.in","retention":"append-only; admin hide/remove marks are retained"}
    }
    OUT.write_text(json.dumps(payload,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print(f"Saved {len(all_updates)} historical updates; {len(remaining_review)} awaiting review.")
    if not any(v.get("status")=="ok" for v in source_status.values()):
        print("ERROR: all official source pages failed; existing data preserved.",file=sys.stderr)
        # Fail workflow so GitHub shows the outage, but updates.json is still valid.
        sys.exit(1)

if __name__=="__main__": main()
