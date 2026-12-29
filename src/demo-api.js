import { ClashApi, ApiError } from './api.js?v=2026122809';
import { DEMO_CITIES } from './demo-data.js?v=2026122901';

const BYTES = (value) => Math.round(value);
const iso = (millis = Date.now()) => new Date(millis).toISOString();

function delayHistory(delay, anchor = Date.now(), count = 3) {
  return Array.from({ length: count }, (_, index) => ({
    time: iso(anchor - (count - index) * 60_000),
    delay,
  }));
}

function lastDelay(proxy) {
  if (!Array.isArray(proxy?.history) || proxy.history.length === 0) return null;
  const value = Number(proxy.history[proxy.history.length - 1]?.delay);
  return Number.isFinite(value) ? value : null;
}

function leafProxy({ name, type, delay, provider = 'Demo-Cities' }) {
  return {
    name,
    type,
    udp: true,
    uot: false,
    xudp: false,
    tfo: false,
    mptcp: false,
    smux: false,
    interface: '',
    'routing-mark': 0,
    'provider-name': provider,
    'dialer-proxy': '',
    alive: true,
    history: delayHistory(delay),
    extra: {},
    id: '',
  };
}

function selectorProxy({
  name,
  type,
  now,
  members,
  icon = '',
  hidden = false,
}) {
  return {
    name,
    type,
    udp: true,
    uot: false,
    xudp: false,
    tfo: false,
    mptcp: false,
    smux: false,
    interface: '',
    'routing-mark': 0,
    'provider-name': '',
    'dialer-proxy': '',
    alive: true,
    history: [],
    extra: {},
    now,
    all: members,
    testUrl: 'https://www.gstatic.com/generate_204',
    hidden,
    icon,
    emptyFallback: false,
  };
}

function demoTickNumber(type) {
  const raw = String(type ?? 'A').toUpperCase();
  if (/^\d+$/.test(raw)) return Number(raw);
  return {
    A: 1, NS: 2, CNAME: 5, SOA: 6, PTR: 12, MX: 15, TXT: 16,
    AAAA: 28, SRV: 33, HTTPS: 65, ANY: 255,
  }[raw] ?? 1;
}

function demoDnsAnswer(name, type) {
  const cleanName = String(name || 'example.com').trim() || 'example.com';
  const typeNumber = demoTickNumber(type);
  let data = '203.0.113.88';
  if (typeNumber === 28) data = '2001:db8::88';
  else if (typeNumber === 5) data = `${cleanName}.demo.invalid.`;
  else if (typeNumber === 16) data = '"v=demo-online-preview"';
  else if (typeNumber === 15) data = '10 mail.demo.invalid.';
  else if (typeNumber === 2) data = 'ns1.demo.invalid.';
  else if (typeNumber === 6) data = 'ns1.demo.invalid. hostmaster.demo.invalid. 2026122901 3600 600 86400 300';
  else if (typeNumber === 12) data = 'demo.invalid.';
  else if (typeNumber === 33) data = '10 20 443 demo.invalid.';
  else if (typeNumber === 65) data = '1 . alpn=h2';
  return {
    Status: 0,
    TC: false,
    RD: true,
    RA: true,
    AD: false,
    CD: false,
    Question: [{ name: cleanName, type: typeNumber }],
    Answer: [{ name: cleanName, type: typeNumber, TTL: 300, data }],
  };
}

function jsonResponse(value) {
  return new Response(JSON.stringify(value), {
    status: 200,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

const DEMO_RULE_SEEDS = [
  ['DomainSuffix', 'google.com', 'Google'],
  ['DomainSuffix', 'youtube.com', 'YouTube'],
  ['DomainSuffix', 'openai.com', 'AI'],
  ['DomainSuffix', 'chatgpt.com', 'AI'],
  ['DomainSuffix', 'anthropic.com', 'AI'],
  ['DomainSuffix', 'github.com', 'Proxy'],
  ['DomainSuffix', 'netflix.com', 'Streaming'],
  ['DomainSuffix', 'spotify.com', 'Streaming'],
  ['DomainKeyword', 'telegram', 'Proxy'],
  ['GeoSite', 'category-ai-!cn', 'AI'],
  ['GeoSite', 'google', 'Google'],
  ['GeoSite', 'youtube', 'YouTube'],
  ['IPCIDR', '10.0.0.0/8', 'DIRECT'],
  ['IPCIDR', '172.16.0.0/12', 'DIRECT'],
  ['IPCIDR', '192.168.0.0/16', 'DIRECT'],
  ['GeoSite', 'cn', 'DIRECT'],
  ['GeoIP', 'cn', 'DIRECT'],
  ['Match', '', 'Final'],
];

const DEMO_LOG_TEMPLATES = [
  ['info', '接受 TCP 连接，来源 192.168.1.24:51244'],
  ['info', 'DNS 查询 www.youtube.com A -> 203.0.113.206'],
  ['debug', '嗅探到 TLS 服务器名称 github.com'],
  ['info', '规则 DomainSuffix 命中 youtube.com -> YouTube'],
  ['warning', '演示提示：当前为虚拟数据，不会连接真实网络'],
  ['info', '已建立 UDP 会话 203.0.113.51:443'],
  ['debug', '已刷新 TUN 数据包批次（128 个包）'],
  ['info', '健康检查 纽约 24：128 ms'],
  ['error', '连接 东京 05 超时（5000 ms，演示模拟）'],
  ['info', 'DNS 查询 audio-fa.scdn.co A -> 198.51.100.25'],
  ['info', '连接已关闭：files.slack.com:443'],
];
const LOG_LEVEL_RANK = { debug: 0, info: 1, warning: 2, error: 3, silent: 4 };

export class DemoClashApi extends ClashApi {
  constructor() {
    super({ baseUrl: 'https://demo.invalid', secret: '' });
    this.demo = true;
    this.createdAt = Date.now();
    this.lastAdvanceAt = this.createdAt;
    this.tick = 0;
    this.logIndex = 0;
    this.proxyMap = this.#buildProxies();
    this.configMap = this.#buildConfigs();
    this.ruleList = this.#buildRules();
    this.connectionList = this.#buildConnections();
    this.traffic = {
      up: 50.6 * 1024,
      down: 2.1 * 1024 * 1024,
      upTotal: 1.2 * 1024 * 1024 * 1024,
      downTotal: 8.6 * 1024 * 1024 * 1024,
    };
    this.memory = BYTES(228.8 * 1024 * 1024);
    this.proxyProviderMap = this.#buildProxyProviders();
    this.ruleProviderMap = this.#buildRuleProviders();
  }

  websocketUrl() {
    throw new Error('online demo uses polling');
  }

  #clone(value) {
    return structuredClone(value);
  }

  #nowIso(offsetMs = 0) {
    return iso(Date.now() + offsetMs);
  }

  #buildProxies() {
    const proxies = {};
    for (const [name, _code, type, delay] of DEMO_CITIES) {
      proxies[name] = leafProxy({ name, type, delay });
    }
    const allNodes = DEMO_CITIES.map(([name]) => name);
    const namesByCode = (codes) => DEMO_CITIES.filter(([, code]) => codes.has(code)).map(([name]) => name);
    const pick = (names) => names.filter((name) => proxies[name]);

    proxies.Proxy = selectorProxy({
      name: 'Proxy', type: 'Selector', now: '香港 01', members: allNodes, icon: 'globe',
    });
    proxies.Auto = selectorProxy({
      name: 'Auto', type: 'URLTest', now: '东京 05', members: allNodes, icon: 'activity',
    });
    proxies.Streaming = selectorProxy({
      name: 'Streaming',
      type: 'Selector',
      now: '新加坡 07',
      members: namesByCode(new Set(['HK', 'TW', 'JP', 'KR', 'SG', 'MY', 'TH', 'VN', 'ID', 'PH', 'AU', 'NZ', 'US', 'CA', 'GB', 'DE', 'FR'])),
      icon: 'activity',
    });
    proxies.AI = selectorProxy({
      name: 'AI',
      type: 'Selector',
      now: '纽约 24',
      members: namesByCode(new Set(['US', 'JP', 'SG', 'GB', 'DE', 'FR', 'CA', 'AU', 'IN'])),
      icon: 'bolt',
    });
    proxies.Google = selectorProxy({
      name: 'Google',
      type: 'Selector',
      now: '香港 01',
      members: pick(['香港 01', '东京 05', '新加坡 07', '纽约 24', '伦敦 39', '悉尼 37']),
      icon: 'globe',
    });
    proxies.YouTube = selectorProxy({
      name: 'YouTube',
      type: 'Selector',
      now: '香港 01',
      members: pick(['香港 01', '东京 05', '新加坡 07', '纽约 24', '首尔 06', '伦敦 39']),
      icon: 'activity',
    });
    proxies.Final = selectorProxy({
      name: 'Final', type: 'Selector', now: 'Proxy', members: ['Proxy', ...allNodes], icon: 'shield',
    });
    proxies.GLOBAL = selectorProxy({
      name: 'GLOBAL',
      type: 'Selector',
      now: 'Proxy',
      members: ['Proxy', 'Auto', 'Streaming', 'AI', 'Google', 'YouTube', 'DIRECT'],
      icon: 'shield',
      hidden: true,
    });
    proxies.DIRECT = { ...leafProxy({ name: 'DIRECT', type: 'Direct', delay: 0 }), history: [] };
    proxies.REJECT = { ...leafProxy({ name: 'REJECT', type: 'Reject', delay: 0 }), history: [] };
    return proxies;
  }

  #buildConfigs() {
    return {
      port: 0,
      'socks-port': 0,
      'redir-port': 0,
      'tproxy-port': 0,
      'mixed-port': 7890,
      'allow-lan': false,
      'bind-address': '*',
      mode: 'rule',
      'log-level': 'info',
      'lan-allowed-ips': [],
      'lan-disallowed-ips': [],
      ipv6: true,
      'unified-delay': true,
      'tcp-concurrent': true,
      'geox-url': {
        mmdb: 'https://fastly.jsdelivr.net/gh/MetaCubeX/meta-rules-dat@release/geoip.metadb',
        asn: 'https://github.com/xishang0128/geoip/releases/download/latest/GeoLite2-ASN.mmdb',
        'geo-site': 'https://fastly.jsdelivr.net/gh/MetaCubeX/meta-rules-dat@release/geosite.dat',
      },
      'geo-auto-update': true,
      'geo-update-interval': 24,
      tun: {
        enable: false,
        device: '',
        'dns-hijack': ['any:53'],
        'auto-route': true,
        'auto-detect-interface': true,
        'dns-mode': '',
        'file-descriptor': 0,
        mtu: 1500,
      },
    };
  }

  #buildRules() {
    return DEMO_RULE_SEEDS.map(([type, payload, proxy], index) => ({
      type,
      payload,
      proxy,
      index,
      extra: {
        hitCount: index === 17 ? 0 : Math.round(2400 / (index + 1)),
        missCount: Math.round(18 + index * 3),
        hitAt: index === 17 ? '' : this.#nowIso(-index * 26_000),
        disabled: false,
      },
    }));
  }

  #buildConnections() {
    const make = ({
      id, process, processPath, sourceIP, sourcePort, host, destinationIP,
      destinationPort, network, chain, rule, rulePayload, download, upload, age,
    }) => ({
      id: String(id),
      metadata: {
        network,
        type: network === 'udp' ? 'tun' : 'socks5',
        sourceIP,
        destinationIP,
        sourceGeoIP: null,
        destinationGeoIP: null,
        sourceIPASN: '',
        destinationIPASN: '',
        sourcePort: String(sourcePort),
        destinationPort: String(destinationPort),
        inboundIP: '127.0.0.1',
        inboundPort: '7890',
        inboundName: network === 'udp' ? 'tun-in' : 'mixed-in',
        inboundUser: '',
        rematchName: '',
        host,
        dnsMode: 'fake-ip',
        uid: 501,
        process,
        processPath,
        specialProxy: '',
        specialRules: '',
        remoteDestination: '',
        dscp: 0,
        sniffHost: host,
      },
      upload,
      download,
      start: iso(this.createdAt - age * 1000),
      chains: chain,
      providerChains: [],
      rule,
      rulePayload,
    });
    return [
      make({ id: 1, process: 'Chrome', processPath: '/Applications/Google Chrome.app', sourceIP: '192.168.1.24', sourcePort: 51244, host: 'www.youtube.com', destinationIP: '203.0.113.206', destinationPort: 443, network: 'tcp', chain: ['香港 01', 'YouTube'], rule: 'DomainSuffix', rulePayload: 'youtube.com', download: BYTES(4.8 * 1024 * 1024), upload: BYTES(128 * 1024), age: 96 }),
      make({ id: 2, process: 'ChatGPT', processPath: '/Applications/ChatGPT.app', sourceIP: '192.168.1.24', sourcePort: 51245, host: 'api.openai.com', destinationIP: '198.51.100.18', destinationPort: 443, network: 'tcp', chain: ['纽约 24', 'AI'], rule: 'DomainSuffix', rulePayload: 'openai.com', download: BYTES(2.1 * 1024 * 1024), upload: BYTES(260 * 1024), age: 64 }),
      make({ id: 3, process: 'Telegram', processPath: '/Applications/Telegram.app', sourceIP: '192.168.1.23', sourcePort: 51246, host: 'api.telegram.org', destinationIP: '203.0.113.51', destinationPort: 443, network: 'tcp', chain: ['东京 05', 'Auto'], rule: 'DomainKeyword', rulePayload: 'telegram', download: BYTES(3.2 * 1024 * 1024), upload: BYTES(512 * 1024), age: 42 }),
      make({ id: 4, process: 'Spotify', processPath: '/Applications/Spotify.app', sourceIP: '192.168.1.25', sourcePort: 51247, host: 'audio-fa.scdn.co', destinationIP: '198.51.100.25', destinationPort: 443, network: 'tcp', chain: ['新加坡 07', 'Streaming'], rule: 'DomainSuffix', rulePayload: 'scdn.co', download: BYTES(8.6 * 1024 * 1024), upload: BYTES(48 * 1024), age: 218 }),
      make({ id: 5, process: 'Code', processPath: '/usr/local/bin/code', sourceIP: '192.168.1.24', sourcePort: 51248, host: 'github.com', destinationIP: '203.0.113.90', destinationPort: 443, network: 'tcp', chain: ['香港 01', 'Proxy'], rule: 'DomainSuffix', rulePayload: 'github.com', download: BYTES(12.4 * 1024 * 1024), upload: BYTES(920 * 1024), age: 155 }),
      make({ id: 6, process: 'curl', processPath: '/usr/bin/curl', sourceIP: '192.168.1.30', sourcePort: 51249, host: 'api.github.com', destinationIP: '192.0.2.99', destinationPort: 443, network: 'tcp', chain: ['东京 05', 'Proxy'], rule: 'DomainSuffix', rulePayload: 'github.com', download: BYTES(680 * 1024), upload: BYTES(64 * 1024), age: 24 }),
      make({ id: 7, process: 'Quinn', processPath: '/usr/sbin/quinn', sourceIP: '192.168.1.28', sourcePort: 51250, host: 'www.google.com', destinationIP: '203.0.113.77', destinationPort: 443, network: 'udp', chain: ['香港 01', 'Google'], rule: 'GeoSite', rulePayload: 'google', download: BYTES(1.9 * 1024 * 1024), upload: BYTES(140 * 1024), age: 58 }),
      make({ id: 8, process: 'Netflix', processPath: '/Applications/Netflix.app', sourceIP: '192.168.1.31', sourcePort: 51251, host: 'www.netflix.com', destinationIP: '198.51.100.60', destinationPort: 443, network: 'tcp', chain: ['纽约 24', 'Streaming'], rule: 'DomainSuffix', rulePayload: 'netflix.com', download: BYTES(28.4 * 1024 * 1024), upload: BYTES(220 * 1024), age: 312 }),
      make({ id: 9, process: 'Slack', processPath: '/Applications/Slack.app', sourceIP: '192.168.1.22', sourcePort: 51252, host: 'files.slack.com', destinationIP: '203.0.113.112', destinationPort: 443, network: 'tcp', chain: ['伦敦 39', 'Proxy'], rule: 'DomainKeyword', rulePayload: 'slack', download: BYTES(1.4 * 1024 * 1024), upload: BYTES(310 * 1024), age: 33 }),
    ];
  }

  #buildProxyProviders() {
    const leaf = Object.values(this.proxyMap).filter(
      (proxy) => !Array.isArray(proxy.all) && !['Direct', 'Reject', 'RejectDrop', 'Pass', 'PassRule', 'Compatible'].includes(proxy.type),
    );
    return {
      'Demo-Cities': {
        name: 'Demo-Cities',
        vehicleType: 'HTTP',
        updatedAt: iso(this.createdAt - 18 * 60_000),
        testUrl: 'https://www.gstatic.com/generate_204',
        expectedStatus: '200',
        subscriptionInfo: { Upload: 0, Download: 0, Total: 0 },
        proxies: leaf.map((proxy) => ({
          name: proxy.name,
          type: proxy.type,
          alive: proxy.alive,
          history: proxy.history.map((item) => ({ ...item })),
        })),
      },
    };
  }

  #buildRuleProviders() {
    return {
      'Demo-Rules': {
        name: 'Demo-Rules',
        behavior: 'domain',
        format: 'yaml',
        ruleCount: this.ruleList.length,
        updatedAt: iso(this.createdAt - 42 * 60_000),
        expectedStatus: '200',
      },
    };
  }

  #advance() {
    const now = Date.now();
    const steps = Math.min(6, Math.floor((now - this.lastAdvanceAt) / 1000));
    if (steps <= 0) return;
    for (let i = 0; i < steps; i++) {
      this.tick += 1;
      this.traffic.up = Math.max(1024, BYTES(48_000 + 12_000 * Math.sin(this.tick / 2.4) + 5_000 * Math.sin(this.tick / 0.7)));
      this.traffic.down = Math.max(64 * 1024, BYTES(1.9 * 1024 * 1024 + 0.55 * 1024 * 1024 * Math.sin(this.tick / 3.1) + 0.15 * 1024 * 1024 * Math.cos(this.tick / 1.3)));
      this.traffic.upTotal += this.traffic.up;
      this.traffic.downTotal += this.traffic.down;
      this.memory = BYTES(228.8 * 1024 * 1024 + 6 * 1024 * 1024 * Math.sin(this.tick / 4));
      for (const item of this.connectionList) {
        item.upload += Math.round(256 + Math.random() * 900);
        item.download += Math.round(2048 + Math.random() * 12_000);
      }
    }
    this.lastAdvanceAt = now;
  }

  #snapshot() {
    return {
      connections: this.connectionList,
      uploadTotal: BYTES(this.traffic.upTotal),
      downloadTotal: BYTES(this.traffic.downTotal),
      memory: this.memory,
    };
  }

  #simulateDelay(proxy) {
    const base = lastDelay(proxy) ?? 85;
    const delay = Math.max(16, Math.round(base + (Math.random() * 18 - 9)));
    if (proxy && Array.isArray(proxy.history)) {
      proxy.history = [...proxy.history.slice(-9), { time: iso(), delay }];
    }
    return delay;
  }

  #notFound(path) {
    return new ApiError(`演示模式没有 ${path} 的虚拟数据。`, { status: 404 });
  }

  async request(path, options = {}) {
    if (options?.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const raw = String(path ?? '');
    const url = new URL(raw, 'https://demo.invalid');
    const pathname = url.pathname.replace(/\/+$/, '') || '/';
    const method = String(options?.method || 'GET').toUpperCase();
    const body = options?.body ?? {};
    const q = url.searchParams;

    if (pathname === '/version' && method === 'GET') {
      return { version: '2026.12-demo', meta: true };
    }
    if (pathname === '/configs') {
      if (method === 'GET') return this.#clone(this.configMap);
      if (method === 'PATCH') {
        for (const key of ['mode', 'allow-lan', 'mixed-port', 'ipv6', 'unified-delay', 'tcp-concurrent', 'log-level']) {
          if (Object.prototype.hasOwnProperty.call(body, key)) this.configMap[key] = body[key];
        }
        if (body.tun && typeof body.tun === 'object') this.configMap.tun = { ...this.configMap.tun, ...body.tun };
        return null;
      }
      if (method === 'PUT') return null;
    }
    if ((pathname === '/configs/geo' || pathname === '/upgrade/geo') && method === 'POST') return null;

    if (pathname === '/proxies' && method === 'GET') {
      return { proxies: this.#clone(this.proxyMap) };
    }
    if (pathname === '/group' && method === 'GET') {
      return { proxies: Object.values(this.proxyMap).filter((item) => Array.isArray(item.all)).map((item) => this.#clone(item)) };
    }
    const groupDelayMatch = pathname.match(/^\/group\/([^/]+)\/delay$/);
    if (groupDelayMatch && method === 'GET') {
      const name = decodeURIComponent(groupDelayMatch[1]);
      const group = this.proxyMap[name];
      if (!group || !Array.isArray(group.all)) throw this.#notFound(pathname);
      const delays = {};
      for (const member of group.all) {
        const node = this.proxyMap[member];
        if (node && !Array.isArray(node.all) && !['Direct', 'Reject'].includes(node.type)) {
          delays[member] = this.#simulateDelay(node);
        }
      }
      return delays;
    }
    const groupInfoMatch = pathname.match(/^\/group\/([^/]+)$/);
    if (groupInfoMatch && method === 'GET') {
      const item = this.proxyMap[decodeURIComponent(groupInfoMatch[1])];
      if (!item) throw this.#notFound(pathname);
      return this.#clone(item);
    }
    const delayMatch = pathname.match(/^\/proxies\/([^/]+)\/delay$/);
    if (delayMatch && method === 'GET') {
      const name = decodeURIComponent(delayMatch[1]);
      const item = this.proxyMap[name];
      if (!item) throw this.#notFound(pathname);
      return { delay: this.#simulateDelay(item) };
    }
    const proxyMatch = pathname.match(/^\/proxies\/([^/]+)$/);
    if (proxyMatch) {
      const name = decodeURIComponent(proxyMatch[1]);
      const item = this.proxyMap[name];
      if (!item) throw this.#notFound(pathname);
      if (method === 'GET') return this.#clone(item);
      if (method === 'PUT') {
        if (!Array.isArray(item.all) || !item.all.includes(body?.name)) {
          throw new ApiError('Selector update error: proxy not exist', { status: 400 });
        }
        item.now = body.name;
        return null;
      }
      if (method === 'DELETE') return null;
    }
    if (pathname === '/rules' && method === 'GET') {
      return { rules: this.#clone(this.ruleList) };
    }
    if (pathname === '/rules/disable' && method === 'PATCH') {
      for (const [key, disabled] of Object.entries(body || {})) {
        const index = Number(key);
        const rule = this.ruleList.find((item) => item.index === index);
        if (rule) rule.extra = { ...(rule.extra ?? {}), disabled: Boolean(disabled) };
      }
      return null;
    }
    if (pathname === '/providers/proxies' && method === 'GET') {
      return { providers: this.#clone(this.proxyProviderMap) };
    }
    if (pathname === '/providers/rules' && method === 'GET') {
      return { providers: this.#clone(this.ruleProviderMap) };
    }
    const providerMemberMatch = pathname.match(/^\/providers\/proxies\/([^/]+)\/([^/]+)\/healthcheck$/);
    if (providerMemberMatch && method === 'GET') {
      const member = decodeURIComponent(providerMemberMatch[2]);
      return { delay: this.#simulateDelay(this.proxyMap[member]) };
    }
    const providerCheckMatch = pathname.match(/^\/providers\/proxies\/([^/]+)\/healthcheck$/);
    if (providerCheckMatch && method === 'GET') return {};
    const providerUpdateMatch = pathname.match(/^\/providers\/proxies\/([^/]+)$/);
    if (providerUpdateMatch && method === 'PUT') {
      const name = decodeURIComponent(providerUpdateMatch[1]);
      if (this.proxyProviderMap[name]) this.proxyProviderMap[name].updatedAt = this.#nowIso();
      return null;
    }
    const ruleProviderUpdateMatch = pathname.match(/^\/providers\/rules\/([^/]+)$/);
    if (ruleProviderUpdateMatch && method === 'PUT') {
      const name = decodeURIComponent(ruleProviderUpdateMatch[1]);
      if (this.ruleProviderMap[name]) this.ruleProviderMap[name].updatedAt = this.#nowIso();
      return null;
    }
    if (pathname === '/connections' && method === 'GET') {
      this.#advance();
      return this.#clone(this.#snapshot());
    }
    if (pathname === '/connections' && method === 'DELETE') {
      this.connectionList = [];
      return null;
    }
    const connectionMatch = pathname.match(/^\/connections\/([^/]+)$/);
    if (connectionMatch && method === 'DELETE') {
      const id = decodeURIComponent(connectionMatch[1]);
      this.connectionList = this.connectionList.filter((item) => item.id !== id);
      return null;
    }
    if ((pathname === '/cache/dns/flush' || pathname === '/cache/fakeip/flush') && method === 'POST') return null;
    if (pathname === '/dns/query' && method === 'GET') {
      return demoDnsAnswer(q.get('name'), q.get('type'));
    }
    throw this.#notFound(pathname);
  }

  stream(path, { signal, onMessage, onOpen } = {}) {
    const raw = String(path ?? '');
    const url = new URL(raw, 'https://demo.invalid');
    const pathname = url.pathname.replace(/\/+$/, '') || '/';
    if (!['/traffic', '/memory', '/logs'].includes(pathname)) {
      return Promise.reject(new ApiError(`演示模式没有 ${pathname} 的虚拟数据流。`, { status: 404 }));
    }
    return new Promise((resolve) => {
      if (signal?.aborted) {
        resolve();
        return;
      }
      let timer = null;
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        if (timer) clearInterval(timer);
        signal?.removeEventListener('abort', finish);
        resolve();
      };
      const emitTraffic = () => {
        this.#advance();
        onMessage?.({
          up: BYTES(this.traffic.up),
          down: BYTES(this.traffic.down),
          upTotal: BYTES(this.traffic.upTotal),
          downTotal: BYTES(this.traffic.downTotal),
        });
      };
      const emitMemory = () => {
        this.#advance();
        onMessage?.({ inuse: BYTES(this.memory), oslimit: 0 });
      };
      const nextLog = () => {
        const [type, payload] = DEMO_LOG_TEMPLATES[this.logIndex % DEMO_LOG_TEMPLATES.length];
        this.logIndex += 1;
        return { type, payload };
      };
      const minimum = LOG_LEVEL_RANK[String(url.searchParams.get('level') || 'info').toLowerCase()] ?? LOG_LEVEL_RANK.info;
      const emitLog = () => {
        const entry = nextLog();
        if ((LOG_LEVEL_RANK[entry.type] ?? LOG_LEVEL_RANK.info) >= minimum) onMessage?.(entry);
      };

      onOpen?.();
      signal?.addEventListener('abort', finish, { once: true });
      if (pathname === '/traffic') {
        emitTraffic();
        timer = setInterval(emitTraffic, 1000);
      } else if (pathname === '/memory') {
        emitMemory();
        timer = setInterval(emitMemory, 1000);
      } else {
        emitLog();
        emitLog();
        emitLog();
        timer = setInterval(emitLog, 1200);
      }
    });
  }
}

export function installDemoFetch() {
  if (typeof window === 'undefined' || window.__ccDemoFetchInstalled) return;
  window.__ccDemoFetchInstalled = true;
  const originalFetch = window.fetch.bind(window);
  const demoIp = {
    ip: '203.0.113.88',
    isp: 'Virtual Demo ISP',
    org: 'AS64500 Virtual Demo ISP',
    city: 'Tokyo',
    region: 'Tokyo',
    country: 'Japan',
    country_code: 'JP',
    bogon: false,
  };
  window.fetch = (input, init) => {
    let raw = '';
    try {
      raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input?.url ?? '';
      const url = new URL(raw, location.href);
      const host = url.hostname.toLowerCase();
      if (init?.signal?.aborted) return Promise.reject(new DOMException('Aborted', 'AbortError'));
      if (host === 'api-ipv4.ip.sb' || host === 'api.ip.sb' || host === 'ipinfo.io') {
        return Promise.resolve(jsonResponse(demoIp));
      }
      if (host === 'api-ipv6.ip.sb' || host === 'v6.ipinfo.io') {
        return Promise.resolve(jsonResponse({ ...demoIp, ip: '2001:db8::88' }));
      }
      if (host === 'dns.alidns.com' || host === 'cloudflare-dns.com' || host === 'dns.google') {
        return Promise.resolve(jsonResponse(demoDnsAnswer(url.searchParams.get('name'), url.searchParams.get('type'))));
      }
    } catch {
      // Fall through to the original fetch for unexpected inputs.
    }
    return originalFetch(input, init);
  };
}
