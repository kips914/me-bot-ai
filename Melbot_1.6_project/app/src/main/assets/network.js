/* MelBot Android networking. No credentials, message bodies or secrets are logged. */
(function (global) {
  'use strict';

  const BASE_URL = 'https://melbot-cloud-api.timakasaev10.workers.dev';
  const ROUTES = new Set(['/register', '/login', '/chat', '/search', '/feedback', '/version-check']);
  const DEFAULT_TIMEOUT = 15000;
  const HEADER_TIMEOUT = 20000;
  const CHAT_TIMEOUT = 120000;
  const STREAM_IDLE_TIMEOUT = 45000;
  const diagnosticLog = [];
  let requestSequence = 0;

  class MelbotNetError extends Error {
    constructor(message, details) {
      super(message);
      this.name = 'MelbotNetError';
      Object.assign(this, details || {});
    }
  }
  class NetworkError extends MelbotNetError {
    constructor(message, details) { super(message, details); this.name = 'NetworkError'; }
  }
  class TimeoutError extends MelbotNetError {
    constructor(message, details) { super(message, details); this.name = 'TimeoutError'; this.timeout = true; }
  }
  class ProtocolError extends MelbotNetError {
    constructor(message, details) { super(message, details); this.name = 'ProtocolError'; }
  }
  class HttpError extends MelbotNetError {
    constructor(message, details) { super(message, details); this.name = 'HttpError'; }
  }

  function abortError() {
    if (typeof DOMException === 'function') return new DOMException('Остановлено', 'AbortError');
    const error = new Error('Остановлено');
    error.name = 'AbortError';
    return error;
  }

  function cleanText(value, limit) {
    const max = limit || 240;
    return String(value == null ? '' : value)
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, max);
  }

  // Defense in depth for diagnostic strings. Request/response payloads are never passed here.
  function redact(value) {
    return String(value == null ? '' : value)
      .replace(/(Bearer\s+)[^\s,;]+/gi, '$1[REDACTED]')
      .replace(/\b[0-9a-f]{64}\b/gi, '[REDACTED]')
      .replace(/((?:password|passwd|hash|token|secret|authorization|session|cookie|api[_-]?key)\s*["']?\s*[:=]\s*["']?)[^"'\s,;}]+/gi, '$1[REDACTED]');
  }

  function header(response, name) {
    try {
      const value = response && response.headers && response.headers.get(name);
      return typeof value === 'string' ? value : '';
    } catch (_) { return ''; }
  }

  function responseMeta(response) {
    const requestId = header(response, 'x-melbot-request-id') || header(response, 'x-request-id') || header(response, 'x-amzn-requestid') || header(response, 'cf-ray');
    return {
      status: Number(response && response.status) || 0,
      content_type: cleanText(header(response, 'content-type').split(';')[0], 80) || 'unknown',
      request_id: cleanText(requestId, 128) || 'absent',
      retry_after: cleanText(header(response, 'retry-after'), 40) || 'absent',
      cors: header(response, 'access-control-allow-origin') ? 'present' : 'absent'
    };
  }

  function logEvent(event, details) {
    const safe = {};
    Object.keys(details || {}).sort().forEach(key => {
      const value = details[key];
      if (value == null || value === '') return;
      if (['string', 'number', 'boolean'].includes(typeof value)) safe[key] = typeof value === 'string' ? redact(cleanText(value, 300)) : value;
    });
    const entry = Object.assign({ event: cleanText(event, 80) }, safe);
    diagnosticLog.push(entry);
    if (diagnosticLog.length > 80) diagnosticLog.shift();
    const line = '[MelbotNet] ' + Object.keys(entry).map(key => key + '=' + String(entry[key]).replace(/\s+/g, ' ')).join(' ');
    try {
      if (global.N && typeof global.N.networkDiagnostic === 'function') global.N.networkDiagnostic(line);
      else if (global.Widget && typeof global.Widget.networkDiagnostic === 'function') global.Widget.networkDiagnostic(line);
      else if (global.console && typeof global.console.debug === 'function') global.console.debug(line);
    } catch (_) { /* Logging must never interrupt a request. */ }
    return entry;
  }

  function serverMessage(raw) {
    let payload = null;
    try { payload = JSON.parse(raw); } catch (_) {}
    let message = '';
    if (payload && typeof payload === 'object') {
      const errorText = typeof payload.error === 'string' ? payload.error : payload.error && typeof payload.error.message === 'string' ? payload.error.message : '';
      const messageText = typeof payload.message === 'string' ? payload.message : '';
      message = errorText && messageText && errorText !== messageText ? errorText + '; ' + messageText : errorText || messageText;
    } else if (raw && !/^\s*</.test(raw)) message = raw;
    return { payload, message: redact(cleanText(message, 240)) };
  }

  function httpMessage(status, message) {
    const suffix = message ? ' Сервер: ' + message : '';
    if (status === 401) return 'Сессия истекла или не подтверждена (HTTP 401). Войди в аккаунт заново.' + suffix;
    if (status === 429) return 'Лимит запросов исчерпан или запросы слишком частые (HTTP 429).' + suffix;
    if (status === 503) return 'Сервер временно недоступен (HTTP 503).' + suffix;
    if (status === 502 || status === 504) return 'Сервер не смог обработать запрос (HTTP ' + status + ').' + suffix;
    if (status === 413) return 'Запрос слишком большой (HTTP 413). Выбери фото поменьше или начни новый чат.' + suffix;
    if (status >= 400 && status < 500) return 'Сервер отклонил запрос (HTTP ' + status + ').' + suffix;
    return 'Ошибка сервера (HTTP ' + status + ').' + suffix;
  }

  async function responseError(path, response) {
    let raw = '';
    try { raw = (await response.text()).slice(0, 8192); } catch (_) {}
    const parsed = serverMessage(raw);
    const meta = responseMeta(response);
    const error = new HttpError(httpMessage(meta.status, parsed.message), Object.assign({
      path, serverMessage: parsed.message, response, payload: parsed.payload
    }, meta));
    const code = parsed.payload && typeof parsed.payload.error === 'string' && /^[a-z0-9_.-]{1,80}$/i.test(parsed.payload.error) ? parsed.payload.error : 'present';
    // Do not copy free-form server text into logs: it can echo credentials or message content.
    logEvent('http_error', Object.assign({ path, server_error_code: code, server_message_present: Boolean(parsed.message) }, meta));
    return error;
  }

  async function operationWithTimeout(timeout, outerSignal, operation) {
    if (!timeout) return operation(outerSignal);
    const controller = new AbortController();
    let timedOut = false;
    const forwardAbort = () => controller.abort();
    if (outerSignal) {
      if (outerSignal.aborted) throw abortError();
      outerSignal.addEventListener('abort', forwardAbort, { once: true });
    }
    const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeout);
    try {
      return await operation(controller.signal);
    } catch (error) {
      if (timedOut) {
        const timeoutError = new TimeoutError('Сервер не ответил вовремя (таймаут ' + Math.round(timeout / 1000) + ' с).', { timeoutMs: timeout });
        logEvent('timeout', { timeout_ms: timeout });
        throw timeoutError;
      }
      if (outerSignal && outerSignal.aborted) throw abortError();
      if (error instanceof MelbotNetError) throw error;
      if (error && error.name === 'AbortError') throw abortError();
      logEvent('network_error', { error: error && error.name ? error.name : 'UnknownError' });
      throw new NetworkError('Нет связи с сервером. Проверь интернет, VPN и повтори запрос.', { cause: error });
    } finally {
      clearTimeout(timer);
      if (outerSignal) outerSignal.removeEventListener('abort', forwardAbort);
    }
  }

  async function request(path, options) {
    const opts = options || {};
    if (!ROUTES.has(path)) throw new ProtocolError('Неизвестный API-маршрут.', { path: 'invalid' });
    const method = opts.method || 'POST';
    const timeout = opts.timeout === undefined ? DEFAULT_TIMEOUT : opts.timeout;
    const id = ++requestSequence, started = Date.now();
    let payload;
    if (opts.body !== undefined) {
      try { payload = JSON.stringify(opts.body); }
      catch (_) { throw new ProtocolError('Не удалось сформировать JSON-запрос.', { path }); }
    }
    const fields = opts.body && typeof opts.body === 'object' ? Object.keys(opts.body).sort().join(',') : 'none';
    logEvent('request_start', { request: id, method, path, fields, timeout_ms: timeout });
    return operationWithTimeout(timeout, opts.signal, async signal => {
      const headers = Object.assign({ Accept: opts.parseJson ? 'application/json' : 'application/json, text/event-stream' }, opts.headers || {});
      const init = { method, headers, signal };
      if (payload !== undefined) {
        headers['Content-Type'] = 'application/json';
        init.body = payload;
      }
      let response;
      try { response = await fetch(BASE_URL + path, init); }
      catch (error) {
        if (signal && signal.aborted) throw error;
        logEvent('network_error', { request: id, path, duration_ms: Date.now() - started, error: error && error.name ? error.name : 'TypeError', possible_cause: 'network_vpn_or_cors' });
        throw new NetworkError('Нет связи с сервером. Проверь интернет, VPN и повтори запрос.', { path, cause: error });
      }
      const meta = responseMeta(response);
      logEvent('response', Object.assign({ request: id, method, path, duration_ms: Date.now() - started }, meta));
      if (!response.ok) throw await responseError(path, response);
      if (opts.parseJson) {
        try { return await response.json(); }
        catch (_) {
          logEvent('protocol_error', { request: id, path, error: 'invalid_json' });
          throw new ProtocolError('Сервер вернул некорректный JSON (HTTP ' + meta.status + ').', Object.assign({ path }, meta));
        }
      }
      return response;
    }).catch(error => {
      logEvent('request_failed', { request: id, path, duration_ms: Date.now() - started, status: error.status || 0, error: error.name || 'Error' });
      throw error;
    });
  }

  function json(path, body, options) {
    return request(path, Object.assign({}, options || {}, { body, parseJson: true, headers: Object.assign({ Accept: 'application/json' }, (options || {}).headers || {}) }));
  }

  function extractReply(payload) {
    if (!payload || typeof payload !== 'object') return '';
    const choice = payload.choices && payload.choices[0];
    const value = typeof payload.reply === 'string' ? payload.reply
      : typeof payload.response === 'string' ? payload.response
      : typeof payload.text === 'string' ? payload.text
      : choice && choice.message && typeof choice.message.content === 'string' ? choice.message.content
      : choice && choice.delta && typeof choice.delta.content === 'string' ? choice.delta.content : '';
    return value;
  }

  async function readChunk(reader, signal, idleTimeout, path) {
    if (signal && signal.aborted) throw abortError();
    let timer, timedOut = false;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        timedOut = true;
        reject(new TimeoutError('Поток ответа прервался: нет данных ' + Math.round(idleTimeout / 1000) + ' с.', { path, timeoutMs: idleTimeout }));
      }, idleTimeout);
    });
    try { return await Promise.race([reader.read(), timeout]); }
    catch (error) {
      if (timedOut) {
        logEvent('stream_timeout', { path, timeout_ms: idleTimeout });
        try { await reader.cancel(); } catch (_) {}
      }
      throw error;
    } finally { clearTimeout(timer); }
  }

  async function readSSE(response, onText, signal, onStatus, options) {
    const opts = options || {};
    const path = opts.path || '/chat';
    const idleTimeout = opts.idleTimeout || STREAM_IDLE_TIMEOUT;
    if (!response.body || !response.body.getReader) throw new ProtocolError('Сервер вернул ответ без поддерживаемого потока.', { path });
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '', result = '', event = '', data = [], finished = false, complete = false, events = 0;
    logEvent('stream_start', { path, content_type: cleanText(header(response, 'content-type').split(';')[0], 80) || 'unknown' });

    function dispatch() {
      if (!data.length) { event = ''; return; }
      const value = data.join('\n'), type = event || 'message';
      event = ''; data = []; events++;
      if (type === 'message' && value.trim() === '[DONE]') { finished = true; return; }
      let payload;
      try { payload = JSON.parse(value); }
      catch (_) { throw new ProtocolError('Сервер вернул повреждённый SSE-фрагмент.', { path }); }
      if (!payload || typeof payload !== 'object') throw new ProtocolError('Сервер вернул некорректный SSE-фрагмент.', { path });
      if (type === 'melbot_status') { if (typeof onStatus === 'function') onStatus(payload); return; }
      if (type === 'error' || payload.error) {
        const message = typeof payload.error === 'string' ? payload.error : payload.error && payload.error.message;
        logEvent('stream_error', { path, server_error: 'present', server_message_present: Boolean(message) });
        throw new ProtocolError('Модель прервала ответ.' + (message ? ' Сервер: ' + redact(cleanText(message, 160)) : ''), { path });
      }
      if (type !== 'message') return;
      const choice = payload.choices && payload.choices[0];
      const content = choice && choice.delta && choice.delta.content;
      if (typeof content === 'string' && content) {
        result += content;
        if (typeof onText === 'function') onText(result);
      }
    }

    function line(value) {
      if (value === '') { dispatch(); return; }
      if (value[0] === ':') return;
      const colon = value.indexOf(':'), field = colon < 0 ? value : value.slice(0, colon);
      let fieldValue = colon < 0 ? '' : value.slice(colon + 1);
      if (fieldValue[0] === ' ') fieldValue = fieldValue.slice(1);
      if (field === 'event') event = fieldValue;
      else if (field === 'data') data.push(fieldValue);
      if (buffer.length > 1048576 || data.join('\n').length > 1048576) throw new ProtocolError('SSE-фрагмент слишком большой.', { path });
    }

    function consume(final) {
      let match;
      while ((match = buffer.match(/\r\n|\r|\n/))) {
        const index = match.index;
        if (!final && match[0] === '\r' && index + 1 === buffer.length) break;
        const value = buffer.slice(0, index);
        buffer = buffer.slice(index + match[0].length);
        line(value);
        if (finished) return;
      }
      if (final) {
        if (buffer) { line(buffer); buffer = ''; }
        dispatch();
      }
    }

    try {
      while (!finished) {
        if (signal && signal.aborted) throw abortError();
        const chunk = await readChunk(reader, signal, idleTimeout, path);
        if (signal && signal.aborted) throw abortError();
        if (chunk.done) { buffer += decoder.decode(); consume(true); break; }
        buffer += decoder.decode(chunk.value, { stream: true });
        consume(false);
      }
      if (!finished) {
        logEvent('stream_eof', { path, events, done_marker: false, partial_reply: Boolean(result) });
        throw new ProtocolError('Сервер закрыл SSE-поток без маркера [DONE]. Ответ мог быть неполным; повтори запрос.', { path, partialReply: Boolean(result) });
      }
      complete = true;
      logEvent('stream_done', { path, events, done_marker: true });
      return result;
    } finally {
      if ((signal && signal.aborted) || finished || !complete) {
        try { if (reader.cancel) await reader.cancel(); } catch (_) {}
      }
      if (reader.releaseLock) reader.releaseLock();
    }
  }

  async function readChatResponse(response, options) {
    const opts = options || {};
    const contentType = header(response, 'content-type').toLowerCase();
    if (contentType.includes('application/json')) {
      let payload;
      try { payload = await response.json(); }
      catch (_) { throw new ProtocolError('Сервер вернул некорректный JSON-ответ чата.', { path: '/chat' }); }
      const text = extractReply(payload);
      if (!text) throw new ProtocolError('Сервер вернул пустой или неподдерживаемый JSON-ответ.', { path: '/chat' });
      logEvent('json_chat_done', { path: '/chat' });
      if (typeof opts.onText === 'function') opts.onText(text);
      return text;
    }
    return readSSE(response, opts.onText, opts.signal, opts.onStatus, { path: '/chat', idleTimeout: opts.idleTimeout });
  }

  async function chat(body, options) {
    const opts = options || {};
    const controller = new AbortController();
    const outerSignal = opts.signal;
    let headerTimedOut = false, overallTimedOut = false;
    const headerTimeout = opts.headerTimeout || HEADER_TIMEOUT;
    const overallTimeout = opts.overallTimeout || CHAT_TIMEOUT;
    const forwardAbort = () => controller.abort();
    if (outerSignal) {
      if (outerSignal.aborted) throw abortError();
      outerSignal.addEventListener('abort', forwardAbort, { once: true });
    }
    const headerTimer = setTimeout(() => { headerTimedOut = true; controller.abort(); }, headerTimeout);
    const overallTimer = setTimeout(() => { overallTimedOut = true; controller.abort(); }, overallTimeout);
    try {
      let response;
      try {
        response = await request('/chat', { body, signal: controller.signal, timeout: 0, headers: { Accept: 'application/json, text/event-stream' } });
      } catch (error) {
        if (headerTimedOut && !overallTimedOut) {
          logEvent('header_timeout', { path: '/chat', timeout_ms: headerTimeout });
          throw new TimeoutError('Сервер не прислал заголовки ответа за ' + Math.round(headerTimeout / 1000) + ' с.', { path: '/chat', timeoutMs: headerTimeout });
        }
        throw error;
      }
      clearTimeout(headerTimer);
      if (typeof opts.onResponse === 'function') opts.onResponse(response);
      const text = await readChatResponse(response, { signal: controller.signal, onText: opts.onText, onStatus: opts.onStatus, idleTimeout: opts.idleTimeout });
      return { text, response };
    } catch (error) {
      if (overallTimedOut) {
        logEvent('chat_timeout', { path: '/chat', timeout_ms: overallTimeout });
        throw new TimeoutError(' Генерация ответа превысила ' + Math.round(overallTimeout / 1000) + ' с.'.trim(), { path: '/chat', timeoutMs: overallTimeout });
      }
      if (outerSignal && outerSignal.aborted) throw abortError();
      throw error;
    } finally {
      clearTimeout(headerTimer); clearTimeout(overallTimer);
      if (outerSignal) outerSignal.removeEventListener('abort', forwardAbort);
    }
  }

  global.MelbotNet = {
    BASE_URL, DEFAULT_TIMEOUT, HEADER_TIMEOUT, CHAT_TIMEOUT, STREAM_IDLE_TIMEOUT,
    MelbotNetError, NetworkError, TimeoutError, ProtocolError, HttpError,
    request, json, chat, readSSE, readChatResponse, extractReply,
    logEvent, redact, responseMeta,
    getDiagnosticLog: () => diagnosticLog.slice()
  };
})(typeof window !== 'undefined' ? window : globalThis);
