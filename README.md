# VisionAudit — Express + Node.js Backend & Next.js 15 UI

Full-stack TypeScript edition:
- **`server/`** — Express.js + TypeScript + Prisma + PostgreSQL + BullMQ + Redis + Playwright + Gemini (`@google/genai`) + Cheerio + PDFKit + S3/MinIO private storage + JWT httpOnly cookie Auth & RBAC.
- **`web/`** — Next.js 15 (App Router, Tailwind CSS, Axios) pure UI consuming the Express API.
- **`docker-compose.yml`** — Runs only infrastructure (`postgres`, `redis`, `minio`) so you can run `server` and `web` directly in VS Code with hot-reload.

## Quick Start in VS Code

### 1. Start Infrastructure (Postgres, Redis, MinIO)
```bash
docker compose up -d
```

### 2. Configure Environment
```bash
cp .env.example server/.env
echo "NEXT_PUBLIC_API_URL=http://localhost:4000" > web/.env.local
```
Edit `server/.env` and set your rotated `GEMINI_API_KEY`.

### 3. Run Express Backend (VS Code Terminal 1)
```bash
cd server
npm install
npx prisma db push
npx prisma db seed
npx playwright install chromium
npm run dev
```
Backend runs at `http://localhost:4000` (health check: `http://localhost:4000/api/health`).

### 4. Run Next.js Frontend (VS Code Terminal 2)
```bash
cd web
npm install
npm run dev
```
Frontend runs at `http://localhost:3000`. Sign in with your seeded admin credentials from `server/.env` (`admin@yourcompany.com` / `Admin123456!`).
