# Operational Runbook

## Stuck or Orphaned Audit Jobs
1. Check Redis queue depth and worker logs (`requestId`, `userId`, `auditId`).
2. Requeue or mark orphaned `RUNNING` audits after verifying no active worker holds the lock.
3. Run retention cleanup in `--dry-run` mode before deleting expired artifacts; confirm active share links, checklists, and schedules are skipped.

## Rotating Secrets & API Keys
1. Rotate `SESSION_SECRET` / signing keys and revoke active sessions if compromised.
2. Rotate S3/R2 credentials and webhook HMAC secrets; re-verify `GET /audits/models` and provider keys.

## Backup & Restore
1. Restore PostgreSQL from the latest snapshot and run `npx prisma migrate status`.
2. Verify storage driver (`STORAGE_DRIVER=local|s3`) and run `scripts/migrate-local-to-s3.ts --dry-run` if migrating objects.
