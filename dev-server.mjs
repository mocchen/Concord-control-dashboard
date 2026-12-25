#!/usr/bin/env node
// Tiny static server for the standalone dashboard. `--mock` adds a
// Clash-compatible API with live sample data so the UI can be previewed without
// a running Concord core.

import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const hasFlag = (name) => args.includes(name);
const option = (name, fallback) => {
  const index = args.indexOf(name);
  return index >= 0 && index + 1 < args.length ? args[index + 1] : fallback;
};
const host = option('--host', '127.0.0.1');
const port = Number(option('--port', '8787'));
const mock = hasFlag('--mock');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.map': 'application/json; charset=utf-8',
};

const now = Date.now();
const iso = (millis = now) => new Date(millis).toISOString();
const bytes = (value) => Math.round(value);

function delayHistory(delay, count = 3) {
  return Array.from({ length: count }, (_, index) => ({
    time: iso(now - (count - index) * 60_000),
    delay,
  }));
}

function node(name, type, delay) {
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
    history: delayHistory(delay),
    extra: {},
    id: '',
  };
}

const nodeDefinitions = [
  ['Hong Kong 01', 'Trojan', 38],
  ['Hong Kong 02', 'Shadowsocks', 45],
  ['Hong Kong 03', 'VLESS', 52],
  ['Japan 01', 'VLESS', 68],
  ['Japan 02', 'Trojan', 74],
  ['Singapore 01', 'Hysteria2', 58],
  ['Singapore 02', 'Shadowsocks', 63],
  ['Taiwan 01', 'Shadowsocks', 41],
  ['Korea 01', 'Trojan', 49],
  ['United States 01', 'Shadowsocks', 128],
  ['United States 02', 'Vmess', 136],
  ['United States 03', 'AnyTLS', 149],
  ['United Kingdom 01', 'Trojan', 165],
  ['Germany 01', 'AnyTLS', 158],
  ['France 01', 'Shadowsocks', 171],
  ['Canada 01', 'Vmess', 156],
  ['Australia 01', 'Hysteria2', 176],
  ['Netherlands 01', 'VLESS', 162],
  ['India 01', 'Trojan', 142],
];

const proxies = Object.fromEntries(
  nodeDefinitions.map(([name, type, delay]) => [name, node(name, type, delay)]),
);

const allNodes = nodeDefinitions.map(([name]) => name);

function group(name, type, nowName, members, iconName = '') {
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
    now: nowName,
    all: members,
    testUrl: 'https://www.gstatic.com/generate_204',
    hidden: false,
    icon: iconName,
    emptyFallback: false,
  };
}

const streamingIcon =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="#2f7cf6"/><path d="m10 7 7 5-7 5Z" fill="#ffffff"/></svg>';

const asiaNodes = ['Hong Kong 01', 'Hong Kong 02', 'Japan 01', 'Japan 02', 'Singapore 01', 'Taiwan 01', 'Korea 01'];
const usNodes = ['United States 01', 'United States 02', 'United States 03'];

proxies.Proxy = group('Proxy', 'Selector', 'Hong Kong 01', allNodes, 'globe');
proxies.Auto = group('Auto', 'URLTest', 'Japan 01', [...asiaNodes, 'United States 01', 'Singapore 02'], 'activity');
proxies.Streaming = group('Streaming', 'Selector', 'Japan 02', [...asiaNodes, ...usNodes], streamingIcon);
proxies.AI = group('AI', 'Selector', 'United States 01', [...usNodes, 'Japan 01', 'Singapore 01', 'United Kingdom 01'], 'bolt');
proxies.Google = group('Google', 'Selector', 'Hong Kong 01', ['Hong Kong 01', 'Japan 01', 'United States 01'], 'globe');
proxies.YouTube = group('YouTube', 'Selector', 'Hong Kong 02', ['Hong Kong 02', 'Hong Kong 03', 'Japan 01', 'United States 02'], streamingIcon);
proxies.Final = group('Final', 'Selector', 'Proxy', ['Proxy', ...allNodes], 'shield');
proxies.GLOBAL = group('GLOBAL', 'Selector', 'Proxy', [
  'Proxy',
  'Auto',
  'Streaming',
  'AI',
  'DIRECT',
], 'shield');
proxies.GLOBAL.hidden = true;
proxies.DIRECT = { ...node('DIRECT', 'Direct', 0), history: [] };
proxies.REJECT = { ...node('REJECT', 'Reject', 0), history: [] };

const configs = {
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

const rules = [
  { type: 'DomainSuffix', payload: 'google.com', proxy: 'Google' },
  { type: 'DomainSuffix', payload: 'youtube.com', proxy: 'YouTube' },
  { type: 'DomainSuffix', payload: 'openai.com', proxy: 'AI' },
  { type: 'DomainSuffix', payload: 'chatgpt.com', proxy: 'AI' },
  { type: 'DomainSuffix', payload: 'anthropic.com', proxy: 'AI' },
  { type: 'DomainSuffix', payload: 'github.com', proxy: 'Proxy' },
  { type: 'DomainSuffix', payload: 'netflix.com', proxy: 'Streaming' },
  { type: 'DomainSuffix', payload: 'spotify.com', proxy: 'Streaming' },
  { type: 'DomainKeyword', payload: 'telegram', proxy: 'Proxy' },
  { type: 'GeoSite', payload: 'category-ai-!cn', proxy: 'AI' },
  { type: 'GeoSite', payload: 'google', proxy: 'Google' },
  { type: 'GeoSite', payload: 'youtube', proxy: 'YouTube' },
  { type: 'IPCIDR', payload: '10.0.0.0/8', proxy: 'DIRECT' },
  { type: 'IPCIDR', payload: '172.16.0.0/12', proxy: 'DIRECT' },
  { type: 'IPCIDR', payload: '192.168.0.0/16', proxy: 'DIRECT' },
  { type: 'GeoSite', payload: 'cn', proxy: 'DIRECT' },
  { type: 'GeoIP', payload: 'cn', proxy: 'DIRECT' },
  { type: 'Match', payload: '', proxy: 'Final' },
];

function connection({
  id,
  process,
  processPath,
  sourceIP,
  sourcePort,
  host,
  destinationIP,
  destinationPort,
  network,
  chain,
  rule,
  rulePayload,
  download,
  upload,
  age,
}) {
  return {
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
    start: iso(now - age * 1000),
    chains: chain,
    providerChains: [],
    rule,
    rulePayload,
  };
}

let connections = [
  connection({
    id: 1, process: 'Chrome', processPath: '/Applications/Google Chrome.app',
    sourceIP: '192.168.1.24', sourcePort: 51244, host: 'www.youtube.com',
    destinationIP: '203.0.113.206', destinationPort: 443, network: 'tcp',
    chain: ['Hong Kong 02', 'YouTube'], rule: 'DomainSuffix', rulePayload: 'youtube.com',
    download: bytes(4.8 * 1024 * 1024), upload: bytes(128 * 1024), age: 96,
  }),
  connection({
    id: 2, process: 'ChatGPT', processPath: '/Applications/ChatGPT.app',
    sourceIP: '192.168.1.24', sourcePort: 51245, host: 'api.openai.com',
    destinationIP: '198.51.100.18', destinationPort: 443, network: 'tcp',
    chain: ['United States 01', 'AI'], rule: 'DomainSuffix', rulePayload: 'openai.com',
    download: bytes(2.1 * 1024 * 1024), upload: bytes(260 * 1024), age: 64,
  }),
  connection({
    id: 3, process: 'Telegram', processPath: '/Applications/Telegram.app',
    sourceIP: '192.168.1.23', sourcePort: 51246, host: 'api.telegram.org',
    destinationIP: '203.0.113.51', destinationPort: 443, network: 'tcp',
    chain: ['Japan 01', 'Auto'], rule: 'DomainKeyword', rulePayload: 'telegram',
    download: bytes(3.2 * 1024 * 1024), upload: bytes(512 * 1024), age: 42,
  }),
  connection({
    id: 4, process: 'Spotify', processPath: '/Applications/Spotify.app',
    sourceIP: '192.168.1.25', sourcePort: 51247, host: 'audio-fa.scdn.co',
    destinationIP: '198.51.100.25', destinationPort: 443, network: 'tcp',
    chain: ['Japan 02', 'Streaming'], rule: 'DomainSuffix', rulePayload: 'scdn.co',
    download: bytes(8.6 * 1024 * 1024), upload: bytes(48 * 1024), age: 218,
  }),
  connection({
    id: 5, process: 'Code', processPath: '/usr/local/bin/code',
    sourceIP: '192.168.1.24', sourcePort: 51248, host: 'github.com',
    destinationIP: '203.0.113.90', destinationPort: 443, network: 'tcp',
    chain: ['Singapore 01', 'Proxy'], rule: 'DomainSuffix', rulePayload: 'github.com',
    download: bytes(12.4 * 1024 * 1024), upload: bytes(920 * 1024), age: 155,
  }),
  connection({
    id: 6, process: 'curl', processPath: '/usr/bin/curl',
    sourceIP: '192.168.1.30', sourcePort: 51249, host: 'api.github.com',
    destinationIP: '192.0.2.99', destinationPort: 443, network: 'tcp',
    chain: ['Singapore 01', 'Proxy'], rule: 'DomainSuffix', rulePayload: 'github.com',
    download: bytes(680 * 1024), upload: bytes(64 * 1024), age: 24,
  }),
  connection({
    id: 7, process: 'Quinn', processPath: '/usr/sbin/quinn',
    sourceIP: '192.168.1.28', sourcePort: 51250, host: 'www.google.com',
    destinationIP: '203.0.113.77', destinationPort: 443, network: 'udp',
    chain: ['Hong Kong 01', 'Google'], rule: 'GeoSite', rulePayload: 'google',
    download: bytes(1.9 * 1024 * 1024), upload: bytes(140 * 1024), age: 58,
  }),
  connection({
    id: 8, process: 'Netflix', processPath: '/Applications/Netflix.app',
    sourceIP: '192.168.1.31', sourcePort: 51251, host: 'www.netflix.com',
    destinationIP: '198.51.100.60', destinationPort: 443, network: 'tcp',
    chain: ['United States 02', 'Streaming'], rule: 'DomainSuffix', rulePayload: 'netflix.com',
    download: bytes(28.4 * 1024 * 1024), upload: bytes(220 * 1024), age: 312,
  }),
  connection({
    id: 9, process: 'Slack', processPath: '/Applications/Slack.app',
    sourceIP: '192.168.1.22', sourcePort: 51252, host: 'files.slack.com',
    destinationIP: '203.0.113.112', destinationPort: 443, network: 'tcp',
    chain: ['Hong Kong 03', 'Proxy'], rule: 'DomainKeyword', rulePayload: 'slack',
    download: bytes(1.4 * 1024 * 1024), upload: bytes(310 * 1024), age: 33,
  }),
];

const traffic = {
  up: 50.6 * 1024,
  down: 2.1 * 1024 * 1024,
  upTotal: 1.2 * 1024 * 1024 * 1024,
  downTotal: 8.6 * 1024 * 1024 * 1024,
};
let memory = bytes(228.8 * 1024 * 1024);
let tick = 0;

function advance() {
  tick += 1;
  traffic.up = Math.max(
    1024,
    bytes(48_000 + 12_000 * Math.sin(tick / 2.4) + 5_000 * Math.sin(tick / 0.7)),
  );
  traffic.down = Math.max(
    64 * 1024,
    bytes(
      1.9 * 1024 * 1024 +
        0.55 * 1024 * 1024 * Math.sin(tick / 3.1) +
        0.15 * 1024 * 1024 * Math.cos(tick / 1.3),
    ),
  );
  traffic.upTotal += traffic.up;
  traffic.downTotal += traffic.down;
  memory = bytes(228.8 * 1024 * 1024 + 6 * 1024 * 1024 * Math.sin(tick / 4));
  for (const item of connections) {
    item.upload += Math.round(256 + Math.random() * 900);
    item.download += Math.round(2048 + Math.random() * 12_000);
  }
}

const clock = setInterval(advance, 1000);

const logTemplates = [
  ['info', '接受 TCP 连接，来源 192.168.1.24:51244'],
  ['info', 'DNS 查询 www.youtube.com A -> 203.0.113.206'],
  ['debug', '嗅探到 TLS 服务器名称 github.com'],
  ['info', '规则 DomainSuffix 命中 youtube.com -> Proxy'],
  ['warning', '代理提供者刷新耗时 812 ms'],
  ['info', '已建立 UDP 会话 203.0.113.51:443'],
  ['debug', '已刷新 TUN 数据包批次（128 个包）'],
  ['info', '健康检查 United States 01：38 ms'],
  ['error', '连接 Japan 01 超时（5000 ms）'],
  ['info', 'DNS 查询 audio-fa.scdn.co A -> 198.51.100.25'],
  ['info', '连接已关闭：files.slack.com:443'],
];
let logIndex = 0;

function nextLog() {
  const [type, payload] = logTemplates[logIndex % logTemplates.length];
  logIndex += 1;
  return { type, payload };
}

const levelRank = { debug: 0, info: 1, warning: 2, error: 3 };

function sendJson(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function sendNoContent(res) {
  res.writeHead(204, { 'Cache-Control': 'no-store' });
  res.end();
}

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  if (chunks.length === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return {};
  }
}

function snapshot() {
  return {
    connections,
    uploadTotal: bytes(traffic.upTotal),
    downloadTotal: bytes(traffic.downTotal),
    memory,
  };
}

function openStream(res) {
  res.writeHead(200, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Transfer-Encoding': 'chunked',
  });
  res.flushHeaders?.();
  let closed = false;
  const close = () => {
    closed = true;
  };
  res.on('close', close);
  res.on('error', close);
  return {
    write(value) {
      if (!closed) res.write(`${JSON.stringify(value)}\n`);
    },
    stop() {
      if (!closed) res.end();
    },
  };
}

async function handleApi(req, res, url) {
  if (!mock) return false;
  const { pathname, searchParams } = url;
  const method = req.method || 'GET';
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  if (req.headers['access-control-request-private-network'] === 'true') {
    res.setHeader('Access-Control-Allow-Private-Network', 'true');
  }
  if (method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return true;
  }

  if (pathname === '/version' && method === 'GET') {
    sendJson(res, 200, { version: '0.1.0', meta: true });
    return true;
  }

  if (pathname === '/configs' && method === 'GET') {
    sendJson(res, 200, configs);
    return true;
  }
  if (pathname === '/configs' && method === 'PATCH') {
    const body = await readJson(req);
    if (typeof body.mode === 'string') configs.mode = body.mode;
    if (typeof body['allow-lan'] === 'boolean') configs['allow-lan'] = body['allow-lan'];
    if (typeof body['mixed-port'] === 'number') configs['mixed-port'] = body['mixed-port'];
    if (body.tun && typeof body.tun.enable === 'boolean') {
      configs.tun.enable = body.tun.enable;
    }
    sendNoContent(res);
    return true;
  }
  if (pathname === '/configs' && method === 'PUT') {
    await readJson(req);
    sendNoContent(res);
    return true;
  }
  if (pathname === '/configs/geo' && method === 'POST') {
    await readJson(req);
    sendNoContent(res);
    return true;
  }

  if (pathname === '/proxies' && method === 'GET') {
    sendJson(res, 200, { proxies });
    return true;
  }

  const proxyDelay = pathname.match(/^\/proxies\/([^/]+)\/delay$/);
  if (proxyDelay && method === 'GET') {
    const name = decodeURIComponent(proxyDelay[1]);
    const item = proxies[name];
    if (!item) {
      sendJson(res, 404, { message: 'Resource not found' });
      return true;
    }
    const base = item.history?.[item.history.length - 1]?.delay ?? 60;
    const delay = Math.max(18, Math.round(base + (Math.random() * 16 - 8)));
    item.history = [...(item.history || []).slice(-9), { time: iso(), delay }];
    sendJson(res, 200, { delay });
    return true;
  }

  const proxySelect = pathname.match(/^\/proxies\/([^/]+)$/);
  if (proxySelect && method === 'PUT') {
    const name = decodeURIComponent(proxySelect[1]);
    const item = proxies[name];
    const body = await readJson(req);
    if (!item || !Array.isArray(item.all) || !item.all.includes(body.name)) {
      sendJson(res, 400, { message: 'Selector update error: proxy not exist' });
      return true;
    }
    item.now = body.name;
    sendNoContent(res);
    return true;
  }

  const groupDelay = pathname.match(/^\/group\/([^/]+)\/delay$/);
  if (groupDelay && method === 'GET') {
    const name = decodeURIComponent(groupDelay[1]);
    const item = proxies[name];
    if (!item || !Array.isArray(item.all)) {
      sendJson(res, 404, { message: 'Resource not found' });
      return true;
    }
    const delays = {};
    for (const member of item.all) {
      const memberInfo = proxies[member];
      if (memberInfo && !Array.isArray(memberInfo.all)) {
        delays[member] = memberInfo.history?.[memberInfo.history.length - 1]?.delay ?? 0;
      }
    }
    sendJson(res, 200, delays);
    return true;
  }

  if (pathname === '/rules' && method === 'GET') {
    sendJson(res, 200, { rules: rules.map((r, index) => ({ ...r, index, extra: {} })) });
    return true;
  }

  if (pathname === '/connections' && method === 'GET') {
    sendJson(res, 200, snapshot());
    return true;
  }
  if (pathname === '/connections' && method === 'DELETE') {
    connections = [];
    sendNoContent(res);
    return true;
  }
  const closeConnection = pathname.match(/^\/connections\/([^/]+)$/);
  if (closeConnection && method === 'DELETE') {
    const id = decodeURIComponent(closeConnection[1]);
    connections = connections.filter((item) => item.id !== id);
    sendNoContent(res);
    return true;
  }

  if (pathname === '/cache/dns/flush' && method === 'POST') {
    sendNoContent(res);
    return true;
  }
  if (pathname === '/cache/fakeip/flush' && method === 'POST') {
    sendNoContent(res);
    return true;
  }

  if (pathname === '/traffic' && method === 'GET') {
    const stream = openStream(res);
    const send = () =>
      stream.write({
        up: bytes(traffic.up),
        down: bytes(traffic.down),
        upTotal: bytes(traffic.upTotal),
        downTotal: bytes(traffic.downTotal),
      });
    send();
    const timer = setInterval(send, 1000);
    res.on('close', () => {
      clearInterval(timer);
      stream.stop();
    });
    return true;
  }

  if (pathname === '/memory' && method === 'GET') {
    const stream = openStream(res);
    const send = () => stream.write({ inuse: memory, oslimit: 0 });
    send();
    const timer = setInterval(send, 1000);
    res.on('close', () => {
      clearInterval(timer);
      stream.stop();
    });
    return true;
  }

  if (pathname === '/logs' && method === 'GET') {
    const wanted = searchParams.get('level') || 'info';
    const minimum = levelRank[wanted] ?? levelRank.info;
    const stream = openStream(res);
    const send = () => {
      const entry = nextLog();
      if ((levelRank[entry.type] ?? levelRank.info) >= minimum) stream.write(entry);
    };
    send();
    send();
    send();
    const timer = setInterval(send, 1200);
    res.on('close', () => {
      clearInterval(timer);
      stream.stop();
    });
    return true;
  }

  return false;
}

async function serveStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' });
    res.end();
    return;
  }
  let relative;
  try {
    relative = decodeURIComponent(pathname);
  } catch {
    res.writeHead(400);
    res.end();
    return;
  }
  relative = relative.replace(/^\/+/, '');
  if (!relative || relative.endsWith('/')) relative += 'index.html';
  const target = path.resolve(root, relative);
  if (target !== root && !target.startsWith(`${root}${path.sep}`)) {
    res.writeHead(403);
    res.end();
    return;
  }
  try {
    const body = await readFile(target);
    const type = MIME[path.extname(target).toLowerCase()] ?? 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': body.length,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'HEAD') res.end();
    else res.end(body);
  } catch (error) {
    const status = error?.code === 'ENOENT' || error?.code === 'EISDIR' ? 404 : 500;
    res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(status === 404 ? 'Not found\n' : 'Internal server error\n');
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
    if (await handleApi(req, res, url)) return;
    await serveStatic(req, res, url.pathname);
  } catch (error) {
    console.error(error);
    if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Internal server error\n');
  }
});

server.listen(port, host, () => {
  console.log(
    `Concord 控制面板：http://${host === '0.0.0.0' ? '127.0.0.1' : host}:${port}` +
      (mock ? '（Mock Clash API）' : ''),
  );
});

function shutdown() {
  clearInterval(clock);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 500).unref();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
