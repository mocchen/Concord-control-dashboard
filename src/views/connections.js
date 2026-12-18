import { icon } from '../icons.js';
import { flagIconElement } from '../flag-icon.js';
import { confirmDialog, emptyState, h, setButtonBusy, toast } from '../ui.js';
import {
  delay,
  displayNameFor,
  formatBytes,
  formatNumber,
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

export function renderConnections(container, ctx) {
  container.innerHTML = `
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
    </div>

    <div class="stat-strip">
      <div class="stat-chip"><span class="stat-label">活跃</span><span class="stat-value" id="conn-count">0</span></div>
      <div class="stat-chip"><span class="stat-label">下载总量</span><span class="stat-value" id="conn-download-total">0 B</span></div>
      <div class="stat-chip"><span class="stat-label">上传总量</span><span class="stat-value" id="conn-upload-total">0 B</span></div>
      <div class="stat-chip"><span class="stat-label">内存</span><span class="stat-value" id="conn-memory">—</span></div>
    </div>

    <section class="card connections-full">
      <div class="card-header">
        <div class="card-label">${icon('connections', 16)} <span>实时连接</span></div>
        <span class="conn-list-meta" id="conn-list-meta">加载中…</span>
      </div>
      <div class="conn-table conn-table-full">
        <div class="conn-head conn-head-full">
          <span>来源</span>
          <span>目标</span>
          <span>链路</span>
          <span>规则</span>
          <span>下载</span>
          <span>上传</span>
          <span>时长</span>
          <span></span>
        </div>
        <div class="conn-rows" id="conn-rows">
          <div class="loading-state"><span class="spinner"></span>正在加载连接…</div>
        </div>
      </div>
    </section>`;

  const refs = {
    search: container.querySelector('#conn-search'),
    filters: container.querySelector('#conn-filters'),
    closeAll: container.querySelector('#conn-close-all'),
    count: container.querySelector('#conn-count'),
    downloadTotal: container.querySelector('#conn-download-total'),
    uploadTotal: container.querySelector('#conn-upload-total'),
    memory: container.querySelector('#conn-memory'),
    listMeta: container.querySelector('#conn-list-meta'),
    rows: container.querySelector('#conn-rows'),
  };

  let destroyed = false;
  let connections = [];
  let uploadTotal = 0;
  let downloadTotal = 0;
  let memory = 0;
  let search = '';
  let network = 'all';
  let failureReported = false;
  let closingAll = false;
  const closing = new Set();
  const controller = new AbortController();

  function filtered() {
    const needle = search.trim().toLowerCase();
    return connections.filter((connection) => {
      const kind = String(connection?.metadata?.network || '').toLowerCase();
      if (network !== 'all' && kind !== network) return false;
      if (!needle) return true;
      return connectionText(connection).includes(needle);
    });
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
    const row = h('div', { class: 'conn-row conn-row-full' });
    const sourceCell = h('div', { class: 'conn-source' });
    sourceCell.append(
      h('span', { class: 'conn-app', text: source, title: metadata.processPath || source }),
      h('span', { class: 'conn-proto', text: kind }),
    );
    if (metadata.sourceIP && metadata.process) {
      sourceCell.append(h('span', { class: 'conn-sub', text: metadata.sourceIP }));
    }

    const targetCell = h('div', { class: 'conn-target', title: target });
    targetCell.append(h('span', { class: 'conn-target-main', text: target }));
    if (destination && destination !== metadata.host) {
      targetCell.append(h('span', { class: 'conn-sub', text: destination }));
    }

    const chainCell = h('div', { class: 'conn-chain', title: chains.join(' → ') || 'DIRECT' });
    if (flagIcon) chainCell.append(flagIcon);
    chainCell.append(
      h('span', {
        class: 'conn-chain-name',
        text: chainLabel,
      }),
    );

    const ruleCell = h('div', { class: 'conn-rule', title: ruleText, text: ruleText });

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

    row.append(
      sourceCell,
      targetCell,
      chainCell,
      ruleCell,
      h('div', { class: 'conn-mono', text: formatBytes(connection.download) }),
      h('div', { class: 'conn-mono', text: formatBytes(connection.upload) }),
      h('div', { class: 'conn-duration', text: durationOf(connection) }),
      closeButton,
    );
    return row;
  }

  function render() {
    refs.count.textContent = formatNumber(connections.length);
    refs.downloadTotal.textContent = formatBytes(downloadTotal);
    refs.uploadTotal.textContent = formatBytes(uploadTotal);
    refs.memory.textContent = memory > 0 ? formatBytes(memory) : '—';
    refs.closeAll.disabled = connections.length === 0 || closingAll;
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
  refs.rows.addEventListener('click', (event) => {
    const button = event.target.closest('[data-close-id]');
    if (button) closeOne(button.dataset.closeId);
  });

  render();

  (async () => {
    while (!destroyed && !controller.signal.aborted) {
      try {
        const snapshot = await ctx.api.connections({
          signal: controller.signal,
          timeout: 8000,
        });
        if (!destroyed && snapshot) {
          connections = Array.isArray(snapshot.connections) ? snapshot.connections : [];
          uploadTotal = Number(snapshot.uploadTotal) || 0;
          downloadTotal = Number(snapshot.downloadTotal) || 0;
          memory = Number(snapshot.memory) || 0;
          failureReported = false;
          render();
        }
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
  })();

  return () => {
    destroyed = true;
    controller.abort();
  };
}
