import { icon } from '../icons.js';
import { emptyState, h, toast } from '../ui.js?v=20261225-1';
import { formatNumber, isAbortError } from '../utils.js?v=2026122809';

const PAGE_SIZE = 150;
const PAGE_STEP = 300;

function hitsText(rule) {
  const hitCount = Number(rule?.extra?.hitCount) || 0;
  const missCount = Number(rule?.extra?.missCount) || 0;
  const lines = [];
  lines.push(`命中次数：${formatNumber(hitCount)}`);
  lines.push(`未命中次数：${formatNumber(missCount)}`);
  const hitAt = rule?.extra?.hitAt;
  if (hitAt && !String(hitAt).startsWith('0001-01-01')) {
    lines.push(`最近命中：${new Date(hitAt).toLocaleString()}`);
  }
  return lines;
}

function setText(el, value) {
  if (!el) return;
  const str = String(value ?? '');
  if (el.textContent === str) return;
  if (el.childNodes.length === 1 && el.firstChild.nodeType === 3) {
    el.firstChild.nodeValue = str;
  } else {
    el.textContent = str;
  }
}

let cachedRulesSnapshot = null;

export function primeRulesCache(list) {
  if (Array.isArray(list)) cachedRulesSnapshot = list;
}

export function renderRules(container, ctx) {
  container.innerHTML = `
    <div class="view-toolbar">
      <label class="search-box">
        ${icon('search', 18)}
        <input id="rule-search" type="search" placeholder="搜索规则、类型或策略" autocomplete="off" spellcheck="false">
      </label>
      <button class="btn ghost" id="rule-refresh" type="button">${icon('refresh', 16)}<span>刷新</span></button>
      <button class="btn ghost" id="rule-enable-all" type="button" hidden>${icon('check', 16)}<span>全部启用</span></button>
    </div>
    <div class="proxy-summary" id="rule-summary">正在加载规则…</div>
    <div class="rules-card card" id="rule-list">
      <div class="loading-state"><span class="spinner"></span>正在加载规则…</div>
    </div>`;

  const refs = {
    search: container.querySelector('#rule-search'),
    refresh: container.querySelector('#rule-refresh'),
    enableAll: container.querySelector('#rule-enable-all'),
    summary: container.querySelector('#rule-summary'),
    list: container.querySelector('#rule-list'),
  };

  const ruleHead = h(
    'div',
    { class: 'rule-row rule-head' },
    h('span', { class: 'rule-index', text: '序号' }),
    h('span', { class: 'rule-type', text: '类型' }),
    h('span', { class: 'rule-main', text: '内容 / 策略' }),
    h('span', { class: 'rule-hits', text: '命中' }),
    h('span', { class: 'rule-toggle-space' }),
  );
  const listScroll = h('div', { class: 'rules-list-scroll' });

  let destroyed = false;
  let loading = false;
  let query = '';
  let rules = cachedRulesSnapshot ? [...cachedRulesSnapshot] : [];
  let loadError = '';
  let limit = PAGE_SIZE;
  let searchTimer = null;
  let listMode = '';
  let stateVersion = '';
  const toggling = new Set();
  const rowCache = new Map();

  function ruleDisabled(rule) {
    return Boolean(rule?.extra?.disabled);
  }

  function createRowEntry(rule) {
    const index = String(rule.index);
    const typeEl = h('span', { class: 'rule-type' });
    const payloadEl = h('span', { class: 'rule-payload' });
    const targetNameEl = h('span', { class: 'rule-target-name' });
    const targetEl = h(
      'span',
      { class: 'rule-target' },
      h('span', { class: 'rule-arrow', html: icon('arrowRight', 12) }),
      targetNameEl,
    );
    const hitsEl = h('span', { class: 'rule-hits' });
    const toggle = h('button', {
      class: 'toggle rule-toggle',
      type: 'button',
      role: 'switch',
      dataset: { toggleRule: index },
    });
    const el = h(
      'div',
      { class: 'rule-row', dataset: { ruleIndex: index } },
      h('span', { class: 'rule-index', text: `#${index}` }),
      typeEl,
      h('span', { class: 'rule-main' }, payloadEl, targetEl),
      hitsEl,
      toggle,
    );
    return {
      el,
      typeEl,
      payloadEl,
      targetNameEl,
      hitsEl,
      toggle,
      state: {},
    };
  }

  function updateRowEntry(entry, rule) {
    const disabled = ruleDisabled(rule);
    const index = String(rule.index);
    const busy = toggling.has(index);
    const hitCount = Number(rule?.extra?.hitCount) || 0;
    const s = entry.state;
    const rowClass = `rule-row${disabled ? ' disabled' : ''}`;
    if (s.rowClass !== rowClass) {
      entry.el.className = rowClass;
      s.rowClass = rowClass;
    }
    setText(entry.typeEl, rule.type || '—');
    if (s.type !== (rule.type || '')) {
      entry.typeEl.title = rule.type || '';
      s.type = rule.type || '';
    }
    setText(entry.payloadEl, rule.payload || '—');
    if (s.payload !== (rule.payload || '')) {
      entry.payloadEl.title = rule.payload || '';
      s.payload = rule.payload || '';
    }
    setText(entry.targetNameEl, rule.proxy || '—');
    if (s.proxy !== (rule.proxy || '')) {
      entry.targetNameEl.title = rule.proxy || '';
      s.proxy = rule.proxy || '';
    }
    entry.hitsEl.className = hitCount > 0 ? 'rule-hits active' : 'rule-hits';
    setText(entry.hitsEl, `命中 ${formatNumber(hitCount)}`);
    const hitTitle = hitsText(rule).join('\n');
    if (s.hitTitle !== hitTitle) {
      entry.hitsEl.title = hitTitle;
      s.hitTitle = hitTitle;
    }
    entry.toggle.className = `toggle rule-toggle${disabled ? '' : ' on'}${busy ? ' is-busy' : ''}`;
    entry.toggle.setAttribute('aria-checked', String(!disabled));
    entry.toggle.setAttribute('aria-label', `${disabled ? '启用' : '禁用'}规则 ${index}`);
    entry.toggle.title = disabled ? '启用该规则' : '禁用该规则';
    entry.toggle.disabled = busy;
  }

  function filtered() {
    const needle = query.trim().toLowerCase();
    if (!needle) return rules;
    return rules.filter((rule) =>
      `${rule.type || ''} ${rule.payload || ''} ${rule.proxy || ''} #${rule.index}`
        .toLowerCase()
        .includes(needle),
    );
  }

  function moreFooter(visibleCount) {
    const footer = h('div', { class: 'rule-more' });
    const info = h('span', { text: `已显示 ${formatNumber(limit)} / ${formatNumber(visibleCount)} 条` });
    const moreBtn = h('button', {
      class: 'btn ghost',
      type: 'button',
      dataset: { ruleMore: 'more' },
      text: `加载更多（+${PAGE_STEP}）`,
    });
    const allBtn = h('button', {
      class: 'btn ghost',
      type: 'button',
      dataset: { ruleMore: 'all' },
      text: '显示全部',
    });
    footer.append(info, h('div', { class: 'rule-more-actions' }, moreBtn, allBtn));
    return footer;
  }

  function render() {
    const total = rules.length;
    const disabledCount = rules.filter(ruleDisabled).length;
    const visible = filtered();
    setText(
      refs.summary,
      loadError
        ? '规则不可用'
        : `${formatNumber(total)} 条规则 · 已禁用 ${formatNumber(disabledCount)} · 显示 ${formatNumber(visible.length)}`,
    );
    refs.enableAll.hidden = disabledCount === 0;
    refs.enableAll.disabled = toggling.size > 0;

    if (loadError) {
      const sig = `error:${loadError}`;
      if (listMode !== sig) {
        refs.list.replaceChildren(emptyState('list', '无法加载规则', loadError));
        listMode = sig;
        stateVersion = '';
      }
      return;
    }
    if (rules.length === 0) {
      if (listMode !== 'empty') {
        refs.list.replaceChildren(emptyState('list', '暂无规则', '当前配置文件中没有规则。'));
        listMode = 'empty';
        stateVersion = '';
      }
      return;
    }
    if (visible.length === 0) {
      if (listMode !== 'nomatch') {
        refs.list.replaceChildren(emptyState('search', '没有匹配的规则', '换一个搜索词试试。'));
        listMode = 'nomatch';
        stateVersion = '';
      }
      return;
    }

    const slice = visible.slice(0, limit);
    const nextVersion = slice.map((rule) => String(rule.index)).join(',') + `|${toggling.size ? [...toggling].join(',') : ''}|${slice.map((rule) => (ruleDisabled(rule) ? '1' : '0')).join('')}`;
    if (listMode === 'rows' && stateVersion === nextVersion) {
      // Still refresh hit counters without touching structure.
      for (const rule of slice) {
        const entry = rowCache.get(String(rule.index));
        if (entry) updateRowEntry(entry, rule);
      }
      return;
    }

    const activeKeys = new Set(rules.map((rule) => String(rule.index)));
    for (const key of rowCache.keys()) {
      if (!activeKeys.has(key)) rowCache.delete(key);
    }

    const rowFragment = document.createDocumentFragment();
    for (const rule of slice) {
      const key = String(rule.index);
      let entry = rowCache.get(key);
      if (!entry) {
        entry = createRowEntry(rule);
        rowCache.set(key, entry);
      }
      updateRowEntry(entry, rule);
      rowFragment.append(entry.el);
    }
    if (visible.length > slice.length) {
      rowFragment.append(moreFooter(visible.length));
    }
    listScroll.replaceChildren(rowFragment);
    refs.list.replaceChildren(ruleHead, listScroll);
    listMode = 'rows';
    stateVersion = nextVersion;
  }

  async function loadRules({ quiet = false } = {}) {
    if (loading || destroyed) return;
    loading = true;
    try {
      rules = await ctx.api.rules({ timeout: 12_000 });
      cachedRulesSnapshot = rules;
      loadError = '';
      if (!destroyed) {
        const run = () => {
          if (!destroyed) render();
        };
        if (!ctx.deferDuringTransition?.(run, 'rules:load')) run();
      }
    } catch (error) {
      if (destroyed || isAbortError(error)) return;
      if (!quiet) toast(error?.message || '无法加载规则。', 'error');
      if (rules.length === 0) {
        loadError = error?.message || '请检查连接后重试刷新。';
        if (!destroyed) render();
      }
    } finally {
      loading = false;
    }
  }

  async function toggleRule(rule) {
    const index = String(rule.index);
    if (toggling.has(index)) return;
    const next = !ruleDisabled(rule);
    toggling.add(index);
    render();
    try {
      await ctx.api.disableRules({ [index]: next });
      rule.extra = { ...(rule.extra ?? {}), disabled: next };
      toast(next ? '规则已禁用。' : '规则已启用。', 'success', { duration: 1800 });
    } catch (error) {
      if (!destroyed && !isAbortError(error)) {
        toast(error?.message || '无法更新规则状态。', 'error');
      }
    } finally {
      toggling.delete(index);
      if (!destroyed) render();
    }
  }

  async function enableAllRules() {
    const disabled = rules.filter(ruleDisabled);
    if (disabled.length === 0 || toggling.size > 0) return;
    const updates = {};
    for (const rule of disabled) updates[String(rule.index)] = false;
    for (const rule of disabled) toggling.add(String(rule.index));
    render();
    try {
      await ctx.api.disableRules(updates);
      for (const rule of disabled) {
        rule.extra = { ...(rule.extra ?? {}), disabled: false };
      }
      toast('已启用全部规则。', 'success', { duration: 1800 });
    } catch (error) {
      if (!destroyed && !isAbortError(error)) {
        toast(error?.message || '无法更新规则状态。', 'error');
      }
    } finally {
      for (const rule of disabled) toggling.delete(String(rule.index));
      if (!destroyed) render();
    }
  }

  refs.search.addEventListener('input', () => {
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => {
      searchTimer = null;
      query = refs.search.value;
      limit = PAGE_SIZE;
      if (!destroyed) render();
    }, 120);
  });
  refs.refresh.addEventListener('click', () => loadRules());
  refs.enableAll.addEventListener('click', () => enableAllRules());
  refs.list.addEventListener('click', (event) => {
    const more = event.target.closest('[data-rule-more]');
    if (more) {
      const total = filtered().length;
      limit = more.dataset.ruleMore === 'all' ? total : Math.min(total, limit + PAGE_STEP);
      render();
      return;
    }
    const button = event.target.closest('[data-toggle-rule]');
    if (!button) return;
    const rule = rules.find((item) => String(item.index) === button.dataset.toggleRule);
    if (rule) toggleRule(rule);
  });

  if (rules.length > 0) {
    render();
    loadRules({ quiet: true });
  } else {
    loadRules();
  }

  return () => {
    destroyed = true;
    window.clearTimeout(searchTimer);
  };
}
