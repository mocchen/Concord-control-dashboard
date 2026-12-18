import { icon } from '../icons.js';
import { groupIconElement } from '../group-icon.js';
import { emptyState, h, setButtonBusy, toast } from '../ui.js';
import {
  DEFAULT_TEST_URL,
  delayLabel,
  delayTone,
  flagForName,
  formatNumber,
  initialsFor,
  isAbortError,
  lastDelay,
} from '../utils.js';

function groupTypeLabel(type) {
  const labels = {
    Selector: '手动选择',
    URLTest: '自动测速',
    Fallback: '故障转移',
    LoadBalance: '负载均衡',
    Smart: '智能选择',
    Relay: '链式代理',
  };
  return labels[type] || String(type ?? '代理组');
}

function groupIsSelectable(group) {
  return (
    group?.type === 'Selector' ||
    Object.prototype.hasOwnProperty.call(group ?? {}, 'fixed')
  );
}

function hasDelay(delays, name) {
  return Object.prototype.hasOwnProperty.call(delays, name);
}

export function renderProxies(container, ctx) {
  const focusGroup = new URLSearchParams(
    location.hash.includes('?') ? location.hash.split('?')[1] : '',
  ).get('group');

  container.innerHTML = `
    <div class="view-toolbar">
      <label class="search-box">
        ${icon('search', 18)}
        <input id="proxy-search" type="search" placeholder="搜索代理组和节点" autocomplete="off" spellcheck="false">
      </label>
      <button class="btn ghost" id="proxy-refresh" type="button">${icon('refresh', 16)}<span>刷新</span></button>
      <button class="btn ghost" id="test-all" type="button">${icon('activity', 16)}<span>全部测速</span></button>
    </div>
    <div class="proxy-summary" id="proxy-summary">正在加载代理…</div>
    <div class="proxy-groups" id="proxy-groups">
      <div class="loading-state"><span class="spinner"></span>正在加载代理组…</div>
    </div>`;

  const refs = {
    search: container.querySelector('#proxy-search'),
    refresh: container.querySelector('#proxy-refresh'),
    testAll: container.querySelector('#test-all'),
    summary: container.querySelector('#proxy-summary'),
    groups: container.querySelector('#proxy-groups'),
  };

  let destroyed = false;
  let loading = false;
  let testingAll = false;
  let failureReported = false;
  let proxies = {};
  let query = '';
  let focusApplied = false;
  const delays = {};
  const testing = new Set();
  const collapsed = new Set();
  const selecting = new Set();

  function currentGroups() {
    const all = Object.values(proxies).filter(
      (proxy) => Array.isArray(proxy?.all) && !proxy.hidden && proxy.name !== 'GLOBAL',
    );
    if (all.length > 0) return all;
    return Object.values(proxies).filter(
      (proxy) => Array.isArray(proxy?.all) && !proxy.hidden,
    );
  }

  function delayOf(name, proxy) {
    if (hasDelay(delays, name)) return delays[name];
    return lastDelay(proxy);
  }

  function nodeBadge(name, proxy) {
    const isGroup = Array.isArray(proxy?.all);
    if (isGroup) {
      return h('span', { class: 'node-badge group', html: icon('layers', 18) });
    }
    const flag = flagForName(name);
    if (flag) return h('span', { class: 'node-badge flag', text: flag });
    return h('span', { class: 'node-badge', text: initialsFor(name) });
  }

  function latencyButton(name, groupName) {
    const key = `node:${name}`;
    const busy = testing.has(key);
    const value = delayOf(name, proxies[name]);
    const button = h('button', {
      class: `delay-badge ${delayTone(value)}${busy ? ' is-testing' : ''}`,
      type: 'button',
      dataset: { testNode: name, group: groupName },
      title: busy ? '测速中…' : '测试延迟',
      'aria-label': `测试 ${name} 的延迟`,
    });
    if (busy) {
      button.append(h('span', { class: 'mini-spinner' }));
    } else {
      button.append(h('span', { text: value === null ? '测速' : delayLabel(value) }));
    }
    return button;
  }

  function proxyNode(group, memberName) {
    const proxy = proxies[memberName];
    const selected = group.now === memberName;
    const selectable = groupIsSelectable(group);
    const row = h('div', {
      class: `proxy-node${selected ? ' selected' : ''}${selectable ? ' selectable' : ''}${selecting.has(`${group.name}:${memberName}`) ? ' is-selecting' : ''}`,
      dataset: { group: group.name, node: memberName, selectable: selectable ? '1' : '0' },
      role: selectable ? 'button' : null,
      tabindex: selectable ? '0' : null,
      title: selectable
        ? selected
          ? '已选择该节点'
          : `选择 ${memberName}`
        : '该代理组会自动选择节点',
    });
    row.append(
      nodeBadge(memberName, proxy),
      h(
        'span',
        { class: 'node-info' },
        h('span', { class: 'node-name', text: memberName, title: memberName }),
        h('span', { class: 'node-type', text: proxy?.type || (Array.isArray(proxy?.all) ? '代理组' : '节点') }),
      ),
    );
    const trailing = h('span', { class: 'node-trailing' });
    if (selected) {
      trailing.append(
        h('span', { class: 'node-check', html: icon('check', 15) }),
      );
    }
    trailing.append(latencyButton(memberName, group.name));
    row.append(trailing);
    return row;
  }

  function groupHeader(group) {
    const now = group.now || '—';
    const flag = flagForName(now);
    const selectable = groupIsSelectable(group);
    const header = h('div', { class: 'proxy-group-head' });
    header.append(
      groupIconElement(group),
      h(
        'span',
        { class: 'group-info' },
        h(
          'span',
          { class: 'group-name-row' },
          h('span', { class: 'group-name', text: group.name, title: group.name }),
          h('span', { class: 'group-type', text: groupTypeLabel(group.type) }),
          selectable
            ? null
            : h('span', {
                class: 'group-auto',
                title: '该代理组会自动选择节点',
                html: icon('lock', 12),
              }),
        ),
        h(
          'span',
          { class: 'group-now' },
          flag ? h('span', { class: 'group-flag', text: flag }) : null,
          h('span', { text: now, title: now }),
        ),
      ),
      h(
        'span',
        { class: 'group-actions' },
        h('button', {
          class: 'icon-btn subtle compact',
          type: 'button',
          dataset: { testGroup: group.name },
          title: `测试 ${group.name}`,
          'aria-label': `测试 ${group.name} 的延迟`,
          html: testing.has(`group:${group.name}`)
            ? '<span class="mini-spinner"></span>'
            : icon('activity', 16),
        }),
        h('button', {
          class: 'icon-btn subtle compact group-collapse',
          type: 'button',
          dataset: { collapse: group.name },
          title: collapsed.has(group.name) ? '展开代理组' : '收起代理组',
          'aria-label': collapsed.has(group.name) ? '展开代理组' : '收起代理组',
          html: icon('chevronDown', 17),
        }),
      ),
    );
    return header;
  }

  function render() {
    const groups = currentGroups();
    const totalNodes = Object.values(proxies).filter(
      (proxy) => !Array.isArray(proxy?.all),
    ).length;
    const q = query.trim().toLowerCase();
    let visibleGroups = 0;
    const visibleNodeNames = new Set();
    const cards = [];

    for (const group of groups) {
      const groupMatches = !q || String(group.name).toLowerCase().includes(q);
      const members = (Array.isArray(group.all) ? group.all : []).filter((name) => {
        if (!q) return true;
        if (groupMatches) return true;
        return String(name).toLowerCase().includes(q);
      });
      if (!groupMatches && members.length === 0) continue;
      visibleGroups += 1;
      for (const name of members) visibleNodeNames.add(name);
      const card = h('section', {
        class: `card proxy-group${collapsed.has(group.name) ? ' collapsed' : ''}`,
        dataset: { groupName: group.name },
      });
      card.append(groupHeader(group));
      const membersNode = h('div', { class: 'proxy-members' });
      if (members.length === 0) {
        membersNode.append(
          h('div', { class: 'proxy-group-empty', text: '该代理组没有节点。' }),
        );
      } else {
        membersNode.append(...members.map((name) => proxyNode(group, name)));
      }
      card.append(membersNode);
      cards.push(card);
    }

    refs.summary.textContent = `${formatNumber(visibleGroups)} 个代理组 · ${formatNumber(q ? visibleNodeNames.size : totalNodes)} 个节点`;
    if (cards.length === 0) {
      refs.groups.replaceChildren(
        emptyState(
          'globe',
          q ? '没有匹配的代理' : '暂无代理组',
          q
            ? '换一个搜索词试试。'
            : '在配置文件中添加 proxy-groups 后即可在这里管理节点。',
        ),
      );
      return;
    }
    refs.groups.replaceChildren(...cards);

    if (focusGroup && !focusApplied) {
      focusApplied = true;
      const target = [...refs.groups.querySelectorAll('[data-group-name]')].find(
        (element) => element.dataset.groupName === focusGroup,
      );
      if (target) {
        requestAnimationFrame(() => target.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      }
    }
  }

  async function loadProxies({ quiet = false } = {}) {
    if (loading || destroyed) return;
    loading = true;
    try {
      const next = await ctx.api.proxies({ timeout: 12_000 });
      proxyState(next);
      failureReported = false;
      render();
    } catch (error) {
      if (destroyed || isAbortError(error)) return;
      if (!failureReported) {
        failureReported = true;
        if (!quiet) {
          toast(error?.message || '无法加载代理。', 'error');
        }
      }
      if (Object.keys(proxies).length === 0) {
        refs.summary.textContent = '不可用';
        refs.groups.replaceChildren(
          emptyState(
            'globe',
            '无法加载代理',
            '请检查连接后重试刷新。',
          ),
        );
      }
    } finally {
      loading = false;
    }
  }

  function proxyState(next) {
    proxies = next ?? {};
  }

  async function matchNode(groupName, nodeName) {
    const group = proxies[groupName];
    if (!group || group.now === nodeName || !groupIsSelectable(group)) return;
    const key = `${groupName}:${nodeName}`;
    if (selecting.has(key)) return;
    selecting.add(key);
    render();
    try {
      await ctx.api.selectProxy(groupName, nodeName);
      group.now = nodeName;
      toast(`已选择 ${nodeName}。`, 'success', { duration: 2200 });
    } catch (error) {
      toast(error?.message || `无法选择 ${nodeName}。`, 'error');
    } finally {
      selecting.delete(key);
      if (!destroyed) render();
    }
  }

  async function testNode(groupName, nodeName) {
    const key = `node:${nodeName}`;
    if (testing.has(key)) return;
    const group = proxies[groupName];
    const url = group?.testUrl || DEFAULT_TEST_URL;
    testing.add(key);
    render();
    try {
      const target = proxies[nodeName];
      if (Array.isArray(target?.all)) {
        const result = await ctx.api.groupDelay(nodeName, { url });
        for (const [name, value] of Object.entries(result)) {
          const numeric = Number(value);
          if (Number.isFinite(numeric)) delays[name] = numeric;
        }
      } else {
        delays[nodeName] = await ctx.api.delay(nodeName, { url });
      }
    } catch (error) {
      if (!destroyed) {
        if (!isAbortError(error)) {
          toast(error?.message || `测试 ${nodeName} 的延迟失败。`, 'error');
          delays[nodeName] = 0;
        }
      }
    } finally {
      testing.delete(key);
      if (!destroyed) render();
    }
  }

  async function testGroup(groupName) {
    const key = `group:${groupName}`;
    if (testing.has(key)) return;
    const group = proxies[groupName];
    const url = group?.testUrl || DEFAULT_TEST_URL;
    testing.add(key);
    render();
    try {
      const result = await ctx.api.groupDelay(groupName, { url });
      for (const [name, value] of Object.entries(result)) {
        const numeric = Number(value);
        if (Number.isFinite(numeric)) delays[name] = numeric;
      }
      return true;
    } catch (error) {
      if (!destroyed && !isAbortError(error)) {
        toast(error?.message || `测试 ${groupName} 的延迟失败。`, 'error');
      }
      return false;
    } finally {
      testing.delete(key);
      if (!destroyed) render();
    }
  }

  async function testAll() {
    if (testingAll) return;
    testingAll = true;
    setButtonBusy(refs.testAll, true, '测速中…');
    const groups = currentGroups();
    let succeeded = 0;
    let failed = 0;
    try {
      for (const group of groups) {
        if (destroyed) return;
        const ok = await testGroup(group.name);
        if (ok) succeeded += 1;
        else failed += 1;
      }
      if (!destroyed) {
        toast(
          `已测试 ${succeeded} 个代理组${failed ? `，${failed} 个失败` : ''}。`,
          failed ? 'error' : 'success',
        );
      }
    } finally {
      testingAll = false;
      if (!destroyed) setButtonBusy(refs.testAll, false);
    }
  }

  refs.search.addEventListener('input', () => {
    query = refs.search.value;
    render();
  });
  refs.refresh.addEventListener('click', () => loadProxies());
  refs.testAll.addEventListener('click', () => testAll());

  refs.groups.addEventListener('click', (event) => {
    const testNodeButton = event.target.closest('[data-test-node]');
    if (testNodeButton) {
      event.stopPropagation();
      testNode(testNodeButton.dataset.group, testNodeButton.dataset.testNode);
      return;
    }
    const testGroupButton = event.target.closest('[data-test-group]');
    if (testGroupButton) {
      event.stopPropagation();
      testGroup(testGroupButton.dataset.testGroup);
      return;
    }
    const collapseButton = event.target.closest('[data-collapse]');
    if (collapseButton) {
      const name = collapseButton.dataset.collapse;
      if (collapsed.has(name)) collapsed.delete(name);
      else collapsed.add(name);
      render();
      return;
    }
    const node = event.target.closest('.proxy-node');
    if (node) matchNode(node.dataset.group, node.dataset.node);
  });

  refs.groups.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const node = event.target.closest('.proxy-node[role="button"]');
    if (!node || event.target !== node) return;
    event.preventDefault();
    matchNode(node.dataset.group, node.dataset.node);
  });

  loadProxies();

  return () => {
    destroyed = true;
  };
}
