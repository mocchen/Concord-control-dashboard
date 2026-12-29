import { ClashApi, ApiError } from './api.js?v=2026122809';
import { brandMark, icon } from './icons.js';
import {
  getLanguage,
  initI18n,
  setLanguage,
  t,
  translateTree,
} from './i18n.js?v=2026122806';
import {
  apiDisplay,
  isAbortError,
  normalizeApiBase,
} from './utils.js?v=2026122809';
import {
  confirmDialog,
  h,
  openModal,
  setButtonBusy,
  toast,
} from './ui.js?v=20261225-1';
import { renderDashboard } from './views/dashboard.js?v=2026122809';
import { renderProxies } from './views/proxies.js?v=2026122809';
import { renderGlobe, primeGlobeCache } from './views/globe.js?v=2026122809';
import { renderConnections, primeConnectionsCache } from './views/connections.js?v=2026122809';
import { renderLogs } from './views/logs.js?v=2026122809';
import { primeRulesCache } from './views/rules.js?v=2026122809';
import { renderTools, primeToolsSplitCache, primeToolsProvidersCache } from './views/tools.js?v=2026122809';

const KEYS = {
  api: 'concord.dashboard.api',
  secret: 'concord.dashboard.secret',
  remember: 'concord.dashboard.remember',
  theme: 'concord.dashboard.theme',
  sidebar: 'concord.dashboard.sidebar',
  testUrl: 'concord.dashboard.testUrl',
};

const ROUTES = [
  { id: 'dashboard', label: '仪表盘', icon: 'dashboard', render: renderDashboard },
  { id: 'proxies', label: '代理', icon: 'globe', render: renderProxies },
  { id: 'globe', label: '地球', icon: 'orbit', render: renderGlobe },
  { id: 'connections', label: '连接', icon: 'connections', render: renderConnections },
  { id: 'logs', label: '日志', icon: 'logs', render: renderLogs },
  { id: 'tools', label: '工具', icon: 'tools', render: renderTools },
];

const mediaTheme = window.matchMedia('(prefers-color-scheme: dark)');

function storedSecret() {
  return (
    localStorage.getItem(KEYS.secret) ??
    sessionStorage.getItem(KEYS.secret) ??
    ''
  );
}

const state = {
  route: readRoute().id,
  apiBase: localStorage.getItem(KEYS.api) ?? '',
  secret: storedSecret(),
  remember: localStorage.getItem(KEYS.remember) !== '0',
  themeMode: localStorage.getItem(KEYS.theme) ?? 'system',
  sidebarCollapsed: localStorage.getItem(KEYS.sidebar) === '1',
  testUrl: localStorage.getItem(KEYS.testUrl) ?? '',
  demo: false,
  online: null,
  api: null,
  version: null,
  cleanup: null,
  healthTimer: null,
  healthBusy: false,
  connectionPromptPending: false,
};

const els = {};

function readRoute() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path] = raw.split('?');
  if (path === 'rules') {
    history.replaceState(null, '', '#/tools?tool=rules');
    return routeById('tools');
  }
  return ROUTES.find((route) => route.id === path) ?? ROUTES[0];
}

function routeById(id) {
  if (id === 'rules') return ROUTES.find((route) => route.id === 'tools');
  return ROUTES.find((route) => route.id === id) ?? ROUTES[0];
}

function navMarkup(mobile = false) {
  return ROUTES.map(
    (route) => `
      <button
        type="button"
        class="${mobile ? 'mobile-nav-item' : 'nav-item'}"
        data-route="${route.id}"
        title="${route.label}"
      >
        <span class="${mobile ? 'mobile-nav-icon' : 'nav-icon'}">${icon(route.icon, mobile ? 21 : 20)}</span>
        <span class="${mobile ? 'mobile-nav-label' : 'nav-label'}">${route.label}</span>
      </button>`,
  ).join('');
}

function shellMarkup() {
  return `
    <div class="app-shell" id="app-shell">
      <aside class="sidebar${state.sidebarCollapsed ? ' collapsed' : ''}" id="sidebar" aria-label="侧边栏">
        <div class="brand-row">
          <div class="sidebar-brand">
            <span class="brand-mark">${brandMark(36)}</span>
            <div class="brand-copy">
              <div class="brand-name">Concord</div>
              <div class="brand-sub">控制面板</div>
            </div>
          </div>
          <button class="icon-btn subtle compact" id="sidebar-toggle" type="button" aria-label="收起侧边栏" title="收起侧边栏">
            ${icon('panelLeft', 18)}
          </button>
        </div>
        <nav class="nav" id="nav" aria-label="主导航"></nav>
        <div class="sidebar-foot">
          <button class="api-card" id="api-card" type="button" title="连接设置">
            <span class="api-card-top">
              <span class="status-dot" id="side-dot"></span>
              <span class="api-card-status" id="side-status">连接中</span>
              ${icon('sliders', 15)}
            </span>
            <span class="api-card-url" id="side-url">—</span>
            <span class="api-card-hint">Clash API</span>
          </button>
        </div>
      </aside>

      <div class="main">
        <header class="page-head">
          <div class="page-heading">
            <h1 class="page-title" id="page-title">仪表盘</h1>
          </div>
          <div class="page-actions">
            <button class="status-pill" id="status-pill" type="button" title="连接设置">
              <span class="status-dot"></span>
              <span id="status-text">连接中</span>
            </button>
            <button class="icon-btn lang-btn" id="lang-btn" type="button" title="切换语言" aria-label="切换语言"></button>
            <button class="icon-btn" id="theme-btn" type="button" aria-label="切换主题"></button>
          </div>
        </header>
        <main class="view" id="view"></main>
      </div>

      <nav class="mobile-nav" id="mobile-nav" aria-label="主导航"></nav>
    </div>`;
}

function cacheElements() {
  els.shell = document.getElementById('app-shell');
  els.sidebar = document.getElementById('sidebar');
  els.nav = document.getElementById('nav');
  els.mobileNav = document.getElementById('mobile-nav');
  els.sidebarToggle = document.getElementById('sidebar-toggle');
  els.apiCard = document.getElementById('api-card');
  els.sideDot = document.getElementById('side-dot');
  els.sideStatus = document.getElementById('side-status');
  els.sideUrl = document.getElementById('side-url');
  els.pageTitle = document.getElementById('page-title');
  els.view = document.getElementById('view');
  els.statusPill = document.getElementById('status-pill');
  els.statusDot = els.statusPill.querySelector('.status-dot');
  els.statusText = document.getElementById('status-text');
  els.themeBtn = document.getElementById('theme-btn');
  els.langBtn = document.getElementById('lang-btn');
}

function bindEvents() {
  window.addEventListener('resize', () => {
    syncNavPill(true);
    syncMobilePill(true);
  });
  const onNavClick = (event) => {
    const button = event.target.closest('[data-route]');
    if (button) navigate(button.dataset.route);
  };
  els.nav.addEventListener('click', onNavClick);
  els.mobileNav.addEventListener('click', onNavClick);
  window.addEventListener('hashchange', onHashChange);
  els.sidebarToggle.addEventListener('click', () => {
    state.sidebarCollapsed = !state.sidebarCollapsed;
    localStorage.setItem(KEYS.sidebar, state.sidebarCollapsed ? '1' : '0');
    renderSidebarState();
  });
  els.apiCard.addEventListener('click', () => openConnectionModal());
  els.statusPill.addEventListener('click', () => openConnectionModal());
  els.themeBtn.addEventListener('click', toggleTheme);
  els.langBtn.addEventListener('click', toggleLanguage);
  els.view.addEventListener('animationend', (event) => {
    if (event.target !== els.view) return;
    els.view.classList.remove('view-enter');
    els.view.style.willChange = '';
  });
  mediaTheme.addEventListener('change', () => {
    if (state.themeMode === 'system') applyTheme();
  });
}

function renderNav() {
  els.nav.innerHTML = navMarkup(false);
  els.mobileNav.innerHTML = navMarkup(true);
  renderNavActive();
}

function renderNavActive() {
  for (const button of document.querySelectorAll('[data-route]')) {
    const active = button.dataset.route === state.route;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  syncNavPill();
  syncMobilePill();
}

function syncMobilePill(instant = false) {
  if (!els.mobileNav) return;
  let pill = document.getElementById('mobile-nav-pill');
  let created = false;
  if (!pill || pill.parentElement !== els.mobileNav) {
    pill = h('span', {
      class: 'mobile-nav-pill',
      id: 'mobile-nav-pill',
      'aria-hidden': 'true',
    });
    els.mobileNav.prepend(pill);
    created = true;
  }
  const activeBtn = els.mobileNav.querySelector('.mobile-nav-item.active');
  if (!activeBtn || !window.matchMedia('(max-width: 980px)').matches) {
    pill.style.opacity = '0';
    return;
  }
  const iconEl = activeBtn.querySelector('.mobile-nav-icon');
  const navRect = els.mobileNav.getBoundingClientRect();
  const r = (iconEl || activeBtn).getBoundingClientRect();
  const x = Math.round(r.left - navRect.left);
  const y = Math.round(r.top - navRect.top);
  const w = Math.round(Math.max(r.width, 38));
  const hgt = Math.round(r.height);
  if (created || instant) {
    pill.classList.add('no-transition');
    pill.style.opacity = '1';
    pill.style.width = `${w}px`;
    pill.style.height = `${hgt}px`;
    pill.style.transform = `translate(${x}px, ${y}px)`;
    void pill.offsetWidth;
    requestAnimationFrame(() => pill.classList.remove('no-transition'));
    return;
  }
  pill.style.opacity = '1';
  pill.style.width = `${w}px`;
  pill.style.height = `${hgt}px`;
  pill.style.transform = `translate(${x}px, ${y}px)`;
}

function syncNavPill(instant = false) {
  if (!els.nav) return;
  let pill = document.getElementById('nav-active-pill');
  let created = false;
  if (!pill || pill.parentElement !== els.nav) {
    pill = h('span', {
      class: 'nav-active-pill',
      id: 'nav-active-pill',
      'aria-hidden': 'true',
    });
    els.nav.prepend(pill);
    created = true;
  }
  const activeBtn = els.nav.querySelector('.nav-item.active');
  if (!activeBtn) {
    pill.style.opacity = '0';
    return;
  }
  if (created || instant) {
    pill.classList.add('no-transition');
    pill.style.opacity = '1';
    pill.style.height = `${activeBtn.offsetHeight}px`;
    pill.style.transform = `translateY(${activeBtn.offsetTop}px)`;
    void pill.offsetWidth;
    requestAnimationFrame(() => pill.classList.remove('no-transition'));
    return;
  }
  pill.style.opacity = '1';
  pill.style.height = `${activeBtn.offsetHeight}px`;
  pill.style.transform = `translateY(${activeBtn.offsetTop}px)`;
}

function renderSidebarState() {
  els.sidebar.classList.toggle('collapsed', state.sidebarCollapsed);
  els.sidebarToggle.setAttribute(
    'aria-label',
    state.sidebarCollapsed ? '展开侧边栏' : '收起侧边栏',
  );
  els.sidebarToggle.title = state.sidebarCollapsed ? '展开侧边栏' : '收起侧边栏';
}

function renderStatus() {
  let label;
  if (state.demo) label = '在线演示';
  else if (!state.api) label = '未连接';
  else if (state.online === true) label = '已连接';
  else if (state.online === false) label = '离线';
  else label = '连接中';
  const offline = state.online === false;
  const connected = Boolean(state.api) && state.online === true;

  els.statusText.textContent = label;
  els.sideStatus.textContent = label;
  els.statusPill.classList.toggle('offline', offline);
  els.statusPill.classList.toggle('online', connected);
  els.statusPill.classList.toggle('demo', Boolean(state.demo));
  els.statusPill.title = state.demo
    ? '在线演示 · 全部为虚拟数据，点击可连接真实核心'
    : state.apiBase
      ? `${apiDisplay(state.apiBase)} — 点击修改连接`
      : '连接到 Concord';
  els.apiCard.classList.toggle('offline', offline);
  els.apiCard.classList.toggle('demo', Boolean(state.demo));
  els.sideDot.classList.toggle('online', connected);
  els.sideDot.classList.toggle('offline', offline);
  els.sideUrl.textContent = state.demo
    ? '虚拟数据 · 130 节点'
    : state.apiBase ? apiDisplay(state.apiBase) : '—';
}

function updateApiCard() {
  renderStatus();
}

function setOnline(value) {
  state.online = value;
  renderStatus();
}

function navigate(id) {
  if (id === 'rules') {
    const target = '#/tools?tool=rules';
    if (location.hash === target && state.route === 'tools') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    location.hash = target;
    onHashChange();
    return;
  }
  const route = routeById(id);
  if (route.id === state.route) {
    if (route.id === 'tools' && location.hash !== '#/tools') {
      location.hash = '#/tools';
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  location.hash = `#/${route.id}`;
  onHashChange();
}

const RAPID_TAP_GAP = 300;
const TAP_DWELL = 170;
const TAP_MAX_WAIT = 850;
let lastRouteMountAt = 0;
let lastTapAt = 0;
let firstSuppressedTapAt = 0;
let routeMountTimer = 0;
let pendingRouteTurnPrev = null;

function cancelScheduledRouteMount() {
  if (routeMountTimer) {
    window.clearTimeout(routeMountTimer);
    routeMountTimer = 0;
  }
}

function flushScheduledRouteMount() {
  cancelScheduledRouteMount();
  const prev = pendingRouteTurnPrev ?? state.route;
  pendingRouteTurnPrev = null;
  mountView(prev);
}

// Leading mount on isolated taps; coalesce rapid consecutive taps until finger pauses (with max-wait cap).
function scheduleRouteMount(prevRouteId) {
  pendingRouteTurnPrev = prevRouteId;
  const now = performance.now();
  const isBurst = now - lastTapAt < RAPID_TAP_GAP;
  lastTapAt = now;

  if (!viewMountedOnce || motionReducedQuery.matches) {
    flushScheduledRouteMount();
    return;
  }
  if (!isBurst) {
    cancelScheduledRouteMount();
    mountView(prevRouteId);
    return;
  }

  if (!routeMountTimer) firstSuppressedTapAt = now;

  const maxWaitDue = firstSuppressedTapAt + TAP_MAX_WAIT;
  if (now >= maxWaitDue) {
    cancelScheduledRouteMount();
    flushScheduledRouteMount();
    return;
  }
  cancelScheduledRouteMount();
  const due = Math.min(now + TAP_DWELL, maxWaitDue);
  routeMountTimer = window.setTimeout(() => {
    routeMountTimer = 0;
    flushScheduledRouteMount();
  }, Math.max(0, due - now));
}

function onHashChange() {
  const route = readRoute();
  if (route.id === state.route) return;
  const prevRouteId = state.route;
  state.route = route.id;
  els.pageTitle.textContent = route.label;
  document.title = t(`${route.label} · 控制面板`);
  renderNavActive();
  scheduleRouteMount(prevRouteId);
}

function persistConnection(apiBase, secret, remember) {
  localStorage.setItem(KEYS.api, apiBase);
  localStorage.setItem(KEYS.remember, remember ? '1' : '0');
  if (remember) {
    localStorage.setItem(KEYS.secret, secret);
    sessionStorage.removeItem(KEYS.secret);
  } else {
    localStorage.removeItem(KEYS.secret);
    sessionStorage.setItem(KEYS.secret, secret);
  }
}

async function checkHealth({ timeout = 8000 } = {}) {
  if (!state.api) return false;
  try {
    const version = await state.api.version({ timeout });
    state.version = version;
    state.connectionPromptPending = false;
    setOnline(true);
    return true;
  } catch (error) {
    if (!isAbortError(error)) setOnline(false);
    return false;
  }
}

function promptConnectionIfNeeded() {
  if (!state.connectionPromptPending || document.querySelector('.modal-backdrop')) {
    return false;
  }
  state.connectionPromptPending = false;
  openConnectionModal({
    initialError: '无法连接核心，请检查 API 地址和密钥。',
  });
  return true;
}

async function runHealthCheck() {
  if (state.healthBusy || !state.api) return;
  state.healthBusy = true;
  const wasOnline = state.online;
  try {
    const ok = await checkHealth({ timeout: 9000 });
    if (ok) {
      if (wasOnline === false && !document.querySelector('.modal-backdrop')) {
        toast('已重新连接到 Concord。', 'success');
        mountView();
      }
    } else {
      if (wasOnline !== false) state.connectionPromptPending = true;
      promptConnectionIfNeeded();
    }
  } finally {
    state.healthBusy = false;
  }
}

function applyTheme() {
  const resolved =
    state.themeMode === 'system'
      ? mediaTheme.matches
        ? 'dark'
        : 'light'
      : state.themeMode;
  document.documentElement.dataset.theme = resolved;
  document.documentElement.dataset.themeMode = state.themeMode;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = resolved === 'dark' ? '#0c0d10' : '#e5e8ef';
  els.themeBtn.innerHTML = icon(resolved === 'dark' ? 'sun' : 'moon', 20);
  els.themeBtn.title =
    resolved === 'dark' ? '切换到浅色主题' : '切换到深色主题';
  els.themeBtn.setAttribute(
    'aria-label',
    resolved === 'dark' ? '切换到浅色主题' : '切换到深色主题',
  );
}

function renderLanguageButton() {
  const english = getLanguage() === 'en';
  els.langBtn.textContent = english ? '中' : 'EN';
  els.langBtn.title = english ? 'Switch to Chinese' : 'Switch to English';
  els.langBtn.setAttribute(
    'aria-label',
    english ? 'Switch to Chinese' : 'Switch to English',
  );
}

function toggleLanguage() {
  setLanguage(getLanguage() === 'en' ? 'zh' : 'en');
  renderLanguageButton();
  document.title = t(`${routeById(state.route).label} · 控制面板`);
  applyTheme();
  renderSidebarState();
  renderStatus();
  translateTree(document.body);
  renderLanguageButton();
}

let themeFlipping = false;
let themeRippleToken = 0;

// Zero-snapshot GPU ripple cover for mobile: one solid circle scales up on compositor, theme flips beneath, then fades out.
async function runMobileThemeRipple(targetTheme, applyNow) {
  const token = ++themeRippleToken;
  themeFlipping = true;
  const probe = document.createElement('div');
  probe.dataset.theme = targetTheme;
  probe.style.cssText =
    'position:fixed;left:-10px;top:-10px;width:2px;height:2px;visibility:hidden;pointer-events:none;background:var(--bg);';
  document.body.append(probe);
  const bgColor = getComputedStyle(probe).backgroundColor || (targetTheme === 'dark' ? '#07080b' : '#e9edf4');
  probe.remove();

  const rect = els.themeBtn?.getBoundingClientRect();
  const x = rect ? rect.left + rect.width / 2 : window.innerWidth - 36;
  const y = rect ? rect.top + rect.height / 2 : 44;
  const baseRadius = 40;
  const maxR =
    Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y)) + 48;
  const scaleMax = Math.max(1, maxR / baseRadius);

  const ripple = document.createElement('div');
  ripple.className = 'theme-ripple-overlay';
  ripple.style.left = `${x - baseRadius}px`;
  ripple.style.top = `${y - baseRadius}px`;
  ripple.style.background = bgColor;
  document.body.append(ripple);

  try {
    // Start animation in its own frame so the layer is promoted cleanly before scaling.
    await new Promise((r) => requestAnimationFrame(r));
    if (token !== themeRippleToken) return;
    const expand = ripple.animate(
      [{ transform: 'scale(0)' }, { transform: `scale(${scaleMax})` }],
      { duration: 360, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'forwards' },
    );
    await expand.finished.catch(() => {});
    if (token !== themeRippleToken) return;

    // Swap theme under the opaque cover and give the browser two frames to paint it before uncovering.
    applyNow();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    if (token !== themeRippleToken) return;

    const fade = ripple.animate(
      [{ opacity: 1 }, { opacity: 0 }],
      { duration: 300, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' },
    );
    await fade.finished.catch(() => {});
  } finally {
    if (token === themeRippleToken) {
      ripple.remove();
      themeFlipping = false;
    }
  }
}

function setThemeMode(mode, { animate = true } = {}) {
  if (!['system', 'light', 'dark'].includes(mode)) return;
  const applyNow = () => {
    state.themeMode = mode;
    localStorage.setItem(KEYS.theme, mode);
    applyTheme();
  };
  const nextResolved =
    mode === 'system' ? (mediaTheme.matches ? 'dark' : 'light') : mode;
  const curResolved = document.documentElement.dataset.theme;
  if (themeFlipping && animate) return;
  if (
    !animate ||
    nextResolved === curResolved ||
    motionReducedQuery.matches ||
    !els.shell ||
    typeof els.shell.animate !== 'function'
  ) {
    applyNow();
    return;
  }
  if (window.matchMedia('(max-width: 760px)').matches) {
    runMobileThemeRipple(nextResolved, applyNow).catch(() => {
      applyNow();
      themeFlipping = false;
    });
    return;
  }
  if (typeof document.startViewTransition === 'function') {
    const rect = els.themeBtn?.getBoundingClientRect();
    const x = rect ? rect.left + rect.width / 2 : window.innerWidth - 36;
    const y = rect ? rect.top + rect.height / 2 : 36;
    const radius =
      Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y),
      ) + 24;
    const root = document.documentElement;
    root.style.setProperty('--reveal-x', `${Math.round(x)}px`);
    root.style.setProperty('--reveal-y', `${Math.round(y)}px`);
    root.style.setProperty('--reveal-r', `${Math.round(radius)}px`);
    if (activePageTurn) {
      activePageTurn.skipTransition();
      activePageTurn = null;
    }
    if (activeLiveTurn) {
      activeLiveTurn.animIn?.cancel();
      activeLiveTurn = null;
      els.view.style.willChange = '';
    }
    root.classList.remove(...TURN_CLASSES);
    root.classList.add('theme-circle-reveal');
    themeFlipping = true;
    const cleanup = () => {
      root.classList.remove('theme-circle-reveal');
      root.style.removeProperty('--reveal-x');
      root.style.removeProperty('--reveal-y');
      root.style.removeProperty('--reveal-r');
      themeFlipping = false;
    };
    try {
      const vt = document.startViewTransition(() => {
        applyNow();
      });
      vt.finished.then(cleanup, cleanup);
    } catch {
      applyNow();
      cleanup();
    }
    return;
  }
  applyNow();
  els.shell.animate(
    [{ opacity: 0.3 }, { opacity: 1 }],
    { duration: 340, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
  );
}

function toggleTheme() {
  const current = document.documentElement.dataset.theme;
  setThemeMode(current === 'dark' ? 'light' : 'dark', { animate: true });
}

function connectionErrorMessage(error) {
  if (error?.status === 401) return '认证失败，请检查 API 密钥。';
  if (error instanceof ApiError && error.status === 0) {
    return `${error.message} 请确认 Concord 已启用 external-controller。`;
  }
  return error?.message || '无法连接到核心。';
}

function field(label, control, hint = '') {
  const wrapper = h('label', { class: 'field' });
  wrapper.append(h('span', { class: 'field-label', text: label }), control);
  if (hint) wrapper.append(h('span', { class: 'field-hint', text: hint }));
  return wrapper;
}

function openConnectionModal({ firstRun = false, initialError = '' } = {}) {
  const apiInput = h('input', {
    class: 'input',
    id: 'connect-api',
    name: 'api',
    type: 'text',
    inputmode: 'url',
    autocomplete: 'off',
    spellcheck: 'false',
    placeholder: 'http://127.0.0.1:9090',
    value: state.demo ? 'http://127.0.0.1:9090' : state.apiBase || 'http://127.0.0.1:9090',
  });
  const secretInput = h('input', {
    class: 'input',
    id: 'connect-secret',
    name: 'secret',
    type: 'password',
    autocomplete: 'current-password',
    placeholder: '可选密钥',
    value: state.secret || '',
  });
  const rememberInput = h('input', {
    type: 'checkbox',
    name: 'remember',
  });
  rememberInput.checked = state.remember;
  const remember = h(
    'label',
    { class: 'checkbox-row' },
    rememberInput,
    h('span', { text: '在此设备上记住该连接' }),
  );
  const error = h('p', { class: 'form-error', role: 'alert', hidden: true });
  if (initialError) {
    error.textContent = initialError;
    error.hidden = false;
  }
  const submit = h('button', {
    class: 'btn primary connect-submit',
    type: 'submit',
    html: `${icon('bolt', 17)}<span>连接核心</span>`,
  });
  const cancel = h('button', {
    class: 'btn ghost',
    type: 'button',
    text: '取消',
  });
  const actions = h('div', { class: 'modal-actions' });
  if (!firstRun) actions.append(cancel);
  actions.append(submit);

  const form = h('form', { class: 'connect-form' });
  form.append(
    h('p', {
      class: 'connect-intro',
      text: state.demo
        ? '当前是在线演示模式，所有数据均为虚拟。填写真实核心的 Clash 兼容 API 与密钥即可切换为真实连接。'
        : '将面板连接到 Concord 的 Clash 兼容 API，通常填写配置中的 external-controller 和 secret。',
    }),
    field('API 地址', apiInput, '例如 http://127.0.0.1:9090'),
    field('密钥', secretInput, '控制器未设置密钥时留空。'),
    remember,
    error,
    actions,
  );
  const modal = openModal({
    title: firstRun ? '欢迎使用 Concord 控制面板' : '连接设置',
    content: form,
    size: 'sm',
    dismissible: !firstRun,
  });
  cancel.addEventListener('click', () => modal.close());

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (submit.disabled) return;
    error.hidden = true;
    error.textContent = '';
    let base;
    try {
      base = normalizeApiBase(apiInput.value);
    } catch (problem) {
      error.textContent = problem.message;
      error.hidden = false;
      apiInput.focus();
      return;
    }
    const secret = secretInput.value;
    const rememberValue = rememberInput.checked;
    setButtonBusy(submit, true, '连接中…');
    try {
      const probe = new ClashApi({ baseUrl: base, secret });
      const version = await probe.version({ timeout: 8000 });
      state.apiBase = base;
      state.secret = secret;
      state.remember = rememberValue;
      state.api = probe;
      state.demo = false;
      state.version = version;
      state.connectionPromptPending = false;
      if (new URLSearchParams(location.search).has('demo')) {
        const next = new URL(location.href);
        next.searchParams.delete('demo');
        history.replaceState(null, '', `${next.pathname}${next.search}${next.hash}`);
      }
      persistConnection(base, secret, rememberValue);
      setOnline(true);
      updateApiCard();
      modal.close();
      mountView();
      toast(
        `已连接到 Concord${version?.version ? ` v${version.version}` : ''}。`,
        'success',
      );
    } catch (problem) {
      error.textContent = connectionErrorMessage(problem);
      error.hidden = false;
    } finally {
      setButtonBusy(submit, false);
    }
  });
}

function renderDisconnected() {
  const card = h('div', { class: 'connect-empty card' });
  card.append(
    h('div', { class: 'connect-empty-icon', html: icon('globe', 30) }),
    h('h2', { text: '连接到 Concord' }),
    h('p', {
      text: '在核心中开启 Clash API，然后在这里填入地址。也可以通过 ?api=http://127.0.0.1:9090 传入地址。',
    }),
  );
  const button = h('button', {
    class: 'btn primary',
    type: 'button',
    html: `${icon('bolt', 17)}<span>设置连接</span>`,
  });
  button.addEventListener('click', () => openConnectionModal());
  card.append(button);
  els.view.replaceChildren(card);
}

const ctx = {
  deferDuringTransition,
  get api() {
    return state.api;
  },
  get online() {
    return state.online;
  },
  get settings() {
    return { apiBase: state.apiBase, secret: state.secret };
  },
  get themeMode() {
    return state.themeMode;
  },
  get testUrl() {
    return state.testUrl;
  },
  get version() {
    return state.version;
  },
  get offline() {
    return Boolean(state.api) && state.online === false;
  },
  navigate,
  toast,
  confirm: confirmDialog,
  openConnection: () => openConnectionModal(),
  setThemeMode,
  setTestUrl(value) {
    const next = String(value ?? '').trim();
    state.testUrl = next;
    if (next) localStorage.setItem(KEYS.testUrl, next);
    else localStorage.removeItem(KEYS.testUrl);
  },
};

let viewMountedOnce = false;
let mountFrameOne = 0;
let mountFrameTwo = 0;
let activePageTurn = null;
let activeLiveTurn = null;
let transitionGuardUntil = 0;
let transitionFlushTimer = 0;
const transitionDeferredJobs = new Map();
const motionReducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const TURN_CLASSES = [
  'page-turn',
  'page-turn-from-bottom',
  'page-turn-from-top',
  'page-turn-from-right',
  'page-turn-from-left',
];

function warmPageCaches() {
  if (warmPageCaches.done) return;
  warmPageCaches.done = true;
  const run = () => {
  const api = state.api;
  if (!api) return;
  api.rules({ timeout: 10000 }).then((list) => primeRulesCache(list)).catch(() => {});
  api.connections({ timeout: 10000 }).then((snap) => primeConnectionsCache(snap)).catch(() => {});
  Promise.allSettled([
    api.proxies({ timeout: 20000 }),
    api.configs({ timeout: 10000 }),
  ]).then(([p, c]) => {
    if (p.status === 'fulfilled') {
      primeToolsSplitCache(p.value, c.status === 'fulfilled' ? c.value?.mode : 'rule');
      primeGlobeCache(p.value);
    }
  }).catch(() => {});
  Promise.allSettled([
    api.proxyProviders({ timeout: 12000 }),
    api.ruleProviders({ timeout: 12000 }),
  ]).then(([p, r]) => {
    primeToolsProvidersCache(
      p.status === 'fulfilled' ? p.value : null,
      r.status === 'fulfilled' ? r.value : null,
    );
  }).catch(() => {});
  };
  window.setTimeout(run, 2200);
}

function scheduleTransitionFlush() {
  if (transitionFlushTimer) return;
  const delay = Math.max(16, transitionGuardUntil - performance.now());
  transitionFlushTimer = window.setTimeout(() => {
    transitionFlushTimer = 0;
    if (transitionGuardUntil > performance.now()) {
      scheduleTransitionFlush();
      return;
    }
    // Time-slice deferred jobs: run one job per frame so they never pile into one long frame.
    const runNext = () => {
      const nextEntry = transitionDeferredJobs.entries().next();
      if (nextEntry.done) return;
      const [key, job] = nextEntry.value;
      transitionDeferredJobs.delete(key);
      try {
        job();
      } catch {
        // Deferred refresh is best effort.
      }
      if (transitionDeferredJobs.size > 0) window.requestAnimationFrame(runNext);
    };
    window.requestAnimationFrame(runNext);
  }, delay + 16);
}

// Coalesce heavy list rendering triggered by network responses while a page transition plays.
function deferDuringTransition(job, key = job) {
  if (transitionGuardUntil > performance.now() && typeof job === 'function') {
    transitionDeferredJobs.set(key, job);
    scheduleTransitionFlush();
    return true;
  }
  return false;
}

// Lightweight single-layer enter slide for mobile with layout pre-computed before animation starts.
function runLivePageTurn(forward, isMobileLayout) {
  if (activeLiveTurn) {
    activeLiveTurn.animIn?.cancel();
    activeLiveTurn = null;
  }
  performMount(false);
  transitionGuardUntil = performance.now() + 440;
  // Pre-compute layout inside input task; WAAPI manages compositor layer lifecycle itself (no manual will-change teardown pop).
  void els.view.offsetHeight;

  const sign = forward ? 1 : -1;
  const distance = isMobileLayout ? 22 : 20;
  const fromTransform = isMobileLayout
    ? `translate3d(${sign * distance}px,0,0)`
    : `translate3d(0,${sign * distance}px,0)`;
  const animIn = els.view.animate(
    [
      { opacity: 0.55, transform: fromTransform },
      { opacity: 1, transform: 'translate3d(0,0,0)' },
    ],
    { duration: 320, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'none' },
  );
  const entry = { animIn };
  const finish = () => {
    if (activeLiveTurn !== entry) return;
    activeLiveTurn = null;
  };
  activeLiveTurn = entry;
  animIn.finished.then(finish, finish);
}

function mountView(prevRouteId = state.route) {
  cancelScheduledRouteMount();
  if (mountFrameOne) {
    cancelAnimationFrame(mountFrameOne);
    mountFrameOne = 0;
  }
  if (mountFrameTwo) {
    cancelAnimationFrame(mountFrameTwo);
    mountFrameTwo = 0;
  }
  const animate = viewMountedOnce && !motionReducedQuery.matches;
  viewMountedOnce = true;
  if (!animate) {
    performMount(false);
    return;
  }
  const oldIndex = ROUTES.findIndex((r) => r.id === prevRouteId);
  const newIndex = ROUTES.findIndex((r) => r.id === state.route);
  const forward = newIndex >= oldIndex;
  const isMobileLayout = window.matchMedia('(max-width: 760px)').matches;
  // Unified zero-snapshot live DOM slide: PC vertical (up/down), mobile horizontal (left/right).
  runLivePageTurn(forward, isMobileLayout);
}

const routeScrollCache = new Map();
let scrollRestoreTimer = 0;

function performMount(useFallbackAnim) {
  lastRouteMountAt = performance.now();
  const previousDomRoute = els.view?.parentElement?.dataset.route;
  if (previousDomRoute && previousDomRoute !== state.route) {
    routeScrollCache.set(previousDomRoute, window.scrollY);
  }
  if (scrollRestoreTimer) {
    window.clearTimeout(scrollRestoreTimer);
    scrollRestoreTimer = 0;
  }
  if (state.cleanup) {
    try {
      state.cleanup();
    } catch {
      // A view's cleanup is best effort; continue to the next route.
    }
    state.cleanup = null;
  }
  const route = routeById(state.route);
  renderNavActive();
  if (els.view?.parentElement) els.view.parentElement.dataset.route = state.route;
  els.pageTitle.textContent = route.label;
  document.title = t(`${route.label} · 控制面板`);
  els.view.replaceChildren();
  window.scrollTo({ top: 0, left: 0 });
  els.view.classList.remove('view-enter', 'view-leaving');
  els.view.style.willChange = useFallbackAnim ? 'opacity, transform' : '';
  if (useFallbackAnim) {
    void els.view.offsetWidth;
    els.view.classList.add('view-enter');
  }

  if (!state.api) {
    renderDisconnected();
    translateTree(els.view);
    return;
  }
  try {
    const cleanup = route.render(els.view, ctx);
    state.cleanup = typeof cleanup === 'function' ? cleanup : null;
  } catch (problem) {
    console.error(problem);
    els.view.append(
      h('div', { class: 'card error-card' }, h('h2', { text: '无法打开该页面' }), h('p', { text: String(problem?.message ?? problem) })),
    );
  }
  translateTree(els.view);
  if (state.route !== 'dashboard' && routeScrollCache.has(state.route)) {
    const savedY = routeScrollCache.get(state.route);
    if (savedY > 0) {
      const targetRoute = state.route;
      requestAnimationFrame(() => {
        if (els.view.parentElement?.dataset.route === targetRoute) window.scrollTo({ top: savedY, left: 0 });
      });
      scrollRestoreTimer = window.setTimeout(() => {
        scrollRestoreTimer = 0;
        if (els.view.parentElement?.dataset.route === targetRoute) window.scrollTo({ top: savedY, left: 0 });
      }, 560);
    }
  }
}

async function startDemoMode() {
  const { DemoClashApi, installDemoFetch } = await import('./demo-api.js?v=2026122901');
  installDemoFetch();
  const demoApi = new DemoClashApi();
  state.demo = true;
  state.api = demoApi;
  state.apiBase = '在线演示';
  state.secret = '';
  state.version = await demoApi.version({ timeout: 4000 });
  state.online = true;
  state.connectionPromptPending = false;
  updateApiCard();
  mountView();
  toast('在线演示模式：所有节点与数据均为虚拟。点击右上角状态可连接真实核心。', 'info', { duration: 6500 });
}

async function boot() {
  const params = new URLSearchParams(location.search);
  const queryApi = params.get('api');
  const demoParam = params.get('demo');
  const hostedDemo = /\.github\.io$/i.test(location.hostname);
  const demoRequested = demoParam === '1' || demoParam === 'true'
    || (hostedDemo && demoParam !== '0' && !queryApi && !state.apiBase);
  if (demoRequested) {
    await startDemoMode();
    state.healthTimer = setInterval(runHealthCheck, 10_000);
    return;
  }
  let base = queryApi || state.apiBase;
  if (base) {
    try {
      base = normalizeApiBase(base);
    } catch {
      base = '';
    }
  }
  state.apiBase = base;

  if (state.apiBase) {
    state.api = new ClashApi({ baseUrl: state.apiBase, secret: state.secret });
  } else {
    const candidates = [];
    if (location.protocol === 'http:' || location.protocol === 'https:') {
      candidates.push(location.origin);
    }
    if (!candidates.includes('http://127.0.0.1:9090')) {
      candidates.push('http://127.0.0.1:9090');
    }
    for (const candidate of candidates) {
      const probe = new ClashApi({ baseUrl: candidate, secret: state.secret });
      try {
        const version = await probe.version({ timeout: 2500 });
        state.apiBase = candidate;
        state.api = probe;
        state.version = version;
        persistConnection(candidate, state.secret, state.remember);
        setOnline(true);
        break;
      } catch {
        // Try the next candidate.
      }
    }
  }

  updateApiCard();
  const shouldInitialMount = Boolean(state.api);
  if (shouldInitialMount) {
    mountView();
  }
  if (state.api) {
    await checkHealth({ timeout: 8000 });
    updateApiCard();
  }
  if (!shouldInitialMount) mountView();
  if (!state.api) {
    renderStatus();
    openConnectionModal({ firstRun: true });
  } else if (state.online === false) {
    state.connectionPromptPending = true;
    promptConnectionIfNeeded();
  }
  state.healthTimer = setInterval(runHealthCheck, 10_000);
}

async function start() {
  const app = document.getElementById('app');
  initI18n();
  const queryTheme = new URLSearchParams(location.search).get('theme');
  if (['system', 'light', 'dark'].includes(queryTheme)) {
    state.themeMode = queryTheme;
  }
  app.innerHTML = shellMarkup();
  cacheElements();
  els.sidebar.classList.add('no-boot-transition');
  renderNav();
  bindEvents();
  renderSidebarState();
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      els.sidebar?.classList.remove('no-boot-transition');
    });
  });
  applyTheme();
  renderStatus();
  renderLanguageButton();
  translateTree(document.body);
  renderLanguageButton();
  await boot();
  warmPageCaches();
}

start().catch((problem) => {
  console.error(problem);
  const app = document.getElementById('app');
  if (app) {
    app.innerHTML = `<div class="boot-screen"><div class="boot-mark"></div><p>${String(problem?.message ?? problem)}</p></div>`;
  }
});
