# VisionAudit

Internal full-stack digital presence audit platform (Express + TypeScript + Prisma, Playwright, Redis pub/sub, multi-provider AI, Next.js, and agency PDF reports).

## Local Development
1. Start Postgres and Redis:
   ```bash
   docker compose up -d postgres redis
   ```
2. Configure environment variables (`server/.env` and `web/.env.local`).
3. Install dependencies and run Prisma migrations:
   ```bash
   cd server
   npm ci
   npx prisma migrate deploy
   npm run build
   ```
4. Run unit tests:
   ```bash
   node --test dist/__tests__/*.test.js
   ```

## Docs
- Architecture: `docs/ARCHITECTURE.md`
- Security: `docs/SECURITY.md`
- API (OpenAPI): `docs/API.md`
- Runbook: `docs/RUNBOOK.md`
- Changelog: `docs/CHANGELOG.md`
