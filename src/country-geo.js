import { flagCodeForName } from './flag-icon.js?v=2026122809';
import { CITY_TERMS, ZH_REGIONS } from './city-regions.js?v=2026122809';

// code: [lat, lon, 中文名, English name]
export const COUNTRY_GEO = {
  HK: [22.32, 114.17, '中国香港', 'Hong Kong'],
  MO: [22.2, 113.54, '中国澳门', 'Macau'],
  TW: [25.03, 121.56, '中国台湾', 'Taiwan'],
  CN: [31.23, 121.47, '中国大陆', 'China'],
  JP: [35.68, 139.69, '日本', 'Japan'],
  KR: [37.56, 126.97, '韩国', 'South Korea'],
  SG: [1.35, 103.82, '新加坡', 'Singapore'],
  MY: [3.14, 101.69, '马来西亚', 'Malaysia'],
  TH: [13.75, 100.5, '泰国', 'Thailand'],
  VN: [10.82, 106.63, '越南', 'Vietnam'],
  ID: [-6.2, 106.85, '印度尼西亚', 'Indonesia'],
  PH: [14.6, 121.0, '菲律宾', 'Philippines'],
  IN: [19.07, 72.87, '印度', 'India'],
  PK: [24.86, 67.0, '巴基斯坦', 'Pakistan'],
  BD: [23.81, 90.41, '孟加拉国', 'Bangladesh'],
  NP: [27.72, 85.32, '尼泊尔', 'Nepal'],
  LK: [6.93, 79.86, '斯里兰卡', 'Sri Lanka'],
  KH: [11.56, 104.92, '柬埔寨', 'Cambodia'],
  MM: [16.87, 96.2, '缅甸', 'Myanmar'],
  LA: [17.97, 102.6, '老挝', 'Laos'],
  BN: [4.9, 114.94, '文莱', 'Brunei'],
  MN: [47.88, 106.9, '蒙古', 'Mongolia'],
  KZ: [43.24, 76.89, '哈萨克斯坦', 'Kazakhstan'],
  UZ: [41.3, 69.24, '乌兹别克斯坦', 'Uzbekistan'],
  US: [37.77, -122.42, '美国', 'United States'],
  CA: [43.65, -79.38, '加拿大', 'Canada'],
  MX: [19.43, -99.13, '墨西哥', 'Mexico'],
  BR: [-23.55, -46.63, '巴西', 'Brazil'],
  AR: [-34.6, -58.38, '阿根廷', 'Argentina'],
  CL: [-33.45, -70.67, '智利', 'Chile'],
  CO: [4.71, -74.07, '哥伦比亚', 'Colombia'],
  PE: [-12.05, -77.04, '秘鲁', 'Peru'],
  VE: [10.48, -66.9, '委内瑞拉', 'Venezuela'],
  AU: [-33.87, 151.21, '澳大利亚', 'Australia'],
  NZ: [-36.85, 174.76, '新西兰', 'New Zealand'],
  FJ: [-18.14, 178.44, '斐济', 'Fiji'],
  GB: [51.51, -0.13, '英国', 'United Kingdom'],
  IE: [53.35, -6.26, '爱尔兰', 'Ireland'],
  DE: [50.11, 8.68, '德国', 'Germany'],
  FR: [48.86, 2.35, '法国', 'France'],
  NL: [52.37, 4.9, '荷兰', 'Netherlands'],
  BE: [50.85, 4.35, '比利时', 'Belgium'],
  LU: [49.61, 6.13, '卢森堡', 'Luxembourg'],
  CH: [47.37, 8.54, '瑞士', 'Switzerland'],
  AT: [48.21, 16.37, '奥地利', 'Austria'],
  ES: [40.42, -3.7, '西班牙', 'Spain'],
  PT: [38.72, -9.14, '葡萄牙', 'Portugal'],
  IT: [41.9, 12.5, '意大利', 'Italy'],
  SE: [59.33, 18.07, '瑞典', 'Sweden'],
  NO: [59.91, 10.75, '挪威', 'Norway'],
  DK: [55.68, 12.57, '丹麦', 'Denmark'],
  FI: [60.17, 24.94, '芬兰', 'Finland'],
  IS: [64.15, -21.94, '冰岛', 'Iceland'],
  PL: [52.23, 21.01, '波兰', 'Poland'],
  CZ: [50.08, 14.44, '捷克', 'Czechia'],
  SK: [48.15, 17.11, '斯洛伐克', 'Slovakia'],
  HU: [47.5, 19.04, '匈牙利', 'Hungary'],
  RO: [44.43, 26.1, '罗马尼亚', 'Romania'],
  BG: [42.7, 23.32, '保加利亚', 'Bulgaria'],
  HR: [45.81, 15.98, '克罗地亚', 'Croatia'],
  SI: [46.06, 14.51, '斯洛文尼亚', 'Slovenia'],
  RS: [44.79, 20.45, '塞尔维亚', 'Serbia'],
  EE: [59.44, 24.75, '爱沙尼亚', 'Estonia'],
  LV: [56.95, 24.11, '拉脱维亚', 'Latvia'],
  LT: [54.69, 25.28, '立陶宛', 'Lithuania'],
  GR: [37.98, 23.73, '希腊', 'Greece'],
  CY: [35.19, 33.38, '塞浦路斯', 'Cyprus'],
  MT: [35.9, 14.51, '马耳他', 'Malta'],
  UA: [50.45, 30.52, '乌克兰', 'Ukraine'],
  RU: [55.76, 37.62, '俄罗斯', 'Russia'],
  BY: [53.9, 27.56, '白俄罗斯', 'Belarus'],
  MD: [47.01, 28.86, '摩尔多瓦', 'Moldova'],
  GE: [41.72, 44.83, '格鲁吉亚', 'Georgia'],
  AM: [40.18, 44.51, '亚美尼亚', 'Armenia'],
  AZ: [40.41, 49.87, '阿塞拜疆', 'Azerbaijan'],
  TR: [41.01, 28.98, '土耳其', 'Turkey'],
  IL: [32.08, 34.78, '以色列', 'Israel'],
  AE: [25.2, 55.27, '阿联酋', 'United Arab Emirates'],
  SA: [24.71, 46.68, '沙特阿拉伯', 'Saudi Arabia'],
  QA: [25.29, 51.53, '卡塔尔', 'Qatar'],
  KW: [29.38, 47.99, '科威特', 'Kuwait'],
  BH: [26.23, 50.59, '巴林', 'Bahrain'],
  OM: [23.59, 58.41, '阿曼', 'Oman'],
  JO: [31.95, 35.93, '约旦', 'Jordan'],
  ZA: [-33.92, 18.42, '南非', 'South Africa'],
  EG: [30.04, 31.24, '埃及', 'Egypt'],
  NG: [6.52, 3.38, '尼日利亚', 'Nigeria'],
  KE: [-1.29, 36.82, '肯尼亚', 'Kenya'],
  GH: [5.6, -0.19, '加纳', 'Ghana'],
  MA: [33.57, -7.59, '摩洛哥', 'Morocco'],
  UY: [-34.9, -56.16, '乌拉圭', 'Uruguay'],
  CR: [9.93, -84.09, '哥斯达黎加', 'Costa Rica'],
  PA: [8.98, -79.52, '巴拿马', 'Panama'],
  PR: [18.47, -66.11, '波多黎各', 'Puerto Rico'],
};

const ISO_FLAG = /[\u{1F1E6}-\u{1F1FF}]{2}/u;

const ZH_PATTERNS = ZH_REGIONS.map(([code, terms]) => ({
  code,
  re: new RegExp(terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'i'),
}));

// Curated major cities: match whole Latin words to avoid substring hits like
// "lima" inside another word, while CJK names still match via the same boundary.
const CITY_PATTERNS = Object.entries(CITY_TERMS).map(([code, terms]) => ({
  code,
  re: new RegExp(
    `(?<![A-Za-z])(?:${terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![A-Za-z])`,
    'i',
  ),
}));

// Case-sensitive uppercase ISO region tokens (HK-01, US-LA-01, …) so names
// without Chinese keywords or flag emoji (common in mihomo subscriptions)
// still resolve. CN is excluded to avoid treating "CN2" line tags as a region.
const UPPER_ISO_CODES = [
  'HK', 'TW', 'MO', 'JP', 'KR', 'SG', 'MY', 'TH', 'VN', 'ID', 'PH', 'IN', 'PK', 'BD', 'KH', 'LA', 'MM', 'KZ',
  'US', 'CA', 'MX', 'BR', 'AR', 'CL', 'CO', 'PE', 'VE', 'AU', 'NZ',
  'GB', 'UK', 'IE', 'DE', 'FR', 'NL', 'BE', 'LU', 'CH', 'AT', 'ES', 'PT', 'IT', 'SE', 'NO', 'DK', 'FI', 'IS', 'PL', 'CZ', 'SK', 'HU', 'RO', 'BG', 'HR', 'SI', 'EE', 'LV', 'LT', 'GR', 'UA', 'RU', 'BY',
  'TR', 'IL', 'AE', 'SA', 'QA', 'KW', 'BH', 'OM', 'ZA', 'EG', 'NG', 'KE', 'MA',
].filter((code) => code === 'UK' || (code !== 'CN' && COUNTRY_GEO[code]));
const UPPER_ISO_RE = new RegExp(`(?:^|[^A-Za-z])(${UPPER_ISO_CODES.join('|')})(?![A-Za-z])`);

export function countryCodeForNode(name) {
  const text = String(name || '');
  const emoji = text.match(ISO_FLAG);
  if (emoji) {
    const cc = [...emoji[0]].map((c) => String.fromCharCode(c.codePointAt(0) - 0x1f1e6 + 65)).join('');
    if (COUNTRY_GEO[cc]) return cc;
  }
  // Longest matched name wins so embedded substrings do not misclassify:
  // 布里斯本 → 澳大利亚 (not 里斯本/葡萄牙), 威尼斯 → 意大利 (not 尼斯/法国).
  let bestCode = '';
  let bestLength = 0;
  for (const pattern of [...ZH_PATTERNS, ...CITY_PATTERNS]) {
    const match = pattern.re.exec(text);
    if (match && match[0].length > bestLength) {
      bestCode = pattern.code;
      bestLength = match[0].length;
    }
  }
  if (bestCode) return bestCode;
  const upper = text.match(UPPER_ISO_RE);
  if (upper) {
    const cc = upper[1] === 'UK' ? 'GB' : upper[1];
    if (COUNTRY_GEO[cc]) return cc;
  }
  const fromFlag = (flagCodeForName(text) || '').toUpperCase();
  if (fromFlag && COUNTRY_GEO[fromFlag]) return fromFlag;
  return '';
}

export function geoForCountry(code) {
  return COUNTRY_GEO[code] || null;
}

export function flagEmojiForCode(code) {
  if (!code || code.length !== 2) return '🌐';
  return String.fromCodePoint(...[...code].map((c) => c.codePointAt(0) - 65 + 0x1f1e6));
}
