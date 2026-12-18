import { icon } from '../icons.js';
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
  qualityForDelay,
  sparklineSvg,
  visibleProxyGroups,
} from '../utils.js';

const MODE_LABELS = { rule: '规则', global: '全局', direct: '直连' };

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
          <button class="status-orb" id="dash-live-btn" type="button" aria-label="暂停实时更新" title="暂停实时更新">
            ${icon('pause', 30)}
          </button>
        </div>
      </section>

      <section class="card span-3 speed-card">
        <div class="speed-top">
          <div class="card-label">${icon('upload', 16)} 上传</div>
          <span class="peak" id="dash-peak-up">峰值 —</span>
        </div>
        <div class="speed-value" id="dash-up">0 B/s</div>
        <div class="speed-total">总计 <span id="dash-up-total">0 B</span></div>
        <div class="spark-wrap" id="dash-spark-up">${sparklineSvg([], 'up')}</div>
      </section>

      <section class="card span-3 speed-card">
        <div class="speed-top">
          <div class="card-label">${icon('download', 16)} 下载</div>
          <span class="peak" id="dash-peak-down">峰值 —</span>
        </div>
        <div class="speed-value" id="dash-down">0 B/s</div>
        <div class="speed-total">总计 <span id="dash-down-total">0 B</span></div>
        <div class="spark-wrap" id="dash-spark-down">${sparklineSvg([], 'down')}</div>
      </section>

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
        </div>
        <div class="service-row">
          <span class="service-icon">${icon('globe', 15)}</span>
          <span class="service-name">API</span>
          <span class="service-value" id="dash-api-ping">—</span>
        </div>
        <div class="service-row">
          <span class="service-icon">${icon('route', 15)}</span>
          <span class="service-name">代理</span>
          <span class="service-value" id="dash-proxy-delay">—</span>
        </div>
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
    apiPing: container.querySelector('#dash-api-ping'),
    proxyDelay: container.querySelector('#dash-proxy-delay'),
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
    liveBtn: container.querySelector('#dash-live-btn'),
    connTabs: container.querySelector('#dash-conn-tabs'),
    connRows: container.querySelector('#dash-conn-rows'),
    groupCount: container.querySelector('#dash-group-count'),
    groups: container.querySelector('#dash-groups'),
  };

  let destroyed = false;
  let paused = false;
  let staticLoading = false;
  let modeBusy = false;
  let allowBusy = false;
  let tunBusy = false;
  let reportedFailure = false;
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

    refs.apiPing.textContent = data.ping ? `${data.ping} ms` : '—';
    refs.apiPing.className = `service-value ${data.ping && data.ping <= 150 ? 'good' : data.ping ? 'warn' : ''}`;
    refs.proxyDelay.textContent = deliveryLabel(nodeDelay);
    refs.proxyDelay.className = `service-value ${delayTone(nodeDelay)}`;
    refs.proxyDelay.title = nodeName ? `当前节点：${nodeName}` : '未选择节点';
    refs.groups.title = groups.length ? `${groups.length} 个代理组` : '';
  }

  function deliveryLabel(value) {
    return delayLabel(value);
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
      } else {
        reportFailure(results.find((result) => result.status === 'rejected')?.reason);
        setRunning(false);
      }
    } finally {
      staticLoading = false;
    }
  }

  function isPaused() {
    return paused || destroyed;
  }

  async function streamLoop(path, onMessage) {
    const signal = streamController.signal;
    while (!isPaused() && !signal.aborted) {
      try {
        await ctx.api.stream(path, { signal, onMessage });
      } catch (error) {
        if (signal.aborted || isPaused()) break;
        reportFailure(error);
        if (error?.status === 401 || error?.status === 403) break;
      }
      if (signal.aborted || isPaused()) break;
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
      if (paused) return;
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
      if (paused) return;
      data.memory = Number(message?.inuse) || 0;
      renderMemory();
    });
    connectionsLoop();
  }

  async function connectionsLoop() {
    const signal = streamController.signal;
    while (!isPaused() && !signal.aborted) {
      try {
        const snapshot = await ctx.api.connections({ signal, timeout: 8000 });
        if (!paused) {
          reportedFailure = false;
          renderConnectionSnapshot(snapshot);
        }
      } catch (error) {
        if (signal.aborted || isPaused()) break;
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

  function setPaused(value) {
    paused = value;
    refs.liveBtn.innerHTML = icon(paused ? 'play' : 'pause', 30);
    refs.liveBtn.title = paused ? '继续实时更新' : '暂停实时更新';
    refs.liveBtn.setAttribute('aria-label', paused ? '继续实时更新' : '暂停实时更新');
    refs.liveBtn.classList.toggle('paused', paused);
    if (paused) {
      streamController.abort();
    } else {
      startStreams();
      loadStatic();
    }
  }

  const staticTimer = window.setInterval(() => {
    if (!paused) loadStatic();
  }, 8000);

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

  refs.liveBtn.addEventListener('click', () => setPaused(!paused));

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

  startStreams();
  loadStatic();

  return () => {
    destroyed = true;
    window.clearInterval(staticTimer);
    streamController.abort();
  };
}
