import test from 'node:test';
import assert from 'node:assert/strict';

import {
  apiDisplay,
  delayLabel,
  flagForName,
  formatBytes,
  formatDuration,
  formatSpeed,
  initialsFor,
  lastDelay,
  normalizeApiBase,
  qualityForDelay,
  sparklineSvg,
  truncate,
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

test('API addresses are normalised and displayed without credentials or scheme', () => {
  assert.equal(normalizeApiBase('127.0.0.1:9090'), 'http://127.0.0.1:9090');
  assert.equal(normalizeApiBase('http://127.0.0.1:9090/'), 'http://127.0.0.1:9090');
  assert.equal(normalizeApiBase('https://core.example/api/'), 'https://core.example/api');
  assert.equal(apiDisplay('http://127.0.0.1:9090/'), '127.0.0.1:9090');
  assert.equal(apiDisplay('https://core.example/api'), 'core.example/api');
  assert.throws(() => normalizeApiBase('ftp://core.example'), /仅支持 http/);
  assert.throws(() => normalizeApiBase(''), /请输入 Clash API/);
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
