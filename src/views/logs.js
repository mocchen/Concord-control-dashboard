import { ApiStream } from '../api.js?v=2026122809';
import { icon } from '../icons.js';
import { t } from '../i18n.js?v=2026122806';
import { emptyState, h, toast } from '../ui.js?v=20261225-1';
import {
  formatClock,
  isAbortError,
  pad2,
} from '../utils.js?v=2026122809';

function levelLabel(type) {
  const labels = {
    debug: '调试',
    info: '信息',
    warning: '警告',
    warn: '警告',
    error: '错误',
    silent: '静默',
  };
  return labels[type] || type;
}

function normalizeLevel(value) {
  const level = String(value ?? 'info').toLowerCase();
  if (level === 'warn') return 'warning';
  if (['debug', 'info', 'warning', 'error', 'silent'].includes(level)) {
    return level;
  }
  return 'info';
}

function toneOf(type) {
  const value = String(type ?? 'info').toLowerCase();
  if (value === 'warning' || value === 'warn') return 'warning';
  if (value === 'error') return 'error';
  if (value === 'debug') return 'debug';
  return 'info';
}

function normalize(entry) {
  const type = toneOf(entry?.type);
  const payload =
    typeof entry?.payload === 'string'
      ? entry.payload
      : typeof entry?.message === 'string'
        ? entry.message
        : JSON.stringify(entry ?? '');
  return { type, payload, time: new Date() };
}

const cachedLogEntries = [];
let cachedLogLevel = 'info';
let cachedLogLevelReady = false;

function matches(entry, query) {
  if (!query) return true;
  return entry.payload.toLowerCase().includes(query) || entry.type.includes(query);
}

export function renderLogs(container, ctx) {
  container.innerHTML = `
    <div class="view-toolbar">
      <span class="tool-chip log-level-chip" id="log-level-chip" title="日志级别跟随核心配置 log-level">日志级别：读取中…</span>
      <label class="search-box">
        ${icon('search', 18)}
        <input id="log-search" type="search" placeholder="过滤日志输出" autocomplete="off" spellcheck="false">
      </label>
      <button class="btn ghost" id="log-toggle" type="button" title="开启日志输出" aria-label="开启日志输出">${icon('play', 16)}<span>开启</span></button>
      <button class="btn ghost" id="log-download" type="button">${icon('download', 16)}<span>下载日志</span></button>
      <button class="btn ghost" id="log-clear" type="button">${icon('trash', 16)}<span>清空</span></button>
    </div>

    <section class="card log-card">
      <div class="card-header">
        <div class="card-label">${icon('terminal', 16)} <span>日志</span></div>
        <span class="log-status" id="log-status">已关闭</span>
      </div>
      <div class="log-list" id="log-list">
        <div class="empty-state">
          <div class="empty-title">日志已关闭</div>
          <div class="empty-detail">点击上方“开启”按钮开始接收日志。</div>
        </div>
      </div>
    </section>`;

  const refs = {
    levelChip: container.querySelector('#log-level-chip'),
    search: container.querySelector('#log-search'),
    toggle: container.querySelector('#log-toggle'),
    download: container.querySelector('#log-download'),
    clear: container.querySelector('#log-clear'),
    status: container.querySelector('#log-status'),
    list: container.querySelector('#log-list'),
  };

  let destroyed = false;
  let enabled = false;
  let level = cachedLogLevel;
  let levelInitialized = cachedLogLevelReady;
  let query = '';
  let stream = null;
  let failureReported = false;
  let entries = cachedLogEntries;

  function visibleEntries() {
    const needle = query.trim().toLowerCase();
    return entries.filter((entry) => matches(entry, needle));
  }

  function nearBottom() {
    return refs.list.scrollHeight - refs.list.scrollTop - refs.list.clientHeight < 80;
  }

  function statusText(text, tone = '') {
    refs.status.textContent = text;
    refs.status.className = `log-status${tone ? ` ${tone}` : ''}`;
  }

  function rowFor(entry) {
    return h(
      'div',
      { class: `log-row ${entry.type}` },
      h('span', { class: 'log-time', text: formatClock(entry.time) }),
      h('span', { class: 'log-level', text: levelLabel(entry.type) }),
      h('span', { class: 'log-payload', text: entry.payload }),
    );
  }

  function renderAll({ scroll = false } = {}) {
    const visible = visibleEntries();
    if (visible.length === 0) {
      if (entries.length === 0) {
        if (enabled) {
          refs.list.replaceChildren(
            h(
              'div',
              { class: 'loading-state' },
              h('span', { class: 'spinner' }),
              '等待日志输出…',
            ),
          );
        } else {
          refs.list.replaceChildren(
            emptyState(
              'terminal',
              '日志已关闭',
              '点击上方“开启”按钮开始接收日志。',
            ),
          );
        }
      } else {
        refs.list.replaceChildren(
          emptyState('search', '没有匹配的日志', '请修改筛选条件或搜索词。'),
        );
      }
      return;
    }
    const rows = visible.map(rowFor);
    refs.list.replaceChildren(...rows);
    if (scroll) refs.list.scrollTop = refs.list.scrollHeight;
  }

  function appendEntry(entry) {
    entries.push(entry);
    if (entries.length > 500) {
      entries.splice(0, entries.length - 500);
      renderAll();
      return;
    }
    if (!matches(entry, query.trim().toLowerCase())) return;
    const stick = nearBottom();
    const wasEmpty = refs.list.querySelector('.empty-state, .loading-state');
    if (wasEmpty) refs.list.replaceChildren();
    refs.list.append(rowFor(entry));
    const rows = refs.list.querySelectorAll('.log-row');
    if (rows.length > 500) rows[0].remove();
    if (stick) refs.list.scrollTop = refs.list.scrollHeight;
  }

  function startStream() {
    if (stream) stream.close();
    failureReported = false;
    statusText('正在连接…');
    stream = new ApiStream(
      ctx.api,
      `/logs?level=${encodeURIComponent(level)}`,
      {
        onOpen: () => {
          if (!destroyed) statusText(enabled ? '实时' : '已关闭', enabled ? 'live' : '');
        },
        onMessage: (message) => {
          if (destroyed || !enabled) return;
          appendEntry(normalize(message));
        },
        onError: (error) => {
          if (destroyed || !enabled || isAbortError(error)) return;
          if (!failureReported) {
            failureReported = true;
            toast(error?.message || '日志流已中断。', 'error');
          }
          if (error?.status === 401 || error?.status === 403) {
            statusText('认证失败', 'bad');
          } else {
            statusText('正在重连…', 'warn');
          }
        },
      },
    ).start();
  }

  function setEnabled(value) {
    enabled = value;
    refs.toggle.innerHTML = enabled
      ? `${icon('pause', 16)}<span>关闭</span>`
      : `${icon('play', 16)}<span>开启</span>`;
    refs.toggle.title = enabled ? '关闭日志输出' : '开启日志输出';
    refs.toggle.setAttribute('aria-label', enabled ? '关闭日志输出' : '开启日志输出');
    if (enabled) {
      startStream();
    } else {
      stream?.close();
      stream = null;
      statusText('已关闭');
    }
    renderAll();
  }

  async function loadLogLevel({ initial = false } = {}) {
    try {
      const configs = await ctx.api.configs({ timeout: 8000 });
      if (destroyed) return;
      const next = normalizeLevel(configs?.['log-level']);
      const changed = levelInitialized && next !== level;
      level = next;
      levelInitialized = true;
      cachedLogLevel = level;
      cachedLogLevelReady = true;
      refs.levelChip.textContent = `日志级别：${levelLabel(level)}`;
      if (changed) {
        if (!initial && enabled) {
          entries.length = 0;
          renderAll();
        }
        if (enabled) startStream();
      }
    } catch (error) {
      if (destroyed || !initial) return;
      if (!isAbortError(error)) {
        refs.levelChip.textContent = `日志级别：${levelLabel(level)}（默认）`;
      }
      levelInitialized = true;
      if (enabled) startStream();
    }
  }

  function downloadLogs() {
    const visible = visibleEntries();
    if (visible.length === 0) {
      toast('没有可下载的日志。', 'info');
      return;
    }
    const now = new Date();
    const stamp = `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}-${pad2(now.getHours())}${pad2(now.getMinutes())}${pad2(now.getSeconds())}`;
    const header = t(
      [
        '# Concord 日志',
        `# 导出时间：${now.toLocaleString()}`,
        `# 日志级别：${levelLabel(level)}（核心配置）`,
        `# 条数：${visible.length}`,
        '',
      ].join('\n'),
    );
    const lines = visible.map(
      (entry) =>
        `[${formatClock(entry.time)}] [${t(levelLabel(entry.type))}] ${entry.payload}`,
    );
    const blob = new Blob([`${header}${lines.join('\n')}\n`], {
      type: 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `concord-logs-${stamp}.log`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(`已下载 ${visible.length} 条日志。`, 'success', { duration: 2000 });
  }

  refs.search.addEventListener('input', () => {
    query = refs.search.value;
    renderAll({ scroll: true });
  });

  refs.toggle.addEventListener('click', () => {
    setEnabled(!enabled);
  });

  refs.download.addEventListener('click', downloadLogs);

  refs.clear.addEventListener('click', () => {
    entries.length = 0;
    renderAll();
  });

  if (levelInitialized) refs.levelChip.textContent = `日志级别：${levelLabel(level)}`;
  renderAll({ scroll: true });
  loadLogLevel({ initial: true });
  const levelTimer = window.setInterval(() => {
    if (!destroyed) loadLogLevel();
  }, 30000);

  return () => {
    destroyed = true;
    window.clearInterval(levelTimer);
    stream?.close();
  };
}
