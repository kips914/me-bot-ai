const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '../app/src');
const networkSource = fs.readFileSync(path.join(root, 'main/assets/network.js'), 'utf8');
const origin = 'https://melbot-cloud-api.timakasaev10.workers.dev';

function harness(fetchImpl) {
  const lines = [];
  const context = {
    AbortController, DOMException, TextDecoder, TextEncoder, URL, Set, Promise,
    setTimeout, clearTimeout, console: { debug() {} },
    N: { networkDiagnostic: line => lines.push(line) },
    fetch: fetchImpl
  };
  context.window = context;
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(networkSource, context, { filename: 'network.js' });
  return { net: context.MelbotNet, lines, context };
}

function headers(values = {}) {
  const normalized = Object.fromEntries(Object.entries(values).map(([key, value]) => [key.toLowerCase(), value]));
  return { get: name => normalized[String(name).toLowerCase()] || null };
}

function reply(status, body, values = {}) {
  const raw = typeof body === 'string' ? body : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300, status,
    headers: headers(Object.assign({ 'content-type': 'application/json' }, values)),
    text: async () => raw,
    json: async () => JSON.parse(raw)
  };
}

function streamReply(fragments, values = {}) {
  const encoded = fragments.map(fragment => typeof fragment === 'string' ? new TextEncoder().encode(fragment) : fragment);
  let position = 0, cancelled = false;
  return {
    ok: true, status: 200, headers: headers(Object.assign({ 'content-type': 'text/event-stream' }, values)),
    body: { getReader: () => ({
      async read() {
        if (position >= encoded.length) return { done: true };
        return { done: false, value: encoded[position++] };
      },
      async cancel() { cancelled = true; }
    }) },
    wasCancelled: () => cancelled
  };
}

test('BASE_URL is the only client API origin and all JSON routes use POST JSON', async () => {
  const calls = [];
  const h = harness(async (url, options) => {
    calls.push({ url, options });
    return reply(200, { ok: true });
  });
  assert.equal(h.net.BASE_URL, origin);
  const cases = [
    ['/register', { login: 'new_user', hash: 'a'.repeat(64) }],
    ['/login', { login: 'existing_user', hash: 'b'.repeat(64) }],
    ['/search', { token: 'private-token', query: 'новости' }],
    ['/feedback', { token: 'private-token', type: 'vote', v: 1, q: 'вопрос', a: 'ответ' }],
    ['/version-check', { token: 'private-token', appVersion: '1.7.7' }]
  ];
  for (const [route, body] of cases) {
    const result = await h.net.json(route, body);
    assert.equal(result.ok, true);
    const call = calls.at(-1);
    assert.equal(call.url, origin + route);
    assert.equal(call.options.method, 'POST');
    assert.equal(call.options.headers['Content-Type'], 'application/json');
    assert.equal(call.options.headers.Accept, 'application/json');
    assert.deepEqual(JSON.parse(call.options.body), body);
    assert.equal(call.options.headers.Authorization, undefined);
  }
  const logs = h.lines.join('\n');
  assert(!logs.includes('private-token'));
  assert(!logs.includes('a'.repeat(64)));
  assert(!logs.includes('b'.repeat(64)));
  assert(!logs.includes('новости'));
});

test('chat sends the existing token/messages JSON contract and accepts JSON or SSE', async () => {
  let call;
  const h = harness(async (url, options) => {
    call = { url, options };
    return reply(200, { reply: '[радость] Готово' }, { 'x-melbot-remaining': '7' });
  });
  const messages = [{ role: 'user', content: 'Привет' }];
  const result = await h.net.chat({ token: 'chat-secret', messages }, { headerTimeout: 100, overallTimeout: 1000 });
  assert.equal(result.text, '[радость] Готово');
  assert.equal(call.url, origin + '/chat');
  assert.equal(call.options.headers['Content-Type'], 'application/json');
  assert(call.options.headers.Accept.includes('text/event-stream'));
  assert.deepEqual(JSON.parse(call.options.body), { token: 'chat-secret', messages });
  assert.equal(JSON.parse(call.options.body).model, undefined);
  assert.equal(JSON.parse(call.options.body).session, undefined);
  assert(!h.lines.join('\n').includes('chat-secret'));
  assert(!h.lines.join('\n').includes('Привет'));
});

test('HTTP 503 keeps status, real server messages and diagnostic headers', async () => {
  const hash = 'c'.repeat(64);
  const h = harness(async () => reply(503, {
    error: 'upstream_unavailable',
    message: 'Cloudflare route failed hash=' + hash + ' token=server-token password=server-password',
    retry_after: 17
  }, { 'retry-after': '17', 'x-request-id': 'request-503' }));
  await assert.rejects(h.net.json('/login', { login: 'user', hash }), error => {
    assert.equal(error.name, 'HttpError');
    assert.equal(error.status, 503);
    assert.equal(error.request_id, 'request-503');
    assert.equal(error.retry_after, '17');
    assert.equal(error.cors, 'absent');
    assert(error.message.includes('HTTP 503'));
    assert(error.message.includes('upstream_unavailable'));
    assert(error.message.includes('Cloudflare route failed'));
    return true;
  });
  const diagnostic = h.net.getDiagnosticLog();
  assert(diagnostic.some(entry => entry.event === 'http_error' && entry.status === 503 && entry.request_id === 'request-503'));
  const logs = h.lines.join('\n');
  assert(!logs.includes(hash));
  assert(!logs.includes('server-token'));
  assert(!logs.includes('server-password'));
  assert(!logs.includes('Cloudflare route failed'));
  assert(logs.includes('request-503'));
  assert(logs.includes('server_error_code=upstream_unavailable'));
});

test('Worker request ID is preferred over gateway and Cloudflare diagnostic IDs', async () => {
  const h = harness(async () => reply(500, { error: 'Internal server error' }, {
    'x-melbot-request-id': 'worker-request-500',
    'x-request-id': 'gateway-request-500',
    'cf-ray': 'cloudflare-ray-500'
  }));
  await assert.rejects(h.net.json('/login', { login: 'user', hash: 'd'.repeat(64) }), error => {
    assert.equal(error.status, 500);
    assert.equal(error.request_id, 'worker-request-500');
    return true;
  });
  assert(h.net.getDiagnosticLog().some(entry => entry.event === 'http_error' && entry.request_id === 'worker-request-500'));
});

test('non-JSON and HTML error responses still preserve the HTTP status', async () => {
  for (const body of ['temporarily offline', '<html><body>bad gateway</body></html>']) {
    const h = harness(async () => reply(503, body, { 'content-type': body.startsWith('<') ? 'text/html' : 'text/plain' }));
    await assert.rejects(h.net.json('/feedback', { token: 'not-logged', type: 'vote' }), error => {
      assert.equal(error.status, 503);
      assert(error.message.includes('HTTP 503'));
      assert(!error.message.includes('<html>'));
      return true;
    });
  }
});

test('invalid success JSON is a protocol error, not a successful request', async () => {
  const h = harness(async () => reply(200, '{broken'));
  await assert.rejects(h.net.json('/version-check', { token: 'x', appVersion: '1' }), error => {
    assert.equal(error.name, 'ProtocolError');
    assert.equal(error.status, 200);
    assert(error.message.includes('некорректный JSON'));
    return true;
  });
});

test('JSON request timeout is explicit and outer cancellation is not mislabeled', async () => {
  const pending = (url, options) => new Promise((resolve, reject) => options.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true }));
  const h = harness(pending);
  await assert.rejects(h.net.json('/feedback', { token: 'x' }, { timeout: 20 }), error => {
    assert.equal(error.name, 'TimeoutError');
    assert.equal(error.timeout, true);
    return true;
  });
  assert(h.net.getDiagnosticLog().some(entry => entry.event === 'timeout'));

  const controller = new AbortController();
  const cancelled = harness(pending);
  const promise = cancelled.net.json('/search', { token: 'x', query: 'x' }, { signal: controller.signal, timeout: 1000 });
  setTimeout(() => controller.abort(), 5);
  await assert.rejects(promise, error => { assert.equal(error.name, 'AbortError'); return true; });
});

test('chat header timeout and SSE idle timeout are distinct and logged', async () => {
  const pending = (url, options) => new Promise((resolve, reject) => options.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true }));
  const pendingRead = () => new Promise(() => {});
  const h = harness(pending);
  await assert.rejects(h.net.chat({ token: 'x', messages: [] }, { headerTimeout: 20, overallTimeout: 1000 }), error => {
    assert.equal(error.name, 'TimeoutError');
    assert(error.message.includes('заголовки'));
    return true;
  });
  assert(h.net.getDiagnosticLog().some(entry => entry.event === 'header_timeout'));

  const idle = harness(async () => ({
    ok: true, status: 200, headers: headers({ 'content-type': 'text/event-stream' }),
    body: { getReader: () => ({ read: pendingRead, async cancel() {} }) }
  }));
  await assert.rejects(idle.net.chat({ token: 'x', messages: [] }, { headerTimeout: 100, overallTimeout: 1000, idleTimeout: 20 }), error => {
    assert.equal(error.name, 'TimeoutError');
    assert(error.message.includes('нет данных'));
    return true;
  });
  assert(idle.net.getDiagnosticLog().some(entry => entry.event === 'stream_timeout'));
});

test('SSE handles one-byte UTF-8 fragments, CRLF, multiline data, status and DONE', async () => {
  const wire = ': heartbeat\r\n' +
    'event: melbot_status\r\n' +
    'data: {"status":"thinking",\r\n' +
    'data: "message":"Формирую ответ"}\r\n\r\n' +
    'data: {"choices":[{"delta":{"content":"**Привет"}}]}\r\n\r\n' +
    'data: {"choices":[{"delta":{"content":"!**"}}]}\r\n\r\n' +
    'event: ignored\r\ndata: {"choices":[{"delta":{"content":"BAD"}}]}\r\n\r\n' +
    'data: [DONE]\r\n\r\n';
  const bytes = new TextEncoder().encode(wire);
  const response = streamReply([...bytes].map(byte => Uint8Array.from([byte])));
  const h = harness(async () => response);
  const texts = [], statuses = [];
  const result = await h.net.readSSE(response, value => texts.push(value), new AbortController().signal, value => statuses.push(value));
  assert.equal(result, '**Привет!**');
  assert.deepEqual(texts, ['**Привет', '**Привет!**']);
  assert.equal(statuses.length, 1);
  assert.equal(statuses[0].message, 'Формирую ответ');
  assert.equal(response.wasCancelled(), true);
  assert(h.net.getDiagnosticLog().some(entry => entry.event === 'stream_done' && entry.done_marker === true));
  assert(!h.lines.join('\n').includes('Привет'));
});

test('SSE error and malformed frames fail visibly without logging payloads', async () => {
  const errorResponse = streamReply(['event: error\ndata: {"error":"failed token=do-not-log"}\n\n']);
  const h = harness(async () => errorResponse);
  await assert.rejects(h.net.readSSE(errorResponse, () => {}, new AbortController().signal), /прервала ответ/);
  assert(!h.lines.join('\n').includes('do-not-log'));

  const malformed = streamReply(['data: {broken\n\n']);
  const broken = harness(async () => malformed);
  await assert.rejects(broken.net.readSSE(malformed, () => {}, new AbortController().signal), error => {
    assert.equal(error.name, 'ProtocolError');
    assert(error.message.includes('SSE'));
    return true;
  });
});

test('SSE EOF without DONE rejects a partial reply instead of accepting it as complete', async () => {
  const response = streamReply(['data: {"choices":[{"delta":{"content":"partial secret text"}}]}\n\n']);
  const h = harness(async () => response);
  const texts = [];
  await assert.rejects(h.net.readSSE(response, value => texts.push(value), new AbortController().signal), error => {
    assert.equal(error.name, 'ProtocolError');
    assert.equal(error.partialReply, true);
    assert(error.message.includes('[DONE]'));
    return true;
  });
  assert.deepEqual(texts, ['partial secret text']);
  assert.equal(response.wasCancelled(), true);
  assert(h.net.getDiagnosticLog().some(entry => entry.event === 'stream_eof' && entry.done_marker === false && entry.partial_reply === true));
  assert(!h.lines.join('\n').includes('partial secret text'));
});

test('diagnostic redaction removes passwords, hashes, tokens and bearer secrets', () => {
  const h = harness(async () => reply(200, {}));
  const hash = 'd'.repeat(64);
  h.net.logEvent('redaction_test', { detail: 'password=plain hash=' + hash + ' token=abc secret="xyz" Authorization: Bearer qwerty' });
  const logs = h.lines.join('\n');
  for (const secret of ['plain', hash, 'abc', 'xyz', 'qwerty']) assert(!logs.includes(secret), secret);
  assert(logs.includes('[REDACTED]'));
});

test('Android sources use only Cloudflare Worker with no direct providers, gateway key or anonymous test routes', () => {
  const files = [];
  for (const set of ['main', 'debug']) {
    const base = path.join(root, set);
    const walk = directory => {
      for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        const file = path.join(directory, entry.name);
        if (entry.isDirectory()) walk(file);
        else if (/\.(?:js|html|java|xml)$/.test(entry.name)) files.push(file);
      }
    };
    walk(base);
  }
  const source = files.map(file => fs.readFileSync(file, 'utf8')).join('\n');
  assert(source.includes(origin), 'Cloudflare Worker BASE_URL is missing');
  for (const forbidden of ['layero.app', 'X-Melbot-Gateway-Key', 'openrouter.ai', 'wikipedia.org', '/test/session', '/test/chat', '/test/search', '/test/usage']) {
    assert(!source.includes(forbidden), forbidden);
  }
  const extra = fs.readFileSync(path.join(root, 'main/assets/extra.js'), 'utf8');
  assert(!extra.includes("localStorage.removeItem('auth')"));
  const index = fs.readFileSync(path.join(root, 'main/assets/index.html'), 'utf8');
  assert(index.indexOf('network.js') < index.indexOf('extra.js'));
  assert(index.indexOf('extra.js') < index.indexOf('app.js'));
});
