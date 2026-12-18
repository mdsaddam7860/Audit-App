# Architecture

```mermaid
flowchart LR
  UI[Next.js Web App] -->|Session Cookie / API Token| API[Express + TypeScript API]
  UI -->|EventSource + Last-Event-ID| SSE[GET /audits/:id/events]
  API --> PG[(PostgreSQL / Prisma)]
  API --> R[(Redis Pub/Sub & Queue)]
  R --> W[Audit Worker]
  W --> PW[Playwright Browser Pool + SSRF Guard]
  W --> AI[AI Provider Registry: Gemini / OpenAI / Anthropic]
  W --> ST[Storage Driver: Local / S3 / R2]
  W --> PDF[Playwright HTML/SVG PDF Renderer]
```

## Key Invariants
- **SSRF & Secret Hygiene:** DNS/IP validation on every redirect and Playwright `page.route`; user API keys are never persisted in DB rows, logs, or Redis payloads.
- **Deterministic Scoring:** Scraped signals + vision evidence feed code-computed rubric scores and `dataQuality` labels.
- **Private Storage:** Screenshots and PDFs live in private buckets/directories and are served through authenticated routes or short-lived signed URLs.
