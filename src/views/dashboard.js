import { brandIcon, icon } from '../icons.js';
import { groupIconElement } from '../group-icon.js';
import { flagIconElement } from '../flag-icon.js';
import { emptyState, h, openModal, toast } from '../ui.js';
import {
  apiDisplay,
  delay as wait,
  delayLabel,
  delayTone,
  displayNameFor,
  formatBytes,
  formatNumber,
  formatSpeed,
  initialsFor,
  isAbortError,
  lastDelay,
  maskIp,
  qualityForDelay,
  sparklineSvg,
  visibleProxyGroups,
} from '../utils.js';

const MODE_LABELS = { rule: '规则', global: '全局', direct: '直连' };
const IP_API_STORAGE_KEY = 'concord.dashboard.ipApi';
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
  ['google', 'youtube'].includes(service.id),
);

const RULE_FALLBACK_GROUPS = ['漏网之鱼', 'Final', 'MATCH'];

const SPLIT_TEST_SITES = [
  { id: 'alibaba', name: '阿里巴巴', host: 'www.alibaba.com', category: '国内', groups: ['直连'] },
  { id: 'netease', name: '网易', host: 'www.163.com', category: '国内', groups: ['直连'] },
  { id: 'bytedance', name: '字节跳动', host: 'www.bytedance.com', category: '国内', groups: ['直连'] },
  { id: 'tencent', name: '腾讯', host: 'www.tencent.com', category: '国内', groups: ['直连'] },
  { id: 'qualcomm-cn', name: 'Qualcomm 中国网络', host: 'www.qualcomm.cn', category: '国内', groups: ['直连'] },
  { id: 'cloudflare-cn', name: 'Cloudflare 中国网络', host: 'cloudflare.cn', category: '国内', groups: ['直连'] },
  { id: 'bilibili', name: 'Bilibili', host: 'www.bilibili.com', category: '国内', groups: ['Bilibili'] },
  { id: 'cloudflare', name: 'Cloudflare', host: 'www.cloudflare.com', category: '国际', groups: ['默认代理'] },
  { id: 'discord', name: 'Discord', host: 'discord.com', category: '国际', groups: ['默认代理'] },
  { id: 'visa', name: 'Visa', host: 'www.visa.com', category: '国际', groups: ['默认代理'] },
  { id: 'x', name: 'X', host: 'x.com', category: '国际', groups: ['默认代理'] },
  { id: 'medium', name: 'Medium', host: 'medium.com', category: '国际', groups: ['默认代理'] },
  { id: 'chatgpt', name: 'ChatGPT', host: 'chatgpt.com', category: '国际 AI', groups: ['AI'] },
  { id: 'sora', name: 'Sora', host: 'sora.com', category: '国际 AI', groups: ['AI'] },
  { id: 'openai', name: 'OpenAI', host: 'openai.com', category: '国际 AI', groups: ['AI'] },
  { id: 'claude', name: 'Claude', host: 'claude.ai', category: '国际 AI', groups: ['AI'] },
  { id: 'grok', name: 'Grok', host: 'grok.com', category: '国际 AI', groups: ['AI'] },
  { id: 'anthropic', name: 'Anthropic', host: 'anthropic.com', category: '国际 AI', groups: ['AI'] },
  { id: 'perplexity', name: 'Perplexity', host: 'www.perplexity.ai', category: '国际 AI', groups: ['AI'] },
];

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
  const builtins = new Set(['DIRECT', 'REJECT', 'REJECT-DROP', 'PASS', 'COMPATIBLE']);
  return Object.values(proxies ?? {}).filter(
    (proxy) => !Array.isArray(proxy?.all) && !builtins.has(proxy?.name),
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

export function renderDashboard(container, ctx) {
  container.innerHTML = `
    <div class="dash-grid">
      <section class="card span-6 status-card">
        <div class="status-body">
          <div class="status-info">
            <div class="card-label">
              ${icon('activity', 16)} <span>状态</span>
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
                <div class="meta-label">核心</div>
                <div class="meta-value" id="dash-core">—</div>
              </div>
              <div class="meta">
                <div class="meta-label">节点</div>
                <div class="meta-value" id="dash-nodes">—</div>
              </div>
              <div class="status-ip" id="dash-ip-info" title="数据来源：ip.sb">
                <button class="status-ip-label status-ip-source" id="dash-ip-source" type="button" title="切换 IP 查询 API" aria-label="切换 IP 查询 API">
                  IP · <span id="dash-ip-source-name">ip.sb</span>
                  ${icon('sliders', 12)}
                </button>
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
            </div>
          </div>
        </div>
      </section>

      <div class="speed-pair">
        <section class="card speed-card">
          <div class="speed-top">
            <div class="card-label">${icon('upload', 16)} 上传</div>
            <span class="peak" id="dash-peak-up">峰值 —</span>
          </div>
          <div class="speed-value" id="dash-up">0 B/s</div>
          <div class="speed-total">总计 <span id="dash-up-total">0 B</span></div>
          <div class="spark-wrap" id="dash-spark-up">${sparklineSvg([], 'up')}</div>
        </section>

        <section class="card speed-card">
          <div class="speed-top">
            <div class="card-label">${icon('download', 16)} 下载</div>
            <span class="peak" id="dash-peak-down">峰值 —</span>
          </div>
          <div class="speed-value" id="dash-down">0 B/s</div>
          <div class="speed-total">总计 <span id="dash-down-total">0 B</span></div>
          <div class="spark-wrap" id="dash-spark-down">${sparklineSvg([], 'down')}</div>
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

      <section class="card span-3 info-card">
        <div class="card-header">
          <div class="card-label">${icon('chip', 16)} 核心</div>
        </div>
        <div class="info-value" id="dash-version">—</div>
        <div class="info-sub" id="dash-version-sub">Clash API</div>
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

      <section class="card span-12 split-card">
        <div class="card-header">
          <div class="card-label">${icon('route', 16)} <span>网站分流检测</span></div>
          <span class="split-meta" id="dash-split-meta">基于当前连接统计</span>
        </div>
        <div class="split-test-list" id="dash-split-tests"></div>
      </section>
    </div>`;

  const refs = {
    running: container.querySelector('#dash-running'),
    runningText: container.querySelector('#dash-running-text'),
    nodeAvatar: container.querySelector('#dash-node-avatar'),
    node: container.querySelector('#dash-node'),
    chips: container.querySelector('#dash-chips'),
    mode: container.querySelector('#dash-mode'),
    core: container.querySelector('#dash-core'),
    nodes: container.querySelector('#dash-nodes'),
    modeSeg: container.querySelector('#dash-mode-seg'),
    allowToggle: container.querySelector('#dash-allow-toggle'),
    allowSub: container.querySelector('#dash-allow-sub'),
    tunToggle: container.querySelector('#dash-tun-toggle'),
    tunSub: container.querySelector('#dash-tun-sub'),
    endpoint: container.querySelector('#dash-endpoint'),
    changeEndpoint: container.querySelector('#dash-change-endpoint'),
    copyEndpoint: container.querySelector('#dash-copy-endpoint'),
    version: container.querySelector('#dash-version'),
    versionSub: container.querySelector('#dash-version-sub'),
    serviceList: container.querySelector('#dash-service-list'),
    serviceMore: container.querySelector('#dash-service-more'),
    serviceRefresh: container.querySelector('#dash-service-refresh'),
    memory: container.querySelector('#dash-memory'),
    memoryFill: container.querySelector('#dash-memory-fill'),
    up: container.querySelector('#dash-up'),
    upTotal: container.querySelector('#dash-up-total'),
    down: container.querySelector('#dash-down'),
    downTotal: container.querySelector('#dash-down-total'),
    peakUp: container.querySelector('#dash-peak-up'),
    peakDown: container.querySelector('#dash-peak-down'),
    sparkUp: container.querySelector('#dash-spark-up'),
    sparkDown: container.querySelector('#dash-spark-down'),
    ipInfo: container.querySelector('#dash-ip-info'),
    ipSource: container.querySelector('#dash-ip-source'),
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
    splitTests: container.querySelector('#dash-split-tests'),
    splitMeta: container.querySelector('#dash-split-meta'),
  };

  let destroyed = false;
  let staticLoading = false;
  let modeBusy = false;
  let allowBusy = false;
  let reportedFailure = false;
  let serviceDrawer = null;
  let groupDrawer = null;
  let serviceResults = {};
  let connectionFilter = 'all';
  let connectionSort = 'default';
  let previousConnectionSnapshot = new Map();
  let previousConnectionSnapshotAt = 0;
  let connectionRates = new Map();
  const serviceBusy = new Set();
  let ipInfo = null;
  let ipRevealed = false;
  let ipLoading = true;
  let ipInfoController = null;
  let ipInfoRequest = 0;
  let lastExitKey = '';
  let ipRetryTimer = null;
  let ipRetryCount = 0;
  let streamController = new AbortController();
  const upSamples = Array.from({ length: 60 }, () => 0);
  const downSamples = Array.from({ length: 60 }, () => 0);
  const data = {
    version: ctx.version ?? null,
    configs: null,
    proxies: {},
    connections: [],
    memory: 0,
    ping: null,
    traffic: { up: 0, down: 0, upTotal: 0, downTotal: 0 },
    trafficSeen: false,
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
    return String(
      data?.isp ||
        data?.organization ||
        data?.asn_organization ||
        data?.org ||
        data?.connection?.isp ||
        data?.connection?.org ||
        '',
    ).trim();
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
      const stale = connections.filter((connection) => {
        const host = String(
          connection?.metadata?.host || connection?.metadata?.sniffHost || '',
        )
          .toLowerCase()
          .replace(/\.$/, '');
        return IP_LOOKUP_HOSTS.has(host);
      });
      await Promise.allSettled(
        stale.map((connection) => ctx.api.closeConnection(connection.id)),
      );
    } catch {
      // The IP lookup can still proceed if this cleanup call fails.
    }
  }

  async function loadIpInfo({ force = false } = {}) {
    if (destroyed) return;
    if (ipInfoController && !force) return;
    if (ipInfoController) ipInfoController.abort();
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
    const timer = window.setTimeout(() => controller.abort(), 15_000);
    try {
      await closeStaleIpConnections(controller.signal);
      const data = await fetchExitIp(controller.signal);
      if (!destroyed && requestId === ipInfoRequest) {
        ipLoading = false;
        ipInfo = normalizeIpInfo(data);
        ipRetryCount = 0;
        renderIpInfo();
      }
    } catch {
      if (!destroyed && requestId === ipInfoRequest) {
        ipInfo = null;
        ipRevealed = false;
        if (ipRetryCount < 2) {
          ipRetryCount += 1;
          ipLoading = true;
          window.clearTimeout(ipRetryTimer);
          ipRetryTimer = window.setTimeout(() => {
            ipRetryTimer = null;
            if (!destroyed) loadIpInfo();
          }, 2500);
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

  async function fetchExitIp(signal) {
    const providers = orderedIpProviders();
    const fetchJson = async (url) => {
      const response = await fetch(url, {
        signal,
        cache: 'no-store',
      });
      if (!response.ok) throw new Error(`ip.sb HTTP ${response.status}`);
      return response.json();
    };
    const fetchFamily = async (urls, family) => {
      for (const url of urls) {
        try {
          const data = await fetchJson(url);
          const ip = String(data?.ip ?? '').trim();
          if (!ip) continue;
          const isV6 = ip.includes(':');
          if (family === 'v6' ? !isV6 : isV6) continue;
          return data;
        } catch {
          if (signal.aborted) return null;
        }
      }
      return null;
    };
    const [v4, v6] = await Promise.all([
      fetchFamily(providers.flatMap((provider) => provider.v4), 'v4'),
      fetchFamily(providers.flatMap((provider) => provider.v6), 'v6'),
    ]);
    if (v4 || v6) return { v4, v6 };
    if (signal.aborted) throw new Error('IP lookup aborted');
    for (const url of providers.flatMap((provider) => provider.fallback)) {
      try {
        const data = await fetchJson(url);
        const ip = String(data?.ip ?? '');
        if (!ip) continue;
        return ip.includes(':') ? { v4: null, v6: data } : { v4: data, v6: null };
      } catch {
        if (signal.aborted) break;
      }
    }
    throw new Error('IP lookup failed');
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
      ipInfo = null;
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
    if (group) badges.push(chip(group.name, 'blue'));
    if (node?.type) badges.push(chip(node.type));
    if (nodeName || group) badges.push(chip(`质量 ${quality.label}`, quality.tone));
    if (badges.length === 0) badges.push(chip('暂无代理组'));
    refs.chips.replaceChildren(...badges);

    refs.mode.textContent = MODE_LABELS[mode] || mode;
    refs.core.textContent = data.version?.version
      ? `v${String(data.version.version).replace(/^v/, '')}`
      : '—';
    refs.nodes.textContent = formatNumber(countNodes(data.proxies));

    for (const button of refs.modeSeg.querySelectorAll('[data-mode]')) {
      button.classList.toggle('active', button.dataset.mode === mode);
    }

    refs.endpoint.textContent = ctx.settings.apiBase
      ? apiDisplay(ctx.settings.apiBase)
      : '—';
    refs.version.textContent = data.version?.version
      ? `v${String(data.version.version).replace(/^v/, '')}`
      : '—';
    refs.versionSub.textContent = data.version?.meta ? 'Concord 核心' : 'Clash API';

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

  function renderServiceDrawer() {
    if (!serviceDrawer) return;
    serviceDrawer.body.replaceChildren(
      ...ALL_SERVICES.map((service) => serviceRow(service)),
    );
    const targets = [
      ...new Set(
        ALL_SERVICES.map((service) => serviceTargetNode(service)).filter(Boolean),
      ),
    ];
    serviceDrawer.target.textContent =
      targets.length === 0
        ? '等待核心返回代理信息'
        : targets.length === 1
          ? `检测节点：${displayNameFor(targets[0])}`
          : '按分流策略检测各服务';
  }

  function openServiceDrawer() {
    if (serviceDrawer || destroyed) return;
    const backdrop = h('div', { class: 'drawer-backdrop' });
    const panel = h('aside', {
      class: 'service-drawer',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': '服务状态',
    });
    const closeButton = h('button', {
      class: 'icon-btn subtle compact',
      type: 'button',
      'aria-label': '关闭服务状态',
      title: '关闭',
      html: icon('x', 20),
    });
    const refreshButton = h('button', {
      class: 'icon-btn subtle compact',
      type: 'button',
      'aria-label': '刷新服务状态',
      title: '刷新服务状态',
      html: icon('refresh', 18),
    });
    const target = h('div', { class: 'service-drawer-sub' });
    const body = h('div', { class: 'service-drawer-body' });
    panel.append(
      h(
        'div',
        { class: 'service-drawer-head' },
        h(
          'div',
          { class: 'service-drawer-heading' },
          h(
            'div',
            { class: 'service-drawer-title' },
            h('span', { html: icon('activity', 18) }),
            h('span', { text: '服务状态' }),
          ),
          target,
        ),
        h('div', { class: 'service-drawer-actions' }, refreshButton, closeButton),
      ),
      body,
    );
    const onKey = (event) => {
      if (event.key === 'Escape') closeServiceDrawer();
    };
    closeButton.addEventListener('click', () => closeServiceDrawer());
    refreshButton.addEventListener('click', () => {
      refreshServices();
      loadStatic();
    });
    backdrop.addEventListener('click', () => closeServiceDrawer());
    document.addEventListener('keydown', onKey);
    document.body.append(backdrop, panel);
    document.body.classList.add('drawer-open');
    serviceDrawer = { backdrop, panel, body, target, onKey };
    renderServices();
    requestAnimationFrame(() => {
      if (!serviceDrawer) return;
      backdrop.classList.add('open');
      panel.classList.add('open');
    });
    closeButton.focus();
    syncServiceStatus();
  }

  function closeServiceDrawer({ immediate = false } = {}) {
    if (!serviceDrawer) return;
    const drawer = serviceDrawer;
    serviceDrawer = null;
    document.removeEventListener('keydown', drawer.onKey);
    document.body.classList.remove('drawer-open');
    const remove = () => {
      drawer.backdrop.remove();
      drawer.panel.remove();
    };
    if (immediate) {
      remove();
    } else {
      drawer.backdrop.classList.remove('open');
      drawer.panel.classList.remove('open');
      window.setTimeout(remove, 220);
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
        renderServices();
        if (serviceTargetNode(service) !== target) syncServiceStatus();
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
    refs.up.textContent = formatSpeed(up);
    refs.down.textContent = formatSpeed(down);
    refs.upTotal.textContent = formatBytes(upTotal);
    refs.downTotal.textContent = formatBytes(downTotal);
    refs.peakUp.textContent = `峰值 ${formatSpeed(Math.max(...upSamples))}`;
    refs.peakDown.textContent = `峰值 ${formatSpeed(Math.max(...downSamples))}`;
    refs.sparkUp.innerHTML = sparklineSvg(upSamples, 'up');
    refs.sparkDown.innerHTML = sparklineSvg(downSamples, 'down');
  }

  function connectionRow(connection) {
    const metadata = connection?.metadata ?? {};
    const source = metadata.process || metadata.sourceIP || '未知';
    const network = String(metadata.network || metadata.type || 'tcp').toUpperCase();
    const target = connectionTarget(connection);
    const exit = connectionExit(connection);
    const exitLabel = displayNameFor(exit);
    const flagIcon = flagIconElement(exit, { className: 'conn-flag' });
    const rate = connectionRates.get(String(connection.id)) || {
      download: 0,
      upload: 0,
    };
    const row = h('div', { class: 'conn-row' });
    row.append(
      h(
        'div',
        { class: 'conn-source' },
        h('span', { class: 'conn-app', text: source }),
        h('span', { class: 'conn-proto', text: network }),
      ),
      h('div', { class: 'conn-target', title: target, text: target }),
      h(
        'div',
        { class: 'conn-exit', title: (connection?.chains ?? []).join(' → ') || 'DIRECT' },
        flagIcon,
        h('span', { class: 'conn-exit-name', text: exitLabel }),
      ),
      h(
        'div',
        {
          class: 'conn-mono conn-traffic-cell',
          title: `累计下载 ${formatBytes(connection?.download)} · 当前速度 ${formatSpeed(rate.download)}`,
        },
        h('span', {
          class: 'conn-traffic-total',
          text: formatBytes(connection?.download),
        }),
        h('span', {
          class: 'conn-traffic-rate',
          text: formatSpeed(rate.download),
        }),
      ),
      h(
        'div',
        {
          class: 'conn-mono conn-traffic-cell',
          title: `累计上传 ${formatBytes(connection?.upload)} · 当前速度 ${formatSpeed(rate.upload)}`,
        },
        h('span', {
          class: 'conn-traffic-total',
          text: formatBytes(connection?.upload),
        }),
        h('span', {
          class: 'conn-traffic-rate',
          text: formatSpeed(rate.upload),
        }),
      ),
    );
    return row;
  }

  function renderTabs() {
    const connections = data.connections ?? [];
    const tcp = connections.filter((connection) => connection?.metadata?.network === 'tcp').length;
    const udp = connections.filter((connection) => connection?.metadata?.network === 'udp').length;
    const button = (value, label) => h('button', {
      class: `conn-tab${connectionFilter === value ? ' active' : ''}`,
      type: 'button',
      dataset: { connFilter: value },
      text: label,
    });
    refs.connTabs.replaceChildren(
      button('all', `${formatNumber(connections.length)} 活跃`),
      button('tcp', `${formatNumber(tcp)} TCP`),
      button('udp', `${formatNumber(udp)} UDP`),
      h('span', { class: 'conn-tab-spacer' }),
      h('button', {
        class: `conn-tab sort${connectionSort === 'download' ? ' active' : ''}`,
        type: 'button',
        dataset: { connSort: 'download' },
        text: '↓ 下载',
      }),
      h('button', {
        class: `conn-tab sort${connectionSort === 'upload' ? ' active' : ''}`,
        type: 'button',
        dataset: { connSort: 'upload' },
        text: '↑ 上传',
      }),
    );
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
      refs.connRows.replaceChildren(
        emptyState('connections', '暂无活跃连接', '客户端产生流量后会显示在这里。'),
      );
      return;
    }
    refs.connRows.replaceChildren(...connections.map(connectionRow));
  }

  function renderGroups() {
    const groups = visibleGroups(data.proxies, data.configs?.mode);
    refs.groupCount.textContent = formatNumber(groups.length);
    if (groups.length === 0) {
      refs.groups.replaceChildren(
        emptyState('layers', '暂无代理组', '在配置文件中添加策略组后即可在这里切换节点。'),
      );
      return;
    }
    refs.groups.replaceChildren(
      ...groups.map((group) => {
        const now = group.now || '—';
        const nowLabel = group.now ? displayNameFor(group.now) : now;
        const row = h('button', {
          class: 'group-row',
          type: 'button',
          dataset: { groupSelect: group.name },
          title: `切换 ${group.name}`,
        });
        row.append(
          groupIconElement(group, { size: 18 }),
          h(
            'span',
            { class: 'group-info' },
            h('span', { class: 'group-name', text: group.name }),
            h(
              'span',
              { class: 'group-now' },
              flagIconElement(now, { className: 'group-flag' }),
              h('span', { text: nowLabel }),
            ),
          ),
          h('span', { class: 'group-chevron', html: icon('chevronRight', 16) }),
        );
        return row;
      }),
    );
  }

  function renderSplitTraffic() {
    refs.splitTests.replaceChildren(
      ...SPLIT_TEST_SITES.map((site) => {
        const group = serviceGroupFor(site);
        const target = serviceTargetNode(site);
        const route = !target
          ? { label: '未匹配', tone: 'unknown' }
          : ['DIRECT', 'PASS', 'COMPATIBLE'].includes(target.toUpperCase())
            ? { label: '直连', tone: 'direct' }
            : { label: '代理', tone: 'proxy' };
        return h(
          'div',
          { class: 'split-test-row' },
          h('span', { class: `split-test-dot ${route.tone}` }),
          h('span', { class: 'split-test-site', text: site.name, title: site.host }),
          h('span', { class: `split-test-category ${site.category.includes('国内') ? 'domestic' : 'foreign'}`, text: site.category }),
          h('span', { class: 'split-test-group', text: group?.name || '未匹配' }),
          h('span', { class: `split-test-route ${route.tone}`, text: route.label }),
          h('span', { class: 'split-test-node', text: target ? displayNameFor(target) : '—', title: target || '' }),
        );
      }),
    );
    refs.splitMeta.textContent = `固定检测 ${SPLIT_TEST_SITES.length} 个网站 · 依据当前规则组`;
  }

  function groupIsSelectable(group) {
    return group?.type === 'Selector' || Object.prototype.hasOwnProperty.call(group ?? {}, 'fixed');
  }

  function openGroupDrawer(groupName) {
    if (destroyed) return;
    const group = data.proxies[groupName];
    if (!group || !Array.isArray(group.all)) return;
    closeGroupDrawer({ immediate: true });

    const backdrop = h('div', { class: 'drawer-backdrop' });
    const panel = h('aside', {
      class: 'group-drawer',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': `切换 ${group.name}`,
    });
    const closeButton = h('button', {
      class: 'icon-btn subtle compact',
      type: 'button',
      'aria-label': '关闭代理组选择',
      title: '关闭',
      html: icon('x', 20),
    });
    const body = h('div', { class: 'group-drawer-body' });
    const current = () => data.proxies[group.name]?.now || '';
    const selectable = groupIsSelectable(group);

    function renderDrawer() {
      const now = current();
      body.replaceChildren(
        ...group.all.map((name) => {
          const member = data.proxies[name];
          const selected = now === name;
          const item = h('button', {
            class: `group-drawer-item${selected ? ' selected' : ''}${selectable ? '' : ' readonly'}`,
            type: 'button',
            dataset: { member: name },
            disabled: !selectable,
            title: selectable ? `选择 ${name}` : '该代理组会自动选择节点',
          });
          const avatar = Array.isArray(member?.all)
            ? groupIconElement(member, { size: 18 })
            : flagIconElement(name, { className: 'group-drawer-flag' }) ||
              h('span', { class: 'group-drawer-initial', text: initialsFor(name) });
          item.append(
            avatar,
            h(
              'span',
              { class: 'group-drawer-info' },
              h('span', { class: 'group-drawer-name', text: displayNameFor(name), title: name }),
              h('span', { class: 'group-drawer-type', text: member?.type || (Array.isArray(member?.all) ? '代理组' : '节点') }),
            ),
            selected ? h('span', { class: 'group-drawer-check', html: icon('check', 16) }) : null,
          );
          return item;
        }),
      );
    }

    panel.append(
      h(
        'div',
        { class: 'group-drawer-head' },
        h(
          'div',
          { class: 'group-drawer-title' },
          groupIconElement(group, { size: 22 }),
          h('span', { text: group.name }),
        ),
        closeButton,
      ),
      h('div', { class: 'group-drawer-sub', text: selectable ? '选择一个节点作为当前出口' : '该代理组会自动选择节点' }),
      body,
    );

    const onKey = (event) => {
      if (event.key === 'Escape') closeGroupDrawer();
    };
    closeButton.addEventListener('click', () => closeGroupDrawer());
    backdrop.addEventListener('click', () => closeGroupDrawer());
    body.addEventListener('click', async (event) => {
      const button = event.target.closest('[data-member]');
      if (!button || !selectable) return;
      const name = button.dataset.member;
      if (current() === name) return;
      button.disabled = true;
      try {
        await ctx.api.selectProxy(group.name, name);
        group.now = name;
        renderStatic();
        renderDrawer();
        toast(`已选择 ${displayNameFor(name)}。`, 'success', { duration: 1600 });
      } catch (error) {
        toast(error?.message || '无法切换节点。', 'error');
        renderDrawer();
      }
    });
    document.addEventListener('keydown', onKey);
    document.body.append(backdrop, panel);
    document.body.classList.add('drawer-open');
    groupDrawer = { backdrop, panel, onKey };
    renderDrawer();
    requestAnimationFrame(() => {
      if (!groupDrawer) return;
      backdrop.classList.add('open');
      panel.classList.add('open');
    });
    closeButton.focus();
  }

  function closeGroupDrawer({ immediate = false } = {}) {
    if (!groupDrawer) return;
    const drawer = groupDrawer;
    groupDrawer = null;
    document.removeEventListener('keydown', drawer.onKey);
    document.body.classList.remove('drawer-open');
    const remove = () => {
      drawer.backdrop.remove();
      drawer.panel.remove();
    };
    if (immediate) remove();
    else {
      drawer.backdrop.classList.remove('open');
      drawer.panel.classList.remove('open');
      window.setTimeout(remove, 220);
    }
  }

  function renderStatic() {
    setRunning(Boolean(data.version));
    renderStatusCard();
    renderServices();
    renderConfigControls();
    renderMemory();
    renderGroups();
    renderSplitTraffic();
  }

  function renderConnectionSnapshot(snapshot) {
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
    renderConnections();
    renderSplitTraffic();
    renderMemory();
    renderTraffic();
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
        ctx.api.proxies({ timeout: 8000 }),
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
        anySuccess = true;
      }
      if (proxyResult.status === 'fulfilled') {
        data.proxies = proxyResult.value ?? {};
        anySuccess = true;
      }
      if (anySuccess) {
        reportedFailure = false;
        renderStatic();
        renderConnections();
        syncServiceStatus();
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
      renderTraffic();
    });
    streamLoop('/memory', (message) => {
      data.memory = Number(message?.inuse) || 0;
      renderMemory();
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
  startStreams();
  loadStatic();
  loadIpInfo();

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
