import test from 'node:test';
import assert from 'node:assert/strict';

import {
  flagCodeForFlag,
  flagCodeForName,
  flagIconSrc,
} from '../src/flag-icon.js';

test('flag emoji and flagged node names resolve to ISO country codes', () => {
  assert.equal(flagCodeForFlag('🇭🇰'), 'hk');
  assert.equal(flagCodeForFlag('🇯🇵'), 'jp');
  assert.equal(flagCodeForFlag(''), '');
  assert.equal(flagCodeForName('🇭🇰 香港 akari 腾讯前海'), 'hk');
  assert.equal(flagCodeForName('🇯🇵 Tokyo'), 'jp');
  assert.equal(flagCodeForName('United States 01'), 'us');
  assert.equal(flagCodeForName('DIRECT'), '');
});

test('flag icons resolve against the dashboard URL', () => {
  assert.equal(
    flagIconSrc('🇭🇰 香港', 'http://192.168.77.1/ui/'),
    'http://192.168.77.1/ui/assets/flags/1x1/hk.svg',
  );
  assert.equal(
    flagIconSrc('Japan 01', 'http://192.168.77.1/ui/'),
    'http://192.168.77.1/ui/assets/flags/1x1/jp.svg',
  );
  assert.equal(flagIconSrc('DIRECT', 'http://192.168.77.1/ui/'), '');
});
