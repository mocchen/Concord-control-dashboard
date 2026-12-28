import { icon } from '../icons.js';
import { readCache, writeCache, fetchShared } from '../page-cache.js';
import { renderRules } from './rules.js?v=2026122809';
import {
  confirmDialog,
  h,
  setButtonBusy,
  toast,
} from '../ui.js?v=20261225-1';
import {
  apiDisplay,
  DEFAULT_TEST_URL,
  displayNameFor,
  formatBytes,
  formatNumber,
  isAbortError,
  normalizeTestUrl,
  visibleProxyGroups,
} from '../utils.js?v=2026122809';

const GEO_RESOURCES = [
  { key: 'mmdb', title: 'GeoIP 数据库', detail: 'MMDB', icon: 'globe' },
  { key: 'geoip', title: 'GeoIP 数据库', detail: 'DAT', icon: 'globe' },
  { key: 'geo-site', title: 'GeoSite 数据库', detail: 'DAT', icon: 'file' },
  { key: 'geosite', title: 'GeoSite 数据库', detail: 'DAT', icon: 'file' },
  { key: 'asn', title: 'ASN 数据库', detail: 'MMDB', icon: 'layers' },
];

const DNS_PROVIDERS = {
  core: { label: '核心 DNS' },
  ali: { label: '阿里 DNS', url: 'https://dns.alidns.com/resolve' },
  cloudflare: { label: 'Cloudflare DNS', url: 'https://cloudflare-dns.com/dns-query' },
  google: { label: 'Google DNS', url: 'https://dns.google/resolve' },
};

const SPLIT_FALLBACK_GROUPS = ['漏网之鱼', 'Final', 'MATCH'];
const SPLIT_SITES = [
  { id: 'alibaba', name: '阿里巴巴', host: 'www.alibaba.com', category: '国内', groups: ['直连'] },
  { id: 'netease', name: '网易', host: 'www.163.com', category: '国内', groups: ['直连'] },
  { id: 'bytedance', name: '字节跳动', host: 'www.bytedance.com', category: '国内', groups: ['直连'] },
  { id: 'tencent', name: '腾讯', host: 'www.tencent.com', category: '国内', groups: ['直连'] },
  { id: 'qualcomm-cn', name: 'Qualcomm 中国网络', host: 'www.qualcomm.cn', category: '国内', groups: ['直连'] },
  { id: 'cloudflare-cn', name: 'Cloudflare 中国网络', host: 'cloudflare.cn', category: '国内', groups: ['直连'] },
  { id: 'bilibili', name: 'Bilibili', host: 'www.bilibili.com', category: '国内', groups: ['Bilibili'] },
  { id: 'cloudflare', name: 'Cloudflare', host: 'www.cloudflare.com', category: '国际', groups: ['默认代理'] },
  { id: 'discord', name: 'Discord', host: 'discord.com', category: '国际', groups: ['默认代理'] },
  { id: 'visa', name: 'Visa', host: 'www.visa.com', category: '国际', groups: ['默认代理'] },
  { id: 'x', name: 'X', host: 'x.com', category: '国际', groups: ['默认代理'] },
  { id: 'medium', name: 'Medium', host: 'medium.com', category: '国际', groups: ['默认代理'] },
  { id: 'chatgpt', name: 'ChatGPT', host: 'chatgpt.com', category: '国际 AI', groups: ['AI'] },
  { id: 'sora', name: 'Sora', host: 'sora.com', category: '国际 AI', groups: ['AI'] },
  { id: 'openai', name: 'OpenAI', host: 'openai.com', category: '国际 AI', groups: ['AI'] },
  { id: 'claude', name: 'Claude', host: 'claude.ai', category: '国际 AI', groups: ['AI'] },
  { id: 'grok', name: 'Grok', host: 'grok.com', category: '国际 AI', groups: ['AI'] },
  { id: 'anthropic', name: 'Anthropic', host: 'anthropic.com', category: '国际 AI', groups: ['AI'] },
  { id: 'perplexity', name: 'Perplexity', host: 'www.perplexity.ai', category: '国际 AI', groups: ['AI'] },
];

async function dohQuery(provider, name, type) {
  const endpoint = new URL(provider.url);
  endpoint.searchParams.set('name', name);
  endpoint.searchParams.set('type', type);
  const controller = new AbortController();
  let timedOut = false;
  const timer = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, 10_000);
  try {
    const response = await fetch(endpoint, {
      headers: { Accept: 'application/dns-json' },
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!response.ok) throw new Error('DNS 查询失败。');
    return await response.json();
  } catch (error) {
    if (timedOut) throw new Error('DNS 查询失败。');
    throw error;
  } finally {
    window.clearTimeout(timer);
  }
}

function safeHttpUrl(value) {
  const text = String(value ?? '').trim();
  if (!text) return '';
  try {
    const url = new URL(text);
    if (url.protocol === 'http:' || url.protocol === 'https:') return url.href;
  } catch {
    // Not a valid URL; display it as plain text instead of as a link.
  }
  return '';
}

function actionRow(action, iconName, title, description, danger = false) {
  const button = h('button', {
    class: `action-row${danger ? ' danger' : ''}`,
    type: 'button',
    dataset: { action },
  });
  button.append(
    h('span', { class: 'action-icon', html: icon(iconName, 18) }),
    h(
      'span',
      { class: 'action-text' },
      h('span', { class: 'action-title', text: title }),
      h('span', { class: 'action-desc', text: description }),
    ),
    h('span', { class: 'action-chevron', html: icon('chevronRight', 16) }),
  );
  return button;
}

let cachedToolsSplit = null;
let cachedToolsProviders = null;
let cachedToolsGeoConfigs = null;

export function primeToolsSplitCache(proxies, mode) {
  if (proxies && typeof proxies === 'object') {
    cachedToolsSplit = { proxies, mode: String(mode || 'rule').toLowerCase() };
  }
}

export function primeToolsProvidersCache(proxy, rules) {
  cachedToolsProviders = {
    proxy: proxy && typeof proxy === 'object' ? proxy : {},
    rules: rules && typeof rules === 'object' ? rules : {},
  };
}

export function renderTools(container, ctx) {
  container.innerHTML = `
    <div class="tools-grid">
      <section class="card tool-card" id="tool-card-connection">
        <div class="card-header">
          <div class="card-label">${icon('globe', 16)} 连接</div>
          <button class="text-btn" type="button" id="tool-change-connection">修改 ${icon('chevronRight', 14)}</button>
        </div>
        <div class="tool-endpoint" id="tool-endpoint">—</div>
        <div class="tool-sub" id="tool-secret">—</div>
        <div class="tool-chip-row">
          <span class="tool-chip" id="tool-version-chip">Clash API</span>
          <span class="tool-chip" id="tool-secret-chip">未设置密钥</span>
        </div>
      </section>

      <section class="card tool-card" id="tool-card-runtime">
        <div class="card-header">
          <div class="card-label">${icon('sliders', 16)} 运行参数热调整</div>
          <button class="btn ghost tool-card-btn" id="tool-rt-refresh" type="button">${icon('refresh', 14)}<span>刷新</span></button>
        </div>
        <div class="runtime-rows">
          <div class="runtime-row">
            <div class="runtime-copy">
              <div class="runtime-title">IPv6 支持</div>
              <div class="runtime-desc">启用 IPv6 DNS 解析与 IPv6 出站连接（ipv6）</div>
            </div>
            <button class="toggle" id="tool-rt-ipv6" type="button" role="switch" aria-checked="false" aria-label="IPv6 支持"></button>
          </div>
          <div class="runtime-row">
            <div class="runtime-copy">
              <div class="runtime-title">TCP 并发连接</div>
              <div class="runtime-desc">同时并发尝试多个连接以降低首包延迟（tcp-concurrent）</div>
            </div>
            <button class="toggle" id="tool-rt-tcp" type="button" role="switch" aria-checked="false" aria-label="TCP 并发连接"></button>
          </div>
          <div class="runtime-row">
            <div class="runtime-copy">
              <div class="runtime-title">核心日志等级</div>
              <div class="runtime-desc">运行时日志输出级别，配合「日志」页实时查看（log-level）</div>
            </div>
            <select class="input runtime-select" id="tool-rt-loglevel" aria-label="核心日志等级">
              <option value="debug">debug（调试）</option>
              <option value="info">info（信息）</option>
              <option value="warning">warning（警告）</option>
              <option value="error">error（错误）</option>
            </select>
          </div>
          <div class="runtime-row runtime-row-readonly">
            <div class="runtime-copy">
              <div class="runtime-title">统一延迟精度（unified-delay）</div>
              <div class="runtime-desc">统一测速延迟计算精度（只读展示，核心自行控制该参数）</div>
            </div>
            <span class="tool-chip" id="tool-rt-delay-chip">只读</span>
          </div>
        </div>
        <p class="tool-hint">通过 PATCH /configs 热修改核心内存参数，写入后立即读回校准，无需重启核心。在 Nikki 侧设为不覆盖对应字段后可保持；手动执行「重载配置」或重启核心后仍以磁盘配置为准。</p>
      </section>

      <section class="card tool-card" id="tool-card-appearance">
        <div class="card-header">
          <div class="card-label">${icon('sun', 16)} 外观</div>
          <span class="tool-sub" id="tool-theme-label">跟随系统</span>
        </div>
        <div class="theme-options" id="tool-theme-options" role="group" aria-label="主题">
          <button class="theme-option" type="button" data-theme-mode="system">
            ${icon('monitor', 18)}<span>跟随系统</span>
          </button>
          <button class="theme-option" type="button" data-theme-mode="light">
            ${icon('sun', 18)}<span>浅色</span>
          </button>
          <button class="theme-option" type="button" data-theme-mode="dark">
            ${icon('moon', 18)}<span>深色</span>
          </button>
        </div>
        <p class="tool-hint">面板默认跟随设备外观。浅色使用蓝色强调色，深色采用黑白蓝配色。</p>
      </section>

      <section class="card tool-card tool-geo-card" id="tool-card-geo">
        <div class="card-header">
          <div class="card-label">${icon('layers', 16)} Geo 资源</div>
          <button class="btn ghost tool-card-btn" id="tool-geo-update" type="button">${icon('refresh', 14)}<span>更新全部</span></button>
        </div>
        <div class="tool-geo-status">
          <span class="tool-chip" id="tool-geo-auto">自动更新：—</span>
          <span class="tool-chip" id="tool-geo-interval">更新间隔：—</span>
        </div>
        <div class="geo-list" id="tool-geo-list">
          <div class="geo-empty">正在读取 Geo 资源配置…</div>
        </div>
        <p class="tool-hint">Geo 数据库由核心下载并加载。更新会重新下载 geox-url 配置的资源并触发配置重载。</p>
      </section>

      <section class="card tool-card tool-test-card" id="tool-card-testurl">
        <div class="card-header">
          <div class="card-label">${icon('activity', 16)} 测速设置</div>
          <span class="tool-chip" id="tool-test-url-state">默认</span>
        </div>
        <form class="tool-test-form" id="tool-test-url-form">
          <label class="field tool-field">
            <span class="field-label">自定义测速链接</span>
            <input class="input" id="tool-test-url" type="text" inputmode="url" autocomplete="off" spellcheck="false" placeholder="${DEFAULT_TEST_URL}">
          </label>
          <div class="tool-form-actions">
            <button class="btn primary" type="submit">保存</button>
            <button class="btn ghost" type="button" id="tool-test-url-reset">恢复默认</button>
          </div>
        </form>
        <p class="tool-hint">留空使用默认链接 ${DEFAULT_TEST_URL}。自定义后，代理页测速和“测试全部代理组”都会使用该链接。</p>
      </section>

      <section class="card tool-card tool-dns-card" id="tool-card-dns">
        <div class="card-header">
          <div class="card-label">${icon('search', 16)} DNS 查询</div>
        </div>
        <form class="tool-test-form" id="tool-dns-form">
          <div class="tool-dns-row">
            <label class="field tool-field tool-dns-name">
              <span class="field-label">域名</span>
              <input class="input" id="tool-dns-name" type="text" inputmode="url" autocomplete="off" spellcheck="false" placeholder="example.com">
            </label>
            <label class="field tool-field tool-dns-kind">
              <span class="field-label">类型</span>
              <select class="input" id="tool-dns-type" aria-label="DNS 记录类型">
                <option value="A">A</option>
                <option value="AAAA">AAAA</option>
                <option value="CNAME">CNAME</option>
                <option value="TXT">TXT</option>
                <option value="MX">MX</option>
              </select>
            </label>
            <label class="field tool-field tool-dns-server">
              <span class="field-label">DNS 服务器</span>
              <select class="input" id="tool-dns-server" aria-label="DNS 服务器">
                <option value="core">核心 DNS</option>
                <option value="ali">阿里 DNS</option>
                <option value="cloudflare">Cloudflare DNS</option>
                <option value="google">Google DNS</option>
              </select>
            </label>
          </div>
          <div class="tool-form-actions">
            <button class="btn primary" type="submit" id="tool-dns-submit">${icon('search', 15)}<span>查询</span></button>
          </div>
        </form>
        <div class="tool-dns-result" id="tool-dns-result" hidden></div>
        <p class="tool-hint">通过核心的 DNS 解析器查询域名解析结果，不会修改 DNS 缓存。</p>
      </section>

      <section class="card tool-card tool-split-card" id="tool-split">
        <div class="card-header">
          <div class="card-label">${icon('route', 16)} 网站分流检测</div>
          <button class="btn ghost tool-card-btn" id="tool-split-refresh" type="button">${icon('refresh', 14)}<span>刷新</span></button>
        </div>
        <div class="split-tools-bar">
          <div class="filter-chips" id="tool-split-filters" role="group" aria-label="分流分类筛选">
            <button class="chip-btn active" type="button" data-split-cat="all">全部</button>
            <button class="chip-btn" type="button" data-split-cat="国内">国内</button>
            <button class="chip-btn" type="button" data-split-cat="国际">国际</button>
            <button class="chip-btn" type="button" data-split-cat="国际 AI">国际 AI</button>
          </div>
          <span class="split-meta" id="tool-split-meta">正在加载…</span>
        </div>
        <div class="split-test-list" id="tool-split-list">
          <div class="geo-empty">正在读取代理组与模式…</div>
        </div>
        <p class="tool-hint">根据当前出站模式和各网站所属策略组的选中节点推算出口方向，用于核对分流配置。</p>
      </section>

      <section class="card tool-card tool-providers-card" id="tool-providers">
        <div class="card-header">
          <div class="card-label">${icon('layers', 16)} 提供者</div>
          <button class="btn ghost tool-card-btn" id="tool-providers-refresh" type="button">${icon('refresh', 14)}<span>刷新</span></button>
        </div>
        <div class="providers-block">
          <div class="providers-head">
            <span class="providers-title">代理提供者</span>
            <span class="tool-chip" id="tool-proxy-providers-count">—</span>
          </div>
          <div class="provider-list" id="tool-proxy-providers">
            <div class="geo-empty">正在加载提供者…</div>
          </div>
        </div>
        <div class="providers-block">
          <div class="providers-head">
            <span class="providers-title">规则提供者</span>
            <span class="tool-chip" id="tool-rule-providers-count">—</span>
          </div>
          <div class="provider-list" id="tool-rule-providers">
            <div class="geo-empty">正在加载提供者…</div>
          </div>
        </div>
        <p class="tool-hint">提供者由核心从订阅或远程规则源加载。手动更新会重新下载；健康检查会触发核心重新测速。</p>
      </section>

      <section class="card tool-card tool-actions-card" id="tool-card-actions">
        <div class="card-header">
          <div class="card-label">${icon('bolt', 16)} 快捷操作</div>
        </div>
        <div class="action-list" id="tool-actions"></div>
      </section>

      <section class="card tool-card" id="tool-card-about">
        <div class="card-header">
          <div class="card-label">${icon('info', 16)} 关于</div>
        </div>
        <div class="about-mark">${icon('shield', 26)}</div>
        <div class="about-title">Concord 控制面板</div>
        <p class="about-text">这是一个独立的 Concord 控制面板，通过 Clash 兼容 API 管理核心。界面沿用 FlClash 的视觉语言：柔和的分层表面、圆角卡片、实时指标和紧凑的导航栏。</p>
        <div class="about-links">
          <a href="https://github.com/concord-net/concord" target="_blank" rel="noreferrer">Concord ${icon('externalLink', 13)}</a>
          <a href="https://github.com/concord-net/FlClash" target="_blank" rel="noreferrer">FlClash 界面参考 ${icon('externalLink', 13)}</a>
        </div>
        <div class="about-meta">GPL-3.0-or-later · 无需构建 · 纯静态资源</div>
      </section>
    </div>`;

  const refs = {
    endpoint: container.querySelector('#tool-endpoint'),
    secret: container.querySelector('#tool-secret'),
    versionChip: container.querySelector('#tool-version-chip'),
    secretChip: container.querySelector('#tool-secret-chip'),
    themeLabel: container.querySelector('#tool-theme-label'),
    themeOptions: container.querySelector('#tool-theme-options'),
    changeConnection: container.querySelector('#tool-change-connection'),
    actions: container.querySelector('#tool-actions'),
    geoUpdate: container.querySelector('#tool-geo-update'),
    geoAuto: container.querySelector('#tool-geo-auto'),
    geoInterval: container.querySelector('#tool-geo-interval'),
    geoList: container.querySelector('#tool-geo-list'),
    testUrlForm: container.querySelector('#tool-test-url-form'),
    testUrlInput: container.querySelector('#tool-test-url'),
    testUrlReset: container.querySelector('#tool-test-url-reset'),
    testUrlState: container.querySelector('#tool-test-url-state'),
    dnsForm: container.querySelector('#tool-dns-form'),
    dnsName: container.querySelector('#tool-dns-name'),
    dnsType: container.querySelector('#tool-dns-type'),
    dnsServer: container.querySelector('#tool-dns-server'),
    dnsSubmit: container.querySelector('#tool-dns-submit'),
    dnsResult: container.querySelector('#tool-dns-result'),
    providersRefresh: container.querySelector('#tool-providers-refresh'),
    proxyProviders: container.querySelector('#tool-proxy-providers'),
    ruleProviders: container.querySelector('#tool-rule-providers'),
    proxyProvidersCount: container.querySelector('#tool-proxy-providers-count'),
    ruleProvidersCount: container.querySelector('#tool-rule-providers-count'),
    splitRefresh: container.querySelector('#tool-split-refresh'),
    splitFilters: container.querySelector('#tool-split-filters'),
    splitMeta: container.querySelector('#tool-split-meta'),
    splitList: container.querySelector('#tool-split-list'),
  };

  let destroyed = false;
  let geoConfigs = cachedToolsGeoConfigs || readCache('configs') || null;
  let geoLoading = false;
  let proxyProviders = {};
  let ruleProviders = {};
  let proxyProvidersError = '';
  let ruleProvidersError = '';
  let providersLoading = false;
  const providerBusy = new Set();
  let splitProxies = {};
  let splitMode = 'rule';
  let splitCat = 'all';
  let splitLoaded = false;
  let splitLoading = false;
  const DNS_STATUS = {
    0: 'NOERROR',
    1: 'FORMERR',
    2: 'SERVFAIL',
    3: 'NXDOMAIN',
    4: 'NOTIMP',
    5: 'REFUSED',
  };
  const DNS_TYPES = {
    1: 'A',
    2: 'NS',
    5: 'CNAME',
    6: 'SOA',
    12: 'PTR',
    15: 'MX',
    16: 'TXT',
    28: 'AAAA',
    33: 'SRV',
    65: 'HTTPS',
    255: 'ANY',
  };

  function renderDnsResult(payload) {
    const answers = Array.isArray(payload?.Answer) ? payload.Answer : [];
    const status = Number(payload?.Status);
    const heading = h(
      'div',
      { class: 'tool-dns-status' },
      h('span', { class: 'tool-chip' }, DNS_STATUS[status] || `STATUS ${payload?.Status ?? '—'}`),
    );
    if (!answers.length) {
      heading.append(h('span', { class: 'tool-dns-empty', text: '没有返回解析记录。' }));
    }
    const nodes = [heading];
    refs.dnsResult.replaceChildren(...nodes);
    if (answers.length) {
      const list = h('div', { class: 'tool-dns-answers' });
      for (const answer of answers) {
        const type = DNS_TYPES[Number(answer?.type)] || String(answer?.type ?? '?');
        list.append(
          h(
            'div',
            { class: 'tool-dns-answer' },
            h('span', { class: 'tool-dns-type', text: type }),
            h('span', { class: 'tool-dns-data', text: String(answer?.data ?? '—') }),
            h('span', { class: 'tool-dns-ttl', text: answer?.TTL != null ? `TTL ${answer.TTL}s` : '' }),
          ),
        );
      }
      refs.dnsResult.append(list);
    }
    refs.dnsResult.hidden = false;
  }

  function renderConnection() {
    refs.endpoint.textContent = ctx.settings.apiBase
      ? apiDisplay(ctx.settings.apiBase)
      : '未连接';
    refs.secret.textContent = ctx.settings.secret
      ? '已为此连接配置密钥。'
      : '此连接未使用密钥。';
    refs.secretChip.textContent = ctx.settings.secret ? '已设置密钥' : '未设置密钥';
  }

  function renderTheme() {
    const mode = ctx.themeMode;
    refs.themeLabel.textContent = mode === 'system' ? '跟随系统' : mode === 'light' ? '浅色' : '深色';
    for (const button of refs.themeOptions.querySelectorAll('[data-theme-mode]')) {
      button.classList.toggle('active', button.dataset.themeMode === mode);
    }
  }

  function renderVersion(version) {
    if (!version?.version) {
      refs.versionChip.textContent = 'Clash API';
      return;
    }
    const name = version.meta ? 'Concord' : 'Clash';
    refs.versionChip.textContent = `${name} v${String(version.version).replace(/^v/, '')}`;
  }

  function testUrlFor(group) {
    return ctx.testUrl || group?.testUrl || DEFAULT_TEST_URL;
  }

  function renderTestUrl() {
    const custom = String(ctx.testUrl ?? '').trim();
    refs.testUrlInput.value = custom;
    refs.testUrlState.textContent = custom ? '自定义' : '默认';
    refs.testUrlState.title = custom || DEFAULT_TEST_URL;
    refs.testUrlState.classList.toggle('active', Boolean(custom));
  }

  function geoRow(def, raw) {
    const value = String(raw ?? '').trim();
    const url = safeHttpUrl(value);
    const item = h('div', { class: 'geo-item' });
    const info = h(
      'span',
      { class: 'geo-item-info' },
      h(
        'span',
        { class: 'geo-item-title' },
        h('span', { text: def.title }),
        def.detail ? h('span', { class: 'geo-item-tag', text: def.detail }) : null,
      ),
      url
        ? h('a', {
            class: 'geo-item-link',
            href: url,
            target: '_blank',
            rel: 'noreferrer',
            title: url,
            text: url,
          })
        : h('span', {
            class: 'geo-item-link muted',
            text: value || '未配置下载地址',
          }),
    );
    item.append(
      h('span', { class: 'geo-item-icon', html: icon(def.icon || 'globe', 17) }),
      info,
    );
    return item;
  }

  function renderGeo() {
    const raw = geoConfigs?.['geox-url'];
    const geox = raw && typeof raw === 'object' ? raw : {};
    const auto = Boolean(geoConfigs?.['geo-auto-update']);
    const interval = Number(geoConfigs?.['geo-update-interval']);
    refs.geoAuto.textContent = `自动更新：${auto ? '已开启' : '未开启'}`;
    refs.geoAuto.classList.toggle('active', auto);
    refs.geoInterval.textContent =
      Number.isFinite(interval) && interval > 0
        ? `更新间隔：每 ${interval} 小时`
        : '更新间隔：未设置';

    const rows = [];
    const used = new Set();
    for (const def of GEO_RESOURCES) {
      if (!Object.prototype.hasOwnProperty.call(geox, def.key)) continue;
      used.add(def.key);
      rows.push(geoRow(def, geox[def.key]));
    }
    for (const key of Object.keys(geox)) {
      if (used.has(key)) continue;
      rows.push(geoRow({ key, title: key, detail: '资源', icon: 'globe' }, geox[key]));
    }
    if (rows.length === 0) {
      refs.geoList.replaceChildren(
        h('div', {
          class: 'geo-empty',
          text: '核心未返回 Geo 资源配置（geox-url）。',
        }),
      );
    } else {
      refs.geoList.replaceChildren(...rows);
    }
  }

  async function loadGeo() {
    if (geoLoading || destroyed) return;
    geoLoading = true;
    try {
      geoConfigs = await fetchShared('configs', () => ctx.api.configs({ timeout: 10_000 }), { ttl: 5000 });
      cachedToolsGeoConfigs = geoConfigs;
      if (!destroyed) {
        const runGeoDom = () => {
          if (!destroyed) renderGeo();
        };
        if (!ctx.deferDuringTransition?.(runGeoDom, 'tools:geo')) runGeoDom();
      }
    } catch (error) {
      if (!destroyed && !isAbortError(error)) {
        refs.geoAuto.textContent = '自动更新：不可用';
        refs.geoAuto.classList.remove('active');
        refs.geoInterval.textContent = '更新间隔：—';
        refs.geoList.replaceChildren(
          h('div', {
            class: 'geo-empty',
            text: error?.message || '无法读取 Geo 资源配置。',
          }),
        );
      }
    } finally {
      geoLoading = false;
    }
  }

  function formatUpdatedAt(value) {
    if (value == null || value === '') return '';
    if (typeof value === 'string' && value.startsWith('0001-')) return '';
    const num = Number(value);
    const isNum = typeof value === 'number' || (typeof value === 'string' && value.trim() !== '' && Number.isFinite(num));
    const date = isNum ? new Date(num < 1e12 ? num * 1000 : num) : new Date(value);
    if (Number.isNaN(date.getTime()) || date.getFullYear() <= 1) return '';
    return date.toLocaleString('zh-CN', { hour12: false, month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  }

  function subscriptionText(info) {
    if (!info || typeof info !== 'object') return '';
    const total = Number(info.Total) || 0;
    if (total <= 0) return '';
    const used = (Number(info.Upload) || 0) + (Number(info.Download) || 0);
    let text = `已用 ${formatBytes(used)} / ${formatBytes(total)}`;
    const expire = Number(info.Expire) || 0;
    if (expire > 0) {
      const millis = expire > 1e12 ? expire : expire * 1000;
      text += ` · 到期 ${new Date(millis).toLocaleDateString()}`;
    }
    return text;
  }

  function providerButton(kind, name, action, label, iconName) {
    const busy = providerBusy.has(`${action}:${kind}:${name}`);
    const button = h('button', {
      class: 'btn ghost provider-btn',
      type: 'button',
      dataset: { providerAction: action, providerKind: kind, providerName: name },
      disabled: busy,
    });
    if (busy) {
      button.append(
        h('span', { class: 'button-spinner' }),
        h('span', { text: '处理中…' }),
      );
    } else {
      button.append(h('span', { html: icon(iconName, 14) }), h('span', { text: label }));
    }
    return button;
  }

  function proxyProviderRow(provider) {
    const name = provider?.name || '';
    const members = Array.isArray(provider?.proxies) ? provider.proxies : [];
    const meta = [`${formatNumber(members.length)} 个节点`];
    const updated = formatUpdatedAt(provider?.updatedAt);
    meta.push(`上次更新 ${updated || '未记录（内置/兼容源）'}`);
    const expected = provider?.expectedStatus != null && String(provider.expectedStatus) !== '' ? String(provider.expectedStatus) : '';
    if (expected) meta.push(`期望状态码 ${expected}`);
    let testHost = '';
    try {
      if (provider?.testUrl) testHost = new URL(provider.testUrl).host;
    } catch {}
    if (testHost) meta.push(`测试站 ${testHost}`);
    const subscription = subscriptionText(provider?.subscriptionInfo);
    if (subscription) meta.push(subscription);
    return h(
      'div',
      { class: 'provider-row', dataset: { providerRow: name } },
      h(
        'div',
        { class: 'provider-main' },
        h(
          'div',
          { class: 'provider-title' },
          h('span', { class: 'provider-name', text: name, title: name }),
          name === 'default' ? h('span', { class: 'tool-chip provider-default-chip', text: '内置' }) : null,
          provider?.vehicleType
            ? h('span', { class: 'tool-chip', text: provider.vehicleType, title: `vehicleType: ${provider.vehicleType}` })
            : null,
        ),
        h('div', { class: 'provider-meta', text: meta.join(' · '), title: meta.join('\n') }),
      ),
      h(
        'div',
        { class: 'provider-actions' },
        providerButton('proxy', name, 'health', '健康检查', 'activity'),
        providerButton('proxy', name, 'update', '更新', 'download'),
      ),
    );
  }

  function ruleProviderRow(provider) {
    const name = provider?.name || '';
    const meta = [`${formatNumber(Number(provider?.ruleCount) || 0)} 条规则`];
    const updated = formatUpdatedAt(provider?.updatedAt);
    meta.push(`上次更新 ${updated || '未记录'}`);
    if (provider?.expectedStatus != null && String(provider.expectedStatus) !== '') {
      meta.push(`期望状态码 ${provider.expectedStatus}`);
    }
    return h(
      'div',
      { class: 'provider-row', dataset: { providerRow: name } },
      h(
        'div',
        { class: 'provider-main' },
        h(
          'div',
          { class: 'provider-title' },
          h('span', { class: 'provider-name', text: name, title: name }),
          provider?.behavior ? h('span', { class: 'tool-chip', text: provider.behavior }) : null,
          provider?.format ? h('span', { class: 'tool-chip', text: provider.format }) : null,
        ),
        h('div', { class: 'provider-meta', text: meta.join(' · '), title: meta.join('\n') }),
      ),
      h(
        'div',
        { class: 'provider-actions' },
        providerButton('rule', name, 'update', '更新', 'download'),
      ),
    );
  }

  function renderProxyProviders() {
    const list = Object.values(proxyProviders).filter(
      (provider) => provider && provider.name,
    );
    refs.proxyProvidersCount.textContent = formatNumber(list.length);
    if (proxyProvidersError) {
      refs.proxyProviders.replaceChildren(
        h('div', { class: 'geo-empty', text: proxyProvidersError }),
      );
      return;
    }
    if (list.length === 0) {
      refs.proxyProviders.replaceChildren(
        h('div', { class: 'geo-empty', text: '没有代理提供者。' }),
      );
      return;
    }
    refs.proxyProviders.replaceChildren(...list.map(proxyProviderRow));
  }

  function renderRuleProviders() {
    const list = Object.values(ruleProviders).filter(
      (provider) => provider && provider.name,
    );
    refs.ruleProvidersCount.textContent = formatNumber(list.length);
    if (ruleProvidersError) {
      refs.ruleProviders.replaceChildren(
        h('div', { class: 'geo-empty', text: ruleProvidersError }),
      );
      return;
    }
    if (list.length === 0) {
      refs.ruleProviders.replaceChildren(
        h('div', { class: 'geo-empty', text: '没有规则提供者。' }),
      );
      return;
    }
    refs.ruleProviders.replaceChildren(...list.map(ruleProviderRow));
  }

  async function loadProviders({ quiet = false } = {}) {
    if (providersLoading || destroyed) return;
    providersLoading = true;
    try {
      const [proxyResult, ruleResult] = await Promise.allSettled([
        ctx.api.proxyProviders({ timeout: 15_000 }),
        ctx.api.ruleProviders({ timeout: 15_000 }),
      ]);
      if (proxyResult.status === 'fulfilled') {
        proxyProviders = proxyResult.value || {};
        proxyProvidersError = '';
      } else {
        proxyProvidersError = proxyResult.reason?.message || '无法读取代理提供者。';
      }
      if (ruleResult.status === 'fulfilled') {
        ruleProviders = ruleResult.value || {};
        ruleProvidersError = '';
      } else {
        ruleProvidersError = ruleResult.reason?.message || '无法读取规则提供者。';
      }
      cachedToolsProviders = { proxy: proxyProviders, rules: ruleProviders };
      if (!destroyed) {
        const run = () => {
          if (destroyed) return;
          renderProxyProviders();
          renderRuleProviders();
        };
        if (!ctx.deferDuringTransition?.(run, 'tools:providers')) run();
      }
      if (!quiet) {
        if (proxyResult.status === 'rejected' && !isAbortError(proxyResult.reason)) {
          toast(proxyProvidersError, 'error');
        }
        if (ruleResult.status === 'rejected' && !isAbortError(ruleResult.reason)) {
          toast(ruleProvidersError, 'error');
        }
      }
    } finally {
      providersLoading = false;
    }
  }

  async function updateProvider(kind, name) {
    const busyKey = `update:${kind}:${name}`;
    if (providerBusy.has(busyKey)) return;
    providerBusy.add(busyKey);
    renderProxyProviders();
    renderRuleProviders();
    try {
      if (kind === 'proxy') {
        await ctx.api.updateProxyProvider(name, { timeout: 180_000 });
      } else {
        await ctx.api.updateRuleProvider(name, { timeout: 180_000 });
      }
      if (!destroyed) {
        toast('提供者已更新。', 'success');
        await loadProviders({ quiet: true });
      }
    } catch (error) {
      if (!destroyed && !isAbortError(error)) {
        toast(error?.message || '提供者更新失败。', 'error');
      }
    } finally {
      providerBusy.delete(busyKey);
      if (!destroyed) {
        const run = () => {
          if (destroyed) return;
          renderProxyProviders();
          renderRuleProviders();
        };
        if (!ctx.deferDuringTransition?.(run, 'tools:providers')) run();
      }
    }
  }

  async function healthCheckProvider(name) {
    const busyKey = `health:proxy:${name}`;
    if (providerBusy.has(busyKey)) return;
    providerBusy.add(busyKey);
    renderProxyProviders();
    try {
      await ctx.api.healthCheckProxyProvider(name, { timeout: 180_000 });
      if (!destroyed) {
        toast('健康检查已触发。', 'success');
        await loadProviders({ quiet: true });
      }
    } catch (error) {
      if (!destroyed && !isAbortError(error)) {
        toast(error?.message || '健康检查失败。', 'error');
      }
    } finally {
      providerBusy.delete(busyKey);
      if (!destroyed) renderProxyProviders();
    }
  }

  function splitPrimaryGroup(proxies, mode) {
    const groups = visibleProxyGroups(proxies, mode);
    if (String(mode || '').toLowerCase() === 'global') {
      const global = groups.find((g) => g.name === 'GLOBAL');
      if (global) return global;
    }
    return (
      groups.find((g) => /proxy/i.test(g.name)) ||
      groups.find((g) => g.type === 'Selector') ||
      groups[0] ||
      null
    );
  }

  function splitGroupFor(site) {
    if (splitMode === 'global') return splitPrimaryGroup(splitProxies, splitMode);
    const groups = Object.values(splitProxies).filter(
      (group) => Array.isArray(group?.all) && !group.hidden && group.name !== 'GLOBAL',
    );
    const names = [...(site.groups || []), ...SPLIT_FALLBACK_GROUPS];
    for (const name of names) {
      const group = groups.find((g) => String(g.name).toLowerCase() === String(name).toLowerCase());
      if (group) return group;
    }
    return splitPrimaryGroup(splitProxies, splitMode);
  }

  function splitTargetFor(site) {
    if (!splitLoaded || Object.keys(splitProxies).length === 0) return '';
    if (splitMode === 'direct') return splitProxies.DIRECT ? 'DIRECT' : '';
    const group = splitGroupFor(site);
    let name = group?.now || '';
    const seen = new Set();
    while (name && splitProxies[name]?.all && !seen.has(name) && seen.size < 8) {
      seen.add(name);
      name = splitProxies[name].now || '';
    }
    if (!name || !splitProxies[name] || Array.isArray(splitProxies[name].all)) return '';
    return name;
  }

  function renderSplitList() {
    const visible = SPLIT_SITES.filter(
      (site) => splitCat === 'all' || site.category === splitCat,
    );
    let directCount = 0;
    let proxyCount = 0;
    const rows = visible.map((site) => {
      const group = splitGroupFor(site);
      const target = splitTargetFor(site);
      const route = !target
        ? { label: '未匹配', tone: 'unknown' }
        : ['DIRECT', 'PASS', 'COMPATIBLE'].includes(target.toUpperCase())
          ? { label: '直连', tone: 'direct' }
          : { label: '代理', tone: 'proxy' };
      if (route.tone === 'direct') directCount += 1;
      else if (route.tone === 'proxy') proxyCount += 1;
      return h(
        'div',
        { class: 'split-test-row' },
        h('span', { class: `split-test-dot ${route.tone}` }),
        h('span', { class: 'split-test-site', text: site.name, title: site.host }),
        h('span', {
          class: `split-test-category ${site.category.includes('国内') ? 'domestic' : 'foreign'}`,
          text: site.category,
        }),
        h('span', { class: 'split-test-group', text: group?.name || '未匹配', title: group?.name || '' }),
        h('span', { class: `split-test-route ${route.tone}`, text: route.label }),
        h('span', { class: 'split-test-node', text: target ? displayNameFor(target) : '—', title: target || '' }),
      );
    });
    refs.splitMeta.textContent = splitLoaded
      ? `显示 ${rows.length} 个网站 · 直连 ${directCount} · 代理 ${proxyCount}`
      : '正在加载…';
    if (rows.length === 0) {
      refs.splitList.replaceChildren(h('div', { class: 'geo-empty', text: '没有匹配的网站。' }));
      return;
    }
    refs.splitList.replaceChildren(...rows);
  }

  async function loadSplit({ manual = false } = {}) {
    if (splitLoading || destroyed) return;
    splitLoading = true;
    if (manual) setButtonBusy(refs.splitRefresh, true, '刷新中…');
    try {
      const [proxyResult, configResult] = await Promise.allSettled([
        fetchShared('proxies', () => ctx.api.proxies({ timeout: 10_000 }), { ttl: 2000 }),
        fetchShared('configs', () => ctx.api.configs({ timeout: 10_000 }), { ttl: 5000 }),
      ]);
      if (proxyResult.status === 'rejected') throw proxyResult.reason;
      splitProxies = proxyResult.value || {};
      if (configResult.status === 'fulfilled') {
        splitMode = String(configResult.value?.mode || 'rule').toLowerCase();
      }
      splitLoaded = true;
      cachedToolsSplit = { proxies: splitProxies, mode: splitMode };
      if (!destroyed) {
        const run = () => {
          if (!destroyed) renderSplitList();
        };
        if (!ctx.deferDuringTransition?.(run, 'tools:split')) run();
      }
      if (manual && !destroyed) toast('分流信息已刷新。', 'success', { duration: 1800 });
    } catch (error) {
      if (!destroyed && !isAbortError(error)) {
        refs.splitMeta.textContent = '加载失败';
        if (manual) toast(error?.message || '无法读取分流信息。', 'error');
      }
    } finally {
      splitLoading = false;
      if (!destroyed && refs.splitRefresh.disabled) setButtonBusy(refs.splitRefresh, false);
    }
  }

  async function testAllGroups(button) {
    const groups = await ctx.api.proxies({ timeout: 10_000 });
    const list = Object.values(groups ?? {}).filter(
      (group) => Array.isArray(group?.all) && !group.hidden && group.name !== 'GLOBAL',
    );
    if (list.length === 0) {
      toast('没有可测试的代理组。', 'info');
      return;
    }
    setButtonBusy(button, true, '测速中…');
    let succeeded = 0;
    let failed = 0;
    try {
      for (const group of list) {
        if (destroyed) return;
        try {
          await ctx.api.groupDelay(group.name, {
            url: testUrlFor(group),
          });
          succeeded += 1;
        } catch (error) {
          if (!isAbortError(error)) failed += 1;
        }
      }
      toast(
        `已测试 ${succeeded} 个代理组${failed ? `，${failed} 个失败` : ''}。`,
        failed ? 'error' : 'success',
      );
    } finally {
      if (!destroyed) setButtonBusy(button, false);
    }
  }

  async function runAction(button, action) {
    const name = button.dataset.action;
    if (button.disabled) return;
    try {
      if (name === 'test-all') {
        await testAllGroups(button);
        return;
      }
      if (name === 'close-all') {
        const ok = await confirmDialog({
          title: '关闭全部连接',
          message: '确定关闭核心当前处理的所有活跃连接吗？',
          confirmLabel: '全部关闭',
          danger: true,
        });
        if (!ok) return;
        setButtonBusy(button, true, '正在关闭…');
        await ctx.api.closeAllConnections();
        toast('已关闭全部连接。', 'success');
        return;
      }
      if (name === 'reload-config') {
        const ok = await confirmDialog({
          title: '重载配置',
          message: '重新加载当前生效的配置？除非新配置发生变化，否则现有连接会保留。',
          confirmLabel: '重载',
        });
        if (!ok) return;
        setButtonBusy(button, true, '重载中…');
        await ctx.api.reloadConfig();
        toast('配置已重载。', 'success');
        return;
      }
      if (name === 'flush-dns') {
        setButtonBusy(button, true, '清理中…');
        await ctx.api.flushDns();
        toast('DNS 缓存已清空。', 'success');
        return;
      }
      if (name === 'flush-fakeip') {
        setButtonBusy(button, true, '清理中…');
        await ctx.api.flushFakeIp();
        toast('Fake-IP 缓存已清空。', 'success');
        return;
      }
      if (name === 'test-version') {
        const version = await ctx.api.version({ timeout: 8000 });
        renderVersion(version);
        toast(
          version?.version ? `核心版本 v${String(version.version).replace(/^v/, '')}。` : '核心已响应。',
          'success',
        );
      }
    } catch (error) {
      if (!isAbortError(error)) {
        toast(error?.message || '操作失败。', 'error');
      }
    } finally {
      if (!destroyed && button.disabled && !['test-all'].includes(name)) {
        setButtonBusy(button, false);
      }
    }
  }

  function buildActions() {
    refs.actions.append(
      actionRow('test-all', 'activity', '测试全部代理组', '对每个代理组执行延迟测试。'),
      actionRow('flush-dns', 'refresh', '清空 DNS 缓存', '清除核心保存的 DNS 缓存。'),
      actionRow('flush-fakeip', 'globe', '清空 Fake-IP 缓存', '清除当前内存中的 Fake-IP 映射。'),
      actionRow('close-all', 'trash', '关闭全部连接', '立即断开全部活跃连接。'),
      actionRow('reload-config', 'file', '重载配置', '让独立运行的核心重新加载当前配置。'),
      actionRow('test-version', 'shield', '检查核心版本', '调用 /version 并显示核心构建版本。'),
    );
  }

  refs.changeConnection.addEventListener('click', () => ctx.openConnection());
  refs.themeOptions.addEventListener('click', (event) => {
    const button = event.target.closest('[data-theme-mode]');
    if (!button) return;
    ctx.setThemeMode(button.dataset.themeMode);
    renderTheme();
  });
  refs.testUrlForm.addEventListener('submit', (event) => {
    event.preventDefault();
    try {
      const value = normalizeTestUrl(refs.testUrlInput.value);
      ctx.setTestUrl(value);
      renderTestUrl();
      toast(
        value ? '测速链接已保存。' : '已恢复默认测速链接。',
        'success',
      );
    } catch (error) {
      toast(error?.message || '测速链接无效。', 'error');
      refs.testUrlInput.focus();
    }
  });
  refs.testUrlReset.addEventListener('click', () => {
    ctx.setTestUrl('');
    renderTestUrl();
    toast('已恢复默认测速链接。', 'success');
  });
  refs.dnsForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (refs.dnsSubmit.disabled) return;
    const name = refs.dnsName.value.trim().replace(/\.$/, '');
    if (!name) {
      toast('请输入要查询的域名。', 'error');
      refs.dnsName.focus();
      return;
    }
    const type = refs.dnsType.value;
    const provider = DNS_PROVIDERS[refs.dnsServer.value] || DNS_PROVIDERS.core;
    setButtonBusy(refs.dnsSubmit, true, '查询中…');
    refs.dnsResult.hidden = true;
    try {
      const result = provider.url
        ? await dohQuery(provider, name, type)
        : await ctx.api.dnsQuery(name, type, { timeout: 10_000 });
      if (!destroyed) renderDnsResult(result);
    } catch (error) {
      if (!destroyed && !isAbortError(error)) {
        toast(error?.message || 'DNS 查询失败。', 'error');
      }
    } finally {
      if (!destroyed) setButtonBusy(refs.dnsSubmit, false);
    }
  });
  refs.geoUpdate.addEventListener('click', async () => {
    if (refs.geoUpdate.disabled) return;
    const ok = await confirmDialog({
      title: '更新 Geo 资源',
      message: '将从配置的 geox-url 下载并替换 Geo 数据库，更新完成后核心会重新加载配置。继续吗？',
      confirmLabel: '更新',
    });
    if (!ok || destroyed) return;
    setButtonBusy(refs.geoUpdate, true, '更新中…');
    try {
      await ctx.api.updateGeo({ timeout: 180_000 });
      if (!destroyed) {
        toast('Geo 资源已更新。', 'success');
        loadGeo();
      }
    } catch (error) {
      if (!destroyed && !isAbortError(error)) {
        toast(error?.message || '更新 Geo 资源失败。', 'error');
      }
    } finally {
      if (!destroyed) setButtonBusy(refs.geoUpdate, false);
    }
  });
  refs.actions.addEventListener('click', (event) => {
    const button = event.target.closest('[data-action]');
    if (button) runAction(button, button.dataset.action);
  });
  refs.providersRefresh.addEventListener('click', () => loadProviders());
  refs.proxyProviders.addEventListener('click', (event) => {
    const button = event.target.closest('[data-provider-action]');
    if (!button) return;
    const action = button.dataset.providerAction;
    const name = button.dataset.providerName;
    if (action === 'update') updateProvider('proxy', name);
    else if (action === 'health') healthCheckProvider(name);
  });
  refs.ruleProviders.addEventListener('click', (event) => {
    const button = event.target.closest('[data-provider-action]');
    if (!button) return;
    if (button.dataset.providerAction === 'update') {
      updateProvider('rule', button.dataset.providerName);
    }
  });
  refs.splitRefresh.addEventListener('click', () => loadSplit({ manual: true }));
  refs.splitFilters.addEventListener('click', (event) => {
    const button = event.target.closest('[data-split-cat]');
    if (!button) return;
    splitCat = button.dataset.splitCat;
    for (const chip of refs.splitFilters.querySelectorAll('[data-split-cat]')) {
      chip.classList.toggle('active', chip === button);
    }
    renderSplitList();
  });

  buildActions();
  renderConnection();
  renderTheme();
  renderVersion(ctx.version);
  renderTestUrl();
  const initialSplitProxies = cachedToolsSplit?.proxies || readCache('proxies');
  if (initialSplitProxies) {
    splitProxies = initialSplitProxies;
    splitMode = cachedToolsSplit?.mode || 'rule';
    splitLoaded = true;
    renderSplitList();
  }
  if (cachedToolsProviders) {
    proxyProviders = cachedToolsProviders.proxy;
    ruleProviders = cachedToolsProviders.rules;
    renderProxyProviders();
    renderRuleProviders();
  }
  loadGeo();
  if (geoConfigs) renderGeo();
  loadProviders();
  loadSplit();

  (async () => {
    try {
      const version = await ctx.api.version({ timeout: 8000 });
      if (!destroyed) {
        renderVersion(version);
        renderConnection();
      }
    } catch (error) {
      if (!destroyed && !isAbortError(error)) renderVersion(null);
    }
  })();

  // Runtime hot-patch settings (PATCH /configs with server read-back verification).
  const rtRefs = {
    ipv6: container.querySelector('#tool-rt-ipv6'),
    tcp: container.querySelector('#tool-rt-tcp'),
    logLevel: container.querySelector('#tool-rt-loglevel'),
    delayChip: container.querySelector('#tool-rt-delay-chip'),
    refresh: container.querySelector('#tool-rt-refresh'),
  };
  let rtState = null;
  let rtLoading = false;
  const rtChains = new Map();

  function setToggleVisual(el, on) {
    if (!el) return;
    el.classList.toggle('on', Boolean(on));
    el.setAttribute('aria-checked', String(Boolean(on)));
  }

  function syncRtDisabled() {
    const busy = rtLoading || rtChains.size > 0;
    if (rtRefs.ipv6) rtRefs.ipv6.disabled = busy;
    if (rtRefs.tcp) rtRefs.tcp.disabled = busy;
    if (rtRefs.logLevel) rtRefs.logLevel.disabled = busy;
    if (rtRefs.refresh) rtRefs.refresh.disabled = rtLoading;
  }

  function renderRtControls(cfg) {
    if (!cfg || typeof cfg !== 'object') return;
    setToggleVisual(rtRefs.ipv6, Boolean(cfg['ipv6']));
    setToggleVisual(rtRefs.tcp, Boolean(cfg['tcp-concurrent']));
    if (rtRefs.logLevel && cfg['log-level']) rtRefs.logLevel.value = String(cfg['log-level']);
    if (rtRefs.delayChip) rtRefs.delayChip.textContent = `${cfg['unified-delay'] ? '开启' : '关闭'} · 只读`;
    rtState = cfg;
    const meta = menuHome.querySelector('[data-menu-value="runtime"]');
    if (meta && cfg['log-level']) meta.textContent = String(cfg['log-level']);
    syncRtDisabled();
  }

  async function loadRtState(manual = false) {
    if (rtLoading || destroyed) return;
    rtLoading = true;
    syncRtDisabled();
    if (manual && rtRefs.refresh) setButtonBusy(rtRefs.refresh, true, '刷新中…');
    try {
      const cfg = await ctx.api.configs({ timeout: 8000 });
      writeCache('configs', cfg);
      renderRtControls(cfg);
      if (manual) toast('已读取核心当前运行参数。', 'success', { duration: 1800 });
    } catch (error) {
      if (!destroyed && !isAbortError(error)) {
        toast(error?.message || '读取运行参数失败。', 'error');
      }
    } finally {
      rtLoading = false;
      if (rtRefs.refresh && manual) setButtonBusy(rtRefs.refresh, false);
      syncRtDisabled();
    }
  }

  function patchRt(key, value, label, formatVal) {
    if (destroyed) return;
    // Serialize writes per field so rapid clicks/changes are never silently dropped.
    const prev = rtChains.get(key) || Promise.resolve();
    const next = prev.then(async () => {
      if (destroyed) return;
      try {
        await ctx.api.patchConfigs({ [key]: value }, { timeout: 10_000 });
        const cfg = await ctx.api.configs({ timeout: 10_000 });
        writeCache('configs', cfg);
        renderRtControls(cfg);
        if (destroyed) return;
        const actual = cfg?.[key];
        if (actual === value) {
          toast(`已热更新${label}：${formatVal(value)}`, 'success', { duration: 2000 });
        } else {
          toast(`${label}：核心未应用该值（当前为 ${formatVal(actual)}），已按真实状态显示。`, 'info', { duration: 3000 });
        }
      } catch (error) {
        if (!destroyed && !isAbortError(error)) {
          toast(error?.message || `更新${label}失败。`, 'error');
          try {
            const cfg = await ctx.api.configs({ timeout: 6000 });
            renderRtControls(cfg);
          } catch {}
        }
      }
    });
    rtChains.set(key, next);
    syncRtDisabled();
    next.finally(() => {
      if (rtChains.get(key) === next) {
        rtChains.delete(key);
        if (!destroyed) syncRtDisabled();
      }
    });
  }

  rtRefs.ipv6?.addEventListener('click', () => {
    const next = !rtRefs.ipv6.classList.contains('on');
    setToggleVisual(rtRefs.ipv6, next);
    patchRt('ipv6', next, ' IPv6 支持', (v) => (v ? '开启' : '关闭'));
  });
  rtRefs.tcp?.addEventListener('click', () => {
    const next = !rtRefs.tcp.classList.contains('on');
    setToggleVisual(rtRefs.tcp, next);
    patchRt('tcp-concurrent', next, ' TCP 并发连接', (v) => (v ? '开启' : '关闭'));
  });
  rtRefs.logLevel?.addEventListener('change', () => {
    const val = String(rtRefs.logLevel.value || 'warning');
    patchRt('log-level', val, ' 日志等级', (v) => String(v));
  });
  rtRefs.refresh?.addEventListener('click', () => loadRtState(true));

  // Reorganize Tools into grouped menu list + dedicated detail sub-views (preserving bound card DOM).
  const MENU_GROUPS = [
    {
      title: '规则与网络',
      items: [
        { key: 'rules', title: '规则列表', icon: 'route', desc: '查看与搜索分流规则，启用或禁用规则' },
        { key: 'split', title: '网站分流检测', icon: 'globe', desc: '核对国内外与 AI 网站的出口方向' },
        { key: 'dns', title: 'DNS 查询', icon: 'search', desc: '查询域名 A、AAAA、CNAME 等记录解析' },
      ],
    },
    {
      title: '核心与资源',
      items: [
        { key: 'geo', title: 'Geo 资源更新', icon: 'layers', desc: 'GeoIP 与 GeoSite 数据库更新管理' },
        { key: 'providers', title: '提供者管理', icon: 'download', desc: '代理提供者与规则提供者的更新与测速' },
        { key: 'actions', title: '快捷操作', icon: 'bolt', desc: '全局测速、连接清理与缓存维护' },
        { key: 'runtime', title: '核心运行参数', icon: 'sliders', desc: 'IPv6、TCP 并发与日志等级热调整' },
      ],
    },
    {
      title: '系统与外观',
      items: [
        { key: 'appearance', title: '外观与测速设置', icon: 'sun', desc: '切换主题模式与自定义延迟测速链接' },
        { key: 'connection', title: '核心连接', icon: 'wifi', desc: '管理 API 地址、密钥与连接状态' },
        { key: 'about', title: '关于面板', icon: 'info', desc: '项目版本信息、参考链接与面板说明' },
      ],
    },
  ];

  const DETAIL_MAP = {
    rules: { title: '规则列表', selectors: [] },
    split: { title: '网站分流检测', selectors: ['#tool-split'] },
    dns: { title: 'DNS 查询', selectors: ['#tool-card-dns'] },
    geo: { title: 'Geo 资源更新', selectors: ['#tool-card-geo'] },
    providers: { title: '提供者管理', selectors: ['#tool-providers'] },
    actions: { title: '快捷操作', selectors: ['#tool-card-actions'] },
    runtime: { title: '核心运行参数', selectors: ['#tool-card-runtime'] },
    appearance: { title: '外观与测速设置', selectors: ['#tool-card-appearance', '#tool-card-testurl'] },
    connection: { title: '核心连接', selectors: ['#tool-card-connection'] },
    about: { title: '关于面板', selectors: ['#tool-card-about'] },
  };
  const VALID_MENU_TOOLS = new Set(Object.keys(DETAIL_MAP));

  const menuHome = h('div', { class: 'tools-menu-home' });
  for (const group of MENU_GROUPS) {
    const rows = group.items.map((item) =>
      h(
        'button',
        { class: 'tools-menu-row', type: 'button', dataset: { toolsMenu: item.key } },
        h('span', { class: 'tools-menu-icon', html: icon(item.icon, 20) }),
        h(
          'span',
          { class: 'tools-menu-copy' },
          h('span', { class: 'tools-menu-title', text: item.title }),
          h('span', { class: 'tools-menu-desc', text: item.desc }),
        ),
        h('span', { class: 'tools-menu-value', dataset: { menuValue: item.key }, text: '' }),
        h('span', { class: 'tools-menu-chevron', html: icon('chevronRight', 17) }),
      ),
    );
    menuHome.append(
      h(
        'section',
        { class: 'tools-menu-group card' },
        h('div', { class: 'tools-menu-group-title', text: group.title }),
        h('div', { class: 'tools-menu-list' }, ...rows),
      ),
    );
  }

  const detailViews = new Map();
  let rulesHost = null;
  let rulesCleanup = null;

  for (const [key, def] of Object.entries(DETAIL_MAP)) {
    const body = h('div', { class: 'tools-detail-body' });
    for (const sel of def.selectors) {
      const cardEl = container.querySelector(sel);
      if (cardEl) body.append(cardEl);
    }
    if (key === 'rules') {
      rulesHost = h('div', { class: 'tools-rules-host' });
      body.append(rulesHost);
    }
    const backBtn = h('button', {
      class: 'tools-back-btn',
      type: 'button',
      html: `${icon('chevronLeft', 16)}<span>返回工具</span>`,
    });
    backBtn.addEventListener('click', () => openToolMenu(null));
    const view = h(
      'div',
      { class: 'tools-detail', dataset: { toolsDetail: key }, hidden: 'hidden' },
      h(
        'div',
        { class: 'tools-detail-bar' },
        backBtn,
        h(
          'span',
          { class: 'tools-breadcrumb' },
          h('span', { class: 'tools-crumb-root', text: '工具 / ' }),
          h('strong', { text: def.title }),
        ),
      ),
      body,
    );
    view.hidden = true;
    detailViews.set(key, view);
  }

  // Remove now-empty original tools-grid wrapper after moving all section cards.
  const originalGrid = container.querySelector('.tools-grid');
  originalGrid?.remove();
  container.append(menuHome, ...detailViews.values());

  let activeToolKey = null;

  function syncMenuMeta() {
    const themeMeta = menuHome.querySelector('[data-menu-value="appearance"]');
    if (themeMeta) themeMeta.textContent = refs.themeLabel.textContent || '';
    const connMeta = menuHome.querySelector('[data-menu-value="connection"]');
    if (connMeta) connMeta.textContent = apiDisplay(ctx.apiBase);
  }

  function currentToolFromHash() {
    const hash = location.hash || '';
    const path = hash.replace(/^#\/?/, '').split('?')[0];
    if (path !== 'tools') return null;
    const tool = new URLSearchParams(hash.split('?')[1] || '').get('tool');
    return VALID_MENU_TOOLS.has(tool) ? tool : null;
  }

  function applyToolView(toolKey) {
    const next = VALID_MENU_TOOLS.has(toolKey) ? toolKey : null;
    if (activeToolKey === 'rules' && next !== 'rules') {
      rulesCleanup?.();
      rulesCleanup = null;
      if (rulesHost) rulesHost.replaceChildren();
    }
    activeToolKey = next;
    menuHome.hidden = next !== null;
    for (const [key, el] of detailViews) el.hidden = key !== next;
    if (next === 'rules' && !rulesCleanup && rulesHost && !destroyed) {
      rulesCleanup = renderRules(rulesHost, ctx) || null;
    }
    if (next === 'runtime' && !destroyed) {
      loadRtState(false);
    }
    syncMenuMeta();
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function openToolMenu(toolKey, replace = false) {
    const valid = VALID_MENU_TOOLS.has(toolKey) ? toolKey : null;
    const targetHash = valid ? `#/tools?tool=${valid}` : '#/tools';
    if (location.hash === targetHash) {
      applyToolView(valid);
      return;
    }
    if (replace) history.replaceState(null, '', targetHash);
    else history.pushState(null, '', targetHash);
    applyToolView(valid);
  }

  function onToolsHashChange() {
    const path = (location.hash || '').replace(/^#\/?/, '').split('?')[0];
    if (path !== 'tools' || destroyed) return;
    applyToolView(currentToolFromHash());
  }

  menuHome.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-tools-menu]');
    if (btn) openToolMenu(btn.dataset.toolsMenu);
  });
  window.addEventListener('hashchange', onToolsHashChange);
  window.addEventListener('popstate', onToolsHashChange);

  renderRtControls(geoConfigs || readCache('configs'));
  applyToolView(currentToolFromHash());

  return () => {
    destroyed = true;
    window.removeEventListener('hashchange', onToolsHashChange);
    window.removeEventListener('popstate', onToolsHashChange);
    rulesCleanup?.();
    rulesCleanup = null;
  };
}
