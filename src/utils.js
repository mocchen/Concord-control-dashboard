import { CITY_TERMS, ZH_REGIONS } from './city-regions.js?v=2026122809';

const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
const DEFAULT_TEST_URL = 'https://www.gstatic.com/generate_204';

export { DEFAULT_TEST_URL };

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, Number(value) || 0));
}

export function pad2(value) {
  return String(Math.trunc(Math.abs(Number(value) || 0))).padStart(2, '0');
}

export function formatBytes(value) {
  const bytes = Number(value);
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const exponent = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    BYTE_UNITS.length - 1,
  );
  const scaled = bytes / 1024 ** exponent;
  const decimals = exponent === 0 ? 0 : 1;
  const text = scaled
    .toFixed(decimals)
    .replace(/\.0$/, '');
  return `${text} ${BYTE_UNITS[exponent]}`;
}

export function formatSpeed(value) {
  return `${formatBytes(value)}/s`;
}

export function formatNumber(value) {
  return new Intl.NumberFormat('en-US').format(Math.round(Number(value) || 0));
}

export function formatDuration(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  return hours > 0
    ? `${pad2(hours)}:${pad2(minutes)}:${pad2(secs)}`
    : `${pad2(minutes)}:${pad2(secs)}`;
}

export function maskIp(value) {
  const text = String(value ?? '').trim();
  if (!text) return '';
  if (text.includes(':')) {
    const groups = text.split(':').filter(Boolean);
    return groups.length >= 2 ? `${groups[0]}:${groups[1]}:***` : '***';
  }
  const parts = text.split('.');
  if (parts.length === 4) return `${parts[0]}.${parts[1]}.*.*`;
  return text;
}

export function formatClock(date = new Date()) {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
}

export function titleCase(value) {
  const text = String(value ?? '');
  if (!text) return '';
  return text[0].toUpperCase() + text.slice(1);
}

export function truncate(text, max) {
  const value = String(text ?? '');
  if (value.length <= max) return value;
  return `${value.slice(0, Math.max(0, max - 1))}…`;
}

export function normalizeApiBase(input) {
  let value = String(input ?? '').trim();
  if (!value) throw new Error('请输入 Clash API 地址。');
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) value = `http://${value}`;
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error('请输入有效的 http:// 或 https:// 地址。');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('仅支持 http:// 和 https:// 地址。');
  }
  const path = url.pathname.replace(/\/+$/, '');
  return `${url.protocol}//${url.host}${path}`;
}

export function normalizeTestUrl(input) {
  let value = String(input ?? '').trim();
  if (!value) return '';
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) value = `https://${value}`;
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error('请输入有效的测速链接。');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('测速链接仅支持 http:// 和 https:// 地址。');
  }
  return url.href;
}

export function apiDisplay(base) {
  try {
    const url = new URL(base);
    const path = url.pathname === '/' ? '' : url.pathname;
    return `${url.host}${path}`;
  } catch {
    return String(base ?? '');
  }
}

export function initialsFor(name) {
  const cleaned = String(name ?? '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  if (!cleaned) return '?';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  const words = parts.filter((part) => /\p{L}/u.test(part));
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return (words[0] ?? cleaned).replace(/\s+/g, '').slice(0, 2).toUpperCase();
}

const FLAG_EMOJI_PATTERN = /[\u{1F1E6}-\u{1F1FF}]{2}\uFE0F?/gu;

/**
 * Visible label for a node or group name. Node names often start with a flag
 * emoji, which the UI already shows in its own flag badge; strip it from the
 * text to avoid showing the flag twice.
 */
export function displayNameFor(name) {
  const text = String(name ?? '');
  if (!text) return '';
  const cleaned = text
    .replace(FLAG_EMOJI_PATTERN, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
  return cleaned || text;
}

export const REGION_TERMS = [
  ['🇺🇸', ['united states', 'united-states', 'usa', 'america', 'american', 'us', 'los angeles', 'san jose', 'san francisco', 'new york', 'chicago', 'seattle', 'dallas', 'ashburn', 'silicon valley', 'lax', 'sjc', 'sfo', 'jfk', 'ewr', 'ord', 'iad', 'atl', 'dfw', 'mia', 'lga', 'bos']],
  ['🇭🇰', ['hong kong', 'hongkong', 'hk', 'hkg']],
  ['🇸🇬', ['singapore', 'sg', 'sgp', 'sin']],
  ['🇯🇵', ['japan', 'jp', 'tokyo', 'osaka', 'nrt', 'hnd', 'kix']],
  ['🇹🇼', ['taiwan', 'tw', 'taipei', 'tpe']],
  ['🇰🇷', ['south korea', 'korea', 'kr', 'seoul', 'busan', 'icn', 'gmp']],
  ['🇬🇧', ['united kingdom', 'england', 'britain', 'uk', 'gb', 'london', 'manchester', 'lhr', 'lgw']],
  ['🇩🇪', ['germany', 'de', 'frankfurt', 'munich', 'berlin', 'fra', 'muc', 'dus']],
  ['🇫🇷', ['france', 'fr', 'paris', 'cdg', 'ory']],
  ['🇳🇱', ['netherlands', 'holland', 'nl', 'amsterdam', 'ams']],
  ['🇨🇦', ['canada', 'ca', 'toronto', 'vancouver', 'montreal', 'yyz', 'yvr', 'yul']],
  ['🇦🇺', ['australia', 'au', 'sydney', 'melbourne', 'syd', 'mel']],
  ['🇳🇿', ['new zealand', 'nz', 'auckland', 'akl']],
  ['🇷🇺', ['russia', 'ru', 'moscow', 'saint petersburg']],
  ['🇹🇷', ['turkey', 'turkiye', 'tr', 'istanbul']],
  ['🇮🇳', ['india', 'mumbai', 'new delhi', 'bom', 'del']],
  ['🇮🇩', ['indonesia', 'jakarta', 'cgk']],
  ['🇲🇾', ['malaysia', 'kuala lumpur', 'kul']],
  ['🇵🇭', ['philippines', 'manila', 'mnl']],
  ['🇹🇭', ['thailand', 'bangkok', 'bkk']],
  ['🇻🇳', ['vietnam', 'hanoi', 'ho chi minh', 'han', 'sgn']],
  ['🇧🇷', ['brazil', 'br', 'sao paulo', 'rio de janeiro']],
  ['🇦🇷', ['argentina', 'ar', 'buenos aires']],
  ['🇲🇽', ['mexico', 'mx', 'mexico city']],
  ['🇪🇸', ['spain', 'es', 'madrid', 'barcelona']],
  ['🇮🇹', ['italy', 'milan', 'rome']],
  ['🇸🇪', ['sweden', 'se', 'stockholm']],
  ['🇫🇮', ['finland', 'fi', 'helsinki']],
  ['🇵🇱', ['poland', 'pl', 'warsaw']],
  ['🇨🇭', ['switzerland', 'ch', 'zurich', 'geneva']],
  ['🇦🇪', ['united arab emirates', 'uae', 'dubai', 'dxb', 'abu dhabi']],
  ['🇿🇦', ['south africa', 'za', 'johannesburg', 'cape town']],
  ['🇮🇪', ['ireland', 'ie', 'dublin']],
  ['🇮🇸', ['iceland', 'is', 'reykjavik']],
  ['🇳🇴', ['norway', 'no', 'oslo']],
  ['🇩🇰', ['denmark', 'dk', 'copenhagen']],
  ['🇨🇿', ['czech', 'cz', 'prague']],
  ['🇦🇹', ['austria', 'vienna']],
  ['🇧🇪', ['belgium', 'be', 'brussels']],
  ['🇵🇹', ['portugal', 'pt', 'lisbon']],
  ['🇬🇷', ['greece', 'gr', 'athens']],
  ['🇮🇱', ['israel', 'il', 'tel aviv']],
  ['🇸🇦', ['saudi arabia', 'saudi']],
  ['🇨🇱', ['chile', 'santiago']],
  ['🇨🇴', ['colombia', 'bogota']],
  ['🇵🇪', ['peru', 'lima']],
  ['🇰🇿', ['kazakhstan', 'almaty']],
];

function flagEmojiForRegion(code) {
  return String.fromCodePoint(...[...code].map((c) => c.codePointAt(0) - 65 + 0x1f1e6));
}

// Merge curated major-city names (Chinese + English) into the same flag
// patterns so proxy-page flags and globe country matching stay consistent.
for (const [code, terms] of [...ZH_REGIONS, ...Object.entries(CITY_TERMS)]) {
  const flag = flagEmojiForRegion(code);
  let entry = REGION_TERMS.find(([existingFlag]) => existingFlag === flag);
  if (!entry) {
    entry = [flag, []];
    REGION_TERMS.push(entry);
  }
  const seen = new Set(entry[1]);
  for (const term of terms) {
    if (seen.has(term)) continue;
    entry[1].push(term);
    seen.add(term);
  }
}

const ESCAPE_PATTERN = /[.*+?^${}()|[\]\\]/g;

const FLAG_PATTERNS = REGION_TERMS.map(([flag, terms]) => {
  const alternatives = terms
    .map((term) => term.replace(ESCAPE_PATTERN, '\\$&'))
    .join('|');
  return {
    flag,
    re: new RegExp(`(?<![a-z])(?:${alternatives})(?![a-z])`, 'i'),
  };
});

export function flagForName(name) {
  const text = String(name ?? '');
  const explicit = text.match(/[\u{1F1E6}-\u{1F1FF}]{2}/u);
  if (explicit) return explicit[0];
  let best = null;
  let bestLength = 0;
  for (const entry of FLAG_PATTERNS) {
    const match = entry.re.exec(text);
    // Longest match wins: "威尼斯" must be Venice/IT rather than "尼斯"/FR.
    if (match && match[0].length > bestLength) {
      best = entry.flag;
      bestLength = match[0].length;
    }
  }
  return best;
}

export function lastDelay(proxy) {
  if (!proxy || !Array.isArray(proxy.history) || proxy.history.length === 0) {
    return null;
  }
  const result = Number(proxy.history[proxy.history.length - 1]?.delay);
  return Number.isFinite(result) ? result : null;
}

export function qualityForDelay(delay) {
  if (delay === null || delay === undefined) {
    return { label: '未测速', tone: 'none' };
  }
  if (!(Number(delay) > 0)) {
    return { label: '超时', tone: 'bad' };
  }
  if (delay <= 80) return { label: '极快', tone: 'good' };
  if (delay <= 150) return { label: '良好', tone: 'good' };
  if (delay <= 300) return { label: '一般', tone: 'warn' };
  return { label: '较慢', tone: 'bad' };
}

export function delayLabel(delay) {
  if (delay === null || delay === undefined) return '—';
  if (!(Number(delay) > 0)) return '超时';
  return `${Math.round(Number(delay))} ms`;
}

export function delayTone(delay) {
  if (delay === null || delay === undefined) return 'none';
  if (!(Number(delay) > 0)) return 'bad';
  if (delay <= 150) return 'good';
  if (delay <= 300) return 'warn';
  return 'bad';
}

function smoothPath(points) {
  if (points.length === 0) return '';
  if (points.length === 1) return `M${points[0].x},${points[0].y}`;
  let path = `M${points[0].x},${points[0].y}`;
  for (let index = 0; index < points.length - 1; index += 1) {
    const p0 = points[index - 1] ?? points[index];
    const p1 = points[index];
    const p2 = points[index + 1];
    const p3 = points[index + 2] ?? p2;
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    path += ` C${cp1x.toFixed(2)},${cp1y.toFixed(2)} ${cp2x.toFixed(2)},${cp2y.toFixed(2)} ${p2.x.toFixed(2)},${p2.y.toFixed(2)}`;
  }
  return path;
}

export function sparklineSvg(values, tone = 'down') {
  const width = 160;
  const height = 48;
  const pad = 4;
  const data = (Array.isArray(values) ? values : [])
    .slice(-60)
    .map((value) => Math.max(0, Number(value) || 0));
  const padded = data.length === 0 ? [0, 0] : data.length === 1 ? [data[0], data[0]] : data;
  const max = Math.max(1, ...padded);
  const points = padded.map((value, index) => ({
    x: (index / (padded.length - 1)) * width,
    y: height - pad - (value / max) * (height - pad * 2),
  }));
  const line = smoothPath(points);
  const area = `${line} L${width},${height} L0,${height} Z`;
  return `<svg class="sparkline ${tone}" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true"><path class="spark-area" d="${area}"/><path class="spark-line" d="${line}" vector-effect="non-scaling-stroke"/></svg>`;
}

export function delay(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const finish = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      resolve();
    };
    const onAbort = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    const timer = setTimeout(finish, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export function isAbortError(error) {
  return error?.name === 'AbortError' || error?.code === 20;
}

/**
 * Proxy groups to display for the current outbound mode.
 *
 * The core's synthetic GLOBAL group only matters in global mode; put it first
 * there so it is the primary place to pick the outbound for global traffic.
 */
export function visibleProxyGroups(proxies, mode = 'rule') {
  const groups = Object.values(proxies ?? {}).filter((proxy) =>
    Array.isArray(proxy?.all),
  );
  const global = groups.find((group) => group.name === 'GLOBAL');
  const visible = groups.filter((group) => !group.hidden);
  const regular = visible.filter((group) => group.name !== 'GLOBAL');
  // Cores mark the built-in GLOBAL group as hidden; show it anyway in global
  // mode because it is the group that actually controls global traffic.
  if (String(mode ?? '').toLowerCase() === 'global' && global) {
    return [global, ...regular];
  }
  return regular.length > 0 ? regular : visible;
}

/**
 * Build compact status/capability badges from a proxy or group API object.
 * Fields come from Concord's /proxies and /group responses.
 */
export function proxyCapabilityTags(info) {
  if (!info || typeof info !== 'object') return [];
  const tags = [];
  if (info.alive === true) tags.push({ key: 'alive', label: '存活', tone: 'good' });
  else if (info.alive === false) tags.push({ key: 'offline', label: '离线', tone: 'bad' });

  const caps = [
    ['uot', 'UoT'],
    ['xudp', 'XUDP'],
    ['tfo', 'TFO'],
    ['mptcp', 'MPTCP'],
    ['smux', 'SMUX'],
  ];
  for (const [field, label] of caps) {
    if (info[field]) tags.push({ key: field, label, tone: 'accent' });
  }

  const fallback = String(info.emptyFallback ?? '').trim();
  if (fallback) tags.push({ key: 'fallback', label: `兜底 ${fallback}`, tone: 'neutral' });
  return tags;
}
