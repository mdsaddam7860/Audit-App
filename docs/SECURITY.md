# Security Notes

- **Cookies & CSRF:** Session cookies use `httpOnly`, `Secure`, and `SameSite` policies; state-changing routes require CSRF validation and strict CORS allowlists.
- **Tokens & API Keys:** Session tokens, invite tokens, API tokens, and webhook secrets are hashed at rest (SHA-256 / HMAC-SHA256) and redacted in logs and `ActivityLog.details`.
- **SSRF Protection:** Blocks loopback, RFC1918, link-local/metadata (`169.254.169.254`), ULA IPv6, and IPv4-mapped IPv6 ranges; enforces redirect caps.
- **Rate Limiting & Lockout:** Enforces per-IP and per-account limits with timed unlock and admin unlock + `USER_UNLOCKED` audit logging.
