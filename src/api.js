import { DEFAULT_TEST_URL } from './utils.js?v=2026122809';

export class ApiError extends Error {
  constructor(message, { status = 0, body = null, cause = null } = {}) {
    super(message, cause ? { cause } : undefined);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

async function responseError(response) {
  let body = '';
  try {
    body = await response.text();
  } catch {
    // Keep the status when the body cannot be read.
  }
  let detail = '';
  if (body) {
    try {
      const parsed = JSON.parse(body);
      detail = parsed?.message || parsed?.error || '';
    } catch {
      detail = body.trim();
    }
  }
  if (detail.length > 300) detail = `${detail.slice(0, 299)}…`;
  const message = detail
    ? `请求失败（${response.status}）：${detail}`
    : `请求失败（${response.status}）`;
  return new ApiError(message, { status: response.status, body });
}

function combineSignals(signal) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', abort, { once: true });
  }
  return {
    controller,
    cleanup: () => signal?.removeEventListener('abort', abort),
  };
}

export class ClashApi {
  constructor({ baseUrl, secret = '' }) {
    this.baseUrl = String(baseUrl ?? '').replace(/\/+$/, '');
    this.secret = secret || '';
  }

  update({ baseUrl, secret = '' }) {
    this.baseUrl = String(baseUrl ?? '').replace(/\/+$/, '');
    this.secret = secret || '';
    return this;
  }

  url(path) {
    const suffix = path.startsWith('/') ? path : `/${path}`;
    return `${this.baseUrl}${suffix}`;
  }

  headers(extra = {}) {
    const headers = { ...extra };
    if (this.secret) headers.Authorization = `Bearer ${this.secret}`;
    return headers;
  }

  /**
   * Build a WebSocket URL for Concord's streaming endpoints. Browsers cannot
   * set an Authorization header on a WebSocket handshake, so the controller
   * accepts the secret as a `token` query parameter for those requests.
   */
  websocketUrl(path, params = {}) {
    const suffix = path.startsWith('/') ? path : `/${path}`;
    const url = new URL(suffix, this.baseUrl || window.location.origin);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null) {
        url.searchParams.set(key, String(value));
      }
    }
    if (this.secret) url.searchParams.set('token', this.secret);
    return url.toString();
  }

  async request(
    path,
    { method = 'GET', body, signal, timeout = 10_000 } = {},
  ) {
    const { controller, cleanup } = combineSignals(signal);
    let timedOut = false;
    const timer = timeout
      ? setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeout)
      : null;
    try {
      const headers = this.headers({ Accept: 'application/json' });
      let payload;
      if (body !== undefined) {
        headers['Content-Type'] = 'application/json';
        payload = JSON.stringify(body);
      }
      const response = await fetch(this.url(path), {
        method,
        headers,
        body: payload,
        signal: controller.signal,
        cache: 'no-store',
      });
      if (!response.ok) throw await responseError(response);
      if (response.status === 204) return null;
      const text = await response.text();
      if (!text) return null;
      try {
        return JSON.parse(text);
      } catch {
        throw new ApiError('核心返回了无法解析的响应。', {
          status: response.status,
          body: text,
        });
      }
    } catch (error) {
      if (error instanceof ApiError) throw error;
      if (controller.signal.aborted) {
        if (signal?.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
        if (timedOut) throw new ApiError('请求超时。', { status: 0 });
      }
      throw new ApiError(
        `无法连接核心：${this.baseUrl}`,
        { status: 0, cause: error },
      );
    } finally {
      if (timer) clearTimeout(timer);
      cleanup();
    }
  }

  /**
   * Consume one of Concord's `/traffic`, `/memory`, `/connections` or `/logs`
   * responses as newline-delimited JSON. The caller reconnects when this ends.
   */
  async stream(path, { signal, onMessage, onOpen } = {}) {
    const { controller, cleanup } = combineSignals(signal);
    try {
      const response = await fetch(this.url(path), {
        method: 'GET',
        headers: this.headers({ Accept: 'application/x-ndjson, application/json' }),
        signal: controller.signal,
        cache: 'no-store',
      });
      if (!response.ok) throw await responseError(response);
      if (!response.body) {
        throw new ApiError('当前浏览器不支持读取流式响应。');
      }
      onOpen?.();
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let newline;
          while ((newline = buffer.indexOf('\n')) >= 0) {
            const line = buffer.slice(0, newline).replace(/\r$/, '').trim();
            buffer = buffer.slice(newline + 1);
            if (line) this.#message(line, onMessage);
          }
        }
        buffer += decoder.decode();
        const tail = buffer.trim();
        if (tail) this.#message(tail, onMessage);
      } finally {
        reader.releaseLock();
      }
    } catch (error) {
      if (error instanceof ApiError) throw error;
      if (controller.signal.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      throw new ApiError(
        `来自 ${this.baseUrl} 的实时数据流中断。`,
        { status: 0, cause: error },
      );
    } finally {
      cleanup();
    }
  }

  #message(line, onMessage) {
    try {
      onMessage(JSON.parse(line));
    } catch {
      // Ignore a partial or non-JSON line; the next frame is independent.
    }
  }

  version(options) {
    return this.request('/version', options);
  }

  configs(options) {
    return this.request('/configs', options);
  }

  patchConfigs(patch, options) {
    return this.request('/configs', {
      ...options,
      method: 'PATCH',
      body: patch,
    });
  }

  reloadConfig(options) {
    return this.request('/configs', {
      ...options,
      method: 'PUT',
      body: {},
    });
  }

  async updateGeo(options = {}) {
    try {
      return await this.request('/configs/geo', {
        ...options,
        method: 'POST',
        body: { path: '', payload: '' },
      });
    } catch (error) {
      if (error?.status !== 404) throw error;
      return this.request('/upgrade/geo', {
        ...options,
        method: 'POST',
        body: { path: '', payload: '' },
      });
    }
  }

  async proxies(options) {
    const answer = await this.request('/proxies', options);
    return answer?.proxies ?? {};
  }

  proxyInfo(name, options) {
    return this.request(`/proxies/${encodeURIComponent(name)}`, options);
  }

  groupInfo(group, options) {
    return this.request(`/group/${encodeURIComponent(group)}`, options);
  }

  async groups(options) {
    const answer = await this.request('/group', options);
    return Array.isArray(answer?.proxies) ? answer.proxies : [];
  }

  selectProxy(group, name, options) {
    return this.request(`/proxies/${encodeURIComponent(group)}`, {
      ...options,
      method: 'PUT',
      body: { name },
    });
  }

  async delay(name, { url = DEFAULT_TEST_URL, timeout = 5000, ...options } = {}) {
    const query = new URLSearchParams({
      timeout: String(timeout),
      url,
    });
    const answer = await this.request(
      `/proxies/${encodeURIComponent(name)}/delay?${query}`,
      options,
    );
    return Number(answer?.delay);
  }

  async groupDelay(group, { url = DEFAULT_TEST_URL, timeout = 5000, ...options } = {}) {
    const query = new URLSearchParams({
      timeout: String(timeout),
      url,
    });
    const answer = await this.request(
      `/group/${encodeURIComponent(group)}/delay?${query}`,
      options,
    );
    return answer && typeof answer === 'object' ? answer : {};
  }

  async rules(options) {
    const answer = await this.request('/rules', options);
    return answer?.rules ?? [];
  }

  disableRules(updates, options) {
    return this.request('/rules/disable', {
      ...options,
      method: 'PATCH',
      body: updates,
    });
  }

  async proxyProviders(options) {
    const answer = await this.request('/providers/proxies', options);
    return answer?.providers ?? {};
  }

  updateProxyProvider(name, options) {
    return this.request(`/providers/proxies/${encodeURIComponent(name)}`, {
      ...options,
      method: 'PUT',
    });
  }

  healthCheckProxyProvider(name, options) {
    return this.request(
      `/providers/proxies/${encodeURIComponent(name)}/healthcheck`,
      options,
    );
  }

  async delayProxyProviderMember(
    provider,
    name,
    { url = DEFAULT_TEST_URL, timeout = 5000, ...options } = {},
  ) {
    const query = new URLSearchParams({
      timeout: String(timeout),
      url,
    });
    const answer = await this.request(
      `/providers/proxies/${encodeURIComponent(provider)}/${encodeURIComponent(name)}/healthcheck?${query}`,
      options,
    );
    return Number(answer?.delay);
  }

  async ruleProviders(options) {
    const answer = await this.request('/providers/rules', options);
    return answer?.providers ?? {};
  }

  updateRuleProvider(name, options) {
    return this.request(`/providers/rules/${encodeURIComponent(name)}`, {
      ...options,
      method: 'PUT',
    });
  }

  unfixProxy(name, options) {
    return this.request(`/proxies/${encodeURIComponent(name)}`, {
      ...options,
      method: 'DELETE',
    });
  }

  connections(options) {
    return this.request('/connections', options);
  }

  closeConnection(id, options) {
    return this.request(`/connections/${encodeURIComponent(id)}`, {
      ...options,
      method: 'DELETE',
    });
  }

  closeAllConnections(options) {
    return this.request('/connections', {
      ...options,
      method: 'DELETE',
    });
  }

  flushDns(options) {
    return this.request('/cache/dns/flush', {
      ...options,
      method: 'POST',
    });
  }

  flushFakeIp(options) {
    return this.request('/cache/fakeip/flush', {
      ...options,
      method: 'POST',
    });
  }

  dnsQuery(name, type = 'A', options = {}) {
    const query = new URLSearchParams({ name, type });
    return this.request(`/dns/query?${query}`, options);
  }

  async ping(options) {
    const started = performance.now();
    await this.version({ timeout: 8000, ...options });
    return Math.max(1, Math.round(performance.now() - started));
  }
}

export class ApiStream {
  constructor(api, path, { onMessage, onError, onOpen, retryMs = 3000 } = {}) {
    this.api = api;
    this.path = path;
    this.onMessage = onMessage;
    this.onError = onError;
    this.onOpen = onOpen;
    this.retryMs = retryMs;
    this.controller = new AbortController();
    this.stopped = false;
    this.task = null;
  }

  start() {
    this.stopped = false;
    this.task = this.#run();
    return this;
  }

  async #run() {
    while (!this.stopped && !this.controller.signal.aborted) {
      try {
        await this.api.stream(this.path, {
          signal: this.controller.signal,
          onMessage: this.onMessage,
          onOpen: this.onOpen,
        });
      } catch (error) {
        if (this.stopped || this.controller.signal.aborted) break;
        if (error?.status === 401 || error?.status === 403) {
          this.onError?.(error);
          break;
        }
        this.onError?.(error);
      }
      if (this.stopped || this.controller.signal.aborted) break;
      await new Promise((resolve) => setTimeout(resolve, this.retryMs));
    }
  }

  close() {
    this.stopped = true;
    this.controller.abort();
  }
}
