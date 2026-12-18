import { ApiStream } from '../api.js';
import { icon } from '../icons.js';
import { emptyState, h, toast } from '../ui.js';
import {
  formatClock,
  isAbortError,
} from '../utils.js';

const LEVELS = [
  ['debug', '调试'],
  ['info', '信息'],
  ['warning', '警告'],
  ['error', '错误'],
];

function levelLabel(type) {
  const labels = { debug: '调试', info: '信息', warning: '警告', error: '错误' };
  return labels[type] || type;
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

function matches(entry, query) {
  if (!query) return true;
  return entry.payload.toLowerCase().includes(query) || entry.type.includes(query);
}

export function renderLogs(container, ctx) {
  container.innerHTML = `
    <div class="view-toolbar">
      <div class="filter-chips" id="log-levels" role="group" aria-label="日志级别">
        ${LEVELS.map(
          ([value, label]) =>
            `<button class="chip-btn${value === 'info' ? ' active' : ''}" type="button" data-level="${value}">${label}</button>`,
        ).join('')}
      </div>
      <label class="search-box">
        ${icon('search', 18)}
        <input id="log-search" type="search" placeholder="过滤日志输出" autocomplete="off" spellcheck="false">
      </label>
      <button class="btn ghost" id="log-pause" type="button">${icon('pause', 16)}<span>暂停</span></button>
      <button class="btn ghost" id="log-clear" type="button">${icon('trash', 16)}<span>清空</span></button>
    </div>

    <section class="card log-card">
      <div class="card-header">
        <div class="card-label">${icon('terminal', 16)} <span>日志</span></div>
        <span class="log-status" id="log-status">正在连接…</span>
      </div>
      <div class="log-list" id="log-list">
        <div class="loading-state"><span class="spinner"></span>等待日志输出…</div>
      </div>
    </section>`;

  const refs = {
    levels: container.querySelector('#log-levels'),
    search: container.querySelector('#log-search'),
    pause: container.querySelector('#log-pause'),
    clear: container.querySelector('#log-clear'),
    status: container.querySelector('#log-status'),
    list: container.querySelector('#log-list'),
  };

  let destroyed = false;
  let paused = false;
  let level = 'info';
  let query = '';
  let stream = null;
  let failureReported = false;
  let entries = [];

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
    const needle = query.trim().toLowerCase();
    const visible = entries.filter((entry) => matches(entry, needle));
    if (visible.length === 0) {
      refs.list.replaceChildren(
        emptyState(
          'terminal',
          entries.length === 0 ? '暂无日志' : '没有匹配的日志',
          entries.length === 0
            ? '核心输出日志后会显示在这里。'
            : '请修改筛选条件或搜索词。',
        ),
      );
      return;
    }
    const rows = visible.map(rowFor);
    refs.list.replaceChildren(...rows);
    if (scroll) refs.list.scrollTop = refs.list.scrollHeight;
  }

  function appendEntry(entry) {
    entries.push(entry);
    if (entries.length > 500) {
      entries = entries.slice(-500);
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
          if (!destroyed) statusText(paused ? '已暂停' : '实时', paused ? '' : 'live');
        },
        onMessage: (message) => {
          if (destroyed || paused) return;
          appendEntry(normalize(message));
        },
        onError: (error) => {
          if (destroyed || isAbortError(error)) return;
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

  function setPaused(value) {
    paused = value;
    refs.pause.innerHTML = paused
      ? `${icon('play', 16)}<span>继续</span>`
      : `${icon('pause', 16)}<span>暂停</span>`;
    refs.pause.classList.toggle('active', paused);
    statusText(paused ? '已暂停' : '实时', paused ? '' : 'live');
  }

  refs.levels.addEventListener('click', (event) => {
    const button = event.target.closest('[data-level]');
    if (!button || button.dataset.level === level) return;
    level = button.dataset.level;
    for (const option of refs.levels.querySelectorAll('[data-level]')) {
      option.classList.toggle('active', option === button);
    }
    entries = [];
    renderAll();
    startStream();
  });

  refs.search.addEventListener('input', () => {
    query = refs.search.value;
    renderAll({ scroll: true });
  });

  refs.pause.addEventListener('click', () => {
    setPaused(!paused);
  });

  refs.clear.addEventListener('click', () => {
    entries = [];
    renderAll();
  });

  startStream();

  return () => {
    destroyed = true;
    stream?.close();
  };
}
