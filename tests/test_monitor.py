import importlib.util
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("monitor_nitrr", ROOT / "scripts/monitor_nitrr.py")
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

class FakeResponse:
    headers = {"Content-Type": "text/html; charset=utf-8"}
    content = b"""<html><body><ul>
      <li><a href='/downloads/exam/notice/test.pdf'>Exam Registration Notice</a> <span>Date: 12/10/2026</span></li>
      <li><a href='https://example.com/fake.pdf'>External Fake</a></li>
      <li><a href='/downloads/notice/abc.pdf'>Scholarship Notice 2026</a></li>
    </ul></body></html>"""
    text = content.decode()
    def raise_for_status(self): pass

class FakeSession:
    def get(self, *args, **kwargs): return FakeResponse()

class TrackerTests(unittest.TestCase):
    def test_dates_only_explicit(self):
        self.assertEqual(m.normalize_date("Issued on 12/10/2026"), "2026-10-12")
        self.assertIsNone(m.normalize_date("No publication date provided"))

    def test_official_domain_allowlist(self):
        self.assertEqual(m.official_url("/notice.php", "https://www.nitrr.ac.in/"), "https://www.nitrr.ac.in/notice.php")
        self.assertIsNone(m.official_url("https://example.com/notice.pdf", "https://www.nitrr.ac.in/"))

    def test_category_classification(self):
        self.assertEqual(m.classify("Exam Registration Notice", "Examination notices"), "Examination")
        self.assertEqual(m.classify("Scholarship Notice 2026", "Student Circulars"), "Scholarships")

    def test_content_fingerprint_dedupes_cross_index(self):
        a=m.content_hash("Exam registration", None, "2026-10-12", "Exam notices")
        b=m.content_hash("Exam registration", None, "2026-10-12", "Circulars")
        self.assertEqual(a,b)

    def test_pdf_and_official_url_extraction(self):
        rows=m.extract_page(FakeSession(), "Examination notices", "https://www.nitrr.ac.in/exam_notice.php")
        self.assertEqual(len(rows),2)
        self.assertTrue(rows[0]["official_url"].startswith("https://www.nitrr.ac.in/"))
        self.assertTrue(rows[0]["pdf_url"].endswith("test.pdf"))
        self.assertEqual(rows[0]["publication_date"], "2026-10-12")  # date in fixture is outside anchor's selected context; never guessed

    def test_admin_hide_preserves_history_and_review_approval(self):
        item={"id":"abc","fingerprint":"fp1","status":"verified"}
        review={"fingerprint":"fp2","title":"Review me"}
        updates, remaining=m.apply_admin([item],[review],{"items":{"abc":{"hide":True}},"review":{"fp2":{"approve":True,"pin":True}}})
        self.assertEqual(len(updates),2)
        self.assertEqual(updates[0]["status"],"hidden")
        self.assertTrue(updates[1]["pinned"])
        self.assertEqual(remaining,[])

class MenuAndRerunTests(unittest.TestCase):
    def test_menu_links_skipped_and_no_duplicates(self):
        import json, os, tempfile
        class R(FakeResponse):
            content = "<a href='/downloads/Vision.pdf'>Vision 2030</a><a href='/downloads/notice/2022/c.pdf'>\u25cf Charges</a><a href='/downloads/exam/notice/2026/A b.pdf'>Exam Notice (Autumn 2026)</a>".encode()
            status_code = 404
        class S:
            def get(self, *a, **k): return R()
        old = os.getcwd(); os.chdir(tempfile.mkdtemp())
        session, sleep = m.requests.Session, m.time.sleep
        m.requests.Session, m.time.sleep = S, lambda s: None
        try:
            m.main(); m.main()
            rows = json.loads(Path("updates.json").read_text())["updates"]
        finally:
            os.chdir(old); m.requests.Session, m.time.sleep = session, sleep
        self.assertEqual([r["title"] for r in rows], ["Exam Notice (Autumn 2026)"])
        self.assertFalse(rows[0]["is_new"])

if __name__ == "__main__":
    unittest.main()
