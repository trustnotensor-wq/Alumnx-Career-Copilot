# 05: Keyword job search

**What to build:** Let a candidate search Alumnx Jobs by role without sharing a résumé.

**Blocked by:** 01

**Status:** ready-for-agent

- [x] Implement the server-side read-only boundary for search_jobs_by_keyword and search_jobs_by_resume. Only keyword search is exercised here. Deny all other operations locally without invoking them.
- [x] Normalize real-shaped text and structured results, preserve source fields and timestamp, and show only validated original HTTPS portal links. Missing fields stay unknown.
- [x] Test successful, empty, malformed and timed-out responses using fixtures. Verify a real keyword search from the app when the personal connection is available. Never expose its URL.
