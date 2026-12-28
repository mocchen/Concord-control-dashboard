import { brandIcon, icon } from '../icons.js';
import { readCache, writeCache } from '../page-cache.js';
import { groupIconElement } from '../group-icon.js?v=2026122608';
import { flagIconElement } from '../flag-icon.js?v=2026122809';
import { emptyState, h, openModal, toast } from '../ui.js?v=20261225-1';
import {
  apiDisplay,
  delay as wait,
  delayLabel,
  delayTone,
  displayNameFor,
  formatBytes,
  formatNumber,
  formatSpeed,
  DEFAULT_TEST_URL,
  initialsFor,
  isAbortError,
  lastDelay,
  maskIp,
  qualityForDelay,
  proxyCapabilityTags,
  visibleProxyGroups,
} from '../utils.js?v=2026122809';

const MODE_LABELS = { rule: '规则', global: '全局', direct: '直连' };
const IP_API_STORAGE_KEY = 'concord.dashboard.ipApi';
const IP_CACHE_TTL = 5 * 60 * 1000;
const ipSessionCache = { info: null, exitKey: '', fetchedAt: 0 };
const IP_LOOKUP_PROVIDERS = [
  {
    id: 'ip.sb',
    label: 'ip.sb',
    detail: 'api-ipv4.ip.sb · api-ipv6.ip.sb',
    v4: ['https://api-ipv4.ip.sb/geoip'],
    v6: ['https://api-ipv6.ip.sb/geoip'],
    fallback: ['https://api.ip.sb/geoip'],
  },
  {
    id: 'ipinfo',
    label: 'ipinfo.io',
    detail: 'ipinfo.io · v6.ipinfo.io',
    v4: ['https://ipinfo.io/json'],
    v6: ['https://v6.ipinfo.io/json'],
    fallback: [],
  },
];
const IP_LOOKUP_HOSTS = new Set(
  IP_LOOKUP_PROVIDERS.flatMap((provider) => [
    ...provider.v4,
    ...provider.v6,
    ...provider.fallback,
  ]).map((url) => new URL(url).hostname),
);

function orderedIpProviders() {
  let selected = 'ip.sb';
  try {
    const stored = localStorage.getItem(IP_API_STORAGE_KEY);
    if (IP_LOOKUP_PROVIDERS.some((provider) => provider.id === stored)) selected = stored;
  } catch {
    // Local storage can be unavailable in private or restricted contexts.
  }
  const primary =
    IP_LOOKUP_PROVIDERS.find((provider) => provider.id === selected) ??
    IP_LOOKUP_PROVIDERS[0];
  return [primary, ...IP_LOOKUP_PROVIDERS.filter((provider) => provider.id !== primary.id)];
}

const ALL_SERVICES = [
  {
    id: 'google',
    name: 'Google',
    url: 'https://www.google.com/generate_204',
    groups: ['Google', '谷歌'],
    brand: 'google',
    color: '#4285f4',
  },
  {
    id: 'github',
    name: 'GitHub',
    url: 'https://github.com',
    groups: ['GitHub'],
    brand: 'github',
    color: '#24292f',
  },
  {
    id: 'youtube',
    name: 'YouTube',
    url: 'https://www.youtube.com/generate_204',
    groups: ['YouTube'],
    brand: 'youtube',
    color: '#ff0033',
  },
  {
    id: 'chatgpt',
    name: 'ChatGPT',
    url: 'https://chatgpt.com',
    groups: ['AI', 'OpenAI', 'ChatGPT'],
    brand: 'openai',
    color: '#10a37f',
  },
  {
    id: 'claude',
    name: 'Claude',
    url: 'https://claude.ai',
    groups: ['AI', 'Claude', 'Anthropic'],
    brand: 'claude',
    color: '#d97757',
  },
  {
    id: 'gemini',
    name: 'Gemini',
    url: 'https://gemini.google.com',
    groups: ['AI', 'Gemini', 'Google'],
    brand: 'googlegemini',
    color: '#8e75b2',
  },
  {
    id: 'netflix',
    name: 'Netflix',
    url: 'https://www.netflix.com',
    groups: ['NETFLIX', 'Netflix'],
    brand: 'netflix',
    color: '#e50914',
  },
  {
    id: 'disney',
    name: 'Disney+',
    url: 'https://www.disneyplus.com',
    groups: ['Disney', 'Disney+'],
    text: 'D+',
    color: '#113ccf',
  },
  {
    id: 'bilibili',
    name: 'Bilibili',
    url: 'https://www.bilibili.com',
    groups: ['Bilibili', '哔哩哔哩'],
    brand: 'bilibili',
    color: '#00a1d6',
  },
];

const PRIMARY_SERVICES = ALL_SERVICES.filter((service) =>
  ['google', 'youtube', 'chatgpt'].includes(service.id),
);

const RULE_FALLBACK_GROUPS = ['漏网之鱼', 'Final', 'MATCH'];

function visibleGroups(proxies, mode) {
  return visibleProxyGroups(proxies, mode);
}

function primaryGroup(proxies, mode) {
  const groups = visibleGroups(proxies, mode);
  if (String(mode ?? '').toLowerCase() === 'global') {
    const global = groups.find((group) => group.name === 'GLOBAL');
    if (global) return global;
  }
  return (
    groups.find((group) => /proxy/i.test(group.name)) ||
    groups.find((group) => group.type === 'Selector') ||
    groups[0] ||
    null
  );
}

function chip(text, tone = '') {
  return h('span', { class: `chip${tone ? ` ${tone}` : ''}`, text });
}

function countNodes(proxies) {
  const builtinTypes = new Set(['Direct', 'Reject', 'RejectDrop', 'Pass', 'Compatible', 'PassRule']);
  const builtinNames = new Set(['DIRECT', 'REJECT', 'REJECT-DROP', 'PASS', 'COMPATIBLE', 'PASS-RULE']);
  return Object.values(proxies ?? {}).filter(
    (proxy) => proxy && !Array.isArray(proxy.all) && !builtinTypes.has(proxy.type) && !builtinNames.has(proxy.name),
  ).length;
}

function connectionTarget(connection) {
  const metadata = connection?.metadata ?? {};
  const host = metadata.host || metadata.destinationIP || '未知';
  if (metadata.host && metadata.destinationPort) {
    return `${metadata.host}:${metadata.destinationPort}`;
  }
  if (metadata.destinationPort) {
    return `${metadata.destinationIP || host}:${metadata.destinationPort}`;
  }
  return host;
}

function connectionExit(connection) {
  const chain = connection?.chains ?? [];
  return chain[0] || 'DIRECT';
}

function splitRoute(connection) {
  const metadata = connection?.metadata ?? {};
  const inbound = String(metadata.inboundName || '').toLowerCase();
  const port = String(metadata.destinationPort || '');
  if (inbound.includes('dns') || port === '53') return 'dns';
  const exit = String(connection?.chains?.[0] || 'DIRECT').toUpperCase();
  if (['DIRECT', 'PASS', 'COMPATIBLE'].includes(exit)) return 'direct';
  if (exit) return 'proxy';
  return 'unknown';
}

const dashboardStaticCache = {
  proxies: null,
  configs: null,
  version: null,
  ping: null,
};

const cachedServiceResults = {};
let cachedUpSamples = null;
let cachedDownSamples = null;

function splitSpeedParts(value) {
  const text = formatSpeed(value);
  const idx = text.lastIndexOf(' ');
  return idx > 0 ? [text.slice(0, idx), text.slice(idx + 1)] : [text.replace('/s', ''), 'B/s'];
}

function speedSmoothPath(points) {
  if (!points.length) return '';
  let d = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${c1x.toFixed(2)} ${c1y.toFixed(2)}, ${c2x.toFixed(2)} ${c2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return d;
}

function speedChartSvg(gradientId) {
  return `<svg class="speed-svg" viewBox="0 0 300 60" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="${gradientId}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color: var(--speed-accent)" stop-opacity="0.28"/><stop offset="0.65" style="stop-color: var(--speed-accent)" stop-opacity="0.1"/><stop offset="1" style="stop-color: var(--speed-accent)" stop-opacity="0"/></linearGradient></defs><path class="speed-area-path" fill="url(#${gradientId})" d=""/><path class="speed-line-path" fill="none" style="stroke: var(--speed-accent)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke" d=""/></svg>`;
}

function updateSpeedChart(wrapEl, values) {
  if (!wrapEl) return;
  const data = (Array.isArray(values) ? values : [])
    .slice(-60)
    .map((v) => Math.max(0, Number(v) || 0));
  const padded = data.length === 0 ? [0, 0] : data.length === 1 ? [data[0], data[0]] : data;
  const max = Math.max(1, ...padded) * 1.14;
  const points = padded.map((value, index) => ({
    x: (index / (padded.length - 1)) * 300,
    y: 55 - (value / max) * 46,
  }));
  const line = speedSmoothPath(points);
  const area = `${line} L300,60 L0,60 Z`;
  if (wrapEl._speedSig === line) return;
  wrapEl._speedSig = line;
  if (!wrapEl._linePath || !wrapEl._areaPath) {
    wrapEl._linePath = wrapEl.querySelector('.speed-line-path');
    wrapEl._areaPath = wrapEl.querySelector('.speed-area-path');
  }
  wrapEl._linePath?.setAttribute('d', line);
  wrapEl._areaPath?.setAttribute('d', area);
}

export function renderDashboard(container, ctx) {
  container.innerHTML = `
    <div class="dash-grid">
      <section class="card span-6 status-card">
        <div class="status-body">
          <div class="status-info">
            <div class="card-label">
              ${icon('activity', 16)} <span>状态</span>
              <span class="status-version-tag" id="dash-status-version">—</span>
              <span class="pill-running" id="dash-running">
                <span class="pill-dot"></span>
                <span id="dash-running-text">运行中</span>
              </span>
            </div>
            <div class="status-node-row">
              <span class="status-avatar" id="dash-node-avatar">—</span>
              <div class="status-node" id="dash-node">—</div>
            </div>
            <div class="chips" id="dash-chips"></div>
            <div class="status-meta">
              <div class="meta">
                <div class="meta-label">模式</div>
                <div class="meta-value" id="dash-mode">—</div>
              </div>
              <div class="meta">
                <div class="meta-label">节点</div>
                <div class="meta-value" id="dash-nodes">—</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div class="speed-pair">
        <section class="card speed-card speed-down-card">
          <div class="speed-top">
            <div class="speed-label"><span class="speed-ico">${icon('download', 15)}</span><span>下载</span></div>
            <span class="speed-peak" title="近期下载峰值"><span class="peak-word">峰值 </span><span class="peak-val" id="dash-peak-down">—</span></span>
          </div>
          <div class="speed-value"><span class="speed-num" id="dash-down">0</span><span class="speed-unit" id="dash-down-unit">B/s</span></div>
          <div class="speed-total">总计 <span id="dash-down-total">0 B</span></div>
          <div class="spark-wrap speed-spark-down" id="dash-spark-down">${speedChartSvg('dash-grad-down')}</div>
        </section>

        <section class="card speed-card speed-up-card">
          <div class="speed-top">
            <div class="speed-label"><span class="speed-ico">${icon('upload', 15)}</span><span>上传</span></div>
            <span class="speed-peak" title="近期上传峰值"><span class="peak-word">峰值 </span><span class="peak-val" id="dash-peak-up">—</span></span>
          </div>
          <div class="speed-value"><span class="speed-num" id="dash-up">0</span><span class="speed-unit" id="dash-up-unit">B/s</span></div>
          <div class="speed-total">总计 <span id="dash-up-total">0 B</span></div>
          <div class="spark-wrap speed-spark-up" id="dash-spark-up">${speedChartSvg('dash-grad-up')}</div>
        </section>
      </div>

      <section class="card span-6 mode-card">
        <div class="card-label">${icon('route', 16)} 出站模式</div>
        <div class="segmented" id="dash-mode-seg" role="group" aria-label="出站模式">
          <button type="button" data-mode="rule">${icon('route', 15)} 规则</button>
          <button type="button" data-mode="global">${icon('globe', 15)} 全局</button>
          <button type="button" data-mode="direct">${icon('arrowRight', 15)} 直连</button>
        </div>
      </section>

      <section class="card span-3 toggle-card">
        <div class="toggle-info">
          <div class="card-label">${icon('wifi', 16)} 允许局域网</div>
          <div class="toggle-sub" id="dash-allow-sub">已关闭</div>
        </div>
        <button class="toggle" id="dash-allow-toggle" type="button" role="switch" aria-checked="false" aria-label="允许局域网"></button>
      </section>

      <section class="card span-3 toggle-card">
        <div class="toggle-info">
          <div class="card-label">${icon('shield', 16)} TUN</div>
          <div class="toggle-sub" id="dash-tun-sub">已关闭</div>
        </div>
        <button class="toggle" id="dash-tun-toggle" type="button" role="switch" aria-checked="false" aria-label="TUN"></button>
      </section>

      <section class="card span-3 info-card">
        <div class="card-header">
          <div class="card-label">${icon('globe', 16)} API 地址</div>
          <div class="endpoint-actions">
            <button class="text-btn" id="dash-change-endpoint" type="button" aria-label="切换 API 地址" title="切换 API 地址">
              ${icon('sliders', 14)}<span>切换</span>
            </button>
            <button class="icon-btn subtle compact" id="dash-copy-endpoint" type="button" aria-label="复制 API 地址" title="复制 API 地址">
              ${icon('copy', 15)}
            </button>
          </div>
        </div>
        <div class="info-value" id="dash-endpoint">—</div>
        <div class="info-sub">Clash API</div>
      </section>

      <section class="card span-3 info-card ip-info-card">
        <div class="card-header">
          <div class="card-label">${icon('globe', 16)} <span>IP 信息</span></div>
          <div class="ip-card-actions">
            <button class="status-ip-source" id="dash-ip-source" type="button" title="切换 IP 查询 API" aria-label="切换 IP 查询 API">
              <span id="dash-ip-source-name">ip.sb</span>
              ${icon('sliders', 12)}
            </button>
            <button class="ip-copy-btn ip-refresh-btn" id="dash-ip-refresh" type="button" title="刷新 IP 信息" aria-label="刷新 IP 信息">${icon('refresh', 13)}</button>
          </div>
        </div>
        <div class="status-ip" id="dash-ip-info" title="数据来源：ip.sb">
          <span class="status-ip-values">
            <span class="status-ip-line">
              <span class="status-ip-family">IPv4</span>
              <span class="status-ip-value" id="dash-ip">—</span>
              <span class="status-ip-dot">·</span>
              <span class="status-isp" id="dash-isp">—</span>
              <button class="ip-copy-btn" id="dash-ip-copy-v4" type="button" title="复制 IPv4 地址" aria-label="复制 IPv4 地址" hidden>${icon('copy', 12)}</button>
            </span>
            <span class="status-ip-line">
              <span class="status-ip-family">IPv6</span>
              <span class="status-ip-value" id="dash-ip-v6">—</span>
              <span class="status-ip-dot">·</span>
              <span class="status-isp" id="dash-isp-v6">—</span>
              <button class="ip-copy-btn" id="dash-ip-copy-v6" type="button" title="复制 IPv6 地址" aria-label="复制 IPv6 地址" hidden>${icon('copy', 12)}</button>
            </span>
          </span>
        </div>
      </section>

      <section class="card span-3 info-card service-card">
        <div class="card-header">
          <div class="card-label">${icon('activity', 16)} 服务状态</div>
          <div class="service-head-actions">
            <button class="icon-btn subtle compact" id="dash-service-refresh" type="button" aria-label="刷新服务状态" title="刷新服务状态">
              ${icon('refresh', 15)}
            </button>
            <button class="icon-btn subtle compact" id="dash-service-more" type="button" aria-label="查看全部服务" title="查看全部服务">
              ${icon('chevronRight', 15)}
            </button>
          </div>
        </div>
        <div class="service-list" id="dash-service-list"></div>
      </section>

      <section class="card span-3 info-card">
        <div class="card-header">
          <div class="card-label">${icon('chip', 16)} 内存信息</div>
        </div>
        <div class="info-value" id="dash-memory">—</div>
        <div class="info-sub">进程 RSS</div>
        <div class="memory-bar"><span id="dash-memory-fill"></span></div>
      </section>

      <section class="card span-7 connections-card">
        <div class="card-header">
          <div class="card-label">${icon('connections', 16)} 实时连接</div>
          <button class="text-btn" type="button" data-nav="connections">查看全部 ${icon('chevronRight', 14)}</button>
        </div>
        <div class="conn-tabs" id="dash-conn-tabs"></div>
        <div class="conn-table">
          <div class="conn-head">
            <span>来源</span>
            <span>目标</span>
            <span>出口</span>
            <span>下载</span>
            <span>上传</span>
          </div>
          <div class="conn-rows" id="dash-conn-rows"></div>
        </div>
      </section>

      <section class="card span-5 groups-card">
        <div class="card-header">
          <div class="card-label">
            ${icon('layers', 16)} <span>代理组</span>
            <span class="count-badge" id="dash-group-count">0</span>
          </div>
          <button class="text-btn" type="button" data-nav="proxies">管理 ${icon('chevronRight', 14)}</button>
        </div>
        <div class="group-list" id="dash-groups"></div>
      </section>

    </div>`;

  const refs = {
    running: container.querySelector('#dash-running'),
    runningText: container.querySelector('#dash-running-text'),
    nodeAvatar: container.querySelector('#dash-node-avatar'),
    node: container.querySelector('#dash-node'),
    chips: container.querySelector('#dash-chips'),
    mode: container.querySelector('#dash-mode'),
    statusVersion: container.querySelector('#dash-status-version'),
    nodes: container.querySelector('#dash-nodes'),
    modeSeg: container.querySelector('#dash-mode-seg'),
    allowToggle: container.querySelector('#dash-allow-toggle'),
    allowSub: container.querySelector('#dash-allow-sub'),
    tunToggle: container.querySelector('#dash-tun-toggle'),
    tunSub: container.querySelector('#dash-tun-sub'),
    endpoint: container.querySelector('#dash-endpoint'),
    changeEndpoint: container.querySelector('#dash-change-endpoint'),
    copyEndpoint: container.querySelector('#dash-copy-endpoint'),
    serviceList: container.querySelector('#dash-service-list'),
    serviceMore: container.querySelector('#dash-service-more'),
    serviceRefresh: container.querySelector('#dash-service-refresh'),
    memory: container.querySelector('#dash-memory'),
    memoryFill: container.querySelector('#dash-memory-fill'),
    up: container.querySelector('#dash-up'),
    upUnit: container.querySelector('#dash-up-unit'),
    upTotal: container.querySelector('#dash-up-total'),
    down: container.querySelector('#dash-down'),
    downUnit: container.querySelector('#dash-down-unit'),
    downTotal: container.querySelector('#dash-down-total'),
    peakUp: container.querySelector('#dash-peak-up'),
    peakDown: container.querySelector('#dash-peak-down'),
    sparkUp: container.querySelector('#dash-spark-up'),
    sparkDown: container.querySelector('#dash-spark-down'),
    ipInfo: container.querySelector('#dash-ip-info'),
    ipSource: container.querySelector('#dash-ip-source'),
    ipRefresh: container.querySelector('#dash-ip-refresh'),
    ipSourceName: container.querySelector('#dash-ip-source-name'),
    ip: container.querySelector('#dash-ip'),
    isp: container.querySelector('#dash-isp'),
    ip6: container.querySelector('#dash-ip-v6'),
    isp6: container.querySelector('#dash-isp-v6'),
    ipCopy4: container.querySelector('#dash-ip-copy-v4'),
    ipCopy6: container.querySelector('#dash-ip-copy-v6'),
    connTabs: container.querySelector('#dash-conn-tabs'),
    connRows: container.querySelector('#dash-conn-rows'),
    groupCount: container.querySelector('#dash-group-count'),
    groups: container.querySelector('#dash-groups'),
  };

  let destroyed = false;
  let staticLoading = false;
  let modeBusy = false;
  let allowBusy = false;
  let reportedFailure = false;
  let serviceDrawer = null;
  let groupDrawer = null;
  let serviceResults = cachedServiceResults;
  let connectionFilter = 'all';
  let connectionSort = 'default';
  let previousConnectionSnapshot = new Map();
  let previousConnectionSnapshotAt = 0;
  let connectionRates = new Map();
  const serviceBusy = new Set();
  let ipInfo = ipSessionCache.info;
  let ipRevealed = false;
  let ipLoading = !ipSessionCache.info;
  let recentGroupSelection = null;
  let ipInfoController = null;
  let ipInfoRequest = 0;
  let lastExitKey = ipSessionCache.exitKey;
  let ipRetryTimer = null;
  let ipRetryCount = 0;
  let streamController = new AbortController();
  const initialConnSnap = readCache('connections');
  const initialTraffic = readCache('traffic');
  const upSamples = cachedUpSamples ? [...cachedUpSamples] : Array.from({ length: 60 }, () => Number(initialTraffic?.up) || 0);
  const downSamples = cachedDownSamples ? [...cachedDownSamples] : Array.from({ length: 60 }, () => Number(initialTraffic?.down) || 0);
  const data = {
    version: dashboardStaticCache.version ?? ctx.version ?? null,
    configs: dashboardStaticCache.configs ? { ...dashboardStaticCache.configs } : readCache('configs') ? { ...readCache('configs') } : null,
    proxies: dashboardStaticCache.proxies ? { ...dashboardStaticCache.proxies } : readCache('proxies') ? { ...readCache('proxies') } : {},
    connections: Array.isArray(initialConnSnap?.connections) ? initialConnSnap.connections : [],
    memory: Number(readCache('memory')) || Number(initialConnSnap?.memory) || 0,
    ping: dashboardStaticCache.ping,
    traffic: initialTraffic
      ? { ...initialTraffic }
      : {
          up: 0,
          down: 0,
          upTotal: Number(initialConnSnap?.uploadTotal) || 0,
          downTotal: Number(initialConnSnap?.downloadTotal) || 0,
        },
    trafficSeen: Boolean(initialTraffic),
  };

  function reportFailure(error) {
    if (isAbortError(error) || reportedFailure) return;
    reportedFailure = true;
    toast('面板与核心失去联系，正在重试…', 'error');
  }

  function setRunning(running) {
    refs.running.classList.toggle('stopped', !running);
    refs.runningText.textContent = running ? '运行中' : '离线';
  }

  function ispFromIpData(data) {
    const raw = String(
      data?.isp ||
        data?.organization ||
        data?.asn_organization ||
        data?.org ||
        data?.connection?.isp ||
        data?.connection?.org ||
        '',
    ).trim();
    return raw.replace(/^AS\d+\s+/i, '');
  }

  function normalizeIpInfo(data) {
    if (data && (data.v4 !== undefined || data.v6 !== undefined)) {
      const normalize = (record) => {
        const ip = String(record?.ip ?? '').trim();
        return ip ? { ip, isp: ispFromIpData(record) } : null;
      };
      return { v4: normalize(data.v4), v6: normalize(data.v6) };
    }
    const ip = String(data?.ip ?? '').trim();
    if (!ip) return { v4: null, v6: null };
    const record = { ip, isp: ispFromIpData(data) };
    return ip.includes(':') ? { v4: null, v6: record } : { v4: record, v6: null };
  }

  function renderIpInfo() {
    for (const [valueEl, ispEl, record, copyEl] of [
      [refs.ip, refs.isp, ipInfo?.v4, refs.ipCopy4],
      [refs.ip6, refs.isp6, ipInfo?.v6, refs.ipCopy6],
    ]) {
      const fullIp = String(record?.ip ?? '').trim();
      const clickable = Boolean(fullIp);
      const loading = !fullIp && ipLoading;
      valueEl.textContent = fullIp
        ? ipRevealed
          ? fullIp
          : maskIp(fullIp)
        : loading
          ? ''
          : '—';
      ispEl.textContent = record?.isp || (loading ? '' : '—');
      valueEl.classList.toggle('is-clickable', clickable);
      valueEl.classList.toggle('is-revealed', clickable && ipRevealed);
      valueEl.classList.toggle('is-loading', loading);
      ispEl.classList.toggle('is-loading', loading);
      valueEl.parentElement?.classList.toggle('is-loading', loading);
      copyEl.hidden = !(clickable && ipRevealed);
      valueEl.tabIndex = clickable ? 0 : -1;
      if (clickable) valueEl.setAttribute('role', 'button');
      else valueEl.removeAttribute('role');
      valueEl.title = clickable
        ? ipRevealed
          ? '点击隐藏完整 IP'
          : '点击查看完整 IP'
        : '';
    }
    const hasIp = Boolean(ipInfo?.v4?.ip || ipInfo?.v6?.ip);
    const providerLabel = orderedIpProviders()[0].label;
    refs.ipInfo.title = hasIp
      ? `数据来源：${providerLabel}`
      : '无法获取 IP 信息';
    refs.ipRefresh?.classList.toggle('is-spinning', ipLoading);
  }

  function toggleIpVisibility() {
    if (!ipInfo?.v4?.ip && !ipInfo?.v6?.ip) return;
    ipRevealed = !ipRevealed;
    renderIpInfo();
  }

  async function copyText(text) {
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        // HTTP pages or restricted contexts can reject the async clipboard API.
      }
    }
    const previousFocus = document.activeElement;
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '0';
    area.style.left = '-9999px';
    area.style.opacity = '0';
    document.body.append(area);
    try {
      area.focus();
      area.select();
      area.setSelectionRange(0, text.length);
      return document.execCommand('copy');
    } catch {
      return false;
    } finally {
      area.remove();
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
        previousFocus.focus();
      }
    }
  }

  async function copyIpAddress(family) {
    const ip = String(ipInfo?.[family]?.ip ?? '').trim();
    if (!ip) return;
    if (await copyText(ip)) {
      toast('已复制 IP 地址。', 'success', { duration: 1600 });
    } else {
      toast('当前浏览器不支持复制。', 'error');
    }
  }

  function renderIpSource() {
    const provider = orderedIpProviders()[0];
    refs.ipSourceName.textContent = provider.label;
  }

  function openIpSourceModal() {
    const current = orderedIpProviders()[0];
    const list = h('div', { class: 'ip-provider-list' });
    list.append(
      h('p', {
        class: 'ip-provider-hint',
        text: '选择首页 IP / ISP 信息的查询服务',
      }),
      ...IP_LOOKUP_PROVIDERS.map((provider) => {
        const selected = provider.id === current.id;
        return h(
          'button',
          {
            class: `ip-provider-option${selected ? ' selected' : ''}`,
            type: 'button',
            dataset: { ipProvider: provider.id },
            'aria-pressed': String(selected),
          },
          h('span', { class: 'ip-provider-radio' }),
          h(
            'span',
            { class: 'ip-provider-info' },
            h('span', { class: 'ip-provider-name', text: provider.label }),
            h('span', { class: 'ip-provider-detail', text: provider.detail }),
          ),
          selected
            ? h('span', { class: 'ip-provider-check', html: icon('check', 16) })
            : null,
        );
      }),
    );
    const modal = openModal({
      title: 'IP 查询 API',
      content: list,
      size: 'sm',
    });
    list.addEventListener('click', (event) => {
      const button = event.target.closest('[data-ip-provider]');
      if (!button) return;
      const id = button.dataset.ipProvider;
      if (!IP_LOOKUP_PROVIDERS.some((provider) => provider.id === id)) return;
      try {
      localStorage.setItem(IP_API_STORAGE_KEY, id);
    } catch {
      // The selected provider still applies to the current page.
    }
    modal.close();
    renderIpSource();
    ipInfo = null;
    ipSessionCache.info = null;
    ipSessionCache.fetchedAt = 0;
      ipRevealed = false;
      ipLoading = true;
      renderIpInfo();
      loadIpInfo({ force: true });
    });
  }

  async function closeStaleIpConnections(signal) {
    try {
      const snapshot = await ctx.api.connections({
        signal,
        timeout: 5000,
      });
      const connections = Array.isArray(snapshot?.connections) ? snapshot.connections : [];
      const isIpHost = (value) => {
        const host = String(value || '').toLowerCase().replace(/\.$/, '');
        return (
          host === 'ip.sb' ||
          host.endsWith('.ip.sb') ||
          host === 'ipinfo.io' ||
          host.endsWith('.ipinfo.io')
        );
      };
      const stale = connections.filter(
        (connection) =>
          isIpHost(connection?.metadata?.host) || isIpHost(connection?.metadata?.sniffHost),
      );
      await Promise.allSettled(
        stale.map((connection) =>
          ctx.api.closeConnection(connection.id, { signal, timeout: 4000 }),
        ),
      );
    } catch {
      // The IP lookup can still proceed if this cleanup call fails.
    }
  }

  function currentExitKey() {
    const mode = String(data.configs?.mode || 'rule').toLowerCase();
    const group = primaryGroup(data.proxies, mode);
    return `${mode}|${group?.now || ''}`;
  }

  async function loadIpInfo({ force = false } = {}) {
    if (destroyed) return;
    if (ipInfoController && !force) return;
    if (ipInfoController) ipInfoController.abort();
    if (
      !force &&
      ipSessionCache.info &&
      Date.now() - ipSessionCache.fetchedAt < IP_CACHE_TTL &&
      ipSessionCache.exitKey === currentExitKey()
    ) {
      ipInfo = ipSessionCache.info;
      lastExitKey = ipSessionCache.exitKey;
      ipLoading = false;
      renderIpInfo();
      return;
    }
    ipLoading = true;
    if (force) {
      ipRetryCount = 0;
      window.clearTimeout(ipRetryTimer);
      ipRetryTimer = null;
    }
    renderIpInfo();
    const requestId = ++ipInfoRequest;
    const controller = new AbortController();
    ipInfoController = controller;
    const timer = window.setTimeout(() => controller.abort(), 12_000);
    try {
      await closeStaleIpConnections(controller.signal);
      await wait(200, controller.signal).catch(() => {});
      const providers = orderedIpProviders();
      const v4Urls = [
        ...new Set([
          ...providers.flatMap((p) => p.v4),
          ...providers.flatMap((p) => p.fallback),
        ]),
      ];
      const v6Urls = [...new Set(providers.flatMap((p) => p.v6))];
      let resolvedCount = 0;
      const tasks = [
        raceFamily(v4Urls, 'v4', controller.signal).then((record) => {
          if (destroyed || requestId !== ipInfoRequest || !record) return;
          ipInfo = { ...(ipInfo || { v4: null, v6: null }), v4: record };
          resolvedCount += 1;
          renderIpInfo();
        }).catch(() => {}),
        raceFamily(v6Urls, 'v6', controller.signal).then((record) => {
          if (destroyed || requestId !== ipInfoRequest || !record) return;
          ipInfo = { ...(ipInfo || { v4: null, v6: null }), v6: record };
          resolvedCount += 1;
          renderIpInfo();
        }).catch(() => {}),
      ];
      await Promise.allSettled(tasks);
      if (resolvedCount === 0) throw new Error('IP lookup failed');
      if (!destroyed && requestId === ipInfoRequest) {
        ipLoading = false;
        ipRetryCount = 0;
        ipSessionCache.info = { ...ipInfo };
        ipSessionCache.exitKey = lastExitKey || currentExitKey();
        ipSessionCache.fetchedAt = Date.now();
        renderIpInfo();
      }
    } catch {
      if (!destroyed && requestId === ipInfoRequest) {
        if (!ipInfo) ipRevealed = false;
        else {
          ipLoading = false;
          renderIpInfo();
          return;
        }
        if (ipRetryCount < 2) {
          ipRetryCount += 1;
          ipLoading = true;
          window.clearTimeout(ipRetryTimer);
          ipRetryTimer = window.setTimeout(() => {
            ipRetryTimer = null;
            if (!destroyed) loadIpInfo();
          }, 2000);
        } else {
          ipLoading = false;
        }
        renderIpInfo();
      }
    } finally {
      window.clearTimeout(timer);
      if (requestId === ipInfoRequest) ipInfoController = null;
    }
  }

  function fetchIpCandidate(url, family, signal, timeoutMs = 5500) {
    const controller = new AbortController();
    const onAbort = () => controller.abort();
    if (signal?.aborted) controller.abort();
    else signal?.addEventListener('abort', onAbort, { once: true });
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    const sep = url.includes('?') ? '&' : '?';
    return fetch(`${url}${sep}_t=${Date.now()}`, {
      signal: controller.signal,
      cache: 'no-store',
    })
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .then((data) => {
        const ip = String(data?.ip ?? '').trim();
        if (!ip) throw new Error('empty ip');
        const isV6 = ip.includes(':');
        if (family === 'v6' ? !isV6 : isV6) throw new Error('family mismatch');
        return { ip, isp: ispFromIpData(data) };
      })
      .finally(() => {
        window.clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
      });
  }

  function raceFamily(urls, family, signal, timeoutMs = 8000) {
    const raceController = new AbortController();
    const onAbort = () => raceController.abort();
    if (signal.aborted) return Promise.reject(new Error('aborted'));
    signal.addEventListener('abort', onAbort, { once: true });
    const attempts = urls.map((url) =>
      fetchIpCandidate(url, family, raceController.signal).catch(() => null),
    );
    return new Promise((resolve, reject) => {
      let remaining = attempts.length;
      let settled = false;
      const timer = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(new Error('IP lookup timeout'));
      }, timeoutMs);
      for (const p of attempts) {
        p.then((value) => {
          if (settled) return;
          if (value != null) {
            settled = true;
            window.clearTimeout(timer);
            raceController.abort();
            resolve(value);
            return;
          }
          remaining -= 1;
          if (remaining === 0) {
            settled = true;
            window.clearTimeout(timer);
            reject(new Error('all candidates failed'));
          }
        });
      }
    }).finally(() => {
      signal.removeEventListener('abort', onAbort);
    });
  }

  function renderStatusCard() {
    const mode = String(data.configs?.mode || 'rule').toLowerCase();
    const groups = visibleGroups(data.proxies, mode);
    const group = primaryGroup(data.proxies, mode);
    const nodeName = group?.now || '';
    const node = data.proxies[nodeName];
    const nodeDelay = lastDelay(node) ?? lastDelay(group);
    const quality = qualityForDelay(nodeDelay);

    const exitKey = `${mode}|${nodeName}`;
    if (lastExitKey && exitKey !== lastExitKey) {
      ipLoading = true;
      ipRevealed = false;
      renderIpInfo();
      loadIpInfo({ force: true });
    }
    lastExitKey = exitKey;

    if (nodeName) {
      refs.node.textContent = displayNameFor(nodeName);
      refs.node.title = nodeName;
    } else if (mode === 'direct') {
      refs.node.textContent = 'DIRECT';
      refs.node.title = '直连流量';
    } else {
      refs.node.textContent = '核心已就绪';
      refs.node.title = '未选择代理组';
    }
    const avatarFlag = flagIconElement(nodeName || group?.name || mode);
    if (avatarFlag) {
      refs.nodeAvatar.replaceChildren(avatarFlag);
    } else {
      refs.nodeAvatar.textContent = initialsFor(nodeName || group?.name || mode);
    }
    refs.nodeAvatar.title = nodeName || group?.name || '';

    const badges = [];
    if (group) {
      const groupChip = chip(group.name, 'blue');
      groupChip.setAttribute('data-i18n-skip', 'true');
      badges.push(groupChip);
    }
    if (node?.type) badges.push(chip(node.type));
    if (nodeName || group) badges.push(chip(`质量 ${quality.label}`, quality.tone));
    if (badges.length === 0) badges.push(chip('暂无代理组'));
    refs.chips.replaceChildren(...badges);

    refs.mode.textContent = MODE_LABELS[mode] || mode;
    refs.statusVersion.textContent = data.version?.version
      ? `v${String(data.version.version).replace(/^v/, '')}`
      : '—';
    refs.statusVersion.title = `核心 ${refs.statusVersion.textContent}`;
    refs.nodes.textContent = formatNumber(countNodes(data.proxies));

    for (const button of refs.modeSeg.querySelectorAll('[data-mode]')) {
      button.classList.toggle('active', button.dataset.mode === mode);
    }

    refs.endpoint.textContent = ctx.settings.apiBase
      ? apiDisplay(ctx.settings.apiBase)
      : '—';
    refs.groups.title = groups.length ? `${groups.length} 个代理组` : '';
  }

  function activeServiceDefs() {
    return serviceDrawer ? ALL_SERVICES : PRIMARY_SERVICES;
  }

  function serviceGroupFor(service) {
    const mode = String(data.configs?.mode || 'rule').toLowerCase();
    if (mode === 'global') return primaryGroup(data.proxies, mode);
    const groups = Object.values(data.proxies ?? {}).filter(
      (group) =>
        Array.isArray(group?.all) && !group.hidden && group.name !== 'GLOBAL',
    );
    const names = [...(service.groups ?? []), ...RULE_FALLBACK_GROUPS];
    for (const name of names) {
      const group = groups.find(
        (item) =>
          String(item.name).toLowerCase() === String(name).toLowerCase(),
      );
      if (group) return group;
    }
    return primaryGroup(data.proxies, mode);
  }

  function serviceTargetNode(service) {
    if (!data.proxies || Object.keys(data.proxies).length === 0) return '';
    const mode = String(data.configs?.mode || 'rule').toLowerCase();
    if (mode === 'direct') return data.proxies.DIRECT ? 'DIRECT' : '';
    const group = serviceGroupFor(service);
    let name = group?.now || '';
    const seen = new Set();
    while (name && data.proxies[name]?.all && !seen.has(name) && seen.size < 8) {
      seen.add(name);
      name = data.proxies[name].now || '';
    }
    if (!name || !data.proxies[name] || Array.isArray(data.proxies[name].all)) {
      return '';
    }
    return name;
  }

  function serviceValueElement(result) {
    if (!result || result.state === 'idle') {
      return h('span', { class: 'service-value pending', text: '待检测' });
    }
    if (result.state === 'testing') {
      return h('span', { class: 'service-value testing', text: '检测中…' });
    }
    return h('span', {
      class: `service-value ${delayTone(result.delay)}`,
      text: delayLabel(result.delay),
    });
  }

  function serviceRow(service) {
    const iconNode = h('span', {
      class: 'service-icon brand',
      style: { background: service.color },
    });
    if (service.text) iconNode.textContent = service.text;
    else iconNode.innerHTML = brandIcon(service.brand, 14);
    return h(
      'div',
      { class: 'service-row' },
      iconNode,
      h('span', { class: 'service-name', text: service.name }),
      serviceValueElement(serviceResults[service.id]),
    );
  }

  function renderServices() {
    const apiClass =
      data.ping && data.ping <= 150 ? 'good' : data.ping ? 'warn' : '';
    const rows = [
      h(
        'div',
        { class: 'service-row' },
        h('span', { class: 'service-icon', html: icon('globe', 15) }),
        h('span', { class: 'service-name', text: 'API' }),
        h('span', {
          class: `service-value ${apiClass}`,
          text: data.ping ? `${data.ping} ms` : '—',
        }),
      ),
    ];
    for (const service of PRIMARY_SERVICES) rows.push(serviceRow(service));
    refs.serviceList.replaceChildren(...rows);
    refs.serviceMore.setAttribute('aria-expanded', String(Boolean(serviceDrawer)));
    renderServiceDrawer();
  }

  const SD_API_ITEM = { id: '__api__', name: 'API', isApi: true };
  const sdRowCache = new Map();

  function createSdRow(item) {
    const iconEl = item.isApi
      ? h('span', { class: 'sd-icon', html: icon('globe', 18) })
      : h('span', { class: 'sd-icon brand', style: { background: item.color } });
    if (!item.isApi) {
      if (item.text) iconEl.textContent = item.text;
      else iconEl.innerHTML = brandIcon(item.brand, 16);
    }
    const metaEl = h('span', { class: 'sd-meta' });
    const pillEl = h('span', { class: 'sd-pill' });
    const el = h(
      'div',
      { class: `sd-row${item.isApi ? ' is-api' : ''}` },
      iconEl,
      h('span', { class: 'sd-info' }, h('span', { class: 'sd-name', text: item.name }), metaEl),
      pillEl,
    );
    return { el, metaEl, pillEl, state: {} };
  }

  function updateSdRow(entry, item) {
    const s = entry.state;
    const metaText = item.isApi
      ? apiDisplay(ctx.settings.apiBase || '') || 'Core API'
      : serviceGroupFor(item)?.name || serviceTargetNode(item) || '—';
    if (s.meta !== metaText) {
      entry.metaEl.textContent = metaText;
      entry.metaEl.title = metaText;
      s.meta = metaText;
    }
    let mode;
    let cls;
    let text = '';
    if (item.isApi) {
      const ping = Number(data.ping) || 0;
      cls = `sd-pill${ping > 0 ? ' ' + delayTone(ping) : ''}`;
      text = ping > 0 ? `${ping} ms` : '—';
      mode = `text:${text}`;
    } else {
      const r = serviceResults[item.id];
      if (!r || r.state === 'idle') {
        cls = 'sd-pill';
        text = '待检测';
        mode = `text:${text}`;
      } else if (r.state === 'testing') {
        cls = 'sd-pill testing';
        mode = 'spin';
      } else {
        const d = Number(r.delay) || 0;
        cls = `sd-pill ${d > 0 ? delayTone(d) : 'bad'}`;
        text = delayLabel(d);
        mode = `text:${text}`;
      }
    }
    if (s.pillClass !== cls) {
      entry.pillEl.className = cls;
      s.pillClass = cls;
    }
    if (s.mode !== mode) {
      if (mode === 'spin') {
        entry.pillEl.replaceChildren(h('span', { class: 'mini-spinner' }));
      } else {
        entry.pillEl.textContent = text;
      }
      s.mode = mode;
    }
  }

  function renderServiceDrawer() {
    if (!serviceDrawer || destroyed) return;
    const drawer = serviceDrawer;
    const items = [SD_API_ITEM, ...ALL_SERVICES];
    if (!drawer.built) {
      const fragment = document.createDocumentFragment();
      for (const item of items) {
        const entry = createSdRow(item);
        sdRowCache.set(item.id, entry);
        fragment.append(entry.el);
      }
      drawer.body.replaceChildren(fragment);
      drawer.built = true;
    }
    for (const item of items) {
      const entry = sdRowCache.get(item.id);
      if (entry) updateSdRow(entry, item);
    }
    let ok = 0;
    let bad = 0;
    let testing = 0;
    for (const service of ALL_SERVICES) {
      const r = serviceResults[service.id];
      if (!r || r.state === 'idle') continue;
      if (r.state === 'testing') testing += 1;
      else if (Number(r.delay) > 0) ok += 1;
      else bad += 1;
    }
    const setCount = (el, value) => {
      const text = String(value);
      if (el.childNodes.length === 1 && el.firstChild.nodeType === 3) {
        if (el.firstChild.nodeValue !== text) el.firstChild.nodeValue = text;
      } else {
        el.textContent = text;
      }
    };
    setCount(drawer.statTotal, ALL_SERVICES.length);
    setCount(drawer.statOk, ok);
    setCount(drawer.statBad, bad);
    const targets = [
      ...new Set(
        ALL_SERVICES.map((service) => serviceTargetNode(service)).filter(Boolean),
      ),
    ];
    const baseText =
      targets.length === 0
        ? '等待核心返回代理信息'
        : targets.length === 1
          ? `检测节点：${displayNameFor(targets[0])}`
          : '按分流策略检测各服务';
    const nextTargetText = testing > 0 ? `${baseText} · 检测中 ${testing}` : baseText;
    if (drawer.target.dataset.raw !== nextTargetText) {
      drawer.target.textContent = nextTargetText;
      drawer.target.dataset.raw = nextTargetText;
    }
  }

  function openServiceDrawer() {
    if (serviceDrawer || destroyed) return;
    closeGroupDrawer({ immediate: true });
    const backdrop = h('div', { class: 'drawer-backdrop' });
    const panel = h('aside', {
      class: 'service-drawer',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': '服务状态',
    });
    const closeButton = h('button', {
      class: 'icon-btn subtle compact drawer-close-btn',
      type: 'button',
      'aria-label': '关闭服务状态',
      title: '关闭',
      html: icon('x', 19),
    });
    const refreshButton = h('button', {
      class: 'icon-btn subtle compact drawer-close-btn',
      type: 'button',
      'aria-label': '刷新服务状态',
      title: '刷新服务状态',
      html: icon('refresh', 18),
    });
    const target = h('div', { class: 'service-drawer-sub' });
    const body = h('div', { class: 'service-drawer-body' });
    const makeStat = (cls, label) => {
      const num = h('span', { class: 'sd-stat-num', text: '0' });
      return { el: h('div', { class: `sd-stat ${cls}` }, num, h('span', { class: 'sd-stat-label', text: label })), num };
    };
    const totalStat = makeStat('', '服务总数');
    const okStat = makeStat('good', '可用');
    const badStat = makeStat('bad', '超时');
    panel.append(
      h(
        'div',
        { class: 'service-drawer-head' },
        h(
          'div',
          { class: 'drawer-heading-box' },
          h('span', { class: 'drawer-head-icon', html: icon('activity', 20) }),
          h(
            'span',
            { class: 'drawer-head-text' },
            h('span', { class: 'drawer-head-title', text: '服务状态' }),
            h('span', { class: 'drawer-head-sub', text: `${ALL_SERVICES.length + 1} 项实时连通性` }),
          ),
        ),
        h('div', { class: 'service-drawer-actions' }, refreshButton, closeButton),
      ),
      h('div', { class: 'service-drawer-stats' }, totalStat.el, okStat.el, badStat.el),
      target,
      body,
    );
    const onKey = (event) => {
      if (event.key === 'Escape') closeServiceDrawer();
    };
    let spinTimer = null;
    closeButton.addEventListener('click', () => closeServiceDrawer());
    refreshButton.addEventListener('click', () => {
      refreshButton.classList.add('is-spinning');
      window.clearTimeout(spinTimer);
      spinTimer = window.setTimeout(() => {
        refreshButton.classList.remove('is-spinning');
      }, 1600);
      refreshServices();
      loadStatic();
    });
    backdrop.addEventListener('click', () => closeServiceDrawer());
    document.addEventListener('keydown', onKey);
    document.body.append(backdrop, panel);
    document.body.classList.add('drawer-open');
    serviceDrawer = {
      backdrop,
      panel,
      body,
      target,
      onKey,
      spinTimer,
      built: false,
      statTotal: totalStat.num,
      statOk: okStat.num,
      statBad: badStat.num,
      clearTimers: () => window.clearTimeout(spinTimer),
    };
    renderServices();
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (serviceDrawer?.panel !== panel) return;
        backdrop.classList.add('open');
        panel.classList.add('open');
      });
    });
    closeButton.focus();
    syncServiceStatus();
  }

  function closeServiceDrawer({ immediate = false } = {}) {
    if (!serviceDrawer) return;
    const drawer = serviceDrawer;
    serviceDrawer = null;
    drawer.clearTimers?.();
    document.removeEventListener('keydown', drawer.onKey);
    if (!groupDrawer) document.body.classList.remove('drawer-open');
    const remove = () => {
      drawer.backdrop.remove();
      drawer.panel.remove();
    };
    if (immediate) {
      remove();
    } else {
      drawer.backdrop.classList.remove('open');
      drawer.panel.classList.remove('open');
      window.setTimeout(remove, 470);
    }
    if (!destroyed) renderServices();
  }

  async function testService(service, { force = false } = {}) {
    if (destroyed) return;
    const target = serviceTargetNode(service);
    if (!target || serviceBusy.has(service.id)) return;
    const existing = serviceResults[service.id];
    if (
      !force &&
      existing &&
      existing.target === target &&
      (existing.state === 'testing' || existing.state === 'done')
    ) {
      return;
    }
    serviceBusy.add(service.id);
    serviceResults[service.id] = {
      state: 'testing',
      delay: existing?.delay ?? null,
      target,
    };
    renderServices();
    try {
      const delay = await ctx.api.delay(target, {
        url: service.url,
        timeout: 5000,
      });
      if (!destroyed && serviceTargetNode(service) === target) {
        serviceResults[service.id] = {
          state: 'done',
          delay: Number.isFinite(delay) ? delay : 0,
          target,
        };
      }
    } catch (error) {
      if (
        !destroyed &&
        serviceTargetNode(service) === target &&
        !isAbortError(error)
      ) {
        serviceResults[service.id] = { state: 'done', delay: 0, target };
      }
    } finally {
      serviceBusy.delete(service.id);
      if (!destroyed) {
        const runServiceDom = () => {
          if (destroyed) return;
          renderServices();
          if (serviceTargetNode(service) !== target) syncServiceStatus();
        };
        if (!ctx.deferDuringTransition?.(runServiceDom, 'dash:serviceResults')) runServiceDom();
      }
    }
  }

  function syncServiceStatus() {
    if (destroyed) return;
    for (const service of activeServiceDefs()) {
      const target = serviceTargetNode(service);
      const result = serviceResults[service.id];
      if (!target) {
        if (result) delete serviceResults[service.id];
        continue;
      }
      if (
        result &&
        result.target === target &&
        (result.state === 'testing' || result.state === 'done')
      ) {
        continue;
      }
      testService(service);
    }
    renderServices();
  }

  function refreshServices() {
    if (destroyed) return;
    for (const service of activeServiceDefs()) {
      testService(service, { force: true });
    }
    renderServices();
  }

  function renderConfigControls() {
    const configs = data.configs;
    const allow = Boolean(configs?.['allow-lan']);
    const tun = Boolean(configs?.tun?.enable);
    refs.allowToggle.classList.toggle('on', allow);
    refs.allowToggle.setAttribute('aria-checked', String(allow));
    refs.allowToggle.setAttribute('aria-label', allow ? '关闭允许局域网' : '开启允许局域网');
    refs.allowSub.textContent = allow ? '已开启' : '已关闭';
    refs.tunToggle.classList.toggle('on', tun);
    refs.tunToggle.setAttribute('aria-checked', String(tun));
    refs.tunToggle.setAttribute('aria-label', tun ? 'TUN 已开启，只读' : 'TUN 已关闭，只读');
    refs.tunSub.textContent = `${tun ? '已开启' : '已关闭'} · 只读`;
    refs.tunToggle.disabled = true;
    refs.tunToggle.title = configs?.tun
      ? 'TUN 由核心配置控制，不能在此切换'
      : '当前核心未报告 TUN 状态';
    refs.allowToggle.disabled = !configs;
  }

  function renderMemory() {
    const bytes = Number(data.memory) || 0;
    refs.memory.textContent = bytes > 0 ? formatBytes(bytes) : '—';
    refs.memory.title = bytes > 0 ? `${formatBytes(bytes)} 常驻内存` : '';
    const percent = bytes > 0 ? Math.min(100, Math.max(2, (bytes / (512 * 1024 * 1024)) * 100)) : 0;
    refs.memoryFill.style.width = `${percent}%`;
  }

  function renderTraffic() {
    const { up, down, upTotal, downTotal } = data.traffic;
    const [upNum, upUnit] = splitSpeedParts(up);
    const [downNum, downUnit] = splitSpeedParts(down);
    setDashText(refs.up, upNum);
    setDashText(refs.upUnit, upUnit);
    setDashText(refs.down, downNum);
    setDashText(refs.downUnit, downUnit);
    setDashText(refs.upTotal, formatBytes(upTotal));
    setDashText(refs.downTotal, formatBytes(downTotal));
    setDashText(refs.peakUp, upSamples.length ? formatSpeed(Math.max(...upSamples)) : '—');
    setDashText(refs.peakDown, downSamples.length ? formatSpeed(Math.max(...downSamples)) : '—');
    updateSpeedChart(refs.sparkUp, upSamples);
    updateSpeedChart(refs.sparkDown, downSamples);
  }

  const dashRowPool = new Map();
  let dashEmptyNode = null;

  function setDashText(el, value) {
    if (!el) return;
    const str = String(value ?? '');
    if (el.textContent === str) return;
    if (el.childNodes.length === 1 && el.firstChild.nodeType === 3) {
      el.firstChild.nodeValue = str;
    } else {
      el.textContent = str;
    }
  }

  function createDashRow(connection) {
    const sourceEl = h('span', { class: 'conn-app' });
    const protoEl = h('span', { class: 'conn-proto' });
    const targetEl = h('div', { class: 'conn-target' });
    const exitNameEl = h('span', { class: 'conn-exit-name' });
    const flagSlot = h('span', { style: { display: 'contents' } });
    const exitEl = h('div', { class: 'conn-exit' }, flagSlot, exitNameEl);
    const downTotalEl = h('span', { class: 'conn-traffic-total' });
    const downRateEl = h('span', { class: 'conn-traffic-rate' });
    const downCell = h('div', { class: 'conn-mono conn-traffic-cell' }, downTotalEl, downRateEl);
    const upTotalEl = h('span', { class: 'conn-traffic-total' });
    const upRateEl = h('span', { class: 'conn-traffic-rate' });
    const upCell = h('div', { class: 'conn-mono conn-traffic-cell' }, upTotalEl, upRateEl);
    const row = h(
      'div',
      { class: 'conn-row' },
      h('div', { class: 'conn-source' }, sourceEl, protoEl),
      targetEl,
      exitEl,
      downCell,
      upCell,
    );
    return { el: row, sourceEl, protoEl, targetEl, flagSlot, exitEl, exitNameEl, downTotalEl, downRateEl, downCell, upTotalEl, upRateEl, upCell, state: {} };
  }

  function updateDashRow(entry, connection) {
    const metadata = connection?.metadata ?? {};
    const s = entry.state;
    const source = metadata.process || metadata.sourceIP || '未知';
    const network = String(metadata.network || metadata.type || 'tcp').toUpperCase();
    const target = connectionTarget(connection);
    const exit = connectionExit(connection);
    const rate = connectionRates.get(String(connection.id)) || {
      download: 0,
      upload: 0,
    };
    setDashText(entry.sourceEl, source);
    setDashText(entry.protoEl, network);
    setDashText(entry.targetEl, target);
    if (s.target !== target) {
      entry.targetEl.title = target;
      s.target = target;
    }
    if (s.exit !== exit) {
      const flag = flagIconElement(exit, { className: 'conn-flag' });
      entry.flagSlot.replaceChildren(...(flag ? [flag] : []));
      setDashText(entry.exitNameEl, displayNameFor(exit));
      entry.exitEl.title = (connection?.chains ?? []).join(' → ') || 'DIRECT';
      s.exit = exit;
    }
    setDashText(entry.downTotalEl, formatBytes(connection?.download));
    setDashText(entry.downRateEl, formatSpeed(rate.download));
    setDashText(entry.upTotalEl, formatBytes(connection?.upload));
    setDashText(entry.upRateEl, formatSpeed(rate.upload));
    const downTitle = `累计下载 ${formatBytes(connection?.download)} · 当前速度 ${formatSpeed(rate.download)}`;
    const upTitle = `累计上传 ${formatBytes(connection?.upload)} · 当前速度 ${formatSpeed(rate.upload)}`;
    if (s.downTitle !== downTitle) {
      entry.downCell.title = downTitle;
      s.downTitle = downTitle;
    }
    if (s.upTitle !== upTitle) {
      entry.upCell.title = upTitle;
      s.upTitle = upTitle;
    }
  }

  let tabButtons = null;
  function renderTabs() {
    const connections = data.connections ?? [];
    const tcp = connections.filter((connection) => connection?.metadata?.network === 'tcp').length;
    const udp = connections.filter((connection) => connection?.metadata?.network === 'udp').length;
    if (!tabButtons) {
      const makeFilter = (value) => h('button', {
        type: 'button',
        dataset: { connFilter: value },
      });
      const makeSort = (value) => h('button', {
        type: 'button',
        dataset: { connSort: value },
      });
      tabButtons = {
        all: makeFilter('all'),
        tcp: makeFilter('tcp'),
        udp: makeFilter('udp'),
        sortDown: makeSort('download'),
        sortUp: makeSort('upload'),
        spacer: h('span', { class: 'conn-tab-spacer' }),
      };
      refs.connTabs.replaceChildren(
        tabButtons.all,
        tabButtons.tcp,
        tabButtons.udp,
        tabButtons.spacer,
        tabButtons.sortDown,
        tabButtons.sortUp,
      );
    }
    tabButtons.all.className = `conn-tab${connectionFilter === 'all' ? ' active' : ''}`;
    tabButtons.tcp.className = `conn-tab${connectionFilter === 'tcp' ? ' active' : ''}`;
    tabButtons.udp.className = `conn-tab${connectionFilter === 'udp' ? ' active' : ''}`;
    tabButtons.sortDown.className = `conn-tab sort${connectionSort === 'download' ? ' active' : ''}`;
    tabButtons.sortUp.className = `conn-tab sort${connectionSort === 'upload' ? ' active' : ''}`;
    setDashText(tabButtons.all, `${formatNumber(connections.length)} 活跃`);
    setDashText(tabButtons.tcp, `${formatNumber(tcp)} TCP`);
    setDashText(tabButtons.udp, `${formatNumber(udp)} UDP`);
    setDashText(tabButtons.sortDown, '↓ 下载');
    setDashText(tabButtons.sortUp, '↑ 上传');
  }

  function renderConnections() {
    renderTabs();
    let connections = (data.connections ?? []).filter((connection) => {
      if (connectionFilter === 'all') return true;
      return String(connection?.metadata?.network || '').toLowerCase() === connectionFilter;
    });
    if (connectionSort !== 'default') {
      const field = connectionSort === 'upload' ? 'upload' : 'download';
      connections = [...connections].sort(
        (a, b) => (Number(b?.[field]) || 0) - (Number(a?.[field]) || 0),
      );
    }
    if (connections.length === 0) {
      if (!dashEmptyNode) {
        dashEmptyNode = emptyState('connections', '暂无活跃连接', '客户端产生流量后会显示在这里。');
      }
      if (refs.connRows.firstElementChild !== dashEmptyNode || refs.connRows.childElementCount !== 1) {
        refs.connRows.replaceChildren(dashEmptyNode);
      }
      return;
    }
    const activeIds = new Set(connections.map((connection) => String(connection.id)));
    for (const key of dashRowPool.keys()) {
      if (!activeIds.has(key)) dashRowPool.delete(key);
    }
    const els = connections.map((connection) => {
      const id = String(connection.id);
      let entry = dashRowPool.get(id);
      if (!entry) {
        entry = createDashRow(connection);
        dashRowPool.set(id, entry);
      }
      updateDashRow(entry, connection);
      return entry.el;
    });
    const currentChildren = [...refs.connRows.children];
    const sameOrder =
      currentChildren.length === els.length &&
      els.every((el, index) => currentChildren[index] === el);
    if (!sameOrder) {
      const fragment = document.createDocumentFragment();
      for (const el of els) fragment.append(el);
      refs.connRows.replaceChildren(fragment);
    }
  }

  const dashGroupRowPool = new Map();
  let dashGroupEmptyNode = null;

  function createDashGroupRow(group) {
    const row = h('button', {
      class: 'group-row',
      type: 'button',
      dataset: { groupSelect: group.name },
    });
    row.append(
      groupIconElement(group, { size: 18 }),
      h(
        'span',
        { class: 'group-info' },
        h('span', { class: 'group-name', text: group.name, 'data-i18n-skip': 'true' }),
        h('span', { class: 'group-now' }),
      ),
      h('span', { class: 'group-chevron', html: icon('chevronRight', 16) }),
    );
    row.dataset.iconSig = String(group.icon || '');
    return row;
  }

  function updateDashGroupRow(row, group) {
    const iconSig = String(group.icon || '');
    if (row.dataset.iconSig !== iconSig) {
      row.dataset.iconSig = iconSig;
      row.querySelector('.group-avatar')?.replaceWith(groupIconElement(group, { size: 18 }));
    }
    const nameEl = row.querySelector('.group-name');
    if (nameEl && nameEl.textContent !== group.name) nameEl.textContent = group.name;
    const nowKey = String(group.now || '');
    if (row.dataset.nowSig !== nowKey) {
      row.dataset.nowSig = nowKey;
      const now = group.now || '—';
      const nowLabel = group.now ? displayNameFor(group.now) : now;
      const nowEl = row.querySelector('.group-now');
      if (nowEl) {
        nowEl.replaceChildren(
          ...[
            group.now ? flagIconElement(now, { className: 'group-flag' }) : null,
            h('span', { text: nowLabel }),
          ].filter(Boolean),
        );
      }
    }
    const title = `切换 ${group.name}`;
    if (row.title !== title) row.title = title;
  }

  function renderGroups() {
    const groups = visibleGroups(data.proxies, data.configs?.mode);
    refs.groupCount.textContent = formatNumber(groups.length);
    if (groups.length === 0) {
      if (!dashGroupEmptyNode) {
        dashGroupEmptyNode = emptyState(
          'layers',
          '暂无代理组',
          '在配置文件中添加策略组后即可在这里切换节点。',
        );
      }
      if (refs.groups.childElementCount !== 1 || refs.groups.firstElementChild !== dashGroupEmptyNode) {
        refs.groups.replaceChildren(dashGroupEmptyNode);
      }
      return;
    }
    const activeNames = new Set(groups.map((group) => group.name));
    for (const key of dashGroupRowPool.keys()) {
      if (!activeNames.has(key)) dashGroupRowPool.delete(key);
    }
    const els = groups.map((group) => {
      let row = dashGroupRowPool.get(group.name);
      if (!row) {
        row = createDashGroupRow(group);
        dashGroupRowPool.set(group.name, row);
      }
      updateDashGroupRow(row, group);
      return row;
    });
    const currentChildren = [...refs.groups.children];
    const sameOrder =
      currentChildren.length === els.length &&
      els.every((el, index) => currentChildren[index] === el);
    if (!sameOrder) {
      const fragment = document.createDocumentFragment();
      for (const el of els) fragment.append(el);
      refs.groups.replaceChildren(fragment);
    }
  }

  function groupIsSelectable(group) {
    return group?.type === 'Selector' || Object.prototype.hasOwnProperty.call(group ?? {}, 'fixed');
  }

  function groupKindLabel(type) {
    const labels = {
      Selector: '手动选择',
      URLTest: '自动测速',
      Fallback: '故障转移',
      LoadBalance: '负载均衡',
      Smart: '智能选择',
      Relay: '链式代理',
    };
    return labels[type] || String(type || '代理组');
  }

  function openGroupDrawer(groupName) {
    if (destroyed) return;
    const group = data.proxies[groupName];
    if (!group || !Array.isArray(group.all)) return;
    closeGroupDrawer({ immediate: true });
    closeServiceDrawer({ immediate: true });

    const backdrop = h('div', { class: 'drawer-backdrop' });
    const panel = h('aside', {
      class: 'group-drawer',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': `切换 ${group.name}`,
    });
    const closeButton = h('button', {
      class: 'icon-btn subtle compact drawer-close-btn',
      type: 'button',
      'aria-label': '关闭代理组选择',
      title: '关闭',
      html: icon('x', 19),
    });
    const subNowLabel = h('span');
    const subNowValue = h('span', { 'data-i18n-skip': 'true' });
    const subNow = h('div', { class: 'group-drawer-sub' }, subNowLabel, subNowValue);
    const drawerCaps = h('div', { class: 'cap-badges drawer-cap-row' });

    function syncDrawerCaps() {
      const tags = proxyCapabilityTags(data.proxies[group.name] || group);
      const sig = tags.map((t) => t.label + t.tone).join('|');
      if (drawerCaps.dataset.sig === sig) return;
      drawerCaps.dataset.sig = sig;
      drawerCaps.replaceChildren(
        ...tags.map((tag) => h('span', { class: `cap-tag cap-${tag.tone}`, text: tag.label })),
      );
    }
    const searchInput = h('input', {
      type: 'search',
      placeholder: '搜索节点',
      autocomplete: 'off',
      spellcheck: 'false',
    });
    const testButton = h('button', {
      class: 'group-drawer-test-btn',
      type: 'button',
      title: '测试组内节点延迟',
      'aria-label': '测试组内节点延迟',
      html: `${icon('activity', 15)}<span>测速</span>`,
    });
    const body = h('div', { class: 'group-drawer-body' });
    panel.classList.add('proxy-density-scope');

    let drawerDensity = 'standard';
    try {
      const saved = localStorage.getItem('concord.dashboard.proxies.density');
      if (['relaxed', 'standard', 'compact'].includes(saved)) drawerDensity = saved;
    } catch {}
    const drawerDensitySwitch = h(
      'div',
      { class: 'proxy-density-switch', role: 'group', 'aria-label': '抽屉节点布局密度' },
      h('button', { type: 'button', dataset: { drawerDensity: 'relaxed' }, text: '宽松' }),
      h('button', { type: 'button', dataset: { drawerDensity: 'standard' }, text: '标准' }),
      h('button', { type: 'button', dataset: { drawerDensity: 'compact' }, text: '紧凑' }),
    );
    const drawerDensityBar = h(
      'div',
      { class: 'drawer-density-bar' },
      h('span', { class: 'drawer-density-label', text: '布局' }),
      drawerDensitySwitch,
    );

    function applyDrawerDensity(value, broadcast = false) {
      drawerDensity = ['relaxed', 'standard', 'compact'].includes(value) ? value : 'standard';
      panel.dataset.density = drawerDensity;
      for (const btn of drawerDensitySwitch.querySelectorAll('[data-drawer-density]')) {
        const active = btn.dataset.drawerDensity === drawerDensity;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-pressed', String(active));
      }
      if (broadcast) {
        try {
          localStorage.setItem('concord.dashboard.proxies.density', drawerDensity);
        } catch {}
        window.dispatchEvent(new CustomEvent('concord:proxy-density', { detail: { density: drawerDensity } }));
      }
    }

    function onExternalDensityChange(event) {
      const next = event.detail?.density;
      if (!alive || !next || next === drawerDensity) return;
      applyDrawerDensity(next, false);
    }

    drawerDensitySwitch.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-drawer-density]');
      if (btn) applyDrawerDensity(btn.dataset.drawerDensity, true);
    });
    window.addEventListener('concord:proxy-density', onExternalDensityChange);

    const emptyHint = h('div', {
      class: 'geo-empty',
      hidden: true,
      text: '没有匹配的节点。',
    });
    const current = () => data.proxies[group.name]?.now || '';
    const selectable = groupIsSelectable(group);
    const members = [...group.all];
    const itemMap = new Map();
    const delayMap = new Map();
    const testingSet = new Set();
    let selectingName = null;
    let testing = false;
    let alive = true;

    function createGroupItem(name) {
      const member = data.proxies[name];
      const avatarBox = h('span', { class: 'group-drawer-avatar' });
      if (Array.isArray(member?.all)) {
        avatarBox.append(groupIconElement(member, { size: 20 }));
      } else {
        const flag = flagIconElement(name, { className: 'group-drawer-flag' });
        avatarBox.append(flag || h('span', { class: 'group-drawer-initial', text: initialsFor(name) }));
      }
      const nameEl = h('span', { class: 'group-drawer-name', text: displayNameFor(name), title: name });
      const typeEl = h('span', {
        class: 'group-drawer-type',
        text: member?.type || (Array.isArray(member?.all) ? '代理组' : '节点'),
      });
      const delayEl = h('span', { class: 'gd-delay', text: '—' });
      const checkEl = h('span', { class: 'group-drawer-check hidden-check', html: icon('check', 13) });
      const item = h(
        'button',
        {
          class: 'group-drawer-item',
          type: 'button',
          dataset: { member: name },
          title: name,
          disabled: !selectable,
        },
        avatarBox,
        h('span', { class: 'group-drawer-info' }, nameEl, typeEl),
        h('span', { class: 'group-drawer-side' }, delayEl, checkEl),
      );
      return { item, delayEl, checkEl, state: {} };
    }

    function syncDelayEl(entry, name) {
      const s = entry.state;
      const member = data.proxies[name];
      if (testingSet.has(name)) {
        if (s.delayMode !== 'spin') {
          entry.delayEl.className = 'gd-delay';
          entry.delayEl.replaceChildren(h('span', { class: 'mini-spinner' }));
          s.delayMode = 'spin';
        }
        return;
      }
      const d = delayMap.has(name) ? delayMap.get(name) : lastDelay(member);
      const value = d == null ? null : Number(d);
      const text = delayLabel(value);
      const cls = `gd-delay${value != null ? ' ' + delayTone(value) : ''}`;
      if (s.delayClass !== cls) {
        entry.delayEl.className = cls;
        s.delayClass = cls;
      }
      const mode = `txt:${text}`;
      if (s.delayMode !== mode) {
        entry.delayEl.textContent = text;
        s.delayMode = mode;
      }
    }

    function applyFilter() {
      const q = searchInput.value.trim().toLowerCase();
      let shown = 0;
      for (const [name, entry] of itemMap) {
        const member = data.proxies[name];
        const haystack = `${name} ${displayNameFor(name)} ${member?.type || ''}`.toLowerCase();
        const match = !q || haystack.includes(q);
        entry.item.hidden = !match;
        if (match) shown += 1;
      }
      emptyHint.hidden = shown > 0;
    }

    function sync() {
      if (!alive) return;
      const now = current();
      const labelText = now ? '当前：' : '当前未选择节点';
      const valueText = now ? displayNameFor(now) : '';
      if (subNow.dataset.raw !== `${labelText}|${valueText}`) {
        subNowLabel.textContent = labelText;
        subNowValue.textContent = valueText;
        subNow.dataset.raw = `${labelText}|${valueText}`;
      }
      syncDrawerCaps();
      for (const name of members) {
        const entry = itemMap.get(name);
        if (!entry) continue;
        const selected = now === name;
        const rowClass = `group-drawer-item${selected ? ' selected' : ''}${selectable ? '' : ' readonly'}${selectingName === name ? ' is-selecting' : ''}`;
        if (entry.item.className !== rowClass) entry.item.className = rowClass;
        entry.item.disabled = !selectable || selectingName !== null;
        entry.checkEl.classList.toggle('hidden-check', !selected);
        syncDelayEl(entry, name);
      }
      applyFilter();
    }

    const fragment = document.createDocumentFragment();
    for (const name of members) {
      const entry = createGroupItem(name);
      itemMap.set(name, entry);
      fragment.append(entry.item);
    }
    fragment.append(emptyHint);
    body.append(fragment);

    panel.append(
      h(
        'div',
        { class: 'group-drawer-head' },
        h(
          'div',
          { class: 'drawer-heading-box' },
          h('span', { class: 'drawer-head-icon', html: '' }),
          h(
            'span',
            { class: 'drawer-head-text' },
            h('span', { class: 'drawer-head-title', text: group.name, title: group.name, 'data-i18n-skip': 'true' }),
            h('span', {
              class: 'drawer-head-sub',
              text: `${groupKindLabel(group.type)} · ${group.all.length} 个节点`,
            }),
          ),
        ),
        closeButton,
      ),
      subNow,
      drawerCaps,
      h(
        'div',
        { class: 'group-drawer-tools' },
        h('label', { class: 'group-drawer-search' }, h('span', { class: 'group-search-icon', html: icon('search', 14) }), searchInput),
        testButton,
      ),
      drawerDensityBar,
      body,
    );
    panel.querySelector('.drawer-head-icon').append(groupIconElement(group, { size: 22 }));

    const onKey = (event) => {
      if (event.key === 'Escape' && groupDrawer?.panel === panel) closeGroupDrawer();
    };
    closeButton.addEventListener('click', () => closeGroupDrawer());
    backdrop.addEventListener('click', () => closeGroupDrawer());
    searchInput.addEventListener('input', () => {
      applyFilter();
    });
    testButton.addEventListener('click', async () => {
      if (testing || !alive) return;
      testing = true;
      testButton.disabled = true;
      testButton.innerHTML = `<span class="mini-spinner"></span><span>测速中…</span>`;
      const url = ctx.testUrl || group.testUrl || DEFAULT_TEST_URL;
      for (const name of members) testingSet.add(name);
      sync();
      await Promise.all(
        members.map(async (name) => {
          try {
            const member = data.proxies[name];
            if (Array.isArray(member?.all)) {
              await ctx.api.groupDelay(name, { url, timeout: 5000 });
            } else {
              const d = await ctx.api.delay(name, { url, timeout: 5000 });
              delayMap.set(name, Number.isFinite(d) ? d : 0);
            }
          } catch {
            if (!Array.isArray(data.proxies[name]?.all)) delayMap.set(name, 0);
          } finally {
            testingSet.delete(name);
            if (alive) {
              const entry = itemMap.get(name);
              if (entry) syncDelayEl(entry, name);
            }
          }
        }),
      );
      testing = false;
      if (alive) {
        testButton.disabled = false;
        testButton.innerHTML = `${icon('activity', 15)}<span>测速</span>`;
      }
    });
    body.addEventListener('click', async (event) => {
      const button = event.target.closest('[data-member]');
      if (!button || !selectable || selectingName || !alive) return;
      const name = button.dataset.member;
      if (current() === name) return;
      selectingName = name;
      sync();
      try {
        await ctx.api.selectProxy(group.name, name);
        if (!alive) return;
        group.now = name;
        recentGroupSelection = { name: group.name, node: name, at: Date.now() };
        renderStatic();
        toast(`已选择 ${displayNameFor(name)}。`, 'success', { duration: 1600 });
      } catch (error) {
        toast(error?.message || '无法切换节点。', 'error');
      } finally {
        selectingName = null;
        if (alive) sync();
      }
    });
    document.addEventListener('keydown', onKey);
    document.body.append(backdrop, panel);
    document.body.classList.add('drawer-open');
    groupDrawer = {
      backdrop,
      panel,
      onKey,
      sync: () => sync(),
      dispose: () => {
        alive = false;
        window.removeEventListener('concord:proxy-density', onExternalDensityChange);
      },
    };
    applyDrawerDensity(drawerDensity, false);
    sync();
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (!groupDrawer || groupDrawer.panel !== panel) return;
        backdrop.classList.add('open');
        panel.classList.add('open');
      });
    });
    closeButton.focus();
  }

  function closeGroupDrawer({ immediate = false } = {}) {
    if (!groupDrawer) return;
    const drawer = groupDrawer;
    groupDrawer = null;
    drawer.dispose?.();
    document.removeEventListener('keydown', drawer.onKey);
    if (!serviceDrawer) document.body.classList.remove('drawer-open');
    const remove = () => {
      drawer.backdrop.remove();
      drawer.panel.remove();
    };
    if (immediate) {
      remove();
    } else {
      drawer.backdrop.classList.remove('open');
      drawer.panel.classList.remove('open');
      window.setTimeout(remove, 470);
    }
  }

  function renderStatic() {
    setRunning(Boolean(data.version));
    renderStatusCard();
    renderServices();
    renderConfigControls();
    renderMemory();
    renderGroups();
    renderServiceDrawer();
    if (groupDrawer) groupDrawer.sync?.();
  }

  function renderConnectionSnapshot(snapshot) {
    if (snapshot && typeof snapshot === 'object') writeCache('connections', snapshot);
    if (Number(snapshot?.memory) > 0) writeCache('memory', Number(snapshot.memory));
    const connections = Array.isArray(snapshot?.connections) ? snapshot.connections : [];
    const now = Date.now();
    const nextSnapshot = new Map();
    const nextRates = new Map();
    const seconds = previousConnectionSnapshotAt
      ? (now - previousConnectionSnapshotAt) / 1000
      : 0;
    for (const connection of connections) {
      const id = String(connection.id);
      const download = Number(connection.download) || 0;
      const upload = Number(connection.upload) || 0;
      nextSnapshot.set(id, { download, upload });
      if (seconds > 0) {
        const previous = previousConnectionSnapshot.get(id);
        if (previous) {
          nextRates.set(id, {
            download: Math.max(0, (download - previous.download) / seconds),
            upload: Math.max(0, (upload - previous.upload) / seconds),
          });
        }
      }
    }
    previousConnectionSnapshot = nextSnapshot;
    previousConnectionSnapshotAt = now;
    connectionRates = nextRates;
    data.connections = connections;
    data.traffic.upTotal = Number(snapshot?.uploadTotal) || data.traffic.upTotal;
    data.traffic.downTotal = Number(snapshot?.downloadTotal) || data.traffic.downTotal;
    if (!data.memory) data.memory = Number(snapshot?.memory) || 0;
    const runConnDom = () => {
      if (destroyed) return;
      renderConnections();
      renderMemory();
      renderTraffic();
    };
    if (!ctx.deferDuringTransition?.(runConnDom, 'dash:connSnap')) runConnDom();
  }

  async function loadStatic() {
    if (staticLoading || destroyed || !ctx.api) return;
    staticLoading = true;
    const started = performance.now();
    try {
      const results = await Promise.allSettled([
        ctx.api.version({ timeout: 8000 }).then((value) => ({
          value,
          ms: Math.max(1, Math.round(performance.now() - started)),
        })),
        ctx.api.configs({ timeout: 8000 }),
        ctx.api.proxies({ timeout: 15000 }),
      ]);
      let anySuccess = false;
      const [versionResult, configResult, proxyResult] = results;
      if (versionResult.status === 'fulfilled') {
        data.version = versionResult.value.value;
        data.ping = versionResult.value.ms;
        anySuccess = true;
      }
      if (configResult.status === 'fulfilled') {
        data.configs = configResult.value;
        writeCache('configs', data.configs);
        anySuccess = true;
      }
      if (proxyResult.status === 'fulfilled') {
        data.proxies = proxyResult.value ?? {};
        writeCache('proxies', data.proxies);
        if (
          recentGroupSelection &&
          Date.now() - recentGroupSelection.at < 5000 &&
          data.proxies[recentGroupSelection.name] &&
          data.proxies[recentGroupSelection.name].now !== recentGroupSelection.node
        ) {
          data.proxies[recentGroupSelection.name] = {
            ...data.proxies[recentGroupSelection.name],
            now: recentGroupSelection.node,
          };
        }
        anySuccess = true;
      }
      if (anySuccess) {
        dashboardStaticCache.proxies = data.proxies;
        dashboardStaticCache.configs = data.configs;
        dashboardStaticCache.version = data.version;
        dashboardStaticCache.ping = data.ping;
        reportedFailure = false;
        const runStaticRefresh = () => {
          if (destroyed) return;
          renderStatic();
          renderConnections();
          syncServiceStatus();
        };
        if (!ctx.deferDuringTransition?.(runStaticRefresh, 'dash:static')) runStaticRefresh();
      } else {
        reportFailure(results.find((result) => result.status === 'rejected')?.reason);
        setRunning(false);
      }
    } finally {
      staticLoading = false;
    }
  }

  async function streamLoop(path, onMessage) {
    const signal = streamController.signal;
    while (!destroyed && !signal.aborted) {
      try {
        await ctx.api.stream(path, { signal, onMessage });
      } catch (error) {
        if (signal.aborted || destroyed) break;
        reportFailure(error);
        if (error?.status === 401 || error?.status === 403) break;
      }
      if (signal.aborted || destroyed) break;
      try {
        await wait(3000, signal);
      } catch {
        break;
      }
    }
  }

  function startStreams() {
    streamController = new AbortController();
    streamLoop('/traffic', (message) => {
      const first = !data.trafficSeen;
      data.traffic = {
        up: Number(message?.up) || 0,
        down: Number(message?.down) || 0,
        upTotal: Number(message?.upTotal) || data.traffic.upTotal,
        downTotal: Number(message?.downTotal) || data.traffic.downTotal,
      };
      data.trafficSeen = true;
      if (first) {
        upSamples.fill(data.traffic.up);
        downSamples.fill(data.traffic.down);
      }
      upSamples.push(data.traffic.up);
      downSamples.push(data.traffic.down);
      if (upSamples.length > 60) upSamples.shift();
      if (downSamples.length > 60) downSamples.shift();
      writeCache('traffic', { ...data.traffic });
      cachedUpSamples = [...upSamples];
      cachedDownSamples = [...downSamples];
      const runTraffic = () => {
        if (!destroyed) renderTraffic();
      };
      if (!ctx.deferDuringTransition?.(runTraffic, 'dash:traffic')) runTraffic();
    });
    streamLoop('/memory', (message) => {
      // Core emits an initial {"inuse":0} placeholder frame before first real sample; ignore it.
      const memBytes = Number(message?.inuse) || 0;
      if (memBytes <= 0) return;
      data.memory = memBytes;
      writeCache('memory', data.memory);
      const runMemory = () => {
        if (!destroyed) renderMemory();
      };
      if (!ctx.deferDuringTransition?.(runMemory, 'dash:memory')) runMemory();
    });
    connectionsLoop();
  }

  async function connectionsLoop() {
    const signal = streamController.signal;
    while (!destroyed && !signal.aborted) {
      try {
        const snapshot = await ctx.api.connections({ signal, timeout: 8000 });
        if (!destroyed) {
          reportedFailure = false;
          renderConnectionSnapshot(snapshot);
        }
      } catch (error) {
        if (signal.aborted || destroyed) break;
        reportFailure(error);
        if (error?.status === 401 || error?.status === 403) break;
      }
      try {
        await wait(2000, signal);
      } catch {
        break;
      }
    }
  }

  const staticTimer = window.setInterval(() => {
    loadStatic();
  }, 15_000);

  const serviceTimer = window.setInterval(() => {
    if (destroyed) return;
    for (const service of activeServiceDefs()) {
      testService(service, { force: true });
    }
  }, 60_000);

  const ipTimer = window.setInterval(loadIpInfo, 300_000);

  container.addEventListener('click', async (event) => {
    const groupSelect = event.target.closest('[data-group-select]');
    if (groupSelect) {
      event.preventDefault();
      openGroupDrawer(groupSelect.dataset.groupSelect);
      return;
    }
    const navigation = event.target.closest('[data-nav]');
    if (navigation) {
      event.preventDefault();
      ctx.navigate(navigation.dataset.nav);
      return;
    }
    const modeButton = event.target.closest('[data-mode]');
    if (modeButton && !modeBusy) {
      const mode = modeButton.dataset.mode;
      if (
        !['rule', 'global', 'direct'].includes(mode) ||
        String(data.configs?.mode || '').toLowerCase() === mode
      ) {
        return;
      }
      modeBusy = true;
      const previous = data.configs?.mode;
      try {
        await ctx.api.patchConfigs({ mode });
        data.configs = { ...(data.configs ?? {}), mode };
        renderStatic();
        // Re-read proxies so a core-created GLOBAL group appears immediately.
        loadStatic();
      } catch (error) {
        data.configs = { ...(data.configs ?? {}), mode: previous };
        toast(error?.message || '无法切换出站模式。', 'error');
      } finally {
        modeBusy = false;
      }
    }
  });

  refs.allowToggle.addEventListener('click', async () => {
    if (allowBusy || !data.configs) return;
    allowBusy = true;
    const next = !Boolean(data.configs['allow-lan']);
    refs.allowToggle.disabled = true;
    try {
      await ctx.api.patchConfigs({ 'allow-lan': next });
      data.configs = { ...data.configs, 'allow-lan': next };
      renderStatic();
    } catch (error) {
      toast(error?.message || '无法切换允许局域网。', 'error');
    } finally {
      allowBusy = false;
      refs.allowToggle.disabled = false;
    }
  });

  refs.serviceRefresh.addEventListener('click', () => {
    refreshServices();
    loadStatic();
  });

  refs.serviceMore.addEventListener('click', () => {
    openServiceDrawer();
  });

  refs.copyEndpoint.addEventListener('click', async () => {
    const base = ctx.settings.apiBase;
    if (!base) return;
    if (await copyText(base)) {
      toast('已复制 API 地址。', 'success', { duration: 1800 });
    } else {
      toast('当前浏览器不支持复制。', 'error');
    }
  });

  refs.changeEndpoint.addEventListener('click', () => {
    ctx.openConnection();
  });

  refs.connTabs.addEventListener('click', (event) => {
    const filter = event.target.closest('[data-conn-filter]');
    const sort = event.target.closest('[data-conn-sort]');
    if (filter) connectionFilter = filter.dataset.connFilter;
    if (sort) {
      connectionSort =
        connectionSort === sort.dataset.connSort ? 'default' : sort.dataset.connSort;
    }
    if (filter || sort) renderConnections();
  });

  for (const ipValue of [refs.ip, refs.ip6]) {
    ipValue.addEventListener('click', toggleIpVisibility);
    ipValue.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      toggleIpVisibility();
    });
  }
  refs.ipSource.addEventListener('click', openIpSourceModal);
  refs.ipRefresh?.addEventListener('click', () => {
    loadIpInfo({ force: true });
  });
  refs.ipCopy4.addEventListener('click', (event) => {
    event.stopPropagation();
    copyIpAddress('v4');
  });
  refs.ipCopy6.addEventListener('click', (event) => {
    event.stopPropagation();
    copyIpAddress('v6');
  });

  renderIpSource();
  renderIpInfo();
  if (Object.keys(data.proxies).length > 0) renderStatic();
  renderMemory();
  renderTraffic();
  if (initialConnSnap) renderConnectionSnapshot(initialConnSnap);
  startStreams();
  loadStatic().then(() => {
    if (!destroyed) loadIpInfo({ force: false });
  });

  return () => {
    destroyed = true;
    closeServiceDrawer({ immediate: true });
    closeGroupDrawer({ immediate: true });
    window.clearInterval(staticTimer);
    window.clearInterval(serviceTimer);
    window.clearInterval(ipTimer);
    window.clearTimeout(ipRetryTimer);
    ipInfoController?.abort();
    streamController.abort();
  };
}
