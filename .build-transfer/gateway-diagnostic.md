# MelBot Gateway diagnostic

Captured: 2026-12-19T09:07:42.975594+00:00
Source: `32c345da7dacc78a82e00289c08ae32d9703a8bd`
Gateway: `https://melbot-layero-gateway-1-cli.layero.app`

Python urllib with Origin: null. No Android device or WebView was used. Error bodies are real but credential values are redacted.

Disposable account created: **False**  
End-to-end API verified: **False**  
HTTP 503 remains a server-side failure: **True**

| Check | HTTP | Content-Type | CORS | Request ID |
|---|---:|---|---|---|
| Gateway root | 200 | application/json; charset=utf-8 | * | 12cdfd9f-1553-4423-abef-c9fba17852bd |
| Gateway health | 200 | application/json; charset=utf-8 | * | d220eb14-d34d-4ceb-87d6-f70c45b13490 |
| CORS preflight chat | 204 | — | * | 4a57ec0b-a121-4278-bad9-f9faf7eab2e0 |
| Registration (disposable account) | 503 | application/json; charset=utf-8 | absent | — |
| Login (random invalid account) | 503 | application/json; charset=utf-8 | absent | — |
| Version check (invalid token) | 503 | application/json; charset=utf-8 | absent | — |
| Search (invalid token) | 503 | application/json; charset=utf-8 | absent | — |
| Feedback (invalid token) | 503 | application/json; charset=utf-8 | absent | — |
| Chat (invalid token) | 503 | application/json; charset=utf-8 | absent | — |

## Real error responses (credentials redacted)

### Registration (disposable account) — HTTP 503

```json
{
  "body_json": {
    "error": "backend_starting",
    "message": "Приложение не ответило — возможно, ещё запускается. Повторите запрос через пару секунд.",
    "retry_after": 2
  }
}
```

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

