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
