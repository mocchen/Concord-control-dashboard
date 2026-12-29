import test from 'node:test';
import assert from 'node:assert/strict';

import { DemoClashApi } from '../src/demo-api.js';

test('demo API exposes 130 virtual city nodes and interactive core data', async () => {
  const api = new DemoClashApi();
  const version = await api.version();
  assert.equal(version.meta, true);
  assert.match(version.version, /demo/);

  const proxies = await api.proxies();
  const leaves = Object.values(proxies).filter(
    (item) => !Array.isArray(item.all) && !['Direct', 'Reject'].includes(item.type),
  );
  assert.equal(leaves.length, 130);
  assert.equal(leaves.filter((item) => item.name === 'Nice Node 06').length, 1);
  assert.deepEqual(proxies.Proxy.all.length, 130);
  assert.equal(proxies.Proxy.now, '香港 01');

  const rules = await api.rules();
  assert.equal(rules.length, 18);
  const snapshot = await api.connections();
  assert.equal(snapshot.connections.length, 9);
  assert.ok(snapshot.downloadTotal > 0);
  assert.ok(snapshot.memory > 0);

  const delay = await api.delay('Bangkok 109', { timeout: 3000 });
  assert.ok(Number.isFinite(delay) && delay > 0);
  await api.selectProxy('Proxy', '东京 05');
  assert.equal((await api.proxies()).Proxy.now, '东京 05');

  const groupDelays = await api.groupDelay('AI', { timeout: 3000 });
  assert.ok(Object.keys(groupDelays).length > 0);
  const dns = await api.dnsQuery('example.com', 'AAAA');
  assert.equal(dns.Status, 0);
  assert.equal(dns.Answer[0].type, 28);
  assert.match(dns.Answer[0].data, /^2001:db8:/);

  assert.ok((await api.proxyProviders())['Demo-Cities'].proxies.length > 0);
  assert.equal((await api.ruleProviders())['Demo-Rules'].ruleCount, 18);
});

test('demo API rule disabling is local and reversible', async () => {
  const api = new DemoClashApi();
  await api.disableRules({ 0: true, 2: true });
  let rules = await api.rules();
  assert.equal(rules[0].extra.disabled, true);
  assert.equal(rules[2].extra.disabled, true);
  assert.equal(rules[1].extra.disabled, false);
  await api.disableRules({ 0: false, 2: false });
  rules = await api.rules();
  assert.equal(rules[0].extra.disabled, false);
  assert.equal(rules[2].extra.disabled, false);
});

test('demo API traffic stream emits frames and stops on abort', async () => {
  const api = new DemoClashApi();
  const controller = new AbortController();
  const frames = [];
  const done = api.stream('/traffic', {
    signal: controller.signal,
    onMessage: (frame) => {
      frames.push(frame);
      if (frames.length >= 2) controller.abort();
    },
  });
  setTimeout(() => controller.abort(), 2500);
  await done;
  assert.ok(frames.length >= 2);
  assert.ok(frames[0].down > 0);
  assert.ok(frames[0].upTotal > 0);
});
