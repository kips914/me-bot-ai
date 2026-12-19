# MelBot Gateway diagnostic

Captured: 2026-12-19T19:18:50.665979+00:00
Source: `128867ae7925fbd0a954d848e810a1702b1b5aa1`
Gateway: `https://melbot-layero-gateway-1-cli.layero.app`

Python urllib with Origin: null. No Android device or WebView was used. Error bodies are real but credential values are redacted.

Disposable account created: **False**  
End-to-end API verified: **False**  
HTTP 503 remains a server-side failure: **True**

| Check | HTTP | Content-Type | CORS | Request ID |
|---|---:|---|---|---|
| Gateway root | 0 | — | absent | — |
| Gateway health | 0 | — | absent | — |
| CORS preflight chat | 0 | — | absent | — |
| Registration (disposable account) | 0 | — | absent | — |
| Login (random invalid account) | 503 | application/json; charset=utf-8 | absent | — |
| Version check (invalid token) | 503 | application/json; charset=utf-8 | absent | — |
| Search (invalid token) | 503 | application/json; charset=utf-8 | absent | — |
| Feedback (invalid token) | 503 | application/json; charset=utf-8 | absent | — |
| Chat (invalid token) | 503 | application/json; charset=utf-8 | absent | — |

## Real error responses (credentials redacted)

### Login (random invalid account) — HTTP 503

```json
{
  "body_json": {
    "error": "backend_starting",
    "message": "Приложение не ответило — возможно, ещё запускается. Повторите запрос через пару секунд.",
    "retry_after": 2
  }
}
```

### Version check (invalid token) — HTTP 503

```json
{
  "body_json": {
    "error": "backend_starting",
    "message": "Приложение не ответило — возможно, ещё запускается. Повторите запрос через пару секунд.",
    "retry_after": 2
  }
}
```

### Search (invalid token) — HTTP 503

```json
{
  "body_json": {
    "error": "backend_starting",
    "message": "Приложение не ответило — возможно, ещё запускается. Повторите запрос через пару секунд.",
    "retry_after": 2
  }
}
```

### Feedback (invalid token) — HTTP 503

```json
{
  "body_json": {
    "error": "backend_starting",
    "message": "Приложение не ответило — возможно, ещё запускается. Повторите запрос через пару секунд.",
    "retry_after": 2
  }
}
```

### Chat (invalid token) — HTTP 503

```json
{
  "body_json": {
    "error": "backend_starting",
    "message": "Приложение не ответило — возможно, ещё запускается. Повторите запрос через пару секунд.",
    "retry_after": 2
  }
}
```

