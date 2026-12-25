import { icon } from '../icons.js';
import { readCache, fetchShared } from '../page-cache.js';
import { groupIconElement } from '../group-icon.js';
import { flagIconElement } from '../flag-icon.js';
import { emptyState, h, setButtonBusy, toast } from '../ui.js?v=20261225-1';
import {
  DEFAULT_TEST_URL,
  delayLabel,
  delayTone,
  displayNameFor,
  formatNumber,
  initialsFor,
  isAbortError,
  lastDelay,
  visibleProxyGroups,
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

let cachedProxiesSnapshot = null;
let cachedProxiesMode = 'rule';
const sharedProxiesDelays = {};
const rememberedExpanded = new Set();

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
      <button class="btn ghost" id="toggle-groups" type="button">${icon('chevronDown', 16)}<span>全部展开</span></button>
    </div>
    <div class="proxy-summary" id="proxy-summary">正在加载代理…</div>
    <div class="proxy-groups" id="proxy-groups">
      <div class="loading-state"><span class="spinner"></span>正在加载代理组…</div>
    </div>`;

  const refs = {
    search: container.querySelector('#proxy-search'),
    refresh: container.querySelector('#proxy-refresh'),
    testAll: container.querySelector('#test-all'),
    toggleAll: container.querySelector('#toggle-groups'),
    summary: container.querySelector('#proxy-summary'),
    groups: container.querySelector('#proxy-groups'),
  };

  let destroyed = false;
  let loading = false;
  let testingAll = false;
  let failureReported = false;
  const initialProxiesSnapshot = cachedProxiesSnapshot || readCache('proxies');
  let proxies = initialProxiesSnapshot ? { ...initialProxiesSnapshot } : {};
  let mode = cachedProxiesMode;
  let query = '';
  let focusApplied = false;
  const delays = sharedProxiesDelays;
  const testing = new Set();
  const expanded = new Set(rememberedExpanded);
  const selecting = new Set();
  const unfixing = new Set();
  const twoColumnQuery = window.matchMedia('(min-width: 760px)');
  const threeColumnQuery = window.matchMedia('(min-width: 1280px)');

  function groupColumnCount() {
    if (threeColumnQuery.matches) return 3;
    if (twoColumnQuery.matches) return 2;
    return 1;
  }

  function onColumnChange() {
    if (!destroyed) render();
  }

  twoColumnQuery.addEventListener('change', onColumnChange);
  threeColumnQuery.addEventListener('change', onColumnChange);

  function currentGroups() {
    return visibleProxyGroups(proxies, mode);
  }

  function testUrlFor(group) {
    return ctx.testUrl || group?.testUrl || DEFAULT_TEST_URL;
  }

  function toggleGroup(name) {
    const nextExpanded = !expanded.has(name);
    if (nextExpanded) {
      expanded.add(name);
      rememberedExpanded.add(name);
    } else {
      expanded.delete(name);
      rememberedExpanded.delete(name);
    }
    const entry = cardPool.get(name);
    if (entry && entry.el.isConnected) {
      animateCardToggle(entry, nextExpanded);
    }
    syncToggleAllButton();
  }

  const cardPool = new Map();
  const reduceMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

  function setCollapseButtonState(entry, isCollapsed) {
    const btn = entry.el.querySelector('.group-collapse');
    if (!btn) return;
    btn.title = isCollapsed ? '展开代理组' : '收起代理组';
    btn.setAttribute('aria-label', isCollapsed ? '展开代理组' : '收起代理组');
    btn.setAttribute('aria-expanded', String(!isCollapsed));
  }

  function applyCollapsedInstant(entry, isCollapsed) {
    setCollapseButtonState(entry, isCollapsed);
    if (entry.anim || entry.animInner) {
      if (entry.isCollapsed === isCollapsed) return; // Let in-flight animation finish untouched
      entry.animToken += 1;
      entry.anim?.cancel();
      entry.animInner?.cancel();
      entry.anim = null;
      entry.animInner = null;
    }
    if (entry.isCollapsed === isCollapsed && entry.bodyClip.hidden === isCollapsed) return;
    entry.isCollapsed = isCollapsed;
    entry.el.classList.toggle('collapsed', isCollapsed);
    entry.bodyClip.hidden = isCollapsed;
    entry.bodyClip.style.height = '';
    entry.bodyInner.style.opacity = '';
    entry.el.style.contentVisibility = '';
  }

  function ensureBodyFilled(entry) {
    if (!entry.group || !Array.isArray(entry.members)) return;
    const signature = entry.members.join('');
    if (entry.memberSignature === signature && entry.bodyInner.childElementCount > 0) return;
    fillBodyInner(entry, entry.group, entry.members);
  }

  function animateCardToggle(entry, toExpanded, delayMs = 0) {
    const isCollapsed = !toExpanded;
    setCollapseButtonState(entry, isCollapsed);
    const clip = entry.bodyClip;
    const inner = entry.bodyInner;
    const card = entry.el;
    if (reduceMotionQuery.matches || typeof clip.animate !== 'function') {
      applyCollapsedInstant(entry, isCollapsed);
      return;
    }
    // Measure visual state BEFORE cancelling running animations so rapid toggles never snap.
    const fromH = clip.hidden ? 0 : clip.getBoundingClientRect().height;
    const fromOpacity = clip.hidden ? 0 : Number(getComputedStyle(inner).opacity) || (toExpanded ? 0 : 1);
    entry.animToken += 1;
    if (entry.anim) {
      entry.anim.cancel();
      entry.anim = null;
    }
    if (entry.animInner) {
      entry.animInner.cancel();
      entry.animInner = null;
    }

    entry.isCollapsed = isCollapsed;
    card.style.contentVisibility = 'visible';
    card.classList.toggle('collapsed', isCollapsed);
    if (toExpanded) ensureBodyFilled(entry);
    clip.hidden = false;
    clip.style.height = '';
    inner.style.opacity = '';
    const toH = toExpanded ? inner.offsetHeight : 0;
    const startH = Math.max(0, Math.round(fromH));
    if (Math.abs(startH - toH) < 1) {
      card.style.contentVisibility = '';
      clip.hidden = isCollapsed;
      return;
    }
    const easing = 'cubic-bezier(0.22, 1, 0.36, 1)';
    const anim = clip.animate(
      [{ height: `${startH}px` }, { height: `${Math.max(0, toH)}px` }],
      {
        duration: toExpanded ? 440 : 350,
        delay: delayMs,
        easing,
        fill: 'backwards',
      },
    );
    const innerAnim = inner.animate(
      [{ opacity: fromOpacity }, { opacity: toExpanded ? 1 : 0 }],
      {
        duration: toExpanded ? 380 : 240,
        delay: delayMs,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        fill: 'backwards',
      },
    );
    entry.anim = anim;
    entry.animInner = innerAnim;
    const token = entry.animToken;
    anim.finished
      .then(() => {
        if (entry.animToken !== token || destroyed) return;
        entry.anim = null;
        entry.animInner = null;
        clip.style.height = '';
        inner.style.opacity = '';
        card.style.contentVisibility = '';
        clip.hidden = isCollapsed;
      })
      .catch(() => {});
  }

  // Pre-build collapsed bodies in small time-budgeted slices so expanding never blocks on DOM creation.
  let prewarmFrame = 0;
  function schedulePreWarm() {
    if (prewarmFrame || destroyed) return;
    const step = () => {
      prewarmFrame = 0;
      if (destroyed) return;
      const started = performance.now();
      for (const entry of cardPool.values()) {
        if (performance.now() - started > 5) break;
        if (!entry.el.isConnected || !entry.isCollapsed || entry.anim) continue;
        ensureBodyFilled(entry);
        if (entry.bodyInner.childElementCount > 0) syncMemberSelection(entry, entry.group);
      }
      const remaining = [...cardPool.values()].some(
        (e) =>
          e.el.isConnected &&
          e.isCollapsed &&
          e.memberSignature !== (e.members || []).join(''),
      );
      if (remaining) prewarmFrame = requestAnimationFrame(step);
    };
    prewarmFrame = requestAnimationFrame(step);
  }

  function delayOf(name, proxy) {
    if (hasDelay(delays, name)) return delays[name];
    return lastDelay(proxy);
  }

  function nodeBadge(name, proxy) {
    const isGroup = Array.isArray(proxy?.all);
    if (isGroup) {
      return groupIconElement(proxy, { size: 18 });
    }
    const flagIcon = flagIconElement(name);
    if (flagIcon) {
      return h('span', { class: 'node-badge flag' }, flagIcon);
    }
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
    button.dataset.state = busy ? 'busy' : `v:${value === null ? 'none' : delayLabel(value)}`;
    return button;
  }

  function syncLatencyButton(button, name) {
    const busy = testing.has(`node:${name}`);
    const value = delayOf(name, proxies[name]);
    const nextClass = `delay-badge ${delayTone(value)}${busy ? ' is-testing' : ''}`;
    if (button.className !== nextClass) button.className = nextClass;
    if (button.title !== (busy ? '测速中…' : '测试延迟')) {
      button.title = busy ? '测速中…' : '测试延迟';
    }
    const signature = busy ? 'busy' : `v:${value === null ? 'none' : delayLabel(value)}`;
    if (button.dataset.state === signature) return;
    button.dataset.state = signature;
    button.replaceChildren(
      busy
        ? h('span', { class: 'mini-spinner' })
        : h('span', { text: value === null ? '测速' : delayLabel(value) }),
    );
  }

  function updateLatencyButtons(names) {
    if (destroyed) return;
    const targets = new Set(names);
    if (targets.size === 0) return;
    for (const button of refs.groups.querySelectorAll('[data-test-node]')) {
      if (targets.has(button.dataset.testNode)) {
        syncLatencyButton(button, button.dataset.testNode);
      }
    }
  }

  function updateGroupTestButtons(groupNames) {
    if (destroyed) return;
    const targets = new Set(groupNames);
    for (const button of refs.groups.querySelectorAll('[data-test-group]')) {
      const name = button.dataset.testGroup;
      if (!targets.has(name)) continue;
      const busy = testing.has(`group:${name}`);
      const signature = busy ? 'busy' : 'idle';
      if (button.dataset.testingState === signature) continue;
      button.dataset.testingState = signature;
      button.innerHTML = busy
        ? '<span class="mini-spinner"></span>'
        : icon('activity', 16);
    }
  }

  function proxyNode(group, memberName) {
    const proxy = proxies[memberName];
    const selected = group.now === memberName;
    const selectable = groupIsSelectable(group);
    const displayName = displayNameFor(memberName);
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
        h('span', { class: 'node-name', text: displayName, title: memberName }),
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

  function groupHeader(group, isCollapsed) {
    const now = group.now || '—';
    const nowLabel = group.now ? displayNameFor(group.now) : now;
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
          flagIconElement(now, { className: 'group-flag' }),
          h('span', { text: nowLabel, title: now }),
        ),
      ),
      h(
        'span',
        { class: 'group-actions' },
        group.fixed
          ? h('button', {
              class: 'icon-btn subtle compact group-unfix',
              type: 'button',
              dataset: { unfixGroup: group.name },
              title: '取消固定',
              'aria-label': `取消固定：${group.name}`,
              disabled: unfixing.has(group.name),
              html: unfixing.has(group.name)
                ? '<span class="mini-spinner"></span>'
                : icon('x', 15),
            })
          : null,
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
          title: isCollapsed ? '展开代理组' : '收起代理组',
          'aria-label': isCollapsed ? '展开代理组' : '收起代理组',
          'aria-expanded': String(!isCollapsed),
          html: icon('chevronDown', 17),
        }),
      ),
    );
    return header;
  }

  function getOrCreateCardEntry(group, members, isCollapsed) {
    let entry = cardPool.get(group.name);
    if (!entry) {
      const el = h('section', { class: 'card proxy-group' });
      const bodyInner = h('div', { class: 'proxy-members' });
      const bodyClip = h('div', { class: 'proxy-members-clip' }, bodyInner);
      el.append(h('div', { class: 'proxy-group-head' }), bodyClip);
      entry = {
        el,
        bodyClip,
        bodyInner,
        memberSignature: '',
        isCollapsed: null,
        anim: null,
        animInner: null,
        animToken: 0,
        group: null,
        members: [],
        headSignature: '',
      };
      cardPool.set(group.name, entry);
    }
    entry.el.dataset.groupName = group.name;
    return entry;
  }

  function fillBodyInner(entry, group, members) {
    if (members.length === 0) {
      entry.bodyInner.replaceChildren(
        h('div', { class: 'proxy-group-empty', text: '该代理组没有节点。' }),
      );
    } else {
      const fragment = document.createDocumentFragment();
      for (const name of members) fragment.append(proxyNode(group, name));
      entry.bodyInner.replaceChildren(fragment);
    }
    entry.memberSignature = members.join('');
  }

  function syncMemberSelection(entry, group) {
    for (const row of entry.bodyInner.querySelectorAll('.proxy-node')) {
      const memberName = row.dataset.node;
      const selected = group.now === memberName;
      if (row.classList.contains('selected') !== selected) {
        row.classList.toggle('selected', selected);
        const trailing = row.querySelector('.node-trailing');
        const check = trailing?.querySelector('.node-check');
        if (trailing && selected && !check) {
          trailing.prepend(h('span', { class: 'node-check', html: icon('check', 15) }));
        } else if (!selected && check) {
          check.remove();
        }
      }
    }
  }

  function syncToggleAllButton() {
    const groups = currentGroups();
    const anyExpanded = groups.some((group) => expanded.has(group.name));
    refs.toggleAll.innerHTML = `${icon(anyExpanded ? 'chevronUp' : 'chevronDown', 16)}<span>${anyExpanded ? '全部收起' : '全部展开'}</span>`;
  }

  function render() {
    const groups = currentGroups();
    if (focusGroup && !focusApplied) {
      expanded.add(focusGroup);
      rememberedExpanded.add(focusGroup);
    }
    const totalNodes = Object.values(proxies).filter(
      (proxy) => !Array.isArray(proxy?.all),
    ).length;
    const q = query.trim().toLowerCase();
    let visibleGroups = 0;
    const visibleNodeNames = new Set();
    const cards = [];
    const visibleGroupNames = new Set();

    for (const group of groups) {
      const groupMatches = !q || String(group.name).toLowerCase().includes(q);
      const members = (Array.isArray(group.all) ? group.all : []).filter((name) => {
        if (!q) return true;
        if (groupMatches) return true;
        return String(name).toLowerCase().includes(q);
      });
      if (!groupMatches && members.length === 0) continue;
      visibleGroups += 1;
      visibleGroupNames.add(group.name);
      for (const name of members) visibleNodeNames.add(name);
      const isCollapsed = !expanded.has(group.name);
      const entry = getOrCreateCardEntry(group, members, isCollapsed);
      entry.group = group;
      entry.members = members;
      const headSig = `${group.name}|${group.type}|${group.now}|${String(group.icon || '')}|${group.fixed ? 1 : 0}|${unfixing.has(group.name) ? 1 : 0}|${isCollapsed ? 1 : 0}`;
      if (entry.headSignature !== headSig) {
        const head = groupHeader(group, isCollapsed);
        const oldHead = entry.el.querySelector('.proxy-group-head');
        if (oldHead) oldHead.replaceWith(head);
        else entry.el.prepend(head);
        entry.headSignature = headSig;
      }
      if (isCollapsed) {
        // Lazy build: collapsed bodies stay empty until expanded or pre-warmed in background.
        if (entry.memberSignature === members.join('') && entry.bodyInner.childElementCount > 0) {
          syncMemberSelection(entry, group);
        }
        applyCollapsedInstant(entry, true);
      } else {
        ensureBodyFilled(entry);
        syncMemberSelection(entry, group);
        applyCollapsedInstant(entry, false);
      }
      cards.push(entry.el);
    }

    refs.summary.textContent = `${formatNumber(visibleGroups)} 个代理组 · ${formatNumber(q ? visibleNodeNames.size : totalNodes)} 个节点`;
    syncToggleAllButton();
    if (cards.length === 0) {
      delete refs.groups.dataset.layoutKey;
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
    const columnCount = Math.min(groupColumnCount(), cards.length);
    const layoutKey = `${columnCount}:${cards.map((c) => c.dataset.groupName).join('')}`;
    if (refs.groups.dataset.layoutKey !== layoutKey) {
      const columns = Array.from({ length: columnCount }, () =>
        h('div', { class: 'proxy-group-column' }),
      );
      cards.forEach((card, index) => {
        columns[index % columnCount].append(card);
      });
      refs.groups.replaceChildren(...columns);
      refs.groups.dataset.layoutKey = layoutKey;
    }
    schedulePreWarm();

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
      const [proxyResult, configResult] = await Promise.allSettled([
        fetchShared('proxies', () => ctx.api.proxies({ timeout: 12_000 }), { ttl: 2000 }),
        fetchShared('configs', () => ctx.api.configs({ timeout: 12_000 }), { ttl: 5000 }),
      ]);
      if (proxyResult.status === 'rejected') throw proxyResult.reason;
      if (configResult.status === 'fulfilled') {
        mode = String(configResult.value?.mode ?? 'rule').toLowerCase();
      }
      cachedProxiesMode = mode;
      proxyState(proxyResult.value);
      cachedProxiesSnapshot = proxies;
      failureReported = false;
      const runProxyRender = () => {
        if (!destroyed) render();
      };
      if (!ctx.deferDuringTransition?.(runProxyRender, 'proxies:load')) runProxyRender();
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
    for (const entry of cardPool.values()) {
      for (const row of entry.bodyInner.querySelectorAll('.proxy-node')) {
        if (row.dataset.group === groupName && row.dataset.node === nodeName) {
          row.classList.add('is-selecting');
        }
      }
    }
    try {
      await ctx.api.selectProxy(groupName, nodeName);
      group.now = nodeName;
      toast(`已选择 ${nodeName}。`, 'success', { duration: 2200 });
      for (const [name, entry] of cardPool) {
        if (name !== groupName || !entry.el.isConnected) continue;
        const nowSpan = entry.el.querySelector('.group-now');
        if (!nowSpan) continue;
        const label = displayNameFor(nodeName);
        if (nowSpan.lastElementChild?.textContent !== label) {
          const flag = flagIconElement(nodeName, { className: 'group-flag' });
          nowSpan.replaceChildren(...[flag, h('span', { text: label })].filter(Boolean));
        }
      }
    } catch (error) {
      toast(error?.message || `无法选择 ${nodeName}。`, 'error');
    } finally {
      selecting.delete(key);
      if (!destroyed) {
        for (const [name, entry] of cardPool) {
          if (proxies[name]) syncMemberSelection(entry, proxies[name]);
          for (const row of entry.bodyInner.querySelectorAll('.proxy-node.is-selecting')) {
            if (!selecting.has(`${row.dataset.group}:${row.dataset.node}`)) {
              row.classList.remove('is-selecting');
            }
          }
        }
      }
    }
  }

  async function unfixGroup(groupName) {
    if (unfixing.has(groupName)) return;
    unfixing.add(groupName);
    render();
    try {
      await ctx.api.unfixProxy(groupName);
      const group = proxies[groupName];
      if (group) delete group.fixed;
      toast(`已取消固定：${groupName}。`, 'success', { duration: 2200 });
      await loadProxies({ quiet: true });
    } catch (error) {
      if (!destroyed && !isAbortError(error)) {
        toast(error?.message || '无法取消固定。', 'error');
      }
    } finally {
      unfixing.delete(groupName);
      if (!destroyed) render();
    }
  }

  async function testNode(groupName, nodeName) {
    const key = `node:${nodeName}`;
    if (testing.has(key)) return;
    const group = proxies[groupName];
    const url = testUrlFor(group);
    const target = proxies[nodeName];
    testing.add(key);
    updateLatencyButtons([nodeName]);
    try {
      const updated = await probeNode(nodeName, url);
      updateLatencyButtons(updated);
    } catch (error) {
      if (!destroyed) {
        if (!isAbortError(error)) {
          toast(error?.message || `测试 ${nodeName} 的延迟失败。`, 'error');
          delays[nodeName] = 0;
        }
        updateLatencyButtons([nodeName]);
      }
    } finally {
      testing.delete(key);
      if (!destroyed) {
        updateLatencyButtons([nodeName]);
      }
    }
  }

  async function probeNode(nodeName, url) {
    const target = proxies[nodeName];
    if (!target) return [nodeName];
    if (Array.isArray(target.all)) {
      const result = await ctx.api.groupDelay(nodeName, { url });
      const values = [];
      for (const [name, value] of Object.entries(result)) {
        const numeric = Number(value);
        if (Number.isFinite(numeric)) {
          delays[name] = numeric;
          values.push(numeric);
        }
      }
      if (values.length > 0) {
        const currentDelay = Number(result[target.now]);
        delays[nodeName] =
          Number.isFinite(currentDelay) && currentDelay > 0
            ? currentDelay
            : Math.round(values.reduce((sum, v) => sum + v, 0) / values.length);
      }
      return [nodeName, ...Object.keys(result)];
    } else {
      delays[nodeName] = await ctx.api.delay(nodeName, { url });
      return [nodeName];
    }
  }

  async function testGroup(groupName) {
    const key = `group:${groupName}`;
    if (testing.has(key)) return;
    const group = proxies[groupName];
    const url = testUrlFor(group);
    const members = Array.isArray(group?.all) ? group.all : [];
    testing.add(key);
    const nodes = [];
    for (const name of members) {
      const nodeKey = `node:${name}`;
      if (!proxies[name] || testing.has(nodeKey)) continue;
      testing.add(nodeKey);
      nodes.push(name);
    }
    updateGroupTestButtons([groupName]);
    updateLatencyButtons(nodes);
    let succeeded = 0;
    try {
      await Promise.all(
        nodes.map(async (name) => {
          const nodeKey = `node:${name}`;
          let updated = [name];
          try {
            updated = await probeNode(name, url);
            succeeded += 1;
          } catch (error) {
            if (!isAbortError(error)) {
              delays[name] = 0;
            }
          } finally {
            testing.delete(nodeKey);
            updateLatencyButtons(updated);
          }
        }),
      );
      return members.length === 0 || nodes.length === 0 || succeeded > 0;
    } catch (error) {
      if (!destroyed && !isAbortError(error)) {
        toast(error?.message || `测试 ${groupName} 的延迟失败。`, 'error');
      }
      return false;
    } finally {
      testing.delete(key);
      if (!destroyed) {
        updateGroupTestButtons([groupName]);
        updateLatencyButtons(nodes);
      }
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
      const results = await Promise.all(
        groups.map((group) => (destroyed ? false : testGroup(group.name))),
      );
      for (const ok of results) {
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

  let searchTimer = null;
  refs.search.addEventListener('input', () => {
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => {
      searchTimer = null;
      query = refs.search.value;
      if (!destroyed) render();
    }, 120);
  });
  refs.refresh.addEventListener('click', () => loadProxies());
  refs.testAll.addEventListener('click', () => testAll());
  refs.toggleAll.addEventListener('click', () => {
    const groups = currentGroups();
    const anyExpanded = groups.some((group) => expanded.has(group.name));
    const nextExpanded = !anyExpanded;
    if (anyExpanded) {
      expanded.clear();
      rememberedExpanded.clear();
    } else {
      for (const group of groups) {
        expanded.add(group.name);
        rememberedExpanded.add(group.name);
      }
    }
    syncToggleAllButton();
    let delay = 0;
    for (const group of groups) {
      const entry = cardPool.get(group.name);
      if (entry && entry.el.isConnected && entry.isCollapsed !== !nextExpanded) {
        animateCardToggle(entry, nextExpanded, delay);
        delay += 24;
      }
    }
  });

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
    const unfixButton = event.target.closest('[data-unfix-group]');
    if (unfixButton) {
      event.stopPropagation();
      unfixGroup(unfixButton.dataset.unfixGroup);
      return;
    }
    const collapseButton = event.target.closest('[data-collapse]');
    if (collapseButton) {
      event.stopPropagation();
      toggleGroup(collapseButton.dataset.collapse);
      return;
    }
    const groupHead = event.target.closest('.proxy-group-head');
    if (groupHead) {
      const card = groupHead.closest('.proxy-group');
      if (card?.dataset.groupName) toggleGroup(card.dataset.groupName);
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

  if (Object.keys(proxies).length > 0) {
    render();
    loadProxies({ quiet: true });
  } else {
    loadProxies();
  }

  return () => {
    destroyed = true;
    if (prewarmFrame) cancelAnimationFrame(prewarmFrame);
    prewarmFrame = 0;
    for (const entry of cardPool.values()) {
      entry.anim?.cancel();
      entry.animInner?.cancel();
      entry.anim = null;
      entry.animInner = null;
    }
    window.clearTimeout(searchTimer);
    twoColumnQuery.removeEventListener('change', onColumnChange);
    threeColumnQuery.removeEventListener('change', onColumnChange);
  };
}
