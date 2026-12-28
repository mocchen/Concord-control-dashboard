import { icon } from '../icons.js';
import { readCache, writeCache } from '../page-cache.js';
import { decodeLandPoints } from '../world-data.js';
import { countryCodeForNode, flagEmojiForCode, geoForCountry } from '../country-geo.js?v=2026122809';
import { h, openModal, toast } from '../ui.js?v=20261225-1';
import { t, tf, getLanguage } from '../i18n.js?v=2026122806';
import { DEFAULT_TEST_URL, delayLabel, delayTone, lastDelay, proxyCapabilityTags } from '../utils.js?v=2026122809';

const BUILTIN_NODES = new Set(['DIRECT', 'REJECT', 'REJECT-DROP', 'PASS', 'COMPATIBLE', 'GLOBAL']);
const BUILTIN_TYPES = new Set(['Direct', 'Reject', 'RejectDrop', 'Pass', 'Compatible', 'PassRule', 'Selector', 'URLTest', 'Fallback', 'LoadBalance', 'Smart', 'Relay']);

function hasNonEmptyMap(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length > 0);
}

function hasUsableProxies(value) {
  if (!hasNonEmptyMap(value)) return false;
  return Object.entries(value).some(
    ([name, p]) => p && typeof p === 'object' && !Array.isArray(p.all) && !BUILTIN_NODES.has(name) && !BUILTIN_TYPES.has(p.type),
  );
}

function flagBadge(code) {
  const wrap = h('span', { class: 'gn-flag' });
  if (code && code !== 'ZZ') {
    const img = h('img', {
      src: './assets/flags/4x3/' + code.toLowerCase() + '.svg',
      alt: code,
      loading: 'lazy',
      decoding: 'async',
      class: 'gn-flag-img',
    });
    img.addEventListener('error', () => {
      img.remove();
      wrap.textContent = flagEmojiForCode(code);
    });
    wrap.append(img);
  } else {
    wrap.textContent = '🌐';
  }
  return wrap;
}
const RAD = Math.PI / 180;

function toneColor(tone, isDark) {
  if (tone === 'good') return '#22c55e';
  if (tone === 'warn') return '#f59e0b';
  if (tone === 'bad') return '#ef4444';
  return isDark ? '#6fb4ff' : '#2f7cf6';
}

function slerp3(a, b, t) {
  let dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  dot = Math.max(-1, Math.min(1, dot));
  const omega = Math.acos(dot);
  if (omega < 1e-4) return a.slice();
  const sinO = Math.sin(omega);
  const k0 = Math.sin((1 - t) * omega) / sinO;
  const k1 = Math.sin(t * omega) / sinO;
  return [a[0] * k0 + b[0] * k1, a[1] * k0 + b[1] * k1, a[2] * k0 + b[2] * k1];
}

let cachedGlobeProxies = null;
const cachedGlobeDelays = new Map();
let cachedGlobeViewMode = '3d';
let cachedGlobeAutoRotate = true;
let cachedGlobeCam = null;

export function primeGlobeCache(proxies) {
  if (hasUsableProxies(proxies)) cachedGlobeProxies = proxies;
}

export function renderGlobe(container, ctx) {
  container.innerHTML = `
    <div class="globe-page">
      <div class="view-toolbar globe-toolbar">
        <div class="globe-stats" id="globe-stats">
          <span class="stat-chip">正在加载节点…</span>
        </div>
        <div class="globe-controls">
          <div class="globe-mode-switch" role="group" aria-label="地图模式">
            <button type="button" class="chip-btn" data-globe-mode="3d">3D 地球</button>
            <button type="button" class="chip-btn" data-globe-mode="2d">2D 地图</button>
          </div>
          <button class="btn ghost" id="globe-badges" type="button">${icon('filter', 15)}<span>地区数量</span></button>
          <button class="btn ghost" id="globe-rotate" type="button">${icon('activity', 15)}<span>自动旋转</span></button>
          <button class="btn ghost" id="globe-reset" type="button">${icon('refresh', 15)}<span>重置视角</span></button>
          <button class="btn ghost" id="globe-test-all" type="button">${icon('bolt', 15)}<span>全部测速</span></button>
        </div>
      </div>

      <div class="globe-layout">
        <section class="card globe-stage-card" id="globe-stage">
          <div class="globe-canvas-wrap" id="globe-wrap">
            <canvas id="globe-canvas"></canvas>
          </div>
          <div class="globe-overlay-top">
            <div class="globe-legend">
              <span><i class="gl-dot current"></i>当前出口</span>
              <span><i class="gl-dot active"></i>活跃连接</span>
              <span><i class="gl-dot good"></i>&le;80ms</span>
              <span><i class="gl-dot warn"></i>&le;200ms</span>
            </div>
          </div>
          <div class="globe-overlay-bottom">
            <span class="globe-hint" id="globe-hint">拖拽旋转 · 滚轮缩放 · 点击光点查看节点</span>
            <div class="globe-zoom-btns">
              <button type="button" class="icon-btn subtle compact" id="globe-zoom-in" aria-label="放大" title="放大">${icon('plus', 16) || '+'}</button>
              <button type="button" class="icon-btn subtle compact" id="globe-zoom-out" aria-label="缩小" title="缩小">&minus;</button>
            </div>
          </div>
          <div class="globe-tooltip" id="globe-tooltip" hidden></div>
          <div class="globe-empty" id="globe-empty" hidden></div>
        </section>

        <aside class="card globe-side-card">
          <div class="card-header">
            <div class="card-label">${icon('globe', 16)} <span>节点分布</span> <span class="count-badge" id="globe-side-count">0</span></div>
          </div>
          <label class="search-box globe-search">
            ${icon('search', 16)}
            <input id="globe-search" type="search" placeholder="搜索节点或国家/地区" autocomplete="off" spellcheck="false">
          </label>
          <div class="globe-region-chips" id="globe-regions"></div>
          <div class="globe-node-list" id="globe-node-list"></div>
        </aside>
      </div>
    </div>`;

  const refs = {
    stats: container.querySelector('#globe-stats'),
    modeSwitch: container.querySelector('.globe-mode-switch'),
    modeBtns: [...container.querySelectorAll('[data-globe-mode]')],
    badgesBtn: container.querySelector('#globe-badges'),
    rotateBtn: container.querySelector('#globe-rotate'),
    resetBtn: container.querySelector('#globe-reset'),
    testAllBtn: container.querySelector('#globe-test-all'),
    stage: container.querySelector('#globe-stage'),
    wrap: container.querySelector('#globe-wrap'),
    canvas: container.querySelector('#globe-canvas'),
    hint: container.querySelector('#globe-hint'),
    zoomIn: container.querySelector('#globe-zoom-in'),
    zoomOut: container.querySelector('#globe-zoom-out'),
    tooltip: container.querySelector('#globe-tooltip'),
    empty: container.querySelector('#globe-empty'),
    sideCount: container.querySelector('#globe-side-count'),
    search: container.querySelector('#globe-search'),
    regions: container.querySelector('#globe-regions'),
    list: container.querySelector('#globe-node-list'),
  };
  refs.zoomIn.textContent = '+';

  // Precompute unit 3D vectors and 2D map fractions for land dots once.
  const raw = decodeLandPoints();
  const landCount = raw.length >> 1;
  const landVec = new Float32Array(landCount * 3);
  const landUV = new Float32Array(landCount * 2);
  for (let i = 0; i < landCount; i++) {
    const lat = raw[i * 2] / 10;
    const lon = raw[i * 2 + 1] / 10;
    const lr = lat * RAD;
    const or = lon * RAD;
    landVec[i * 3] = Math.cos(lr) * Math.sin(or);
    landVec[i * 3 + 1] = Math.sin(lr);
    landVec[i * 3 + 2] = Math.cos(lr) * Math.cos(or);
    landUV[i * 2] = (lon + 180) / 360;
    landUV[i * 2 + 1] = (90 - lat) / 180;
  }

  // Graticule polylines (lat/lon every 30°).
  const gratLines = [];
  for (let lat = -60; lat <= 60; lat += 30) {
    const pts = [];
    for (let lon = -180; lon <= 180; lon += 4) {
      const lr = lat * RAD;
      const or = lon * RAD;
      pts.push([Math.cos(lr) * Math.sin(or), Math.sin(lr), Math.cos(lr) * Math.cos(or)]);
    }
    gratLines.push(pts);
  }
  for (let lon = -180; lon < 180; lon += 30) {
    const pts = [];
    for (let lat = -85; lat <= 85; lat += 4) {
      const lr = lat * RAD;
      const or = lon * RAD;
      pts.push([Math.cos(lr) * Math.sin(or), Math.sin(lr), Math.cos(lr) * Math.cos(or)]);
    }
    gratLines.push(pts);
  }

  const stars = Array.from({ length: 90 }, (_, i) => {
    const seed = (i * 9301 + 49297) % 233280;
    const seed2 = (i * 4219 + 1733) % 156000;
    return [((seed / 233280) * 1000) % 1000 / 1000, ((seed2 / 156000) * 1000) % 1000 / 1000, 0.5 + ((i * 7) % 10) / 18];
  });

  let nodes = [];
  let lastConnSnap = readCache('connections') || null;
  let proxyMap = {};
  let viewMode = cachedGlobeViewMode;
  let autoRotate = cachedGlobeAutoRotate;
  let filterCode = '';
  let loadError = '';
  let loadingNodes = false;
  let loadSeq = 0;
  let showRegionBadges = true;
  try {
    showRegionBadges = localStorage.getItem('concord.dashboard.globe.regionBadges') !== '0';
  } catch {}
  let regionBadgeHits = [];
  let projectRegionPoint = null;
  const domBadgePool = new Map();
  const landBucketXY = [[], [], []];
  let cachedHaloGrad = null;
  let cachedOceanGrad = null;
  let cachedGradKey = '';

  function regionBadgesLabel() {
    return getLanguage() === 'en' ? 'Region counts' : '地区数量';
  }

  function syncBadgesBtn() {
    if (!refs.badgesBtn) return;
    refs.badgesBtn.innerHTML = `${icon('filter', 15)}<span>${regionBadgesLabel()}</span>`;
    refs.badgesBtn.classList.toggle('active', showRegionBadges);
    refs.badgesBtn.setAttribute('aria-pressed', String(showRegionBadges));
  }

  function syncRotateBtn() {
    if (!refs.rotateBtn) return;
    const is3d = viewMode === '3d';
    refs.rotateBtn.disabled = !is3d;
    refs.rotateBtn.classList.toggle('active', is3d && autoRotate);
    refs.rotateBtn.setAttribute('aria-pressed', String(is3d && autoRotate));
    const en = getLanguage() === 'en';
    refs.rotateBtn.title = !is3d
      ? (en ? 'Auto-rotate only works in 3D' : '仅 3D 地球支持自动旋转')
      : autoRotate
        ? (en ? 'Turn off auto-rotate' : '关闭自动旋转')
        : (en ? 'Turn on auto-rotate' : '开启自动旋转');
  }
  let query = '';
  let testingAll = false;
  let testDone = 0;
  let testTotal = 0;
  let destroyed = false;
  let rafId = 0;
  let hoveredNode = null;
  let lastTime = performance.now();

  // Camera state (restored from cache across page visits so globe never snaps back)
  let rotY = cachedGlobeCam ? cachedGlobeCam.rotY : -115 * RAD;
  let rotX = cachedGlobeCam ? cachedGlobeCam.rotX : 26 * RAD;
  let targetRotY = cachedGlobeCam ? cachedGlobeCam.targetRotY : rotY;
  let targetRotX = cachedGlobeCam ? cachedGlobeCam.targetRotX : rotX;
  let zoom = cachedGlobeCam ? cachedGlobeCam.zoom : 1;
  let targetZoom = cachedGlobeCam ? cachedGlobeCam.targetZoom : 1;
  let panX = cachedGlobeCam ? cachedGlobeCam.panX : 0;
  let panY = cachedGlobeCam ? cachedGlobeCam.panY : 0;
  let targetPanX = panX;
  let targetPanY = panY;
  let cameraAimed = Boolean(cachedGlobeCam);
  let flying = false;
  let dragging = false;
  let dragMoved = 0;
  let lastPointer = { x: 0, y: 0 };
  let arcs = [];
  let hitPoints = [];
  let canvasW = 800;
  let canvasH = 600;

  const ctx2d = refs.canvas.getContext('2d');
  // DOM overlay layer for region badges: GPU compositor translates cached layers, no per-frame fillText glyph snapping.
  const badgeLayer = h('div', { class: 'globe-badges-layer', 'data-region-badges-layer': '1' });
  refs.canvas.insertAdjacentElement('afterend', badgeLayer);

  function countryLabelOf(node) {
    const geo = geoForCountry(node.code);
    if (getLanguage() === 'en') return geo?.[3] || node.countryZh;
    return geo?.[2] || node.countryZh;
  }

  function isDark() {
    return document.documentElement.dataset.theme === 'dark';
  }

  function matchesFilter(n) {
    if (filterCode && n.code !== filterCode) return false;
    if (query) {
      const hay = `${n.name} ${n.countryZh} ${n.type} ${n.code}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  }

  function buildNodes(proxies) {
    proxyMap = proxies || {};
    const byCode = new Map();
    const list = [];
    for (const [name, p] of Object.entries(proxyMap)) {
      if (!p || Array.isArray(p.all) || BUILTIN_NODES.has(name) || BUILTIN_TYPES.has(p.type)) continue;
      const code = countryCodeForNode(name);
      const groups = [];
      for (const [gname, g] of Object.entries(proxyMap)) {
        if (Array.isArray(g?.all) && g.now === name) groups.push(gname);
      }
      const geo = code ? geoForCountry(code) : null;
      const node = {
        name,
        type: String(p.type || 'Proxy'),
        code: code || 'ZZ',
        flag: flagEmojiForCode(code || ''),
        countryZh: geo ? geo[2] : '未知地区',
        baseLat: geo ? geo[0] : null,
        baseLon: geo ? geo[1] : null,
        lat: geo ? geo[0] : 0,
        lon: geo ? geo[1] : 0,
        groups,
        delay: cachedGlobeDelays.get(name) ?? lastDelay(p),
        activeCount: 0,
      };
      if (geo) {
        if (!byCode.has(code)) byCode.set(code, []);
        byCode.get(code).push(node);
      }
      list.push(node);
    }
    // Fan out nodes within each country so individual markers don't overlap completely.
    for (const arr of byCode.values()) {
      const n = arr.length;
      for (let i = 0; i < n; i++) {
        const node = arr[i];
        if (n > 1) {
          const angle = i * 2.39996 + 0.4;
          const radius = 0.55 * Math.sqrt(i) + 0.5;
          node.lat = node.baseLat + Math.sin(angle) * radius * 0.85;
          node.lon = node.baseLon + (Math.cos(angle) * radius) / Math.max(0.35, Math.cos(node.baseLat * RAD));
        }
        const vLat = node.lat * RAD;
        const vLon = node.lon * RAD;
        node.vx = Math.cos(vLat) * Math.sin(vLon);
        node.vy = Math.sin(vLat);
        node.vz = Math.cos(vLat) * Math.cos(vLon);
      }
    }
    // Order nodes by their order inside strategy groups (group.all order, first appearance wins)
    const groupOrder = new Map();
    for (const g of Object.values(proxyMap)) {
      if (!g || !Array.isArray(g.all) || g.hidden) continue;
      for (const member of g.all) {
        if (!groupOrder.has(member)) groupOrder.set(member, groupOrder.size);
      }
    }
    list.sort((a, b) => {
      const ia = groupOrder.get(a.name) ?? Number.MAX_SAFE_INTEGER;
      const ib = groupOrder.get(b.name) ?? Number.MAX_SAFE_INTEGER;
      return ia - ib;
    });
    nodes = list;
    // Aim initial camera only once; never reset camera on subsequent proxy refreshes.
    if (!cameraAimed && nodes.length) {
      cameraAimed = true;
      if (byCode.has('HK') || byCode.has('JP') || byCode.has('SG')) {
        targetRotY = -115 * RAD;
        targetRotX = 26 * RAD;
      } else {
        const known = nodes.filter((n) => n.baseLon != null);
        if (known.length) {
          const meanLon = known.reduce((s, n) => s + n.baseLon, 0) / known.length;
          targetRotY = -meanLon * RAD;
        }
      }
      if (viewMode === '3d') {
        rotY = targetRotY;
        rotX = targetRotX;
      }
    }
    if (lastConnSnap) applyConnSnap(lastConnSnap);
    else rebuildArcs();
  }

  function rebuildArcs() {
    const active = nodes.filter((n) => n.baseLat != null && n.activeCount > 0).sort((a, b) => b.activeCount - a.activeCount);
    const pairs = [];
    // Connect top active nodes to primary group exit nodes (or top pairs)
    const exitNodes = nodes.filter((n) => n.groups.length > 0 && n.baseLat != null);
    const hubs = exitNodes.length ? exitNodes.slice(0, 3) : active.slice(0, 2);
    for (const a of active.slice(0, 14)) {
      for (const b of hubs) {
        if (a === b) continue;
        const key = [a.name, b.name].sort().join('|');
        if (!pairs.some((p) => p.key === key)) pairs.push({ key, a, b });
      }
    }
    // Fallback: connect busiest regions among themselves for lively visualization
    if (pairs.length < 3 && active.length >= 2) {
      for (let i = 0; i < active.length - 1 && pairs.length < 8; i++) {
        const a = active[i];
        const b = active[i + 1];
        if (!pairs.some((p) => p.a === b && p.b === a) && a !== b) pairs.push({ key: `${a.name}|${b.name}`, a, b });
      }
    }
    arcs = pairs.slice(0, 10).map((p, i) => ({
      a: p.a,
      b: p.b,
      seed: i * 0.17,
      color: isDark() ? '#7cc0ff' : '#2f7cf6',
    }));
  }

  function renderStats() {
    const known = nodes.filter((n) => n.baseLat != null).length;
    const countries = new Set(nodes.filter((n) => n.baseLat != null).map((n) => n.code)).size;
    const activeNodes = nodes.filter((n) => n.activeCount > 0).length;
    refs.stats.innerHTML = '';
    if (nodes.length === 0 && (loadingNodes || loadError)) {
      if (loadingNodes) {
        refs.stats.append(h('span', { class: 'stat-chip', text: t('正在加载节点…') }));
      } else {
        const retryChip = h('button', {
          type: 'button',
          class: 'stat-chip globe-retry-chip',
          text: t('节点加载失败 · 点击重试'),
          title: loadError,
        });
        retryChip.addEventListener('click', () => { loadData(); });
        refs.stats.append(retryChip);
      }
      return;
    }
    const chips = [
      tf('{n} 个节点', { n: nodes.length }),
      tf('覆盖 {n} 个地区', { n: countries }),
      tf('{n} 个可定位', { n: known }),
      tf('活跃 {n} 个', { n: activeNodes }),
    ];
    if (testingAll) chips.push(tf('测速中 {done}/{total}', { done: testDone, total: testTotal }));
    for (const t of chips) refs.stats.append(h('span', { class: 'stat-chip', text: t }));
  }

  function toggleRegionFilter(code) {
    filterCode = code && filterCode !== code ? code : '';
    renderRegions();
    renderList();
    if (filterCode) flyToCountry(filterCode);
  }

  function renderRegions() {
    const counts = new Map();
    for (const n of nodes) {
      if (!n.code || n.code === 'ZZ' || n.baseLat == null) continue;
      if (!counts.has(n.code)) counts.set(n.code, { code: n.code, zh: n.countryZh, count: 0 });
      counts.get(n.code).count += 1;
    }
    const allItems = [...counts.values()].sort((a, b) => b.count - a.count || a.code.localeCompare(b.code));
    refs.regions.replaceChildren();
    const mk = (code, labelText, count, withFlag) => {
      const btn = h('button', { type: 'button', class: `chip-btn region-count-chip${filterCode === code ? ' active' : ''}` });
      if (withFlag) btn.append(flagBadge(code));
      else btn.append(h('span', { class: 'rc-globe-ico', html: icon('globe', 13) }));
      btn.append(
        h('span', { class: 'rc-name', text: labelText }),
        h('span', { class: 'rc-count', text: String(count) }),
      );
      btn.addEventListener('click', () => toggleRegionFilter(code));
      return btn;
    };
    refs.regions.append(mk('', t('全部'), nodes.length, false));
    for (const item of allItems) {
      const zh = item.zh.replace(/^中国/, '');
      const label = getLanguage() === 'en' ? (geoForCountry(item.code)?.[3] || zh) : zh;
      refs.regions.append(mk(item.code, label, item.count, true));
    }
  }

  function flyToCountry(code) {
    const geo = geoForCountry(code);
    if (!geo) return;
    const [lat, lon] = geo;
    if (viewMode === '3d') {
      targetRotY = -lon * RAD;
      targetRotX = Math.max(-1.05, Math.min(1.05, lat * RAD * 0.85));
      targetZoom = 1.38;
      flying = true;
    }
  }

  function flyToNode(node) {
    if (!node || node.baseLat == null) return;
    if (viewMode === '3d') {
      targetRotY = -node.lon * RAD;
      targetRotX = Math.max(-1.05, Math.min(1.05, node.lat * RAD));
      targetZoom = Math.max(targetZoom, 1.3);
      flying = true;
    }
    hoveredNode = node;
  }

  const listRowPool = new Map();

  function renderList() {
    const visible = nodes.filter((n) => {
      if (filterCode && n.code !== filterCode) return false;
      if (query) {
        const hay = `${n.name} ${n.countryZh} ${n.type} ${n.code}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });
    refs.sideCount.textContent = String(visible.length);
    refs.empty.hidden = visible.length > 0 || nodes.length === 0;
    if (nodes.length > 0 && visible.length === 0) {
      refs.empty.hidden = false;
      refs.empty.textContent = '没有匹配的节点';
    } else if (nodes.length === 0) {
      refs.empty.hidden = true;
    }
    if (nodes.length === 0) {
      listRowPool.clear();
      const box = h('div', { class: 'geo-empty globe-load-state' });
      if (loadingNodes && !loadError) {
        box.append(
          h('div', { class: 'gls-title', text: '正在从核心加载节点…' }),
          h('div', { class: 'gls-sub', text: '节点较多时可能需要十几秒，请稍候' }),
        );
      } else {
        const failed = Boolean(loadError);
        const retryBtn = h('button', {
          type: 'button',
          class: 'btn primary gls-retry-btn',
          text: failed ? '重新加载' : '刷新重试',
        });
        retryBtn.addEventListener('click', () => { loadData(); });
        box.append(
          h('div', { class: 'gls-title', text: failed ? '获取节点列表失败' : '核心未返回可用代理节点' }),
          h('div', {
            class: 'gls-sub',
            text: failed
              ? `${loadError}。节点数据较大时可能超时或连接中断，请点击下方按钮重试。`
              : '当前 /proxies 未返回独立代理节点，请确认核心配置已正常加载，或点击重试。',
          }),
          retryBtn,
        );
      }
      refs.list.replaceChildren(box);
      return;
    }
    const frag = document.createDocumentFragment();
    const activeKeys = new Set(visible.map((n) => n.name));
    for (const [key, entry] of listRowPool) {
      if (!activeKeys.has(key)) listRowPool.delete(key);
    }
    if (visible.length === 0) {
      frag.append(h('div', { class: 'geo-empty', text: '没有匹配的节点。' }));
    }
    for (const n of visible) {
      let entry = listRowPool.get(n.name);
      if (!entry) {
        const delayEl = h('span', { class: 'gd-delay', text: '—' });
        const info = h('span', { class: 'gn-info' },
          h('span', { class: 'gn-name', text: n.name, title: n.name }),
          h('span', { class: 'gn-sub', text: `${countryLabelOf(n)} · ${n.type}` }),
        );
        const activeEl = h('span', { class: 'gn-active', text: '0' });
        const btn = h('button', { type: 'button', class: 'gn-item' }, flagBadge(n.code), info, h('span', { class: 'gn-right' }, delayEl, activeEl));
        btn.addEventListener('click', () => {
          flyToNode(n);
          openNodeDetail(n);
        });
        btn.addEventListener('mouseenter', () => {
          hoveredNode = n;
        });
        btn.addEventListener('mouseleave', () => {
          if (hoveredNode === n) hoveredNode = null;
        });
        entry = { btn, delayEl, activeEl };
        listRowPool.set(n.name, entry);
      }
      const tone = delayTone(n.delay);
      entry.delayEl.className = `gd-delay${n.delay != null ? ' ' + tone : ''}`;
      entry.delayEl.textContent = delayLabel(n.delay);
      entry.activeEl.hidden = !(n.activeCount > 0);
      entry.activeEl.textContent = n.activeCount > 0 ? tf('{n} 连接', { n: n.activeCount }) : '';
      entry.btn.classList.toggle('is-hovered', hoveredNode === n);
      frag.append(entry.btn);
    }
    refs.list.replaceChildren(frag);
  }

  function openNodeDetail(node) {
    let detailAlive = true;
    let currentHistory = Array.isArray(proxyMap[node.name]?.history)
      ? proxyMap[node.name].history.slice(-24).map((x) => Number(x?.delay) || 0)
      : [];
    const body = h('div', { class: 'node-detail' });
    const delayVal = h('strong', { class: `nd-delay ${delayTone(node.delay)}`, text: delayLabel(node.delay) });
    const sparkBox = h('div', { class: 'nd-spark' });
    const capsBox = h('div', { class: 'cap-badges nd-cap-row' });
    const syncNote = h('span', { class: 'nd-sync-note', text: '' });

    function renderCaps(info) {
      capsBox.replaceChildren(
        ...proxyCapabilityTags(info).map((tag) =>
          h('span', { class: `cap-tag cap-${tag.tone}`, text: tag.label }),
        ),
      );
    }
    renderCaps(proxyMap[node.name] || node);

    function renderSpark(vals) {
      const max = Math.max(100, ...vals.filter((v) => v > 0));
      if (!vals.length) {
        sparkBox.innerHTML = '<div class="geo-empty">暂无测速历史，点击下方按钮测速。</div>';
        return;
      }
      const pts = vals.map((v, i) => {
        const x = vals.length === 1 ? 150 : (i / (vals.length - 1)) * 300;
        const y = 70 - Math.min(1, (v > 0 ? v : max) / max) * 62;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      }).join(' ');
      sparkBox.innerHTML = `<svg viewBox="0 0 300 80" class="nd-spark-svg" preserveAspectRatio="none"><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    }
    renderSpark(currentHistory);

    function applyNodeInfo(info, sourceLabel) {
      if (!info || typeof info !== 'object' || info.message) return;
      if (proxyMap[node.name]) Object.assign(proxyMap[node.name], info);
      if (Array.isArray(info.history) && info.history.length) {
        currentHistory = info.history.slice(-24).map((x) => Number(x?.delay) || 0);
        const lastDelayVal = Number(info.history[info.history.length - 1]?.delay);
        if (Number.isFinite(lastDelayVal) && lastDelayVal > 0) {
          node.delay = lastDelayVal;
          cachedGlobeDelays.set(node.name, lastDelayVal);
          delayVal.className = `nd-delay ${delayTone(lastDelayVal)}`;
          delayVal.textContent = delayLabel(lastDelayVal);
        }
        renderSpark(currentHistory);
      }
      renderCaps(info);
      if (sourceLabel) {
        const time = new Date().toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
        syncNote.textContent = `${sourceLabel} · ${time}`;
      }
      renderList();
    }

    let infoBusy = false;
    async function refreshNodeInfo(manual = false) {
      if (infoBusy || !detailAlive) return;
      infoBusy = true;
      infoBtn.disabled = true;
      infoBtn.innerHTML = '<span class="mini-spinner"></span><span>刷新中…</span>';
      let applied = false;
      try {
        // Preferred: lightweight single-proxy endpoint (GET /proxies/{name}).
        const fresh = await ctx.api.proxyInfo(node.name, { timeout: 6000 });
        if (fresh && fresh.name) {
          applyNodeInfo(fresh, getLanguage() === 'en' ? 'GET /proxies/{name}' : '单节点接口');
          applied = true;
        }
      } catch {
        // Concord v0.1.1 returns 404 on /proxies/{name} when name contains spaces (%20).
        // Fall back transparently to fetching the proxy map so space-containing nodes still refresh.
      }
      if (!applied) {
        try {
          const all = await ctx.api.proxies({ timeout: 8000 });
          const item = all?.[node.name];
          if (item) {
            applyNodeInfo(item, '列表同步');
            applied = true;
          }
        } catch (err) {
          if (manual && detailAlive) toast(err?.message || '刷新节点详情失败。', 'error');
        }
      }
      if (manual && applied && detailAlive) toast('已更新该节点的延迟、历史与能力状态。', 'success', { duration: 2000 });
      infoBusy = false;
      if (detailAlive) {
        infoBtn.disabled = false;
        infoBtn.innerHTML = `${icon('refresh', 14)}<span>刷新详情</span>`;
      }
    }

    body.append(
      h('div', { class: 'nd-head' }, flagBadge(node.code), h('div', { class: 'nd-head-text' }, h('div', { class: 'nd-name', text: node.name }), h('div', { class: 'nd-sub', text: `${countryLabelOf(node)} · ${node.type}` })), delayVal),
      h('div', { class: 'nd-meta' },
        h('span', { text: tf('关联策略组：{groups}', { groups: node.groups.length ? node.groups.join('、') : t('未被策略组选中') }) }),
        h('span', { text: tf('当前活跃连接：{n}', { n: node.activeCount }) }),
      ),
      capsBox,
      h('div', { class: 'nd-label nd-label-row' }, h('span', { text: t('最近延迟走势') }), syncNote),
      sparkBox,
    );
    // Buttons are appended directly into body below once declared.

    const testBtn = h('button', { class: 'btn primary', type: 'button', html: `${icon('bolt', 15)}<span>${t('测试延迟')}</span>` });
    const infoBtn = h('button', { class: 'btn ghost', type: 'button', html: `${icon('refresh', 14)}<span>刷新详情</span>` });
    const closeBtn = h('button', { class: 'btn ghost', type: 'button', text: '关闭' });
    infoBtn.addEventListener('click', () => refreshNodeInfo(true));
    testBtn.addEventListener('click', async () => {
      testBtn.disabled = true;
      testBtn.innerHTML = '<span class="mini-spinner"></span><span>测速中…</span>';
      try {
        const d = await ctx.api.delay(node.name, { url: ctx.testUrl || DEFAULT_TEST_URL, timeout: 5000 });
        node.delay = Number.isFinite(d) ? d : 0;
        cachedGlobeDelays.set(node.name, node.delay);
        delayVal.className = `nd-delay ${delayTone(node.delay)}`;
        delayVal.textContent = delayLabel(node.delay);
        if (proxyMap[node.name]) {
          proxyMap[node.name].history = [...(proxyMap[node.name].history || []), { delay: node.delay }];
        }
        currentHistory = [...currentHistory, node.delay].slice(-24);
        renderSpark(currentHistory);
        renderList();
      } catch (e) {
        toast(e?.message || '测速失败', 'error');
      } finally {
        testBtn.disabled = false;
        testBtn.innerHTML = `${icon('bolt', 15)}<span>${t('测试延迟')}</span>`;
      }
    });
    body.append(h('div', { class: 'nd-actions' }, closeBtn, infoBtn, testBtn));
    const modal = openModal({
      title: t('节点详情'),
      content: body,
      size: 'sm',
      onClose: () => { detailAlive = false; },
    });
    closeBtn.addEventListener('click', () => modal.close());
    window.setTimeout(() => refreshNodeInfo(false), 120);
  }

  function showTooltip(node, x, y) {
    if (!node) {
      refs.tooltip.hidden = true;
      return;
    }
    refs.tooltip.hidden = false;
    refs.tooltip.replaceChildren(
      h('div', { class: 'gt-title' }, h('span', { text: node.flag }), h('span', { text: node.name })),
      h('div', { class: 'gt-sub', text: `${countryLabelOf(node)} · ${node.type}` }),
      h('div', { class: 'gt-row' },
        h('span', { class: `gd-delay ${delayTone(node.delay)}`, text: delayLabel(node.delay) }),
        node.groups.length ? h('span', { class: 'gt-tag', text: '当前出口' }) : null,
        node.activeCount > 0 ? h('span', { class: 'gt-tag active', text: `${node.activeCount} 连接` }) : null,
      ),
    );
    const stageRect = refs.stage.getBoundingClientRect();
    const tw = 230;
    const left = Math.max(8, Math.min(stageRect.width - tw - 8, x + 18));
    const top = Math.max(44, Math.min(stageRect.height - 110, y - 20));
    refs.tooltip.style.left = `${left}px`;
    refs.tooltip.style.top = `${top}px`;
  }

  function resizeCanvas() {
    const rect = refs.wrap.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvasW = Math.max(100, rect.width);
    canvasH = Math.max(100, rect.height);
    refs.canvas.width = Math.round(canvasW * dpr);
    refs.canvas.height = Math.round(canvasH * dpr);
  }

  const resizeObs = new ResizeObserver(() => resizeCanvas());
  resizeObs.observe(refs.wrap);
  resizeCanvas();

  function drawScene(now) {
    if (destroyed) return;
    // Advance rotation by real elapsed wall time (cap only for tab-background jumps, not normal slow frames).
    const dt = Math.min(0.25, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;

    const dpr = refs.canvas.width / canvasW || 1;
    const ctx = ctx2d;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, canvasW, canvasH);

    const dark = isDark();
    const accent = dark ? '#6fb4ff' : '#2f7cf6';

    // Smooth camera
    if (flying) {
      rotY += (targetRotY - rotY) * 0.12;
      rotX += (targetRotX - rotX) * 0.12;
      if (Math.abs(targetRotY - rotY) < 0.002 && Math.abs(targetRotX - rotX) < 0.002) flying = false;
    }
    zoom += (targetZoom - zoom) * 0.14;
    if (viewMode === '2d') {
      panX += (targetPanX - panX) * 0.16;
      panY += (targetPanY - panY) * 0.16;
      // 2D map stays fixed (manual drag/zoom only), no auto panning.
    } else if (autoRotate && !dragging && !flying) {
      targetRotY += dt * 0.13;
      rotY = targetRotY;
    }

    // Stage background
    const bgGrad = ctx.createRadialGradient(canvasW * 0.5, canvasH * 0.45, 10, canvasW * 0.5, canvasH * 0.5, Math.max(canvasW, canvasH) * 0.7);
    if (dark) {
      bgGrad.addColorStop(0, '#102036');
      bgGrad.addColorStop(0.6, '#0a1220');
      bgGrad.addColorStop(1, '#06090f');
    } else {
      bgGrad.addColorStop(0, '#ffffff');
      bgGrad.addColorStop(0.6, '#f2f7ff');
      bgGrad.addColorStop(1, '#e8f0fd');
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, canvasW, canvasH);

    if (dark) {
      ctx.fillStyle = 'rgba(200, 225, 255, 0.35)';
      for (const [sx, sy, sr] of stars) {
        ctx.beginPath();
        ctx.arc(sx * canvasW, sy * canvasH, sr, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    hitPoints = [];
    regionBadgeHits = [];
    projectRegionPoint = null;

    if (viewMode === '3d') {
      draw3D(ctx, now / 1000, dark, accent);
    } else {
      draw2D(ctx, now / 1000, dark, accent);
    }
    drawRegionBadges();

    rafId = requestAnimationFrame(drawScene);
  }

  function draw3D(ctx, t, dark, accent) {
    const cx = canvasW * 0.5;
    const cy = canvasH * 0.5;
    const R = Math.min(canvasW, canvasH) * 0.37 * zoom;

    const sinY = Math.sin(rotY);
    const cosY = Math.cos(rotY);
    const sinX = Math.sin(rotX);
    const cosX = Math.cos(rotX);

    const project3 = (vx, vy, vz) => {
      const x1 = vx * cosY + vz * sinY;
      const z1 = -vx * sinY + vz * cosY;
      const y2 = vy * cosX - z1 * sinX;
      const z2 = vy * sinX + z1 * cosX;
      return [cx + x1 * R, cy - y2 * R, z2];
    };
    projectRegionPoint = (lat, lon) => {
      const lr = lat * RAD;
      const or = lon * RAD;
      return project3(Math.cos(lr) * Math.sin(or), Math.sin(lr), Math.cos(lr) * Math.cos(or));
    };

    // Atmosphere halo and sphere body gradients cached until geometry/theme changes.
    const gradKey = `${Math.round(cx)}|${Math.round(cy)}|${R.toFixed(2)}|${dark ? 1 : 0}`;
    if (gradKey !== cachedGradKey || !cachedHaloGrad || !cachedOceanGrad) {
      const halo = ctx.createRadialGradient(cx, cy, R * 0.88, cx, cy, R * 1.24);
      halo.addColorStop(0, dark ? 'rgba(111, 180, 255, 0)' : 'rgba(47, 124, 246, 0)');
      halo.addColorStop(0.62, dark ? 'rgba(111, 180, 255, 0.16)' : 'rgba(47, 124, 246, 0.14)');
      halo.addColorStop(1, 'rgba(47, 124, 246, 0)');
      cachedHaloGrad = halo;

      const ocean = ctx.createRadialGradient(cx - R * 0.32, cy - R * 0.34, R * 0.08, cx, cy, R);
      if (dark) {
        ocean.addColorStop(0, '#1a2d4c');
        ocean.addColorStop(0.65, '#101b2e');
        ocean.addColorStop(1, '#09111e');
      } else {
        ocean.addColorStop(0, '#ffffff');
        ocean.addColorStop(0.72, '#eef5ff');
        ocean.addColorStop(1, '#dbe9fc');
      }
      cachedOceanGrad = ocean;
      cachedGradKey = gradKey;
    }
    ctx.fillStyle = cachedHaloGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, R * 1.24, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = cachedOceanGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fill();

    // Graticule
    ctx.strokeStyle = dark ? 'rgba(140, 195, 255, 0.08)' : 'rgba(60, 110, 190, 0.09)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const line of gratLines) {
      let started = false;
      for (const p of line) {
        const [sx, sy, z] = project3(p[0], p[1], p[2]);
        if (z > 0.01) {
          if (!started) { ctx.moveTo(sx, sy); started = true; }
          else ctx.lineTo(sx, sy);
        } else {
          started = false;
        }
      }
    }
    ctx.stroke();

    // Rim glow ring
    ctx.strokeStyle = dark ? 'rgba(124, 192, 255, 0.38)' : 'rgba(47, 124, 246, 0.28)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, R - 0.5, 0, Math.PI * 2);
    ctx.stroke();

    // Land dots in 3 depth buckets (reuse coordinate arrays, zero Path2D allocation per frame)
    const dotSize = Math.max(1.15, Math.min(3.2, 1.65 * Math.sqrt(zoom)));
    const half = dotSize / 2;
    const dotColors = dark
      ? ['rgba(125, 190, 255, 0.88)', 'rgba(105, 170, 245, 0.62)', 'rgba(95, 150, 225, 0.38)']
      : ['rgba(56, 98, 165, 0.78)', 'rgba(72, 115, 180, 0.52)', 'rgba(95, 138, 200, 0.30)'];
    const b0 = landBucketXY[0], b1 = landBucketXY[1], b2 = landBucketXY[2];
    b0.length = 0; b1.length = 0; b2.length = 0;
    for (let i = 0; i < landCount; i++) {
      const vx = landVec[i * 3];
      const vy = landVec[i * 3 + 1];
      const vz = landVec[i * 3 + 2];
      const x1 = vx * cosY + vz * sinY;
      const z1 = -vx * sinY + vz * cosY;
      const y2 = vy * cosX - z1 * sinX;
      const z2 = vy * sinX + z1 * cosX;
      if (z2 <= 0.02) continue;
      const sx = cx + x1 * R;
      const sy = cy - y2 * R;
      const bucket = z2 > 0.62 ? b0 : z2 > 0.24 ? b1 : b2;
      bucket.push(sx - half, sy - half);
    }
    for (let b = 0; b < 3; b++) {
      const arr = landBucketXY[b];
      ctx.fillStyle = dotColors[b];
      ctx.beginPath();
      for (let j = 0; j < arr.length; j += 2) ctx.rect(arr[j], arr[j + 1], dotSize, dotSize);
      ctx.fill();
    }

    // Active arcs (great-circle lifted above surface)
    for (const arc of arcs) {
      const av = [arc.a.vx, arc.a.vy, arc.a.vz];
      const bv = [arc.b.vx, arc.b.vy, arc.b.vz];
      const steps = 44;
      ctx.strokeStyle = dark ? 'rgba(124, 192, 255, 0.55)' : 'rgba(47, 124, 246, 0.5)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      let started = false;
      const samples = [];
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const p = slerp3(av, bv, u);
        const lift = 1 + Math.sin(u * Math.PI) * 0.2;
        const [sx, sy, z] = project3(p[0] * lift, p[1] * lift, p[2] * lift);
        samples.push([sx, sy, z]);
        if (z > 0.0) {
          if (!started) { ctx.moveTo(sx, sy); started = true; }
          else ctx.lineTo(sx, sy);
        } else started = false;
      }
      ctx.stroke();
      // Traveling particles
      for (let k = 0; k < 2; k++) {
        const phase = ((t * 0.42 + arc.seed + k * 0.5) % 1);
        const idx = Math.floor(phase * steps);
        const pt = samples[idx];
        if (pt && pt[2] > 0) {
          ctx.fillStyle = dark ? '#bfe2ff' : '#2f7cf6';
          ctx.beginPath();
          ctx.arc(pt[0], pt[1], 2.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Node markers
    drawMarkers(ctx, (n) => project3(n.vx, n.vy, n.vz), (n) => 1.03 * R * (zoom / Math.max(0.0001, R)) * 1, dark, accent, true);
  }

  function drawRegionBadges() {
    if (!showRegionBadges || !projectRegionPoint) {
      badgeLayer.style.display = 'none';
      return;
    }
    badgeLayer.style.display = '';

    const groups = new Map();
    for (const n of nodes) {
      if (!n.code || n.code === 'ZZ' || n.baseLat == null) continue;
      if (filterCode && n.code !== filterCode) continue;
      if (!groups.has(n.code)) groups.set(n.code, { code: n.code, zh: n.countryZh, count: 0, lat: n.baseLat, lon: n.baseLon });
      groups.get(n.code).count += 1;
    }

    const pillH = 24;
    const seenCodes = new Set();
    let idx = 0;
    for (const item of groups.values()) {
      const order = idx++;
      const [sx, sy, z] = projectRegionPoint(item.lat, item.lon);
      const limbAlpha = viewMode === '3d' ? Math.max(0, Math.min(1, (z - 0.08) / 0.14)) : 1;
      const edgeDist = Math.min(sx - 14, canvasW - 14 - sx, sy - 46, canvasH - 22 - sy);
      const edgeAlpha = edgeDist > 0 ? Math.max(0, Math.min(1, edgeDist / 20)) : 0;
      const alpha = limbAlpha * edgeAlpha;

      if (alpha <= 0.02 || groups.size === 0) {
        const existing = domBadgePool.get(item.code);
        if (existing && existing.lastDisp !== 'none') {
          existing.el.style.display = 'none';
          existing.lastDisp = 'none';
        }
        continue;
      }

      let entry = domBadgePool.get(item.code);
      if (!entry) {
        const labelEl = h('span', { class: 'gcp-label' });
        const numEl = h('span', { class: 'gcp-num' });
        const el = h(
          'button',
          { type: 'button', class: 'globe-count-pill', style: 'display: none', dataset: { regionBadge: item.code } },
          h('span', { class: 'gcp-dot' }),
          labelEl,
          numEl,
        );
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          toggleRegionFilter(item.code);
        });
        badgeLayer.append(el);
        entry = { el, labelEl, numEl, textKey: '', w: 60, lastTr: '', lastOp: '', lastDisp: 'none', lastZ: -1, lastPe: '', activeFlag: null };
        domBadgePool.set(item.code, entry);
      }

      const label = getLanguage() === 'en' ? item.code : String(geoForCountry(item.code)?.[2] || item.zh).replace(/^中国/, '');
      const countStr = String(item.count);
      const textKey = `${label}|${countStr}`;
      if (entry.textKey !== textKey) {
        entry.labelEl.textContent = label;
        entry.numEl.textContent = countStr;
        entry.el.title = `${label} ${countStr}`;
        entry.textKey = textKey;
        // Measure once per content change (offsetWidth includes padding), cached across frames.
        const prevDisp = entry.el.style.display;
        entry.el.style.display = '';
        entry.w = entry.el.offsetWidth || Math.ceil(label.length * 12 + countStr.length * 8 + 34);
        if (prevDisp === 'none') entry.el.style.display = 'none';
      }
      const isActive = filterCode === item.code;
      if (entry.activeFlag !== isActive) {
        entry.el.classList.toggle('active', isActive);
        entry.activeFlag = isActive;
      }

      seenCodes.add(item.code);
      const w = entry.w;
      const x = Math.max(16, Math.min(canvasW - w - 16, sx - w / 2));
      const y = Math.max(56, Math.min(canvasH - 44 - pillH, sy - 34));
      const tr = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;
      if (tr !== entry.lastTr) { entry.el.style.transform = tr; entry.lastTr = tr; }
      const op = alpha.toFixed(3);
      if (op !== entry.lastOp) { entry.el.style.opacity = op; entry.lastOp = op; }
      if (entry.lastDisp !== '') { entry.el.style.display = ''; entry.lastDisp = ''; }
      const zIndexVal = (filterCode === item.code ? 1000 : 0) + item.count * 10 + order;
      if (zIndexVal !== entry.lastZ) { entry.el.style.zIndex = String(zIndexVal); entry.lastZ = zIndexVal; }
      const pe = alpha > 0.5 ? 'auto' : 'none';
      if (pe !== entry.lastPe) { entry.el.style.pointerEvents = pe; entry.lastPe = pe; }
    }

    for (const [code, entry] of domBadgePool) {
      if (!seenCodes.has(code) && entry.lastDisp !== 'none') {
        entry.el.style.display = 'none';
        entry.lastDisp = 'none';
      }
    }
  }

  function drawMarkers(ctx, projectFn, _scale, dark, accent, is3d) {
    const visible = [];
    for (const n of nodes) {
      if (n.baseLat == null) continue;
      const [sx, sy, z] = projectFn(n);
      if (is3d && z <= 0.06) continue;
      visible.push({ n, x: sx, y: sy, z });
    }
    visible.sort((a, b) => a.z - b.z);
    for (const item of visible) {
      const { n, x, y } = item;
      const match = matchesFilter(n);
      const selected = n.groups.length > 0;
      const active = n.activeCount > 0;
      const hover = hoveredNode === n;
      const radius = (hover ? 6.5 : selected ? 5.2 : 4.2) * (0.8 + 0.2 * Math.sqrt(zoom));
      ctx.save();
      if (!match) ctx.globalAlpha = 0.2;

      if (active) {
        const phase = (tNowPhase() + (n.name.length % 7) * 0.13) % 1;
        ctx.strokeStyle = dark ? `rgba(96, 235, 185, ${(1 - phase) * 0.65})` : `rgba(23, 161, 102, ${(1 - phase) * 0.55})`;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(x, y, radius + 3 + phase * 14, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (selected) {
        ctx.strokeStyle = accent;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(x, y, radius + 4.5, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = toneColor(delayTone(n.delay), dark);
      ctx.strokeStyle = dark ? '#0d1522' : '#ffffff';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (hover) {
        ctx.strokeStyle = accent;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y, radius + 6, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      hitPoints.push({ x, y, r: Math.max(10, radius + 6), node: n });
    }
  }

  function tNowPhase() {
    return performance.now() / 1700;
  }

  function draw2D(ctx, t, dark, accent) {
    // Single world map only: no horizontal tiling and no wrap-around copies.
    const effZoom = Math.max(1, zoom);
    if (zoom < 1) zoom = 1;
    if (targetZoom < 1) targetZoom = 1;
    const mapW = canvasW * 0.92 * effZoom;
    const mapH = mapW / 2;
    const maxPanX = Math.max(60, (mapW - canvasW) * 0.5 + canvasW * 0.28);
    const maxPanY = Math.max(40, mapH * 0.35);
    if (targetPanX > maxPanX) targetPanX = maxPanX;
    if (targetPanX < -maxPanX) targetPanX = -maxPanX;
    if (targetPanY > maxPanY) targetPanY = maxPanY;
    if (targetPanY < -maxPanY) targetPanY = -maxPanY;
    if (panX > maxPanX) panX = maxPanX;
    if (panX < -maxPanX) panX = -maxPanX;
    if (panY > maxPanY) panY = maxPanY;
    if (panY < -maxPanY) panY = -maxPanY;
    const baseOX = (canvasW - mapW) / 2 + panX;
    const baseOY = (canvasH - mapH) / 2 + panY;

    const project2 = (n) => {
      const x = ((n.lon + 180) / 360) * mapW + baseOX;
      const y = ((90 - n.lat) / 180) * mapH + baseOY;
      return [x, y, 1];
    };
    projectRegionPoint = (lat, lon) => {
      const x = ((lon + 180) / 360) * mapW + baseOX;
      const y = ((90 - lat) / 180) * mapH + baseOY;
      return [x, y, 1];
    };

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(12, 12, canvasW - 24, canvasH - 24, 16);
    ctx.clip();

    ctx.strokeStyle = dark ? 'rgba(140, 195, 255, 0.07)' : 'rgba(60, 110, 190, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let lon = -180; lon <= 180; lon += 30) {
      const x = ((lon + 180) / 360) * mapW + baseOX;
      ctx.moveTo(x, baseOY);
      ctx.lineTo(x, baseOY + mapH);
    }
    for (let lat = -60; lat <= 60; lat += 30) {
      const y = ((90 - lat) / 180) * mapH + baseOY;
      ctx.moveTo(baseOX, y);
      ctx.lineTo(baseOX + mapW, y);
    }
    ctx.stroke();

    const dotSize = Math.max(1.1, Math.min(3.4, 1.6 * Math.sqrt(zoom)));
    const half = dotSize / 2;
    ctx.fillStyle = dark ? 'rgba(115, 178, 250, 0.72)' : 'rgba(62, 105, 175, 0.62)';
    ctx.beginPath();
    for (let i = 0; i < landCount; i++) {
      const sx = landUV[i * 2] * mapW + baseOX;
      const sy = landUV[i * 2 + 1] * mapH + baseOY;
      if (sx < 12 || sx > canvasW - 12) continue;
      ctx.rect(sx - half, sy - half, dotSize, dotSize);
    }
    ctx.fill();

    for (const arc of arcs) {
      const a = project2(arc.a);
      const b = project2(arc.b);
      const mx = (a[0] + b[0]) / 2;
      const my = (a[1] + b[1]) / 2 - Math.min(90, Math.abs(b[0] - a[0]) * 0.24 + 20);
      ctx.strokeStyle = dark ? 'rgba(124, 192, 255, 0.55)' : 'rgba(47, 124, 246, 0.5)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.quadraticCurveTo(mx, my, b[0], b[1]);
      ctx.stroke();
      const phase = (t * 0.42 + arc.seed) % 1;
      const qx = (1 - phase) * (1 - phase) * a[0] + 2 * (1 - phase) * phase * mx + phase * phase * b[0];
      const qy = (1 - phase) * (1 - phase) * a[1] + 2 * (1 - phase) * phase * my + phase * phase * b[1];
      ctx.fillStyle = dark ? '#bfe2ff' : '#2f7cf6';
      ctx.beginPath();
      ctx.arc(qx, qy, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Draw node markers once on the single map and register hit points.
    for (const n of nodes) {
      if (n.baseLat == null) continue;
      const [sx, sy] = project2(n);
      if (sx < -20 || sx > canvasW + 20 || sy < -20 || sy > canvasH + 20) continue;
      const match = matchesFilter(n);
      const selected = n.groups.length > 0;
      const active = n.activeCount > 0;
      const hover = hoveredNode === n;
      const radius = hover ? 6.5 : selected ? 5.2 : 4.2;
      ctx.save();
      if (!match) ctx.globalAlpha = 0.2;
      if (active) {
        const phase = tNowPhase() % 1;
        ctx.strokeStyle = dark ? `rgba(96, 235, 185, ${(1 - phase) * 0.65})` : `rgba(23, 161, 102, ${(1 - phase) * 0.55})`;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(sx, sy, radius + 3 + phase * 14, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (selected) {
        ctx.strokeStyle = accent;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(sx, sy, radius + 4.5, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = toneColor(delayTone(n.delay), dark);
      ctx.strokeStyle = dark ? '#0d1522' : '#ffffff';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(sx, sy, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      hitPoints.push({ x: sx, y: sy, r: Math.max(11, radius + 6), node: n });
    }
    ctx.restore();

    ctx.strokeStyle = dark ? 'rgba(140, 195, 255, 0.14)' : 'rgba(60, 110, 190, 0.15)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(12, 12, canvasW - 24, canvasH - 24, 16);
    ctx.stroke();
  }

  // Pointer & wheel interaction
  function localPos(e) {
    const r = refs.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  refs.canvas.addEventListener('pointerdown', (e) => {
    dragging = true;
    dragMoved = 0;
    lastPointer = localPos(e);
    try { refs.canvas.setPointerCapture(e.pointerId); } catch {}
    refs.canvas.style.cursor = 'grabbing';
  });

  refs.canvas.addEventListener('pointermove', (e) => {
    const p = localPos(e);
    if (dragging) {
      const dx = p.x - lastPointer.x;
      const dy = p.y - lastPointer.y;
      dragMoved += Math.abs(dx) + Math.abs(dy);
      lastPointer = p;
      if (viewMode === '3d') {
        flying = false;
        targetRotY = rotY + dx * 0.0065;
        rotY = targetRotY;
        targetRotX = Math.max(-1.2, Math.min(1.2, rotX + dy * 0.0055));
        rotX = targetRotX;
      } else {
        targetPanX = panX + dx;
        targetPanY = panY + dy;
        panX = targetPanX;
        panY = targetPanY;
      }
      if (hoveredNode) { hoveredNode = null; showTooltip(null); }
      return;
    }
    // Hit test region count badges first
    for (const b of regionBadgeHits) {
      if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
        hoveredNode = null;
        showTooltip(null);
        refs.canvas.style.cursor = 'pointer';
        return;
      }
    }
    let found = null;
    for (let i = hitPoints.length - 1; i >= 0; i--) {
      const hp = hitPoints[i];
      const d = Math.hypot(hp.x - p.x, hp.y - p.y);
      if (d <= hp.r) { found = hp; break; }
    }
    if (found) {
      hoveredNode = found.node;
      refs.canvas.style.cursor = 'pointer';
      showTooltip(found.node, found.x, found.y);
    } else {
      hoveredNode = null;
      refs.canvas.style.cursor = 'grab';
      showTooltip(null);
    }
  });

  refs.canvas.addEventListener('pointerup', (e) => {
    if (!dragging) return;
    dragging = false;
    refs.canvas.style.cursor = 'grab';
    try { refs.canvas.releasePointerCapture(e.pointerId); } catch {}
    if (dragMoved < 6) {
      const p = localPos(e);
      for (const b of regionBadgeHits) {
        if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
          toggleRegionFilter(b.code);
          return;
        }
      }
      let found = null;
      for (let i = hitPoints.length - 1; i >= 0; i--) {
        const hp = hitPoints[i];
        if (Math.hypot(hp.x - p.x, hp.y - p.y) <= hp.r) { found = hp; break; }
      }
      if (found) openNodeDetail(found.node);
    }
  });

  refs.canvas.addEventListener('pointercancel', () => {
    dragging = false;
    refs.canvas.style.cursor = 'grab';
  });
  refs.canvas.addEventListener('pointerleave', () => {
    if (!dragging) { hoveredNode = null; showTooltip(null); }
  });

  refs.canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 0.91;
    const minZ = viewMode === '2d' ? 1 : 0.65;
    const maxZ = viewMode === '2d' ? 3 : 2.6;
    targetZoom = Math.max(minZ, Math.min(maxZ, targetZoom * factor));
  }, { passive: false });

  // Toolbar controls
  refs.modeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = btn.dataset.globeMode;
      if (m === viewMode) return;
      viewMode = m;
      cachedGlobeViewMode = m;
      refs.modeBtns.forEach((b) => b.classList.toggle('active', b === btn));
      refs.hint.textContent = m === '3d' ? '拖拽旋转 · 滚轮缩放 · 点击光点查看节点' : '拖拽平移 · 滚轮缩放 · 点击光点查看节点';
      targetZoom = 1;
      targetPanX = 0;
      targetPanY = 0;
      syncRotateBtn();
      showTooltip(null);
    });
  });
  // Set initial active mode button
  refs.modeBtns.forEach((b) => b.classList.toggle('active', b.dataset.globeMode === viewMode));

  refs.rotateBtn.addEventListener('click', () => {
    if (viewMode !== '3d') return;
    autoRotate = !autoRotate;
    cachedGlobeAutoRotate = autoRotate;
    syncRotateBtn();
  });
  syncRotateBtn();

  syncBadgesBtn();
  refs.badgesBtn.addEventListener('click', () => {
    showRegionBadges = !showRegionBadges;
    try {
      localStorage.setItem('concord.dashboard.globe.regionBadges', showRegionBadges ? '1' : '0');
    } catch {}
    syncBadgesBtn();
  });

  refs.resetBtn.addEventListener('click', () => {
    filterCode = '';
    refs.search.value = '';
    query = '';
    targetZoom = 1;
    targetPanX = 0;
    targetPanY = 0;
    targetRotY = -115 * RAD;
    targetRotX = 26 * RAD;
    flying = true;
    renderRegions();
    renderList();
    showTooltip(null);
  });

  refs.zoomIn.addEventListener('click', () => {
    targetZoom = Math.min(viewMode === '2d' ? 3 : 2.6, targetZoom * 1.2);
  });
  refs.zoomOut.addEventListener('click', () => {
    targetZoom = Math.max(viewMode === '2d' ? 1 : 0.65, targetZoom / 1.2);
  });

  let searchTimer = null;
  refs.search.addEventListener('input', () => {
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => {
      query = refs.search.value.trim().toLowerCase();
      renderList();
    }, 120);
  });

  refs.testAllBtn.addEventListener('click', async () => {
    if (testingAll || !nodes.length) return;
    testingAll = true;
    testDone = 0;
    testTotal = nodes.length;
    refs.testAllBtn.disabled = true;
    refs.testAllBtn.innerHTML = `<span class="mini-spinner"></span><span>测速中 0/${testTotal}</span>`;
    renderStats();
    const queue = [...nodes];
    const worker = async () => {
      while (queue.length && !destroyed) {
        const n = queue.shift();
        try {
          const d = await ctx.api.delay(n.name, { url: ctx.testUrl || DEFAULT_TEST_URL, timeout: 5000 });
          n.delay = Number.isFinite(d) ? d : 0;
          cachedGlobeDelays.set(n.name, n.delay);
        } catch {
          n.delay = 0;
        }
        testDone += 1;
        if (!destroyed && testDone % 3 === 0) {
          renderList();
          refs.testAllBtn.innerHTML = `<span class="mini-spinner"></span><span>${tf('测速中 {done}/{total}', { done: testDone, total: testTotal })}</span>`;
        }
      }
    };
    await Promise.all(Array.from({ length: 10 }, () => worker()));
    testingAll = false;
    if (!destroyed) {
      refs.testAllBtn.disabled = false;
      refs.testAllBtn.innerHTML = `${icon('bolt', 15)}<span>全部测速</span>`;
      renderStats();
      renderList();
      toast('节点延迟测速完成。', 'success', { duration: 2000 });
    }
  });

  async function loadData() {
    const seq = ++loadSeq;
    loadingNodes = true;
    loadError = '';
    renderStats();
    renderRegions();
    if (nodes.length === 0) renderList();

    let proxies = null;
    let lastErr = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      if (destroyed || seq !== loadSeq) return;
      try {
        // Dedicated long timeout: do not inherit another page's 8–10s shared
        // in-flight request on cores with large /proxies payloads.
        const result = await ctx.api.proxies({ timeout: 30_000 });
        if (hasUsableProxies(result)) {
          proxies = result;
          break;
        }
        lastErr = new Error('核心返回的代理列表为空');
      } catch (e) {
        lastErr = e;
        if (attempt === 1) console.warn('Globe proxies load failed after retry:', e);
      }
      if (attempt === 0 && !destroyed && seq === loadSeq) {
        await new Promise((r) => setTimeout(r, 600));
      }
    }
    if (destroyed || seq !== loadSeq) return;

    if (proxies) {
      writeCache('proxies', proxies);
      const run = () => {
        if (destroyed || seq !== loadSeq) return;
        loadingNodes = false;
        loadError = '';
        cachedGlobeProxies = proxies;
        buildNodes(proxies);
        renderStats();
        renderRegions();
        renderList();
      };
      if (!ctx.deferDuringTransition?.(run, 'globe:load')) run();
      return;
    }

    loadingNodes = false;
    const fallback = [cachedGlobeProxies, readCache('proxies'), nodes.length ? proxyMap : null]
      .find((item) => hasUsableProxies(item));
    if (fallback) {
      cachedGlobeProxies = fallback;
      loadError = '';
      buildNodes(fallback);
      renderStats();
      renderRegions();
      renderList();
      toast('实时节点拉取超时，已先显示缓存节点。', 'info', { duration: 4000 });
      return;
    }

    loadError = String(lastErr?.message || '连接超时或无响应').replace(/[。.\s]+$/, '');
    renderStats();
    renderRegions();
    renderList();
    toast('无法加载代理节点，可点击重新加载重试', 'error', { duration: 5000 });
  }

  function applyConnSnap(snap) {
    if (!snap) return;
    lastConnSnap = snap;
    if (destroyed || !nodes.length) return;
    {
      const nodeByName = new Map(nodes.map((n) => [n.name, n]));
      for (const n of nodes) n.activeCount = 0;
      const conns = Array.isArray(snap?.connections) ? snap.connections : [];
      for (const c of conns) {
        const chain = Array.isArray(c.chains) ? c.chains : [];
        for (const entry of chain) {
          const n = nodeByName.get(entry);
          if (n) { n.activeCount += 1; break; }
        }
      }
      rebuildArcs();
      renderStats();
      // Lightweight in-place list badge updates
      for (const n of nodes) {
        const entry = listRowPool.get(n.name);
        if (!entry || !entry.btn.isConnected) continue;
        entry.activeEl.style.visibility = n.activeCount > 0 ? 'visible' : 'hidden';
        entry.activeEl.textContent = n.activeCount > 0 ? tf('{n} 连接', { n: n.activeCount }) : '0';
      }
    }
  }

  async function pollConnections() {
    if (destroyed || !nodes.length) return;
    try {
      const snap = await ctx.api.connections({ timeout: 6000 });
      if (destroyed) return;
      applyConnSnap(snap);
    } catch {
      // Ignore transient connection snapshot failures
    }
  }

  function onLangChange() {
    if (destroyed) return;
    renderStats();
    renderRegions();
    renderList();
    refs.rotateBtn.innerHTML = `${icon('activity', 15)}<span>${t('自动旋转')}</span>`;
    refs.resetBtn.innerHTML = `${icon('refresh', 15)}<span>${t('重置视角')}</span>`;
    if (!testingAll) refs.testAllBtn.innerHTML = `${icon('bolt', 15)}<span>${t('全部测速')}</span>`;
    syncRotateBtn();
    syncBadgesBtn();
    refs.modeBtns.forEach((b) => { b.textContent = t(b.dataset.globeMode === '3d' ? '3D 地球' : '2D 地图'); });
    refs.hint.textContent = t(viewMode === '3d' ? '拖拽旋转 · 滚轮缩放 · 点击光点查看节点' : '拖拽平移 · 滚轮缩放 · 点击光点查看节点');
    refs.search.setAttribute('placeholder', t('搜索节点或国家/地区'));
    showTooltip(null);
  }
  window.addEventListener('concord:languagechange', onLangChange);

  const initialGlobeProxies = cachedGlobeProxies || readCache('proxies');
  if (hasUsableProxies(initialGlobeProxies)) {
    cachedGlobeProxies = initialGlobeProxies;
    buildNodes(initialGlobeProxies);
    applyConnSnap(readCache('connections'));
  }
  loadingNodes = true;
  renderStats();
  renderRegions();
  renderList();
  refs.hint.textContent = viewMode === '3d' ? '拖拽旋转 · 滚轮缩放 · 点击光点查看节点' : '拖拽平移 · 滚轮缩放 · 点击光点查看节点';
  loadData().then(() => pollConnections());
  const connTimer = window.setInterval(pollConnections, 4500);
  rafId = requestAnimationFrame(drawScene);

  return () => {
    cachedGlobeCam = { rotY, targetRotY, rotX, targetRotX, zoom, targetZoom, panX, targetPanX, panY, targetPanY };
    destroyed = true;
    loadSeq++;
    cancelAnimationFrame(rafId);
    window.clearInterval(connTimer);
    window.clearTimeout(searchTimer);
    resizeObs.disconnect();
    badgeLayer.remove();
    domBadgePool.clear();
    window.removeEventListener('concord:languagechange', onLangChange);
  };
}
