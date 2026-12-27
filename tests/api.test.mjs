import test from 'node:test';
import assert from 'node:assert/strict';

import { ClashApi } from '../src/api.js';

test('websocket URLs switch protocol and carry the websocket token', () => {
  const api = new ClashApi({ baseUrl: 'http://192.168.1.1:9090', secret: 's3' });
  assert.equal(
    api.websocketUrl('/connections', { interval: 1000 }),
    'ws://192.168.1.1:9090/connections?interval=1000&token=s3',
  );
  const tls = new ClashApi({ baseUrl: 'https://router.example:9090/', secret: '' });
  assert.equal(
    tls.websocketUrl('/logs?level=info'),
    'wss://router.example:9090/logs?level=info',
  );
});

test('websocket URLs omit an empty token', () => {
  const api = new ClashApi({ baseUrl: 'http://127.0.0.1:9090' });
  assert.equal(api.websocketUrl('connections'), 'ws://127.0.0.1:9090/connections');
});

test('proxyInfo, groupInfo and groups request the Concord detail endpoints via GET', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), method: init?.method || 'GET' });
    const body = url.endsWith('/group') ? { proxies: [{ name: 'A' }] } : { name: 'ok' };
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  try {
    const api = new ClashApi({ baseUrl: 'http://192.168.1.1:9090', secret: '' });
    const p = await api.proxyInfo('node one');
    const g = await api.groupInfo('默认代理');
    const list = await api.groups();
    assert.deepEqual(p, { name: 'ok' });
    assert.deepEqual(g, { name: 'ok' });
    assert.deepEqual(list, [{ name: 'A' }]);
    assert.equal(calls[0].method, 'GET');
    assert.ok(calls[0].url.endsWith('/proxies/node%20one'));
    assert.ok(calls[1].url.endsWith(`/group/${encodeURIComponent('默认代理')}`));
    assert.ok(calls[2].url.endsWith('/group'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});
