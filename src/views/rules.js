import { icon } from '../icons.js';
import { emptyState, h, toast } from '../ui.js';
import { formatNumber, isAbortError } from '../utils.js';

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

  let destroyed = false;
  let loading = false;
  let query = '';
  let rules = [];
  let loadError = '';
  const toggling = new Set();

  function ruleDisabled(rule) {
    return Boolean(rule?.extra?.disabled);
  }

  function ruleRow(rule) {
    const disabled = ruleDisabled(rule);
    const index = String(rule.index);
    const hitCount = Number(rule?.extra?.hitCount) || 0;
    const hitInfo = hitsText(rule);
    const toggle = h(
      'button',
      {
        class: `toggle rule-toggle${disabled ? '' : ' on'}${toggling.has(index) ? ' is-busy' : ''}`,
        type: 'button',
        role: 'switch',
        'aria-checked': String(!disabled),
        'aria-label': `${disabled ? '启用' : '禁用'}规则 ${index}`,
        title: disabled ? '启用该规则' : '禁用该规则',
        dataset: { toggleRule: index },
        disabled: toggling.has(index),
      },
    );
    return h(
      'div',
      {
        class: `rule-row${disabled ? ' disabled' : ''}`,
        dataset: { ruleIndex: index },
      },
      h('span', { class: 'rule-index', text: `#${index}` }),
      h('span', { class: 'rule-type', text: rule.type || '—', title: rule.type || '' }),
      h(
        'span',
        { class: 'rule-main' },
        h('span', { class: 'rule-payload', text: rule.payload || '—', title: rule.payload || '' }),
        h(
          'span',
          { class: 'rule-target' },
          h('span', { class: 'rule-arrow', html: icon('arrowRight', 12) }),
          h('span', { class: 'rule-target-name', text: rule.proxy || '—', title: rule.proxy || '' }),
        ),
      ),
      h(
        'span',
        {
          class: `rule-hits${hitCount > 0 ? ' active' : ''}`,
          title: hitInfo.join('\n'),
          text: `命中 ${formatNumber(hitCount)}`,
        },
      ),
      toggle,
    );
  }

  function filtered() {
    const needle = query.trim().toLowerCase();
    if (!needle) return rules;
    return rules.filter((rule) =>
      [rule.type, rule.payload, rule.proxy, `#${rule.index}`]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(needle),
    );
  }

  function render() {
    const total = rules.length;
    const disabledCount = rules.filter(ruleDisabled).length;
    const visible = filtered();
    refs.summary.textContent = loadError
      ? '规则不可用'
      : `${formatNumber(total)} 条规则 · 已禁用 ${formatNumber(disabledCount)} · 显示 ${formatNumber(visible.length)}`;
    refs.enableAll.hidden = disabledCount === 0;
    refs.enableAll.disabled = toggling.size > 0;

    if (loadError) {
      refs.list.replaceChildren(
        emptyState('list', '无法加载规则', loadError),
      );
      return;
    }
    if (rules.length === 0) {
      refs.list.replaceChildren(
        emptyState('list', '暂无规则', '当前配置文件中没有规则。'),
      );
      return;
    }
    if (visible.length === 0) {
      refs.list.replaceChildren(
        emptyState('search', '没有匹配的规则', '换一个搜索词试试。'),
      );
      return;
    }
    const head = h(
      'div',
      { class: 'rule-row rule-head' },
      h('span', { class: 'rule-index', text: '序号' }),
      h('span', { class: 'rule-type', text: '类型' }),
      h('span', { class: 'rule-main', text: '内容 / 策略' }),
      h('span', { class: 'rule-hits', text: '命中' }),
      h('span', { class: 'rule-toggle-space' }),
    );
    refs.list.replaceChildren(head, ...visible.map(ruleRow));
  }

  async function loadRules({ quiet = false } = {}) {
    if (loading || destroyed) return;
    loading = true;
    try {
      rules = await ctx.api.rules({ timeout: 12_000 });
      loadError = '';
      if (!destroyed) render();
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
    query = refs.search.value;
    render();
  });
  refs.refresh.addEventListener('click', () => loadRules());
  refs.enableAll.addEventListener('click', () => enableAllRules());
  refs.list.addEventListener('click', (event) => {
    const button = event.target.closest('[data-toggle-rule]');
    if (!button) return;
    const rule = rules.find((item) => String(item.index) === button.dataset.toggleRule);
    if (rule) toggleRule(rule);
  });

  loadRules();

  return () => {
    destroyed = true;
  };
}
