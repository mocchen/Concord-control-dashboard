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
  assert.equal(flagCodeForName('HK-01'), 'hk');
  assert.equal(flagCodeForName('HKG-03'), 'hk');
  assert.equal(flagCodeForName('NRT02'), 'jp');
  assert.equal(flagCodeForName('LAX-01'), 'us');
  assert.equal(flagCodeForName('Tokyo 03'), 'jp');
  assert.equal(flagCodeForName('Frankfurt 01'), 'de');
  assert.equal(flagCodeForName('Seoul 02'), 'kr');
  assert.equal(flagCodeForName('东京 01'), 'jp');
  assert.equal(flagCodeForName('札幌 02'), 'jp');
  assert.equal(flagCodeForName('曼谷 01'), 'th');
  assert.equal(flagCodeForName('新加坡 01'), 'sg');
  assert.equal(flagCodeForName('威尼斯 01'), 'it');
  assert.equal(flagCodeForName('利马索尔 01'), 'cy');
  assert.equal(flagCodeForName('布里斯本 01'), 'au');
  assert.equal(flagCodeForName('白俄罗斯 01'), 'by');
  assert.equal(flagCodeForName('Nice Node'), '');
  assert.equal(flagCodeForName('Split Tunnel'), '');
  assert.equal(flagCodeForName('DIRECT'), '');
});

test('flag icons resolve against the dashboard URL', () => {
  assert.equal(
    flagIconSrc('🇭🇰 香港', 'http://192.168.77.1/ui/'),
    'http://192.168.77.1/ui/assets/flags/4x3/hk.svg',
  );
  assert.equal(
    flagIconSrc('Japan 01', 'http://192.168.77.1/ui/'),
    'http://192.168.77.1/ui/assets/flags/4x3/jp.svg',
  );
  assert.equal(flagIconSrc('DIRECT', 'http://192.168.77.1/ui/'), '');
});
