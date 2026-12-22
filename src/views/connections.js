import { icon } from '../icons.js';
import { flagIconElement } from '../flag-icon.js';
import { confirmDialog, emptyState, h, setButtonBusy, toast } from '../ui.js';
import {
  delay,
  displayNameFor,
  formatBytes,
  formatDuration,
  formatNumber,
  formatSpeed,
  isAbortError,
} from '../utils.js';

function targetOf(connection) {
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

function durationOf(connection) {
  const started = Date.parse(connection?.start || '');
  if (!Number.isFinite(started)) return '—';
  const seconds = Math.max(0, Math.floor((Date.now() - started) / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remaining = seconds % 60;
  if (hours > 0) return `${hours} 小时 ${minutes} 分`;
  if (minutes > 0) return `${minutes} 分 ${remaining} 秒`;
  return `${remaining} 秒`;
}

function ruleOf(connection) {
  const rule = connection?.rule || '';
  const payload = connection?.rulePayload || '';
  if (!rule && !payload) return '—';
  return payload ? `${rule}, ${payload}` : rule;
}

function connectionText(connection) {
  const metadata = connection?.metadata ?? {};
  return [
    metadata.process,
    metadata.sourceIP,
    metadata.host,
    metadata.destinationIP,
    connection?.rule,
    connection?.rulePayload,
    (connection?.chains ?? []).join(' '),
    metadata.network,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

function formatIdle(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  if (total < 10) return '活跃';
  if (total < 60) return `${total} 秒空闲`;
  const minutes = Math.floor(total / 60);
  if (minutes < 60) return `${minutes} 分钟空闲`;
  return `${Math.floor(minutes / 60)} 小时 ${minutes % 60} 分空闲`;
}

function connectionStats(list) {
  const now = Date.now();
  let direct = 0;
  let proxy = 0;
  let reject = 0;
  let timed = 0;
  let totalDuration = 0;
  let maxDuration = 0;
  let totalTraffic = 0;
  for (const connection of list) {
    const exit = String(connection?.chains?.[0] || 'DIRECT').toUpperCase();
    if (exit === 'REJECT' || exit === 'REJECT-DROP') reject += 1;
    else if (['DIRECT', 'PASS', 'COMPATIBLE'].includes(exit)) direct += 1;
    else proxy += 1;

    const started = Date.parse(connection?.start || '');
    if (Number.isFinite(started)) {
      const seconds = Math.max(0, (now - started) / 1000);
      timed += 1;
      totalDuration += seconds;
      maxDuration = Math.max(maxDuration, seconds);
    }
    totalTraffic +=
      (Number(connection?.download) || 0) + (Number(connection?.upload) || 0);
  }
  return {
    direct,
    proxy,
    reject,
    timed,
    avgDuration: timed > 0 ? totalDuration / timed : 0,
    maxDuration,
    avgTraffic: list.length > 0 ? totalTraffic / list.length : 0,
  };
}

function hostEntries(list, sort) {
  const map = new Map();
  for (const connection of list) {
    const metadata = connection?.metadata ?? {};
    const host = metadata.host || metadata.destinationIP || '未知';
    const exit = String(connection?.chains?.[0] || 'DIRECT');
    const traffic =
      (Number(connection?.download) || 0) + (Number(connection?.upload) || 0);
    let entry = map.get(host);
    if (!entry) {
      entry = { host, count: 0, traffic: 0, exits: new Map() };
      map.set(host, entry);
    }
    entry.count += 1;
    entry.traffic += traffic;
    entry.exits.set(exit, (entry.exits.get(exit) || 0) + 1);
  }
  const entries = [...map.values()];
  if (sort === 'traffic') {
    entries.sort(
      (a, b) =>
        b.traffic - a.traffic ||
        b.count - a.count ||
        a.host.localeCompare(b.host),
    );
  } else {
    entries.sort(
      (a, b) =>
        b.count - a.count ||
        b.traffic - a.traffic ||
        a.host.localeCompare(b.host),
    );
  }
  return entries;
}

export function renderConnections(container, ctx) {
  container.innerHTML = `
    <div class="conn-layout">
      <div class="conn-main">
        <div class="view-toolbar">
          <label class="search-box">
            ${icon('search', 18)}
            <input id="conn-search" type="search" placeholder="搜索来源、目标、规则或链路" autocomplete="off" spellcheck="false">
          </label>
          <div class="filter-chips" id="conn-filters" role="group" aria-label="网络筛选">
            <button class="chip-btn active" type="button" data-network="all">全部</button>
            <button class="chip-btn" type="button" data-network="tcp">TCP</button>
            <button class="chip-btn" type="button" data-network="udp">UDP</button>
          </div>
          <button class="btn ghost danger-text" id="conn-close-all" type="button" disabled>
            ${icon('trash', 16)}<span>全部关闭</span>
          </button>
          <button class="btn ghost danger-text" id="conn-close-idle" type="button" disabled>
            ${icon('clock', 16)}<span>清理空闲</span>
          </button>
        </div>

        <section class="card connections-full">
          <div class="card-header">
            <div class="card-label">${icon('connections', 16)} <span>实时连接</span></div>
            <div class="conn-list-tools">
              <span class="conn-list-meta" id="conn-list-meta">加载中…</span>
              <div class="conn-sort" id="conn-sort" role="group" aria-label="连接排序">
                <button class="chip-btn active" type="button" data-conn-sort="default" title="按核心返回顺序">默认</button>
                <button class="chip-btn" type="button" data-conn-sort="speed" title="按当前网速从高到低排序">按网速</button>
                <button class="chip-btn" type="button" data-conn-sort="idle" title="按空闲时间从长到短排序">按空闲</button>
              </div>
            </div>
          </div>
          <div class="conn-rows" id="conn-rows">
            <div class="loading-state"><span class="spinner"></span>正在加载连接…</div>
          </div>
        </section>
      </div>

      <aside class="conn-side">
        <section class="card conn-overview-card">
          <div class="card-header">
            <div class="card-label">${icon('activity', 16)} 连接概览</div>
          </div>
          <div class="conn-overview-grid">
            <div class="conn-overview-item">
              <span class="conn-overview-label">活跃连接</span>
              <span class="conn-overview-value" id="conn-count">0</span>
            </div>
            <div class="conn-overview-item">
              <span class="conn-overview-label">下载总量</span>
              <span class="conn-overview-value" id="conn-download-total">0 B</span>
            </div>
            <div class="conn-overview-item">
              <span class="conn-overview-label">上传总量</span>
              <span class="conn-overview-value" id="conn-upload-total">0 B</span>
            </div>
            <div class="conn-overview-item">
              <span class="conn-overview-label">内存</span>
              <span class="conn-overview-value" id="conn-memory">—</span>
            </div>
          </div>
        </section>

        <div class="conn-side-row">
          <section class="card conn-insight-card">
            <div class="card-header">
              <div class="card-label">${icon('activity', 16)} 实时吞吐</div>
            </div>
            <div class="conn-rate-grid">
              <div class="conn-rate-item"><span>上传</span><strong id="conn-up-rate">0 B/s</strong></div>
              <div class="conn-rate-item"><span>下载</span><strong id="conn-down-rate">0 B/s</strong></div>
            </div>
            <div class="conn-rate-total">累计流量 <span id="conn-total-traffic">0 B</span></div>
          </section>

          <section class="card conn-insight-card">
            <div class="card-header">
              <div class="card-label">${icon('route', 16)} 分流与质量</div>
            </div>
            <div class="conn-split-row">
              <span class="conn-split-item"><span class="conn-dot direct"></span>直连 <strong id="conn-direct-count">0</strong></span>
              <span class="conn-split-item"><span class="conn-dot proxy"></span>代理 <strong id="conn-proxy-count">0</strong></span>
              <span class="conn-split-item"><span class="conn-dot reject"></span>拦截 <strong id="conn-reject-count">0</strong></span>
            </div>
            <div class="conn-quality-grid">
              <div><span>平均时长</span><strong id="conn-avg-duration">—</strong></div>
              <div><span>最长连接</span><strong id="conn-max-duration">—</strong></div>
              <div><span>平均流量</span><strong id="conn-avg-traffic">—</strong></div>
            </div>
          </section>
        </div>

        <section class="card conn-insight-card conn-hosts-card">
          <div class="card-header">
            <div class="card-label">${icon('globe', 16)} 热点主机</div>
            <div class="conn-host-sort" id="conn-host-sort" role="group" aria-label="热点主机排序">
              <button class="chip-btn active" type="button" data-host-sort="count">按连接</button>
              <button class="chip-btn" type="button" data-host-sort="traffic">按流量</button>
            </div>
          </div>
          <div class="conn-host-head">
            <span>主机</span><span>出口</span><span>连接</span><span>流量</span>
          </div>
          <div class="conn-host-list" id="conn-hosts"></div>
        </section>
      </aside>
    </div>`;

  const refs = {
    search: container.querySelector('#conn-search'),
    filters: container.querySelector('#conn-filters'),
    closeAll: container.querySelector('#conn-close-all'),
    closeIdle: container.querySelector('#conn-close-idle'),
    count: container.querySelector('#conn-count'),
    downloadTotal: container.querySelector('#conn-download-total'),
    uploadTotal: container.querySelector('#conn-upload-total'),
    memory: container.querySelector('#conn-memory'),
    upRate: container.querySelector('#conn-up-rate'),
    downRate: container.querySelector('#conn-down-rate'),
    totalTraffic: container.querySelector('#conn-total-traffic'),
    directCount: container.querySelector('#conn-direct-count'),
    proxyCount: container.querySelector('#conn-proxy-count'),
    rejectCount: container.querySelector('#conn-reject-count'),
    avgDuration: container.querySelector('#conn-avg-duration'),
    maxDuration: container.querySelector('#conn-max-duration'),
    avgTraffic: container.querySelector('#conn-avg-traffic'),
    hosts: container.querySelector('#conn-hosts'),
    hostSort: container.querySelector('#conn-host-sort'),
    connSort: container.querySelector('#conn-sort'),
    listMeta: container.querySelector('#conn-list-meta'),
    rows: container.querySelector('#conn-rows'),
  };

  let destroyed = false;
  let connections = [];
  let uploadTotal = 0;
  let downloadTotal = 0;
  let memory = 0;
  let upRate = 0;
  let downRate = 0;
  let lastSnapshot = null;
  let previousConnections = new Map();
  let previousConnectionsAt = 0;
  let connectionRates = new Map();
  let search = '';
  let network = 'all';
  let hostSort = 'count';
  let connectionSort = 'default';
  let failureReported = false;
  let closingAll = false;
  const closing = new Set();
  const activity = new Map();
  const IDLE_THRESHOLD = 30;
  const controller = new AbortController();

  function filtered() {
    const needle = search.trim().toLowerCase();
    const list = connections.filter((connection) => {
      const kind = String(connection?.metadata?.network || '').toLowerCase();
      if (network !== 'all' && kind !== network) return false;
      if (!needle) return true;
      return connectionText(connection).includes(needle);
    });
    if (connectionSort === 'speed') {
      list.sort((a, b) => {
        const aRate = connectionRates.get(String(a.id))?.total || 0;
        const bRate = connectionRates.get(String(b.id))?.total || 0;
        if (bRate !== aRate) return bRate - aRate;
        const aTraffic =
          (Number(a.download) || 0) + (Number(a.upload) || 0);
        const bTraffic =
          (Number(b.download) || 0) + (Number(b.upload) || 0);
        return bTraffic - aTraffic;
      });
    } else if (connectionSort === 'idle') {
      list.sort((a, b) => idleSeconds(b) - idleSeconds(a));
    }
    return list;
  }

  function idleSeconds(connection) {
    const item = activity.get(String(connection?.id));
    return item ? Math.max(0, (Date.now() - item.lastActivity) / 1000) : 0;
  }

  function isIdle(connection) {
    return idleSeconds(connection) >= IDLE_THRESHOLD;
  }

  function renderRow(connection) {
    const metadata = connection?.metadata ?? {};
    const source = metadata.process || metadata.sourceIP || '未知';
    const kind = String(metadata.network || metadata.type || 'tcp').toUpperCase();
    const target = targetOf(connection);
    const destination = metadata.destinationIP || '';
    const chains = connection?.chains ?? [];
    const exit = chains[0] || 'DIRECT';
    const chainLabel = (chains.length > 0 ? chains : ['DIRECT'])
      .map(displayNameFor)
      .join(' → ');
    const flagIcon = flagIconElement(exit, { className: 'conn-flag' });
    const ruleText = ruleOf(connection);
    const sourcePort = metadata.sourcePort ? `:${metadata.sourcePort}` : '';
    const sourceAddress = metadata.sourceIP
      ? `${metadata.sourceIP}${sourcePort}`
      : '';
    const sourceDetail = [sourceAddress, metadata.inboundName]
      .filter(Boolean)
      .join(' · ');
    const destinationPort = metadata.destinationPort
      ? `:${metadata.destinationPort}`
      : '';
    const targetDetails = [];
    if (destination && destination !== metadata.host) {
      targetDetails.push(`${destination}${destinationPort}`);
    }
    if (metadata.sniffHost && metadata.sniffHost !== metadata.host) {
      targetDetails.push(`SNI ${metadata.sniffHost}`);
    }
    const closeButton = h('button', {
      class: 'icon-btn subtle compact conn-close',
      type: 'button',
      dataset: { closeId: connection.id },
      title: '关闭连接',
      'aria-label': `关闭连接 ${connection.id}`,
      disabled: closing.has(String(connection.id)),
      html: closing.has(String(connection.id))
        ? '<span class="mini-spinner"></span>'
        : icon('x', 16),
    });

    const totalTraffic =
      (Number(connection?.download) || 0) + (Number(connection?.upload) || 0);
    const rate = connectionRates.get(String(connection.id));
    const idle = idleSeconds(connection);
    const badgeText =
      (String(source).replace(/^www\./i, '').trim()[0] || '?').toUpperCase();
    const meta = [];
    if (ruleText && ruleText !== '—') {
      meta.push(
        h('span', { class: 'conn-entry-rule', title: ruleText, text: ruleText }),
      );
    }
    meta.push(
      h('span', {
        class: 'conn-entry-meta-item',
        text: durationOf(connection),
      }),
    );
    const exitNode = h('span', {
      class: 'conn-entry-exit',
      title: chains.join(' → ') || 'DIRECT',
    });
    if (flagIcon) exitNode.append(flagIcon);
    exitNode.append(
      h('span', {
        class: 'conn-entry-exit-name',
        text: displayNameFor(exit),
      }),
    );
    meta.push(exitNode);
    meta.push(
      h('span', {
        class: 'conn-entry-meta-item',
        text: `${source} · ${kind}`,
        title: metadata.processPath || source,
      }),
    );
    const subParts = [];
    if (sourceDetail) subParts.push(sourceDetail);
    if (targetDetails.length > 0) subParts.push(targetDetails.join(' · '));
    const subText = subParts.join(' · ');
    const row = h('div', { class: 'conn-entry' });
    row.append(
      h('span', {
        class: 'conn-entry-badge',
        text: badgeText,
        title: source,
      }),
      h(
        'div',
        { class: 'conn-entry-main' },
        h('div', { class: 'conn-entry-target', text: target, title: target }),
        h('div', { class: 'conn-entry-meta' }, ...meta),
        subText
          ? h('div', { class: 'conn-entry-sub', text: subText, title: subText })
          : null,
      ),
      h(
        'div',
        { class: 'conn-entry-side' },
        h(
          'div',
          { class: 'conn-entry-side-top' },
          h('span', {
            class: 'conn-entry-traffic',
            text: formatBytes(totalTraffic),
            title: `下载 ${formatBytes(connection.download)} / 上传 ${formatBytes(connection.upload)}`,
          }),
          closeButton,
        ),
        h('span', {
          class: 'conn-entry-traffic-sub',
          text: `↓ ${formatSpeed(rate?.download || 0)}  ↑ ${formatSpeed(rate?.upload || 0)}`,
        }),
        h('span', {
          class: `conn-entry-idle${idle >= IDLE_THRESHOLD ? ' is-idle' : ''}`,
          text: formatIdle(idle),
        }),
      ),
    );
    return row;
  }

  function renderHosts() {
    for (const button of refs.hostSort.querySelectorAll('[data-host-sort]')) {
      button.classList.toggle('active', button.dataset.hostSort === hostSort);
    }
    const entries = hostEntries(connections, hostSort);
    if (entries.length === 0) {
      refs.hosts.replaceChildren(
        h('div', { class: 'conn-host-empty', text: '暂无连接数据。' }),
      );
      return;
    }
    refs.hosts.replaceChildren(
      ...entries.slice(0, 8).map((entry) => {
        const exits = [...entry.exits.keys()];
        const exitNode = exits.length === 1 ? exits[0] : '';
        const exitCell = h('span', {
          class: 'conn-host-exit',
          title: exits.join(' / '),
        });
        if (exitNode) {
          const flag = flagIconElement(exitNode, { className: 'conn-flag' });
          if (flag) exitCell.append(flag);
          exitCell.append(
            h('span', {
              class: 'conn-host-exit-name',
              text: displayNameFor(exitNode),
            }),
          );
        } else {
          exitCell.append(
            h('span', { class: 'conn-host-exit-name', text: '多个出口' }),
          );
        }
        const label = entry.host.replace(/^www\./i, '').trim();
        const badge = (label[0] || '?').toUpperCase();
        return h(
          'div',
          { class: 'conn-host-row' },
          h(
            'span',
            { class: 'conn-host-host' },
            h('span', { class: 'conn-host-badge', text: badge }),
            h('span', {
              class: 'conn-host-name',
              text: entry.host,
              title: entry.host,
            }),
          ),
          exitCell,
          h('span', {
            class: 'conn-host-count',
            text: formatNumber(entry.count),
          }),
          h('span', {
            class: 'conn-host-traffic',
            text: formatBytes(entry.traffic),
          }),
        );
      }),
    );
  }

  function render() {
    refs.count.textContent = formatNumber(connections.length);
    refs.downloadTotal.textContent = formatBytes(downloadTotal);
    refs.uploadTotal.textContent = formatBytes(uploadTotal);
    refs.memory.textContent = memory > 0 ? formatBytes(memory) : '—';
    refs.upRate.textContent = formatSpeed(upRate);
    refs.downRate.textContent = formatSpeed(downRate);
    refs.totalTraffic.textContent = formatBytes(uploadTotal + downloadTotal);
    const stats = connectionStats(connections);
    refs.directCount.textContent = formatNumber(stats.direct);
    refs.proxyCount.textContent = formatNumber(stats.proxy);
    refs.rejectCount.textContent = formatNumber(stats.reject);
    refs.avgDuration.textContent =
      stats.timed > 0 ? formatDuration(stats.avgDuration) : '—';
    refs.maxDuration.textContent =
      stats.timed > 0 ? formatDuration(stats.maxDuration) : '—';
    refs.avgTraffic.textContent =
      connections.length > 0 ? formatBytes(stats.avgTraffic) : '—';
    renderHosts();
    for (const button of refs.connSort.querySelectorAll('[data-conn-sort]')) {
      button.classList.toggle(
        'active',
        button.dataset.connSort === connectionSort,
      );
    }
    refs.closeAll.disabled = connections.length === 0 || closingAll;
    const idleCount = connections.filter(isIdle).length;
    refs.closeIdle.disabled = idleCount === 0 || closingAll;
    refs.closeIdle.title = idleCount
      ? `关闭 ${idleCount} 条空闲超过 ${IDLE_THRESHOLD} 秒的连接`
      : `没有超过 ${IDLE_THRESHOLD} 秒未产生流量的连接`;
    const visible = filtered();
    refs.listMeta.textContent = `显示 ${formatNumber(visible.length)} 条 · 活跃 ${formatNumber(connections.length)} 条`;

    if (connections.length === 0) {
      refs.rows.replaceChildren(
        emptyState(
          'connections',
          '暂无活跃连接',
          '客户端通过核心发送流量时，连接会显示在这里。',
        ),
      );
      return;
    }
    if (visible.length === 0) {
      refs.rows.replaceChildren(
        emptyState('search', '没有匹配的连接', '请修改筛选条件或搜索词。'),
      );
      return;
    }
    refs.rows.replaceChildren(...visible.slice(0, 200).map(renderRow));
    if (visible.length > 200) {
      refs.rows.append(
        h('div', { class: 'conn-more' }, `另有 ${formatNumber(visible.length - 200)} 条未显示`),
      );
    }
  }

  async function closeOne(id) {
    if (closing.has(String(id))) return;
    closing.add(String(id));
    render();
    try {
      await ctx.api.closeConnection(id);
      connections = connections.filter((connection) => String(connection.id) !== String(id));
      render();
      toast('已关闭连接。', 'success', { duration: 1600 });
    } catch (error) {
      if (!isAbortError(error)) toast(error?.message || '无法关闭该连接。', 'error');
    } finally {
      closing.delete(String(id));
      if (!destroyed) render();
    }
  }

  async function closeAll() {
    if (closingAll || connections.length === 0) return;
    const ok = await confirmDialog({
      title: '关闭全部连接',
      message: `确定关闭全部 ${formatNumber(connections.length)} 条活跃连接吗？`,
      confirmLabel: '全部关闭',
      danger: true,
    });
    if (!ok) return;
    closingAll = true;
    setButtonBusy(refs.closeAll, true, '正在关闭…');
    try {
      await ctx.api.closeAllConnections();
      connections = [];
      render();
      toast('已关闭全部连接。', 'success');
    } catch (error) {
      if (!isAbortError(error)) toast(error?.message || '无法关闭连接。', 'error');
    } finally {
      closingAll = false;
      if (!destroyed) setButtonBusy(refs.closeAll, false);
      if (!destroyed) render();
    }
  }

  async function closeIdle() {
    if (closingAll) return;
    const idle = connections.filter(isIdle);
    if (idle.length === 0) return;
    const ok = await confirmDialog({
      title: '清理空闲连接',
      message: `确定关闭 ${formatNumber(idle.length)} 条超过 ${IDLE_THRESHOLD} 秒没有流量的连接吗？长连接可能会被客户端重新建立。`,
      confirmLabel: '清理空闲',
      danger: true,
    });
    if (!ok) return;
    closingAll = true;
    setButtonBusy(refs.closeIdle, true, '清理中…');
    try {
      for (const connection of idle) {
        try {
          await ctx.api.closeConnection(connection.id);
        } catch (error) {
          if (!isAbortError(error)) throw error;
        }
      }
      const ids = new Set(idle.map((connection) => String(connection.id)));
      connections = connections.filter((connection) => !ids.has(String(connection.id)));
      toast(`已清理 ${idle.length} 条空闲连接。`, 'success');
    } catch (error) {
      if (!isAbortError(error)) toast(error?.message || '无法清理空闲连接。', 'error');
    } finally {
      closingAll = false;
      if (!destroyed) setButtonBusy(refs.closeIdle, false);
      if (!destroyed) render();
    }
  }

  refs.search.addEventListener('input', () => {
    search = refs.search.value;
    render();
  });
  refs.filters.addEventListener('click', (event) => {
    const button = event.target.closest('[data-network]');
    if (!button) return;
    network = button.dataset.network;
    for (const option of refs.filters.querySelectorAll('[data-network]')) {
      option.classList.toggle('active', option === button);
    }
    render();
  });
  refs.closeAll.addEventListener('click', () => closeAll());
  refs.closeIdle.addEventListener('click', () => closeIdle());
  refs.hostSort.addEventListener('click', (event) => {
    const button = event.target.closest('[data-host-sort]');
    if (!button) return;
    hostSort = button.dataset.hostSort === 'traffic' ? 'traffic' : 'count';
    render();
  });
  refs.connSort.addEventListener('click', (event) => {
    const button = event.target.closest('[data-conn-sort]');
    if (!button) return;
    connectionSort = ['speed', 'idle'].includes(button.dataset.connSort)
      ? button.dataset.connSort
      : 'default';
    render();
  });
  refs.rows.addEventListener('click', (event) => {
    const button = event.target.closest('[data-close-id]');
    if (button) closeOne(button.dataset.closeId);
  });

  render();

  function applySnapshot(snapshot) {
    if (destroyed || !snapshot) return;
    connections = Array.isArray(snapshot.connections) ? snapshot.connections : [];
    const nextUploadTotal = Number(snapshot.uploadTotal) || 0;
    const nextDownloadTotal = Number(snapshot.downloadTotal) || 0;
    const now = Date.now();
    const nextConnections = new Map();
    const nextRates = new Map();
    const connectionSeconds = previousConnectionsAt
      ? (now - previousConnectionsAt) / 1000
      : 0;
    for (const connection of connections) {
      const id = String(connection.id);
      const download = Number(connection.download) || 0;
      const upload = Number(connection.upload) || 0;
      nextConnections.set(id, { download, upload });
      const previous = previousConnections.get(id);
      const existingActivity = activity.get(id);
      if (!existingActivity) {
        activity.set(id, { lastActivity: now });
      } else if (
        previous &&
        (download > previous.download || upload > previous.upload)
      ) {
        existingActivity.lastActivity = now;
      }
      if (connectionSeconds > 0 && previous) {
        const downloadRate = Math.max(
          0,
          (download - previous.download) / connectionSeconds,
        );
        const uploadRate = Math.max(
          0,
          (upload - previous.upload) / connectionSeconds,
        );
        nextRates.set(id, {
          download: downloadRate,
          upload: uploadRate,
          total: downloadRate + uploadRate,
        });
      }
    }
    for (const id of activity.keys()) {
      if (!nextConnections.has(id)) activity.delete(id);
    }
    previousConnections = nextConnections;
    previousConnectionsAt = now;
    connectionRates = nextRates;
    if (lastSnapshot) {
      const seconds = (now - lastSnapshot.time) / 1000;
      if (seconds > 0) {
        const uploadDelta = nextUploadTotal - lastSnapshot.upload;
        const downloadDelta = nextDownloadTotal - lastSnapshot.download;
        upRate = uploadDelta >= 0 ? uploadDelta / seconds : 0;
        downRate = downloadDelta >= 0 ? downloadDelta / seconds : 0;
      }
    }
    lastSnapshot = {
      upload: nextUploadTotal,
      download: nextDownloadTotal,
      time: now,
    };
    uploadTotal = nextUploadTotal;
    downloadTotal = nextDownloadTotal;
    memory = Number(snapshot.memory) || 0;
    failureReported = false;
    render();
  }

  let socket = null;
  let socketTimer = null;
  let socketAttempts = 0;
  let polling = false;

  async function pollLoop() {
    while (!destroyed && !controller.signal.aborted) {
      try {
        const snapshot = await ctx.api.connections({
          signal: controller.signal,
          timeout: 8000,
        });
        applySnapshot(snapshot);
      } catch (error) {
        if (destroyed || controller.signal.aborted || isAbortError(error)) break;
        if (!failureReported) {
          failureReported = true;
          toast(error?.message || '无法加载连接。', 'error');
        }
        if (error?.status === 401 || error?.status === 403) {
          refs.listMeta.textContent = '认证失败';
          break;
        }
        refs.listMeta.textContent = '正在重连…';
      }
      try {
        await delay(1000, controller.signal);
      } catch {
        break;
      }
    }
  }

  // Concord pushes connection snapshots over WebSocket; fall back to the
  // one-second poll when the socket cannot be opened (for example behind a
  // reverse proxy that does not forward Upgrade requests).
  function startPolling() {
    if (polling || destroyed || controller.signal.aborted) return;
    if (socket) {
      const old = socket;
      socket = null;
      try {
        old.close();
      } catch {
        // Already closed.
      }
    }
    window.clearTimeout(socketTimer);
    socketTimer = null;
    polling = true;
    pollLoop();
  }

  function startRealtime() {
    if (destroyed || controller.signal.aborted || polling) return;
    if (typeof WebSocket === 'undefined') {
      startPolling();
      return;
    }
    let url;
    try {
      url = ctx.api.websocketUrl('/connections', { interval: 1000 });
    } catch {
      startPolling();
      return;
    }
    let ws;
    try {
      ws = new WebSocket(url);
    } catch {
      startPolling();
      return;
    }
    socket = ws;
    let opened = false;
    ws.onopen = () => {
      if (socket !== ws) return;
      opened = true;
      socketAttempts = 0;
      failureReported = false;
    };
    ws.onmessage = (event) => {
      if (socket !== ws || destroyed) return;
      try {
        const snapshot = JSON.parse(event.data);
        applySnapshot(snapshot);
      } catch {
        // Ignore a malformed frame; the next snapshot replaces it.
      }
    };
    ws.onerror = () => {};
    ws.onclose = () => {
      if (socket !== ws) return;
      socket = null;
      if (destroyed || controller.signal.aborted || polling) return;
      if (!opened) {
        socketAttempts += 1;
        if (socketAttempts >= 2) {
          startPolling();
          return;
        }
      }
      socketTimer = window.setTimeout(startRealtime, 800);
    };
  }

  startRealtime();

  return () => {
    destroyed = true;
    controller.abort();
    window.clearTimeout(socketTimer);
    if (socket) {
      const ws = socket;
      socket = null;
      try {
        ws.close();
      } catch {
        // Already closed.
      }
    }
  };
}
