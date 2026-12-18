# API Reference (OpenAPI 3.0 Starter)

```yaml
openapi: 3.0.3
info:
  title: VisionAudit API
  version: 1.0.0
paths:
  /auth/change-password:
    post:
      summary: Change current user password and revoke other sessions
  /auth/accept-invite:
    post:
      summary: Accept a single-use invite token
  /audits/models:
    get:
      summary: List server-allowed AI providers, models, vision flags, and pricing
  /audits/{id}/events:
    get:
      summary: Stream live audit progress via SSE (supports Last-Event-ID)
  /audits/compare:
    get:
      summary: Compare two audits (query params a and b)
```
