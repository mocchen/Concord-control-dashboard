import test from 'node:test';
import assert from 'node:assert/strict';

import {
  apiDisplay,
  delayLabel,
  displayNameFor,
  flagForName,
  formatBytes,
  formatDuration,
  formatSpeed,
  initialsFor,
  lastDelay,
  maskIp,
  normalizeApiBase,
  normalizeTestUrl,
  proxyCapabilityTags,
  qualityForDelay,
  sparklineSvg,
  truncate,
  visibleProxyGroups,
} from '../src/utils.js';

test('byte and rate formatting use binary units with one decimal', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(-10), '0 B');
  assert.equal(formatBytes(1024), '1 KB');
  assert.equal(formatBytes(50.6 * 1024), '50.6 KB');
  assert.equal(formatBytes(2.1 * 1024 * 1024), '2.1 MB');
  assert.equal(formatBytes(1.2 * 1024 * 1024 * 1024), '1.2 GB');
  assert.equal(formatSpeed(1024), '1 KB/s');
});

test('durations use a compact clock shape', () => {
  assert.equal(formatDuration(0), '00:00');
  assert.equal(formatDuration(135), '02:15');
  assert.equal(formatDuration(8100), '02:15:00');
  assert.equal(formatDuration(-5), '00:00');
});

test('IP addresses are masked before display', () => {
  assert.equal(maskIp('64.178.127.81'), '64.178.*.*');
  assert.equal(maskIp('2001:db8:85a3::8a2e:370:7334'), '2001:db8:***');
  assert.equal(maskIp(''), '');
  assert.equal(maskIp('not-an-ip'), 'not-an-ip');
});

test('API addresses are normalised and displayed without credentials or scheme', () => {
  assert.equal(normalizeApiBase('127.0.0.1:9090'), 'http://127.0.0.1:9090');
  assert.equal(normalizeApiBase('http://127.0.0.1:9090/'), 'http://127.0.0.1:9090');
  assert.equal(normalizeApiBase('https://core.example/api/'), 'https://core.example/api');
  assert.equal(apiDisplay('http://127.0.0.1:9090/'), '127.0.0.1:9090');
  assert.equal(apiDisplay('https://core.example/api'), 'core.example/api');
  assert.throws(() => normalizeApiBase('ftp://core.example'), /仅支持 http/);
  assert.throws(() => normalizeApiBase(''), /请输入 Clash API/);
});

test('custom test URLs are normalised and validated', () => {
  assert.equal(normalizeTestUrl(''), '');
  assert.equal(
    normalizeTestUrl('  https://www.gstatic.com/generate_204  '),
    'https://www.gstatic.com/generate_204',
  );
  assert.equal(
    normalizeTestUrl('http://1.1.1.1/generate_204'),
    'http://1.1.1.1/generate_204',
  );
  assert.equal(
    normalizeTestUrl('www.gstatic.com/generate_204'),
    'https://www.gstatic.com/generate_204',
  );
  assert.throws(() => normalizeTestUrl('ftp://1.1.1.1/generate_204'), /仅支持 http/);
  assert.throws(() => normalizeTestUrl('not a url'), /有效的测速链接/);
});

test('region flags prefer explicit emoji and otherwise match common node names', () => {
  assert.equal(flagForName('United States 01'), '🇺🇸');
  assert.equal(flagForName('Hong Kong 01'), '🇭🇰');
  assert.equal(flagForName('Singapore 01'), '🇸🇬');
  assert.equal(flagForName('Russia'), '🇷🇺');
  assert.equal(flagForName('RUS'), null);
  assert.equal(flagForName('DIRECT'), null);
  assert.equal(flagForName('🇯🇵 Tokyo'), '🇯🇵');
});

test('badges keep a useful initial when no flag matches', () => {
  assert.equal(initialsFor('United States 01'), 'US');
  assert.equal(initialsFor('Node-01'), 'NO');
  assert.equal(initialsFor(''), '?');
});

test('node labels strip flag emoji that are already shown as a badge', () => {
  assert.equal(displayNameFor('🇭🇰 香港 akari 腾讯前海'), '香港 akari 腾讯前海');
  assert.equal(displayNameFor('🇯🇵 Tokyo'), 'Tokyo');
  assert.equal(displayNameFor('Tokyo 🇯🇵'), 'Tokyo');
  assert.equal(displayNameFor('Node-01'), 'Node-01');
  assert.equal(displayNameFor('🇭🇰'), '🇭🇰');
  assert.equal(displayNameFor(''), '');
});

test('the latest delay and its quality are read from proxy history', () => {
  const proxy = {
    history: [
      { delay: 180 },
      { delay: 38 },
    ],
  };
  assert.equal(lastDelay(proxy), 38);
  assert.equal(lastDelay({ history: [] }), null);
  assert.equal(lastDelay(null), null);
  assert.deepEqual(qualityForDelay(38), { label: '极快', tone: 'good' });
  assert.deepEqual(qualityForDelay(121), { label: '良好', tone: 'good' });
  assert.deepEqual(qualityForDelay(240), { label: '一般', tone: 'warn' });
  assert.deepEqual(qualityForDelay(0), { label: '超时', tone: 'bad' });
  assert.deepEqual(qualityForDelay(null), { label: '未测速', tone: 'none' });
  assert.equal(delayLabel(64), '64 ms');
  assert.equal(delayLabel(0), '超时');
});

test('sparklines tolerate empty and single-value series', () => {
  assert.match(sparklineSvg([], 'up'), /class="sparkline up"/);
  assert.match(sparklineSvg([10], 'down'), /class="sparkline down"/);
  assert.match(sparklineSvg([1, 4, 2, 8], 'down'), /class="spark-area"/);
});

test('long text is truncated with an ellipsis', () => {
  assert.equal(truncate('short', 10), 'short');
  assert.equal(truncate('0123456789', 6), '01234…');
});

test('the GLOBAL group is shown first only in global mode', () => {
  const proxies = {
    Proxy: { name: 'Proxy', type: 'Selector', all: ['DIRECT'] },
    Auto: { name: 'Auto', type: 'URLTest', all: ['DIRECT'] },
    GLOBAL: {
      name: 'GLOBAL',
      type: 'Selector',
      all: ['Proxy', 'DIRECT'],
      hidden: true,
    },
    DIRECT: { name: 'DIRECT', type: 'Direct' },
    Hidden: { name: 'Hidden', type: 'Selector', all: ['DIRECT'], hidden: true },
  };
  assert.deepEqual(
    visibleProxyGroups(proxies, 'rule').map((group) => group.name),
    ['Proxy', 'Auto'],
  );
  assert.deepEqual(
    visibleProxyGroups(proxies, 'direct').map((group) => group.name),
    ['Proxy', 'Auto'],
  );
  assert.deepEqual(
    visibleProxyGroups(proxies, 'global').map((group) => group.name),
    ['GLOBAL', 'Proxy', 'Auto'],
  );
});

test('GLOBAL remains visible when no other proxy groups exist', () => {
  const proxies = {
    GLOBAL: { name: 'GLOBAL', type: 'Selector', all: ['DIRECT'] },
    DIRECT: { name: 'DIRECT', type: 'Direct' },
  };
  assert.deepEqual(
    visibleProxyGroups(proxies, 'rule').map((group) => group.name),
    ['GLOBAL'],
  );
});

test('proxy capability tags map alive, transport flags and fallback', () => {
  assert.deepEqual(
    proxyCapabilityTags({ alive: true, uot: true, smux: true, tfo: false, emptyFallback: 'COMPATIBLE' }).map(
      (tag) => tag.label,
    ),
    ['存活', 'UoT', 'SMUX', '兜底 COMPATIBLE'],
  );
  const offline = proxyCapabilityTags({ alive: false });
  assert.deepEqual(offline, [{ key: 'offline', label: '离线', tone: 'bad' }]);
  assert.deepEqual(proxyCapabilityTags(null), []);
});
