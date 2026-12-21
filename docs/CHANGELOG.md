# Changelog

- **Milestone 1:** SSRF guard, secret redaction, storage/rate-limit hardening.
- **Milestone 2:** Storage abstraction (`LocalStorage`/`S3Storage`), `AsyncLocalStorage` context, Playwright `BrowserPool`, graceful shutdown, migration script, Docker/Compose.
- **Milestone 3:** Multi-provider AI adapters (Gemini/OpenAI/Anthropic), model allowlist & cost calculation, prompt-injection defense, deterministic scoring & login-wall detection.
- **Milestone 4:** Redis-backed SSE progress stream with `Last-Event-ID` resume and frontend `useAuditProgress` hook.
- **Milestone 5:** Server-side SVG bar/radar charts, white-label sanitizer, agency PDF template (`reportTemplateV2.ts`), and snapshot tests.
- **Milestone 6:** Audit comparison, CSV export with formula-injection protection, usage/budget alert summaries, activity drawer, trend chart, and compare page.
- **Milestone 7:** Client normalizer, cron/quota guards, Slack notification formatter with redaction, checklist carry-forward, token/HMAC helpers.
- **Milestone 8:** Architecture, security, OpenAPI starter, runbook, release checklist, and hardening script.
- **Unified engine migration:** Worker calls the Python sidecar (`UNIFIED_ENGINE_URL`) and stores the full 10-section `UnifiedAuditReport` in `Audit.resultJson` and the PDF in `Audit.pdfKey`; `GET /api/audits/:id/pdf` serves the unified PDF; `phase3Router` mounted before `auditsRouter`; completion side effects + `audit_failed` notifications; scheduler gated by `ENABLE_AUDIT_SCHEDULER`; `/audits/[id]` renders the unified report.

## Unreleased – UX, PDF & settings fixes
- Login now lands on the home screen (`/`).
- One nav everywhere (`(dashboard)` route group + nested-shell guard); responsive nav moved to `xl` breakpoint.
- New `AppSettings` table (migration `1_app_settings`) + `GET/PUT /api/admin/settings` and `POST /api/admin/settings/test-smtp` (fixes 404s). Run `npm run db:migrate` and `npm install` in `server/`.
- Admin settings UI: company details, branding (logo/colours/footer/disclaimer), retention, SMTP with write-only password and test email.
- Unified audits render a branded 10-section PDF locally (also fallback to sidecar PDF). Set `UNIFIED_ENGINE_URL` to run the full sidecar engine.

## Native audit engine
- New in-process engine in `server/src/engine/` (SEO crawl, Playwright capture, one Gemini call, report assembly) replacing the Python sidecar. Same 10-section report JSON; the Gemini prompt is copied verbatim from the Python engine.
- `ENGINE_MODE=auto|native|sidecar|legacy`. With `auto`, an empty `UNIFIED_ENGINE_URL` now uses the native engine. The sidecar still works when `UNIFIED_ENGINE_URL` is set (or `ENGINE_MODE=sidecar`) and can be compared side by side.
- Differences from Python: one shared browser per audit, SSRF guard on every request, Indian phone-number pattern in the SEO crawl, JPEG copies of screenshots sent to Gemini (PNG kept for the PDF), failed channels no longer abort the whole audit, token usage recorded for cost caps.
