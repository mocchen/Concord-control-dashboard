import { icon } from '../icons.js';
import { readCache, fetchShared } from '../page-cache.js';
import { groupIconElement } from '../group-icon.js?v=2026122608';
import { flagIconElement } from '../flag-icon.js?v=2026122809';
import { emptyState, h, openModal, setButtonBusy, toast } from '../ui.js?v=20261225-1';
import {
  DEFAULT_TEST_URL,
  delayLabel,
  delayTone,
  displayNameFor,
  formatNumber,
  initialsFor,
  isAbortError,
  lastDelay,
  proxyCapabilityTags,
  visibleProxyGroups,
} from '../utils.js?v=2026122809';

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
let activeGroupPopup = null;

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
      <div class="proxy-layout-switch" role="group" aria-label="代理视图模式">
        <button type="button" data-proxy-layout="tabs" title="标签模式（顶部切换策略组）">${icon('list', 15)}<span>标签</span></button>
        <button type="button" data-proxy-layout="grid" title="卡片弹窗模式">${icon('dashboard', 15)}<span>卡片</span></button>
      </div>
    </div>
    <div class="proxy-summary" id="proxy-summary">正在加载代理…</div>
    <div class="proxy-groups" id="proxy-groups">
      <div class="loading-state"><span class="spinner"></span>正在加载代理组…</div>
    </div>`;

  const refs = {
    search: container.querySelector('#proxy-search'),
    refresh: container.querySelector('#proxy-refresh'),
    testAll: container.querySelector('#test-all'),
    layoutSwitch: container.querySelector('.proxy-layout-switch'),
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
  const LAYOUT_STORAGE_KEY = 'concord.dashboard.proxies.layout';
  const TAB_STORAGE_KEY = 'concord.dashboard.proxies.activeTab';
  const DENSITY_STORAGE_KEY = 'concord.dashboard.proxies.density';
  let layoutMode = 'tabs';
  try {
    layoutMode = localStorage.getItem(LAYOUT_STORAGE_KEY) === 'grid' ? 'grid' : 'tabs';
  } catch {}
  let density = 'standard';
  try {
    const savedDensity = localStorage.getItem(DENSITY_STORAGE_KEY);
    if (['relaxed', 'standard', 'compact'].includes(savedDensity)) density = savedDensity;
  } catch {}
  let activeTabName = '';
  try {
    activeTabName = sessionStorage.getItem(TAB_STORAGE_KEY) || '';
  } catch {}
  let tabsShell = null;
  let tabAnim = null;
  let renderedTabGroup = null;
  let renderedTabMembersSig = '';
  const testing = new Set();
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
  window.addEventListener('resize', onWindowResizeForStrip);
  window.addEventListener('concord:proxy-density', onExternalDensityChange);

  function currentGroups() {
    return visibleProxyGroups(proxies, mode);
  }

  function testUrlFor(group) {
    return ctx.testUrl || group?.testUrl || DEFAULT_TEST_URL;
  }

  const cardPool = new Map();
  const reduceMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

  function setCollapseButtonState(entry) {
    const btn = entry.el.querySelector('.group-collapse');
    if (!btn) return;
    btn.title = '查看节点';
    btn.setAttribute('aria-label', `查看 ${entry.el.dataset.groupName || ''} 节点`);
  }

  function applyCollapsedInstant(entry, isCollapsed) {
    setCollapseButtonState(entry);
    entry.isCollapsed = isCollapsed;
    entry.el.classList.toggle('collapsed', isCollapsed);
    entry.bodyClip.hidden = isCollapsed;
    entry.bodyClip.style.height = '';
  }

  function ensureBodyFilled(entry) {
    if (!entry.group || !Array.isArray(entry.members)) return;
    const signature = entry.members.join('\u0001');
    if (entry.memberSignature === signature && entry.bodyInner.childElementCount > 0) return;
    fillBodyInner(entry, entry.group, entry.members);
  }

  // Pure CSS grid-template-rows (0fr <-> 1fr) accordion: native interruptible transition, zero JS layout work.
  function animateCardToggle(entry, toExpanded) {
    if (toExpanded) ensureBodyFilled(entry);
    entry.isCollapsed = !toExpanded;
    entry.el.classList.toggle('collapsed', !toExpanded);
    entry.bodyClip.hidden = false;
    setCollapseButtonState(entry, !toExpanded);
  }

  function openGroupPopup(groupName) {
    const group = proxies[groupName];
    if (!group || !Array.isArray(group.all)) return;
    if (activeGroupPopup?.groupName === groupName) return;
    activeGroupPopup?.close();

    const nowValue = h('span', { text: displayNameFor(group.now || '—'), title: group.now || '', 'data-i18n-skip': 'true' });
    const testBtn = h('button', {
      class: 'chip-btn gp-test-btn',
      type: 'button',
      html: `${icon('activity', 15)}<span>测速</span>`,
    });
    testBtn.addEventListener('click', () => testGroup(group.name));
    const refreshGroupBtn = h('button', {
      class: 'chip-btn gp-refresh-btn',
      type: 'button',
      title: '仅查询当前策略组最新信息（GET /group/{name}）',
      html: `${icon('refresh', 14)}<span>刷新</span>`,
    });
    const typeEl = h('div', { class: 'gp-type', text: groupTypeLabel(group.type) + (group.fixed ? ' · 已固定' : '') });

    const metaRow = h(
      'div',
      { class: 'gp-meta' },
      h('span', { class: 'gp-icon', html: '' }),
      h(
        'div',
        { class: 'gp-meta-text' },
        typeEl,
        h('div', { class: 'gp-now' }, h('span', { class: 'gp-label', text: '当前：' }), nowValue),
      ),
      h('div', { class: 'gp-meta-btns' }, refreshGroupBtn, testBtn),
    );
    const capsRow = h('div', { class: 'cap-badges gp-cap-badges' });
    let groupInfoBusy = false;

    function renderGroupCaps() {
      const sig = JSON.stringify(proxyCapabilityTags(group).map((t) => t.label + t.tone));
      if (capsRow.dataset.sig === sig) return;
      capsRow.dataset.sig = sig;
      capsRow.replaceChildren(
        ...proxyCapabilityTags(group).map((tag) =>
          h('span', { class: `cap-tag cap-${tag.tone}`, text: tag.label }),
        ),
      );
    }

    async function refreshGroupData(manual = false) {
      if (groupInfoBusy) return;
      groupInfoBusy = true;
      refreshGroupBtn.disabled = true;
      try {
        const fresh = await ctx.api.groupInfo(group.name, { timeout: 8000 });
        if (!fresh || typeof fresh !== 'object' || fresh.message) return;
        if (activeGroupPopup?.groupName !== groupName || destroyed) return;
        Object.assign(group, fresh);
        if (proxies[group.name]) Object.assign(proxies[group.name], fresh);
        nowValue.textContent = group.now ? displayNameFor(group.now) : '—';
        nowValue.title = group.now || '';
        typeEl.textContent = groupTypeLabel(group.type) + (group.fixed ? ' · 已固定' : '');
        renderGroupCaps();
        renderMembers();
        if (!destroyed) render();
        if (manual) toast('已通过单组接口刷新该策略组最新状态。', 'success', { duration: 2000 });
      } catch (error) {
        if (manual && !isAbortError(error)) toast(error?.message || '刷新策略组信息失败。', 'error');
      } finally {
        groupInfoBusy = false;
        refreshGroupBtn.disabled = false;
      }
    }

    refreshGroupBtn.addEventListener('click', () => refreshGroupData(true));
    renderGroupCaps();
    const iconSlot = metaRow.querySelector('.gp-icon');
    iconSlot.append(groupIconElement(group, { size: 24 }));

    const searchInput = h('input', {
      type: 'search',
      placeholder: '搜索组内节点名称或类型',
      autocomplete: 'off',
      spellcheck: 'false',
      readonly: 'readonly',
    });
    // Prevent mobile keyboard auto-popup on modal open; allow keyboard once user taps input.
    searchInput.addEventListener('pointerdown', () => searchInput.removeAttribute('readonly'));
    searchInput.addEventListener('keydown', () => searchInput.removeAttribute('readonly'));
    const searchBox = h('label', { class: 'search-box gp-search' }, h('span', { html: icon('search', 17) }), searchInput);

    const listEl = h('div', { class: 'gp-list' });
    const countLabel = h('div', { class: 'gp-count' });
    const densitySwitch = h(
      'div',
      { class: 'proxy-density-switch gp-density-switch', role: 'group', 'aria-label': '节点布局密度' },
      h('button', { type: 'button', dataset: { proxyDensity: 'relaxed' }, text: '宽松' }),
      h('button', { type: 'button', dataset: { proxyDensity: 'standard' }, text: '标准' }),
      h('button', { type: 'button', dataset: { proxyDensity: 'compact' }, text: '紧凑' }),
    );
    densitySwitch.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-proxy-density]');
      if (btn) setDensity(btn.dataset.proxyDensity);
    });
    const countToolbar = h('div', { class: 'gp-list-toolbar' }, countLabel, densitySwitch);
    const root = h('div', { class: 'gp-root proxy-density-scope' }, metaRow, capsRow, searchBox, countToolbar, listEl);
    root.dataset.density = density;

    let popupQuery = '';
    let searchTimerId = 0;

    function syncSelection() {
      const selectable = groupIsSelectable(group);
      nowValue.textContent = group.now ? displayNameFor(group.now) : '—';
      nowValue.title = group.now || '';
      for (const row of listEl.querySelectorAll('.proxy-node')) {
        const name = row.dataset.node;
        const selected = group.now === name;
        row.classList.toggle('selected', selected);
        row.classList.toggle('is-selecting', selecting.has(`${group.name}:${name}`));
        row.classList.toggle('selectable', selectable);
        row.setAttribute('role', selectable ? 'button' : 'listitem');
        const trailing = row.querySelector('.node-trailing');
        const check = trailing?.querySelector('.node-check');
        if (trailing && selected && !check) {
          trailing.prepend(h('span', { class: 'node-check', html: icon('check', 15) }));
        } else if (!selected && check) {
          check.remove();
        }
      }
    }

    function syncDelays() {
      for (const btn of listEl.querySelectorAll('[data-test-node]')) {
        syncLatencyButton(btn, btn.dataset.testNode);
      }
    }

    function syncTestButton() {
      const busy = testing.has(`group:${group.name}`);
      const busyNow = testBtn.dataset.busy === '1';
      if (busyNow === busy) return;
      testBtn.dataset.busy = busy ? '1' : '0';
      testBtn.classList.toggle('active', false);
      testBtn.innerHTML = busy
        ? '<span class="mini-spinner"></span><span>测速中…</span>'
        : `${icon('activity', 15)}<span>测速</span>`;
    }

    function renderMembers() {
      const q = popupQuery.trim().toLowerCase();
      const all = Array.isArray(group.all) ? group.all : [];
      const visible = all.filter((name) => {
        if (!q) return true;
        const type = String(proxies[name]?.type || '').toLowerCase();
        return String(name).toLowerCase().includes(q) || type.includes(q);
      });
      countLabel.replaceChildren(
        h('span', { text: q ? '匹配 ' : '共 ' }),
        h('span', { 'data-i18n-skip': 'true', text: String(visible.length) }),
        h('span', { text: ' 个节点' }),
      );
      if (visible.length === 0) {
        listEl.replaceChildren(h('div', { class: 'geo-empty gp-empty', text: '没有匹配的节点' }));
        return;
      }
      const frag = document.createDocumentFragment();
      for (const name of visible) frag.append(proxyNode(group, name));
      listEl.replaceChildren(frag);
      syncSelection();
      syncDelays();
    }

    searchInput.addEventListener('input', () => {
      window.clearTimeout(searchTimerId);
      searchTimerId = window.setTimeout(() => {
        popupQuery = searchInput.value;
        renderMembers();
      }, 80);
    });

    listEl.addEventListener('click', (event) => {
      const testNodeBtn = event.target.closest('[data-test-node]');
      if (testNodeBtn) {
        event.stopPropagation();
        testNode(group.name, testNodeBtn.dataset.testNode);
        return;
      }
      const row = event.target.closest('.proxy-node');
      if (row) matchNode(group.name, row.dataset.node);
    });

    listEl.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      const row = event.target.closest('.proxy-node');
      if (row && event.target === row) {
        event.preventDefault();
        matchNode(group.name, row.dataset.node);
      }
    });

    renderMembers();
    const modal = openModal({
      title: group.name,
      size: 'lg',
      content: root,
      onClose: () => {
        window.clearTimeout(searchTimerId);
        if (activeGroupPopup === popupObj) activeGroupPopup = null;
      },
    });
    const popupObj = {
      groupName,
      close: modal.close,
      syncSelection,
      syncDelays,
      syncTestButton,
      densityEl: root,
      densitySwitch,
    };
    activeGroupPopup = popupObj;
    syncDensityUi();
    refreshGroupData(false);
    modal.element.classList.add('group-popup-modal');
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
    activeGroupPopup?.syncDelays();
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
    activeGroupPopup?.syncTestButton();
    syncTabsTestButton();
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
          title: '查看节点',
          'aria-label': `查看 ${group.name} 节点`,
          html: icon('chevronRight', 17),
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
      const bodyInnerWrap = h('div', { class: 'proxy-members-clip-inner' }, bodyInner);
      const bodyClip = h('div', { class: 'proxy-members-clip' }, bodyInnerWrap);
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

  function syncTabsSelection() {
    if (!tabsShell || layoutMode !== 'tabs') return;
    const group = proxies[activeTabName];
    if (!group) return;
    const nowLabel = group.now ? displayNameFor(group.now) : '—';
    if (tabsShell.nowName.textContent !== nowLabel) {
      tabsShell.nowName.textContent = nowLabel;
      tabsShell.nowName.title = group.now || '';
      const flag = group.now ? flagIconElement(group.now, { className: 'group-flag' }) : null;
      const oldFlag = tabsShell.nowWrap.querySelector('.group-flag, .flag-icon');
      if (flag) {
        if (oldFlag) oldFlag.replaceWith(flag);
        else tabsShell.nowWrap.querySelector('.pti-label')?.after(flag);
      } else if (oldFlag) {
        oldFlag.remove();
      }
    }
    for (const row of tabsShell.membersEl.querySelectorAll('.proxy-node')) {
      const name = row.dataset.node;
      const selected = group.now === name;
      row.classList.toggle('selected', selected);
      row.classList.toggle('is-selecting', selecting.has(`${group.name}:${name}`));
      const trailing = row.querySelector('.node-trailing');
      const check = trailing?.querySelector('.node-check');
      if (trailing && selected && !check) {
        trailing.prepend(h('span', { class: 'node-check', html: icon('check', 15) }));
      } else if (!selected && check) {
        check.remove();
      }
    }
  }

  function syncTabsTestButton() {
    if (!tabsShell) return;
    const btn = tabsShell.testBtn;
    if (!btn) return;
    const groupName = activeTabName;
    const busy = testing.has(`group:${groupName}`);
    const sig = busy ? 'busy' : 'idle';
    if (btn.dataset.state === sig) return;
    btn.dataset.state = sig;
    btn.innerHTML = busy
      ? '<span class="mini-spinner"></span><span>测速中…</span>'
      : `${icon('activity', 15)}<span>测速</span>`;
  }

  function onWindowResizeForStrip() {
    tabsShell?.syncStripArrows();
  }

  function ensureTabsShell() {
    if (tabsShell && tabsShell.root.isConnected && refs.groups.contains(tabsShell.root)) return tabsShell;
    const chipStrip = h('div', { class: 'proxy-tab-strip', role: 'tablist', tabindex: '0' });
    const leftBtn = h('button', {
      class: 'proxy-tab-scroll-btn',
      type: 'button',
      'aria-label': '向左滚动策略组',
      title: '向左滚动',
      html: icon('chevronLeft', 16),
    });
    const rightBtn = h('button', {
      class: 'proxy-tab-scroll-btn',
      type: 'button',
      'aria-label': '向右滚动策略组',
      title: '向右滚动',
      html: icon('chevronRight', 16),
    });
    const stripBar = h('div', { class: 'proxy-tab-strip-bar' }, leftBtn, chipStrip, rightBtn);

    function syncStripArrows() {
      const overflow = chipStrip.scrollWidth > chipStrip.clientWidth + 4;
      stripBar.classList.toggle('can-scroll', overflow);
      const maxScroll = Math.max(0, chipStrip.scrollWidth - chipStrip.clientWidth);
      leftBtn.disabled = !overflow || chipStrip.scrollLeft <= 2;
      rightBtn.disabled = !overflow || chipStrip.scrollLeft >= maxScroll - 2;
    }

    leftBtn.addEventListener('click', () => {
      chipStrip.scrollBy({ left: -Math.round(chipStrip.clientWidth * 0.72), behavior: 'smooth' });
    });
    rightBtn.addEventListener('click', () => {
      chipStrip.scrollBy({ left: Math.round(chipStrip.clientWidth * 0.72), behavior: 'smooth' });
    });
    chipStrip.addEventListener('scroll', () => syncStripArrows(), { passive: true });

    // PC mouse wheel over strip scrolls chips horizontally (hands over to page at ends).
    chipStrip.addEventListener(
      'wheel',
      (e) => {
        const maxScroll = chipStrip.scrollWidth - chipStrip.clientWidth;
        if (maxScroll <= 2) return;
        const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        if (Math.abs(delta) < 0.5) return;
        const atLeft = chipStrip.scrollLeft <= 0.5;
        const atRight = chipStrip.scrollLeft >= maxScroll - 1.5;
        if ((delta < 0 && atLeft) || (delta > 0 && atRight)) return;
        e.preventDefault();
        chipStrip.scrollLeft += delta;
      },
      { passive: false },
    );

    // PC mouse drag-to-scroll without accidental chip clicks.
    let dragState = null;
    chipStrip.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      dragState = { startX: e.clientX, startScroll: chipStrip.scrollLeft, dragging: false, pointerId: e.pointerId };
    });
    chipStrip.addEventListener('pointermove', (e) => {
      if (!dragState || e.pointerId !== dragState.pointerId) return;
      const dx = e.clientX - dragState.startX;
      if (!dragState.dragging && Math.abs(dx) > 5) {
        dragState.dragging = true;
        chipStrip.classList.add('dragging');
        try {
          chipStrip.setPointerCapture(e.pointerId);
        } catch {}
      }
      if (dragState.dragging) {
        e.preventDefault();
        chipStrip.scrollLeft = dragState.startScroll - dx;
      }
    });
    const endDrag = (e) => {
      if (!dragState || (e && e.pointerId !== undefined && e.pointerId !== dragState.pointerId)) return;
      const wasDragging = dragState.dragging;
      dragState = null;
      chipStrip.classList.remove('dragging');
      if (wasDragging) {
        chipStrip._suppressClick = true;
        window.setTimeout(() => {
          chipStrip._suppressClick = false;
        }, 80);
        try {
          chipStrip.releasePointerCapture(e.pointerId);
        } catch {}
      }
    };
    chipStrip.addEventListener('pointerup', endDrag);
    chipStrip.addEventListener('pointercancel', endDrag);
    const nowWrap = h('div', { class: 'pti-now' }, h('span', { class: 'pti-label', text: '当前：' }));
    const nowName = h('span', { class: 'pti-now-name', text: '—', 'data-i18n-skip': 'true' });
    nowWrap.append(nowName);
    const testBtn = h('button', { class: 'pti-test-btn', type: 'button', title: '测试当前组延迟' });
    testBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (activeTabName) testGroup(activeTabName);
    });
    const actionsWrap = h('div', { class: 'pti-actions' });
    const infoBar = h('div', { class: 'proxy-tab-info' }, nowWrap, h('div', { class: 'pti-right' }, actionsWrap, testBtn));
    const membersEl = h('div', { class: 'proxy-tab-members' });
    const nodesCard = h('div', { class: 'proxy-tab-nodes-card' }, membersEl);
    const densitySwitch = h(
      'div',
      { class: 'proxy-density-switch', role: 'group', 'aria-label': '节点布局密度' },
      h('button', { type: 'button', dataset: { proxyDensity: 'relaxed' }, text: '宽松' }),
      h('button', { type: 'button', dataset: { proxyDensity: 'standard' }, text: '标准' }),
      h('button', { type: 'button', dataset: { proxyDensity: 'compact' }, text: '紧凑' }),
    );
    densitySwitch.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-proxy-density]');
      if (btn) setDensity(btn.dataset.proxyDensity);
    });
    const densityBar = h(
      'div',
      { class: 'proxy-density-bar' },
      h('span', { class: 'proxy-density-label', text: '布局' }),
      densitySwitch,
    );
    const panel = h('div', { class: 'proxy-tab-panel' }, infoBar, nodesCard);

    // Touch swipe left/right to switch group tabs (FlClash style).
    let touchStartX = 0;
    let touchStartY = 0;
    panel.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length === 1) {
          touchStartX = e.touches[0].clientX;
          touchStartY = e.touches[0].clientY;
        }
      },
      { passive: true },
    );
    panel.addEventListener(
      'touchend',
      (e) => {
        if (layoutMode !== 'tabs' || !e.changedTouches.length) return;
        const dx = e.changedTouches[0].clientX - touchStartX;
        const dy = e.changedTouches[0].clientY - touchStartY;
        if (Math.abs(dx) >= 52 && Math.abs(dx) > Math.abs(dy) * 1.5) {
          const names = currentGroups().map((g) => g.name);
          const idx = names.indexOf(activeTabName);
          if (idx < 0) return;
          const nextIdx = dx < 0 ? Math.min(names.length - 1, idx + 1) : Math.max(0, idx - 1);
          if (nextIdx !== idx) selectGroupTab(names[nextIdx], true);
        }
      },
      { passive: true },
    );

    tabsShell = {
      root: h('div', { class: 'proxy-tabs-root proxy-density-scope' }, stripBar, densityBar, panel),
      chipStrip,
      stripBar,
      syncStripArrows,
      densityBar,
      panel,
      nowWrap,
      nowName,
      testBtn,
      actionsWrap,
      membersEl,
      nodesCard,
      chipNamesSig: '',
      infoSig: '',
    };
    return tabsShell;
  }

  function selectGroupTab(groupName, animate = true) {
    if (!groupName || !proxies[groupName]) return;
    const names = currentGroups().map((g) => g.name);
    const oldIdx = names.indexOf(activeTabName);
    const newIdx = names.indexOf(groupName);
    activeTabName = groupName;
    renderedTabGroup = null; // Force info bar & member rows render for the newly selected group.
    try {
      sessionStorage.setItem(TAB_STORAGE_KEY, activeTabName);
    } catch {}
    renderTabsView();

    const chip = tabsShell.chipStrip.querySelector(`[data-group-tab="${CSS.escape(groupName)}"]`);
    if (chip) {
      const targetLeft = chip.offsetLeft - tabsShell.chipStrip.clientWidth / 2 + chip.offsetWidth / 2;
      tabsShell.chipStrip.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
    }

    if (animate && !reduceMotionQuery.matches && typeof tabsShell.panel.animate === 'function') {
      const dir = newIdx >= 0 && oldIdx >= 0 && newIdx < oldIdx ? -1 : 1;
      tabAnim?.cancel();
      tabAnim = tabsShell.panel.animate(
        [
          { opacity: 0.3, transform: `translate3d(${dir * 26}px, 0, 0)` },
          { opacity: 1, transform: 'translate3d(0, 0, 0)' },
        ],
        { duration: 240, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      );
    }
  }

  function setSummaryItems(parts) {
    refs.summary.replaceChildren(
      ...parts.map(([text, skip]) => h('span', { text: String(text), ...(skip ? { 'data-i18n-skip': 'true' } : {}) })),
    );
  }

  function renderTabsView() {
    for (const btn of refs.layoutSwitch.querySelectorAll('[data-proxy-layout]')) {
      btn.classList.toggle('active', btn.dataset.proxyLayout === 'tabs');
    }
    refs.search.placeholder = '搜索当前组节点';
    refs.groups.classList.add('is-tabs');
    const shell = ensureTabsShell();
    if (shell.root.parentElement !== refs.groups) {
      refs.groups.replaceChildren(shell.root);
      renderedTabGroup = null;
      shell.chipNamesSig = '';
    }

    const groups = currentGroups();
    if (groups.length === 0) {
      shell.chipStrip.replaceChildren();
      shell.chipNamesSig = '';
      shell.membersEl.replaceChildren(emptyState('globe', '暂无代理组', '在配置文件中添加 proxy-groups 后即可在这里管理节点。'));
      setSummaryItems([['0', true], ['个代理组', false]]);
      return;
    }
    if (!groups.some((g) => g.name === activeTabName)) {
      activeTabName = groups[0].name;
    }
    if (focusGroup && !focusApplied && groups.some((g) => g.name === focusGroup)) {
      focusApplied = true;
      activeTabName = focusGroup;
    }

    const namesSig = groups.map((g) => g.name).join('\u0001');
    if (shell.chipNamesSig !== namesSig) {
      shell.chipNamesSig = namesSig;
      const frag = document.createDocumentFragment();
      for (const g of groups) {
        frag.append(
          h(
            'button',
            {
              class: 'proxy-tab-chip',
              type: 'button',
              role: 'tab',
              dataset: { groupTab: g.name },
            },
            groupIconElement(g, { size: 20 }),
            h('span', { class: 'ptc-name', text: g.name, title: g.name }),
          ),
        );
      }
      shell.chipStrip.replaceChildren(frag);
    }
    for (const chip of shell.chipStrip.querySelectorAll('.proxy-tab-chip')) {
      const active = chip.dataset.groupTab === activeTabName;
      chip.classList.toggle('active', active);
      chip.setAttribute('aria-selected', String(active));
    }
    requestAnimationFrame(() => shell.syncStripArrows());

    const group = groups.find((g) => g.name === activeTabName);
    const q = query.trim().toLowerCase();
    const allMembers = Array.isArray(group.all) ? group.all : [];
    const members = allMembers.filter((name) => {
      if (!q) return true;
      const type = String(proxies[name]?.type || '').toLowerCase();
      return String(name).toLowerCase().includes(q) || type.includes(q);
    });
    setSummaryItems([
      [formatNumber(groups.length), true],
      ['个代理组', false],
      ['·', true],
      ['当前', false],
      [group.name, true],
      [`${formatNumber(members.length)} / ${formatNumber(allMembers.length)}`, true],
      ['个节点', false],
    ]);

    const infoSig = `${group.name}|${group.type}|${group.now}|${group.fixed ? 1 : 0}|${unfixing.has(group.name) ? 1 : 0}`;
    if (shell.infoSig !== infoSig) {
      shell.infoSig = infoSig;
      // Rebuild now label & flag cleanly.
      const flag = group.now ? flagIconElement(group.now, { className: 'group-flag' }) : null;
      shell.nowWrap.replaceChildren(h('span', { class: 'pti-label', text: '当前：' }));
      if (flag) shell.nowWrap.append(flag);
      shell.nowName = h('span', { class: 'pti-now-name', text: group.now ? displayNameFor(group.now) : '—', title: group.now || '', 'data-i18n-skip': 'true' });
      shell.nowWrap.append(shell.nowName);
      shell.actionsWrap.replaceChildren(
        ...(group.fixed
          ? [h('button', {
              class: 'icon-btn subtle compact',
              type: 'button',
              dataset: { unfixGroup: group.name },
              title: '取消固定',
              'aria-label': `取消固定：${group.name}`,
              html: icon('x', 15),
            })]
          : []),
      );
    }

    const memSig = `${group.name}|${members.join('\u0001')}`;
    if (renderedTabGroup !== group.name || renderedTabMembersSig !== memSig || shell.membersEl.childElementCount === 0) {
      renderedTabGroup = group.name;
      renderedTabMembersSig = memSig;
      if (members.length === 0) {
        shell.membersEl.replaceChildren(h('div', { class: 'geo-empty gp-empty', text: '没有匹配的节点' }));
      } else {
        const frag = document.createDocumentFragment();
        for (const name of members) frag.append(proxyNode(group, name));
        shell.membersEl.replaceChildren(frag);
      }
    }
    syncDensityUi();
    syncTabsSelection();
    updateLatencyButtons(members);
    syncTabsTestButton();
  }

  function setDensity(value) {
    density = ['relaxed', 'standard', 'compact'].includes(value) ? value : 'standard';
    try {
      localStorage.setItem(DENSITY_STORAGE_KEY, density);
    } catch {}
    syncDensityUi();
    window.dispatchEvent(new CustomEvent('concord:proxy-density', { detail: { density } }));
  }

  function onExternalDensityChange(event) {
    const next = event.detail?.density;
    if (!next || next === density || !['relaxed', 'standard', 'compact'].includes(next)) return;
    density = next;
    syncDensityUi();
  }

  function syncDensityUi() {
    if (tabsShell) {
      tabsShell.root.dataset.density = density;
      for (const btn of tabsShell.densityBar.querySelectorAll('[data-proxy-density]')) {
        const active = btn.dataset.proxyDensity === density;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-pressed', String(active));
      }
    }
    if (activeGroupPopup?.densityEl) {
      activeGroupPopup.densityEl.dataset.density = density;
      for (const btn of activeGroupPopup.densitySwitch.querySelectorAll('[data-proxy-density]')) {
        const active = btn.dataset.proxyDensity === density;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-pressed', String(active));
      }
    }
  }

  function setLayoutMode(nextMode) {
    const target = nextMode === 'grid' ? 'grid' : 'tabs';
    layoutMode = target;
    try {
      localStorage.setItem(LAYOUT_STORAGE_KEY, target);
    } catch {}
    if (activeGroupPopup) {
      activeGroupPopup.close();
      activeGroupPopup = null;
    }
    for (const btn of refs.layoutSwitch.querySelectorAll('[data-proxy-layout]')) {
      btn.classList.toggle('active', btn.dataset.proxyLayout === target);
    }
    refs.search.placeholder = target === 'tabs' ? '搜索当前组节点' : '搜索代理组和节点';
    if (target === 'tabs') {
      delete refs.groups.dataset.layoutKey;
    } else {
      tabAnim?.cancel();
      tabAnim = null;
    }
    window.scrollTo({ top: 0, left: 0 });
    refs.groups.scrollTop = 0;
    refs.groups.scrollTop = 0;
    container.scrollTop = 0;
    render();
  }

  function syncToggleAllButton() {}

  function render() {
    if (layoutMode === 'tabs') {
      renderTabsView();
      return;
    }
    refs.groups.classList.remove('is-tabs');
    for (const btn of refs.layoutSwitch.querySelectorAll('[data-proxy-layout]')) {
      btn.classList.toggle('active', btn.dataset.proxyLayout === layoutMode);
    }
    refs.search.placeholder = '搜索代理组和节点';
    const groups = currentGroups();
    if (focusGroup && !focusApplied && proxies[focusGroup]) {
      focusApplied = true;
      window.setTimeout(() => {
        if (!destroyed) openGroupPopup(focusGroup);
      }, 80);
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
      const isCollapsed = true;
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
      applyCollapsedInstant(entry, true);
      cards.push(entry.el);
    }

    setSummaryItems([
      [formatNumber(visibleGroups), true],
      ['个代理组', false],
      ['·', true],
      [formatNumber(q ? visibleNodeNames.size : totalNodes), true],
      ['个节点', false],
    ]);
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
        setSummaryItems([['不可用', false]]);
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
    activeGroupPopup?.syncSelection();
    if (layoutMode === 'tabs') syncTabsSelection();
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
      activeGroupPopup?.syncSelection();
      if (layoutMode === 'tabs') syncTabsSelection();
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
        activeGroupPopup?.syncSelection();
        if (layoutMode === 'tabs') syncTabsSelection();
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
  refs.layoutSwitch.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-proxy-layout]');
    if (btn && btn.dataset.proxyLayout !== layoutMode) setLayoutMode(btn.dataset.proxyLayout);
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
    const unfixButton = event.target.closest('[data-unfix-group]');
    if (unfixButton) {
      event.stopPropagation();
      unfixGroup(unfixButton.dataset.unfixGroup);
      return;
    }
    const tabChip = event.target.closest('[data-group-tab]');
    if (tabChip) {
      event.stopPropagation();
      if (tabsShell?.chipStrip?._suppressClick) return;
      if (tabChip.dataset.groupTab !== activeTabName) selectGroupTab(tabChip.dataset.groupTab, true);
      return;
    }
    if (layoutMode === 'tabs') {
      const tabRow = event.target.closest('.proxy-node');
      if (tabRow) matchNode(tabRow.dataset.group, tabRow.dataset.node);
      return;
    }
    const collapseButton = event.target.closest('[data-collapse]');
    if (collapseButton) {
      event.stopPropagation();
      openGroupPopup(collapseButton.dataset.collapse);
      return;
    }
    const groupHead = event.target.closest('.proxy-group-head');
    if (groupHead) {
      const card = groupHead.closest('.proxy-group');
      if (card?.dataset.groupName) openGroupPopup(card.dataset.groupName);
    }
  });

  refs.groups.addEventListener('keydown', (event) => {
    const chip = event.target.closest('[data-group-tab]');
    if (chip && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) {
      event.preventDefault();
      const names = currentGroups().map((g) => g.name);
      const idx = names.indexOf(chip.dataset.groupTab);
      if (idx < 0) return;
      const nextIdx = event.key === 'ArrowRight' ? Math.min(names.length - 1, idx + 1) : Math.max(0, idx - 1);
      const nextName = names[nextIdx];
      if (nextName && nextName !== activeTabName) selectGroupTab(nextName, true);
      tabsShell?.chipStrip.querySelector(`[data-group-tab="${CSS.escape(nextName)}"]`)?.focus();
      return;
    }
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
    activeGroupPopup?.close();
    activeGroupPopup = null;
    window.clearTimeout(searchTimer);
    window.removeEventListener('resize', onWindowResizeForStrip);
    window.removeEventListener('concord:proxy-density', onExternalDensityChange);
    twoColumnQuery.removeEventListener('change', onColumnChange);
    threeColumnQuery.removeEventListener('change', onColumnChange);
  };
}
