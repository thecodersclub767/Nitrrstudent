# Student Corner — NIT Raipur official updates tracker

This is an additive GitHub Pages integration for the uploaded Student Corner site.

## Included files

- `index.html` — complete original page plus the official-updates panel and its client-side loader.
- `scripts/monitor_nitrr.py` — Python collector. Accepts only `nitrr.ac.in` and `www.nitrr.ac.in` links.
- `.github/workflows/monitor-nitrr-updates.yml` — GitHub Actions schedule (`*/30 * * * *`) plus manual dispatch.
- `updates.json` — clearly marked demo structure. The first successful workflow run replaces the demo feed.
- `tracker-admin.json` — moderation settings; no frontend secrets or tokens.

## Official source pages currently monitored

- https://www.nitrr.ac.in/
- https://www.nitrr.ac.in/notice.php
- https://www.nitrr.ac.in/circulars.php
- https://www.nitrr.ac.in/exam_notice.php
- https://www.nitrr.ac.in/acad_downloads.php
- https://www.nitrr.ac.in/timetable.php

The parser discovers linked notices/documents from these pages. The institute's listing pages often do not expose a reliable publication date beside every link. In that case `publication_date` remains `null`; the separate `detected_at` timestamp is never presented as the publication date. PDF URLs are preserved only when the official page exposes a PDF link. Some academic calendar entries may be images rather than PDFs.

## Setup

1. Download/extract this bundle.
2. In your GitHub repository `thecodersclub767/Nitrrstudent`, replace `index.html` with the supplied updated file and add the other files at the exact paths shown.
3. Commit and push to the repository's default branch (the workflow uses the checked-out branch).
4. In GitHub, open **Settings → Actions → General → Workflow permissions** and select **Read and write permissions**. Save.
5. Open **Actions → Monitor official NIT Raipur updates → Run workflow** once to test manually.
6. Wait for the run to finish. Check `updates.json` and the commit history. The website reads `updates.json` from the same GitHub Pages root.
7. Ensure Pages is deployed from the same branch/folder containing `index.html` and `updates.json`.

No PAT, API key, login, database, or backend server is required. The built-in `GITHUB_TOKEN` is used only by Actions to commit the JSON update.

## Schedule caveat

The workflow requests a run every 30 minutes. GitHub Actions scheduled workflows are best-effort and may start late, particularly during high load; they are not a hard real-time guarantee. GitHub also schedules cron in UTC. `*/30 * * * *` covers each half-hour in UTC.

## Admin moderation

Edit `tracker-admin.json` and commit it:

```json
{
  "version": 1,
  "items": {
    "UPDATE_ID_FROM_UPDATES_JSON": {
      "pin": true,
      "important": true,
      "hide": false,
      "remove": false,
      "note": "Reviewed by site admin"
    }
  },
  "review": {
    "FINGERPRINT_FROM_REVIEW_QUEUE": {
      "approve": true,
      "pin": false,
      "important": false
    }
  }
}
```

- `pin`: mark an announcement as pinned (visual emphasis).
- `important`: add an Important label.
- `hide`: exclude from public display but preserve in the JSON history.
- `remove`: mark removed and exclude from public display; history remains.
- Review items remain private to the repository JSON until approved. Approval moves the record into `updates`.
- Remove the action from `tracker-admin.json` to undo a moderation flag.

This file is a simple repository-admin workflow, not an in-browser admin console. Anyone with repository write access can moderate. Do not put secrets in this file.

## Reliability / limitations

- Each polling cycle fetches six official listing pages, one second apart; it does not crawl arbitrary third-party domains.
- Network failures are recorded in `source_status`; old records are retained. If every source fails, the workflow exits non-zero so the failure is visible in Actions.
- Duplicate identity uses the official URL; a title/PDF fingerprint detects changes and appends revision history.
- Ambiguous short link labels go to `review_queue`.
- Publication date is parsed only from explicit dates found in the linked notice/listing context. No date is fabricated.
- The current parser does not OCR scanned PDF/image-only notices. Some institute pages list calendar images or document titles without direct PDF links. These are retained as official source links; PDFs are only offered when a direct official PDF URL is detected.
- A notice whose content changes behind an unchanged detail-page URL may not be detected unless its listing title or PDF URL also changes. This is a known limitation; the script records revisions when detectable.
- The homepage may not expose all department-level announcements. This monitor covers the central public sections listed above, not every department subsite or internal MIS notice.

## Testing

1. Run locally: `python -m pip install requests beautifulsoup4 && python scripts/monitor_nitrr.py`.
2. Confirm `updates.json` has a current `generated_at`, source statuses, and actual records (no `DEMO ONLY` title).
3. Run the script a second time. The update count should not increase for unchanged URLs.
4. Check that all `official_url` and `pdf_url` values use the official NIT Raipur domain.
5. Open the Pages site and go to **Updates → Automatic Institute Updates**. Test search, all category options, sort order, official notice link, and PDF link when present.
6. Temporarily rename `updates.json` locally to test the frontend error state, then restore it.
7. Test mobile layout with browser device emulation and check that all legacy sections still render.

## Validation status for this delivery

The existing HTML was preserved additively and the Python script is syntax-checked. This environment cannot authenticate to your GitHub repository, push commits, enable Actions permissions, or run the scheduled workflow on your account. Therefore the live GitHub Pages deployment and end-to-end scheduled execution still require the repository setup steps above.

## Parser rules and limits
Only documents under /downloads/<folder>/ are collected. Dates are shown only when the listing labels one. The first run is a baseline, so nothing is marked NEW. A PDF replaced under the same address is not detected. The homepage Tender and Events boxes showed no items when checked, so those are not tracked. A source with status no_items in updates.json needs checking.
