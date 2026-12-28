import test from 'node:test';
import assert from 'node:assert/strict';

import { countryCodeForNode, geoForCountry } from '../src/country-geo.js';
import { CITY_TERMS, ZH_REGIONS } from '../src/city-regions.js';
import { flagForName, REGION_TERMS } from '../src/utils.js';

test('countryCodeForNode resolves emoji, Chinese names, and English/ISO mihomo style names', () => {
  assert.equal(countryCodeForNode('🇭🇰 香港 01'), 'HK');
  assert.equal(countryCodeForNode('🇯🇵 Tokyo 02'), 'JP');
  assert.equal(countryCodeForNode('dw 美国 CN2'), 'US');
  assert.equal(countryCodeForNode('香港 IPLC 01'), 'HK');
  assert.equal(countryCodeForNode('新加坡 02'), 'SG');
});

test('countryCodeForNode recognises uppercase ISO tokens and airport codes', () => {
  assert.equal(countryCodeForNode('HK-01'), 'HK');
  assert.equal(countryCodeForNode('HKG-03'), 'HK');
  assert.equal(countryCodeForNode('NRT02'), 'JP');
  assert.equal(countryCodeForNode('LAX-01'), 'US');
  assert.equal(countryCodeForNode('SJC-02'), 'US');
  assert.equal(countryCodeForNode('Tokyo 03'), 'JP');
  assert.equal(countryCodeForNode('Seoul 01'), 'KR');
  assert.equal(countryCodeForNode('SG03'), 'SG');
  assert.equal(countryCodeForNode('TW-01'), 'TW');
  assert.equal(countryCodeForNode('UK-02'), 'GB');
  assert.equal(countryCodeForNode('MY-01'), 'MY');
  assert.equal(countryCodeForNode('TH-02'), 'TH');
  assert.equal(countryCodeForNode('IN-01'), 'IN');
  assert.equal(countryCodeForNode('US-LA-01'), 'US');
  assert.equal(countryCodeForNode('Hong Kong 01'), 'HK');
  assert.equal(countryCodeForNode('Frankfurt 01'), 'DE');
});

test('countryCodeForNode does not misclassify plain names or CN2 line tags', () => {
  assert.equal(countryCodeForNode('CN2 GIA专线'), '');
  assert.equal(countryCodeForNode('RUS'), '');
  assert.equal(countryCodeForNode('DIRECT'), '');
  assert.equal(countryCodeForNode('Node-01'), '');
  assert.equal(countryCodeForNode('未知节点'), '');
  assert.equal(countryCodeForNode(''), '');
});

test('recognised codes have globe coordinates', () => {
  for (const code of ['HK', 'JP', 'US', 'SG', 'TW', 'GB', 'MY', 'TH', 'IN']) {
    const geo = geoForCountry(code);
    assert.ok(Array.isArray(geo) && geo.length >= 4, `missing geo for ${code}`);
    assert.equal(typeof geo[0], 'number');
    assert.equal(typeof geo[1], 'number');
  }
});

test('major city names in Chinese and English map to their country', () => {
  const cases = [
    ['东京 01', 'JP'], ['札幌 02', 'JP'], ['福冈 03', 'JP'], ['首尔 01', 'KR'], ['仁川 02', 'KR'],
    ['台中 01', 'TW'], ['曼谷 01', 'TH'], ['清迈 02', 'TH'], ['胡志明市 01', 'VN'], ['岘港 02', 'VN'],
    ['吉隆坡 01', 'MY'], ['槟城 02', 'MY'], ['雅加达 01', 'ID'], ['泗水 02', 'ID'], ['马尼拉 01', 'PH'],
    ['宿务 02', 'PH'], ['孟买 01', 'IN'], ['班加罗尔 02', 'IN'], ['迪拜 01', 'AE'], ['阿布扎比 02', 'AE'],
    ['利雅得 01', 'SA'], ['多哈 01', 'QA'], ['特拉维夫 01', 'IL'], ['伦敦 01', 'GB'], ['爱丁堡 02', 'GB'],
    ['巴黎 01', 'FR'], ['里昂 02', 'FR'], ['汉堡 01', 'DE'], ['慕尼黑 02', 'DE'], ['鹿特丹 01', 'NL'],
    ['日内瓦 01', 'CH'], ['马德里 01', 'ES'], ['威尼斯 01', 'IT'], ['米兰 02', 'IT'], ['雅典 01', 'GR'],
    ['莫斯科 01', 'RU'], ['基辅 01', 'UA'], ['伊斯坦布尔 01', 'TR'], ['华沙 01', 'PL'], ['布拉格 01', 'CZ'],
    ['波士顿 01', 'US'], ['华盛顿 02', 'US'], ['卡尔加里 01', 'CA'], ['墨西哥城 01', 'MX'], ['圣保罗 01', 'BR'],
    ['波哥大 01', 'CO'], ['利马 01', 'PE'], ['悉尼 01', 'AU'], ['奥克兰 01', 'NZ'], ['开罗 01', 'EG'],
    ['约翰内斯堡 01', 'ZA'], ['拉各斯 01', 'NG'], ['内罗毕 01', 'KE'],
    ['Tokyo 01', 'JP'], ['Sapporo 02', 'JP'], ['Busan 01', 'KR'], ['Incheon 02', 'KR'], ['Taipei 01', 'TW'],
    ['Taichung 02', 'TW'], ['Bangkok 01', 'TH'], ['Phuket 02', 'TH'], ['Ho Chi Minh 01', 'VN'], ['Penang 02', 'MY'],
    ['Surabaya 01', 'ID'], ['Cebu 02', 'PH'], ['Bangalore 01', 'IN'], ['Jerusalem 01', 'IL'], ['Edinburgh 02', 'GB'],
    ['Lyon 01', 'FR'], ['Hamburg 02', 'DE'], ['Venice 01', 'IT'], ['Athens 02', 'GR'], ['Warsaw 01', 'PL'],
    ['Kyiv 01', 'UA'], ['Boston 01', 'US'], ['Washington 02', 'US'], ['Calgary 01', 'CA'], ['Mexico City 02', 'MX'],
    ['Sao Paulo 01', 'BR'], ['Lima 02', 'PE'], ['Brisbane 01', 'AU'], ['Auckland 02', 'NZ'], ['Cairo 01', 'EG'],
    ['Johannesburg 02', 'ZA'], ['Lagos 01', 'NG'], ['Nairobi 02', 'KE'],
  ];
  for (const [name, code] of cases) {
    assert.equal(countryCodeForNode(name), code, name);
  }
});

test('longer city or region names win over embedded shorter aliases', () => {
  assert.equal(countryCodeForNode('布里斯本 01'), 'AU');
  assert.equal(countryCodeForNode('北爱尔兰 01'), 'GB');
  assert.equal(countryCodeForNode('威尼斯 01'), 'IT');
  assert.equal(countryCodeForNode('利马索尔 01'), 'CY');
  assert.equal(countryCodeForNode('斯利马 01'), 'MT');
  assert.equal(countryCodeForNode('白俄罗斯 01'), 'BY');
  assert.equal(countryCodeForNode('印度尼西亚 01'), 'ID');
  assert.equal(countryCodeForNode('中国香港 01'), 'HK');
  assert.equal(countryCodeForNode('中国台湾 01'), 'TW');
  assert.equal(countryCodeForNode('中国澳门 01'), 'MO');
});

test('ordinary words and ambiguous city names are not misclassified', () => {
  for (const name of ['Nice Node', 'Cork', 'Split Tunnel', 'Victoria', 'DIRECT', 'Node-01', 'CN2 GIA专线']) {
    assert.equal(countryCodeForNode(name), '', name);
  }
});

test('New York stays US and York stays GB after city matching', () => {
  assert.equal(countryCodeForNode('New York 01'), 'US');
  assert.equal(countryCodeForNode('New York City 02'), 'US');
  assert.equal(countryCodeForNode('York 01'), 'GB');
});

test('every curated region/city alias maps consistently to its country and flag', () => {
  const flagForCode = (code) =>
    String.fromCodePoint(...[...code].map((c) => c.codePointAt(0) - 65 + 0x1f1e6));
  const owners = new Map();
  for (const [code, terms] of [...ZH_REGIONS, ...Object.entries(CITY_TERMS)]) {
    assert.ok(geoForCountry(code), `missing geo for ${code}`);
    assert.equal(new Set(terms).size, terms.length, `duplicate term in ${code}`);
    for (const term of terms) {
      assert.ok(
        owners.get(term) === undefined || owners.get(term) === code,
        `${term} duplicated in ${owners.get(term)} and ${code}`,
      );
      owners.set(term, code);
      assert.equal(countryCodeForNode(`${term} 01`), code, `${term} should map to ${code}`);
      assert.equal(flagForName(`${term} 01`), flagForCode(code), `${term} flag should be ${code}`);
    }
  }
});

test('every flag-pattern alias maps back to its flag country on the globe', () => {
  const codeForFlag = (flag) =>
    [...flag].map((c) => String.fromCharCode(c.codePointAt(0) - 0x1f1e6 + 65)).join('');
  for (const [flag, terms] of REGION_TERMS) {
    const code = codeForFlag(flag);
    for (const term of terms) {
      assert.equal(countryCodeForNode(`${term} 01`), code, `${term} should map to ${code}`);
    }
  }
});
