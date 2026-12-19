import { brandIcon, icon } from '../icons.js';
import { groupIconElement } from '../group-icon.js';
import { flagIconElement } from '../flag-icon.js';
import { emptyState, h, toast } from '../ui.js';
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
const IP_SB_API = 'https://api.ip.sb/geoip';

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
            <div class="status-ip" id="dash-ip-info" title="数据来源：ip.sb">
              <span class="status-ip-label">IP · ip.sb</span>
              <span class="status-ip-line">
                <span class="status-ip-value" id="dash-ip">—</span>
                <span class="status-ip-dot">·</span>
                <span class="status-isp" id="dash-isp">—</span>
              </span>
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
          <button class="icon-btn subtle compact" id="dash-copy-endpoint" type="button" aria-label="复制 API 地址" title="复制 API 地址">
            ${icon('copy', 15)}
          </button>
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
    ip: container.querySelector('#dash-ip'),
    isp: container.querySelector('#dash-isp'),
    connTabs: container.querySelector('#dash-conn-tabs'),
    connRows: container.querySelector('#dash-conn-rows'),
    groupCount: container.querySelector('#dash-group-count'),
    groups: container.querySelector('#dash-groups'),
  };

  let destroyed = false;
  let staticLoading = false;
  let modeBusy = false;
  let allowBusy = false;
  let tunBusy = false;
  let reportedFailure = false;
  let serviceDrawer = null;
  let serviceResults = {};
  const serviceBusy = new Set();
  let ipInfoBusy = false;
  let ipInfo = null;
  let ipRevealed = false;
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

  function renderIpInfo() {
    const fullIp = String(ipInfo?.ip ?? '').trim();
    const ip = fullIp ? (ipRevealed ? fullIp : maskIp(fullIp)) : '';
    const isp = String(
      ipInfo?.isp || ipInfo?.organization || ipInfo?.asn_organization || '',
    ).trim();
    const clickable = Boolean(fullIp);
    refs.ip.textContent = ip || '—';
    refs.isp.textContent = isp || '—';
    refs.ip.classList.toggle('is-clickable', clickable);
    refs.ip.classList.toggle('is-revealed', clickable && ipRevealed);
    refs.ip.tabIndex = clickable ? 0 : -1;
    if (clickable) refs.ip.setAttribute('role', 'button');
    else refs.ip.removeAttribute('role');
    refs.ip.title = clickable
      ? ipRevealed
        ? '点击隐藏完整 IP'
        : '点击查看完整 IP'
      : '';
    refs.ipInfo.title =
      ip || isp ? '数据来源：ip.sb' : '无法从 ip.sb 获取 IP 信息';
  }

  function toggleIpVisibility() {
    if (!String(ipInfo?.ip ?? '').trim()) return;
    ipRevealed = !ipRevealed;
    renderIpInfo();
  }

  async function loadIpInfo() {
    if (ipInfoBusy || destroyed) return;
    ipInfoBusy = true;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(IP_SB_API, {
        signal: controller.signal,
        cache: 'no-store',
      });
      if (!response.ok) throw new Error(`ip.sb HTTP ${response.status}`);
      const data = await response.json();
      if (!destroyed) {
        ipInfo = data;
        renderIpInfo();
      }
    } catch {
      if (!destroyed) {
        ipInfo = null;
        ipRevealed = false;
        renderIpInfo();
      }
    } finally {
      window.clearTimeout(timer);
      ipInfoBusy = false;
    }
  }

  function renderStatusCard() {
    const mode = String(data.configs?.mode || 'rule').toLowerCase();
    const groups = visibleGroups(data.proxies, mode);
    const group = primaryGroup(data.proxies, mode);
    const nodeName = group?.now || '';
    const node = data.proxies[nodeName];
    const nodeDelay = lastDelay(node) ?? lastDelay(group);
    const quality = qualityForDelay(nodeDelay);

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
    refs.tunToggle.setAttribute('aria-label', tun ? '关闭 TUN' : '开启 TUN');
    refs.tunSub.textContent = tun ? '已开启' : '已关闭';
    refs.tunToggle.disabled = !configs?.tun;
    refs.tunToggle.title = configs?.tun ? '切换当前 TUN 网卡' : '当前核心未报告 TUN 状态';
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
      h('div', { class: 'conn-mono', text: formatBytes(connection?.download) }),
      h('div', { class: 'conn-mono', text: formatBytes(connection?.upload) }),
    );
    return row;
  }

  function renderTabs() {
    const connections = data.connections ?? [];
    const tcp = connections.filter((connection) => connection?.metadata?.network === 'tcp').length;
    const udp = connections.filter((connection) => connection?.metadata?.network === 'udp').length;
    refs.connTabs.replaceChildren(
      h('span', { class: 'conn-tab active' }, `${formatNumber(connections.length)} 活跃`),
      h('span', { class: 'conn-tab' }, `${formatNumber(tcp)} TCP`),
      h('span', { class: 'conn-tab' }, `${formatNumber(udp)} UDP`),
    );
  }

  function renderConnections() {
    renderTabs();
    const connections = data.connections ?? [];
    if (connections.length === 0) {
      refs.connRows.replaceChildren(
        emptyState('connections', '暂无活跃连接', '客户端产生流量后会显示在这里。'),
      );
      return;
    }
    refs.connRows.replaceChildren(...connections.slice(0, 5).map(connectionRow));
    if (connections.length > 5) {
      const extra = connections.length - 5;
      refs.connRows.append(
        h(
          'div',
          { class: 'conn-more' },
          `完整视图中还有 ${formatNumber(extra)} 条连接`,
        ),
      );
    }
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
      ...groups.slice(0, 4).map((group) => {
        const now = group.now || '—';
        const nowLabel = group.now ? displayNameFor(group.now) : now;
        const row = h('button', {
          class: 'group-row',
          type: 'button',
          dataset: { nav: 'proxies' },
          title: `打开 ${group.name}`,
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

  function renderStatic() {
    setRunning(Boolean(data.version));
    renderStatusCard();
    renderServices();
    renderConfigControls();
    renderMemory();
    renderGroups();
    renderTraffic();
  }

  function renderConnectionSnapshot(snapshot) {
    data.connections = Array.isArray(snapshot?.connections) ? snapshot.connections : [];
    data.traffic.upTotal = Number(snapshot?.uploadTotal) || data.traffic.upTotal;
    data.traffic.downTotal = Number(snapshot?.downloadTotal) || data.traffic.downTotal;
    if (!data.memory) data.memory = Number(snapshot?.memory) || 0;
    renderConnections();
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
  }, 8000);

  const serviceTimer = window.setInterval(() => {
    if (destroyed) return;
    for (const service of activeServiceDefs()) {
      testService(service, { force: true });
    }
  }, 60_000);

  const ipTimer = window.setInterval(loadIpInfo, 300_000);

  container.addEventListener('click', async (event) => {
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

  refs.tunToggle.addEventListener('click', async () => {
    if (tunBusy || !data.configs?.tun) return;
    tunBusy = true;
    const next = !Boolean(data.configs.tun.enable);
    refs.tunToggle.disabled = true;
    try {
      await ctx.api.patchConfigs({ tun: { enable: next } });
      data.configs = { ...data.configs, tun: { ...data.configs.tun, enable: next } };
      renderStatic();
    } catch (error) {
      toast(error?.message || '无法切换 TUN。', 'error');
    } finally {
      tunBusy = false;
      refs.tunToggle.disabled = false;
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
    try {
      await navigator.clipboard.writeText(base);
      toast('已复制 API 地址。', 'success', { duration: 1800 });
    } catch {
      toast('当前浏览器不支持复制。', 'error');
    }
  });

  refs.ip.addEventListener('click', toggleIpVisibility);
  refs.ip.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    toggleIpVisibility();
  });

  renderIpInfo();
  startStreams();
  loadStatic();
  loadIpInfo();

  return () => {
    destroyed = true;
    closeServiceDrawer({ immediate: true });
    window.clearInterval(staticTimer);
    window.clearInterval(serviceTimer);
    window.clearInterval(ipTimer);
    streamController.abort();
  };
}
