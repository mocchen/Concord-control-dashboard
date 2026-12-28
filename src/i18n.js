const STORAGE_KEY = 'concord.dashboard.lang';
const HAN = /[\u3400-\u9fff]/;

const DICTIONARY = {
  // Shell and connection settings
  '仪表盘': 'Dashboard',
  '代理': 'Proxy',
  '连接': 'Connections',
  '日志': 'Logs',
  '工具': 'Tools',
  '侧边栏': 'Sidebar',
  '控制面板': 'Control panel',
  '收起侧边栏': 'Collapse sidebar',
  '展开侧边栏': 'Expand sidebar',
  '主导航': 'Main navigation',
  '连接设置': 'Connection settings',
  '连接中…': 'Connecting…',
  '连接中': 'Connecting',
  '未连接': 'Not connected',
  '已连接': 'Connected',
  '离线': 'Offline',
  '点击修改连接': 'Click to edit connection',
  '连接到 Concord': 'Connect to Concord',
  '已重新连接到 Concord。': 'Reconnected to Concord.',
  '切换到浅色主题': 'Switch to light theme',
  '切换到深色主题': 'Switch to dark theme',
  '切换主题': 'Switch theme',
  '切换语言': 'Switch language',
  '切换': 'Switch',
  '切换 API 地址': 'Switch API address',
  '切换 IP 查询 API': 'Switch IP lookup API',
  'IP 查询 API': 'IP lookup API',
  '选择首页 IP / ISP 信息的查询服务': 'Choose the lookup service for dashboard IP / ISP info',
  '认证失败，请检查 API 密钥。': 'Authentication failed. Check the API secret.',
  '请确认 Concord 已启用 external-controller。': 'Make sure external-controller is enabled in Concord.',
  '无法连接到核心。': 'Unable to connect to the core.',
  '可选密钥': 'Optional secret',
  '在此设备上记住该连接': 'Remember this connection on this device',
  '连接核心': 'Connect',
  '取消': 'Cancel',
  '确认': 'Confirm',
  '关闭': 'Close',
  '关闭 ': 'Close ',
  '将面板连接到 Concord 的 Clash 兼容 API，通常填写配置中的 external-controller 和 secret。':
    "Connect the panel to Concord's Clash-compatible API. Use external-controller and secret from the configuration.",
  'API 地址': 'API address',
  '例如 http://127.0.0.1:9090': 'e.g. http://127.0.0.1:9090',
  '密钥': 'Secret',
  '控制器未设置密钥时留空。': 'Leave empty if the controller has no secret.',
  '欢迎使用 Concord 控制面板': 'Welcome to Concord Control Panel',
  '已连接到 Concord': 'Connected to Concord',
  '在核心中开启 Clash API，然后在这里填入地址。也可以通过 ?api=http://127.0.0.1:9090 传入地址。':
    'Enable the Clash API in the core, then enter its address here. You can also pass ?api=http://127.0.0.1:9090 in the URL.',
  '设置连接': 'Set up connection',
  '无法打开该页面': 'Unable to open this page',
  '无法连接核心，请检查 API 地址和密钥。': 'Unable to reach the core. Check the API address and secret.',
  '请输入 Clash API 地址。': 'Enter the Clash API address.',
  '请输入有效的 http:// 或 https:// 地址。': 'Enter a valid http:// or https:// address.',
  '仅支持 http:// 和 https:// 地址。': 'Only http:// and https:// addresses are supported.',
  '请输入有效的测速链接。': 'Enter a valid latency test URL.',
  '测速链接仅支持 http:// 和 https:// 地址。': 'The test URL must use http:// or https://.',
  '未测速': 'Not tested',
  '超时': 'Timeout',
  '极快': 'Very fast',
  '良好': 'Good',
  '一般': 'Average',
  '较慢': 'Slow',
  '请求失败（': 'Request failed (',
  '）：': '): ',
  '核心返回了无法解析的响应。': 'The core returned an unreadable response.',
  '请求超时。': 'Request timed out.',
  '无法连接核心：': 'Unable to connect to the core: ',
  '当前浏览器不支持读取流式响应。': 'This browser does not support streaming responses.',
  '来自 ': 'From ',
  ' 的实时数据流中断。': ', the live data stream was interrupted.',

  // Dashboard
  '规则': 'Rule',
  '全局': 'Global',
  '直连': 'Direct',
  '阿里巴巴': 'Alibaba',
  '网易': 'NetEase',
  '字节跳动': 'ByteDance',
  '腾讯': 'Tencent',
  'Qualcomm 中国网络': 'Qualcomm China',
  'Cloudflare 中国网络': 'Cloudflare China',
  '国际 AI': 'International AI',
  '国际': 'International',
  '国内': 'Domestic',
  '未知': 'Unknown',
  '状态': 'Status',
  '运行中': 'Running',
  '数据来源：ip.sb': 'Source: ip.sb',
  '数据来源：': 'Source: ',
  '无法获取 IP 信息': 'Unable to get IP info',
  '模式': 'Mode',
  '核心': 'Core',
  '节点': 'Node',
  '上传': 'Upload',
  '下载': 'Download',
  '峰值': 'Peak',
  '总计': 'Total',
  '出站模式': 'Outbound mode',
  '允许局域网': 'Allow LAN',
  '已关闭': 'Off',
  '已开启': 'On',
  '只读': 'read-only',
  'TUN 已开启，只读': 'TUN is on (read-only)',
  'TUN 已关闭，只读': 'TUN is off (read-only)',
  'TUN 由核心配置控制，不能在此切换': 'TUN is controlled by the core configuration and cannot be toggled here',
  '复制 API 地址': 'Copy API address',
  '服务状态': 'Service status',
  '刷新服务状态': 'Refresh service status',
  '查看全部服务': 'View all services',
  '内存信息': 'Memory',
  '进程 RSS': 'Process RSS',
  '实时连接': 'Live connections',
  '查看全部': 'View all',
  '来源': 'Source',
  '目标': 'Target',
  '出口': 'Exit',
  '代理组': 'Proxy groups',
  '管理': 'Manage',
  '网站分流检测': 'Website route check',
  '基于当前连接统计': 'Based on current connections',
  '面板与核心失去联系，正在重试…': 'Lost connection to the core. Retrying…',
  '点击隐藏完整 IP': 'Click to hide full IP',
  '点击查看完整 IP': 'Click to show full IP',
  '无法从 ip.sb 获取 IP 信息': 'Unable to get IP info from ip.sb',
  '直连流量': 'Direct traffic',
  '核心已就绪': 'Core ready',
  '未选择代理组': 'No proxy group selected',
  '质量': 'Quality',
  '暂无代理组': 'No proxy groups',
  'Concord 核心': 'Concord core',
  '个代理组': 'proxy groups',
  '个节点': 'nodes',
  '待检测': 'Pending',
  '检测中…': 'Checking…',
  '等待核心返回代理信息': 'Waiting for proxy info from core',
  '检测节点：': 'Testing node: ',
  '按分流策略检测各服务': 'Testing services by routing policy',
  '关闭服务状态': 'Close service status',
  '关闭允许局域网': 'Disable Allow LAN',
  '开启允许局域网': 'Enable Allow LAN',
  '关闭 TUN': 'Disable TUN',
  '开启 TUN': 'Enable TUN',
  '切换当前 TUN 网卡': 'Toggle current TUN interface',
  '当前核心未报告 TUN 状态': 'Core did not report TUN status',
  '常驻内存': 'Resident memory',
  '累计下载': 'Total download',
  '累计上传': 'Total upload',
  '当前速度': 'Current speed',
  '活跃': 'Active',
  '↓ 下载': '↓ Download',
  '↑ 上传': '↑ Upload',
  '暂无活跃连接': 'No active connections',
  '客户端产生流量后会显示在这里。': 'Connections will appear here when clients send traffic.',
  '在配置文件中添加策略组后即可在这里切换节点。': 'Add proxy groups in the configuration to switch nodes here.',
  '切换 ': 'Switch ',
  '未匹配': 'Unmatched',
  '刷新中…': 'Refreshing…',
  '加载失败': 'Failed to load',
  '分流分类筛选': 'Routing category filter',
  '正在读取代理组与模式…': 'Loading proxy groups and mode…',
  '根据当前出站模式和各网站所属策略组的选中节点推算出口方向，用于核对分流配置。':
    'Estimates exit routing from the current outbound mode and selected proxy-group nodes.',
  ' 个网站 · 直连 ': ' sites · Direct ',
  ' · 代理 ': ' · Proxy ',
  '没有匹配的网站。': 'No matching sites.',
  '分流信息已刷新。': 'Routing info refreshed.',
  '无法读取分流信息。': 'Unable to load routing info.',
  '固定检测': 'Fixed check',
  '个网站 · 依据当前规则组': 'websites · based on current proxy groups',
  '关闭代理组选择': 'Close proxy group selector',
  '选择 ': 'Select ',
  '该代理组会自动选择节点': 'This group selects nodes automatically',
  '选择一个节点作为当前出口': 'Choose a node as the current exit',
  '已选择 ': 'Selected ',
  '无法切换节点。': 'Unable to switch node.',
  '无法切换出站模式。': 'Unable to switch outbound mode.',
  '无法切换允许局域网。': 'Unable to toggle Allow LAN.',
  '无法切换 TUN。': 'Unable to toggle TUN.',
  '已复制 API 地址。': 'API address copied.',
  '当前浏览器不支持复制。': 'Clipboard is not supported in this browser.',
  '复制 IPv4 地址': 'Copy IPv4 address',
  '复制 IPv6 地址': 'Copy IPv6 address',
  '已复制 IP 地址。': 'IP address copied.',

  // Proxies
  '手动选择': 'Manual',
  '服务总数': 'Services',
  '可用': 'Available',
  ' 项实时连通性': ' live checks',
  '当前：': 'Current: ',
  '刷新 IP 信息': 'Refresh IP info',
  'IP 信息': 'IP Info',
  '地球': 'Globe',
  '3D 地球': '3D Globe',
  '2D 地图': '2D Map',
  '自动旋转': 'Auto-rotate',
  '重置视角': 'Reset view',
  '全部测速': 'Test all',
  '测速中': 'Testing',
  '节点分布': 'Node Distribution',
  '正在加载节点…': 'Loading nodes…',
  '正在从核心加载节点…': 'Loading nodes from core…',
  '节点较多时可能需要十几秒，请稍候': 'Large node lists may take a while. Please wait.',
  '获取节点列表失败': 'Failed to load node list',
  '核心未返回可用代理节点': 'Core returned no usable proxy nodes',
  '重新加载': 'Reload',
  '刷新重试': 'Refresh & retry',
  '节点加载失败 · 点击重试': 'Node loading failed · Click to retry',
  '搜索节点或国家/地区': 'Search nodes or regions',
  '地图模式': 'Map mode',
  '拖拽旋转 · 滚轮缩放 · 点击光点查看节点': 'Drag to rotate · Scroll to zoom · Click dots for node details',
  '拖拽平移 · 滚轮缩放 · 点击光点查看节点': 'Drag to pan · Scroll to zoom · Click dots for node details',
  '当前出口': 'Current exit',
  '活跃连接': 'Active connections',
  '未知地区': 'Unknown region',
  '当前未选择节点': 'No node selected',
  '搜索节点': 'Search nodes',
  '测试组内节点延迟': 'Test group latency',
  '没有匹配的节点。': 'No matching nodes.',
  '默认代理': 'Default proxy',
  '自动测速': 'Auto test',
  '故障转移': 'Fallback',
  '负载均衡': 'Load balance',
  '智能选择': 'Smart',
  '链式代理': 'Relay',
  '搜索代理组和节点': 'Search proxy groups and nodes',
  '刷新': 'Refresh',
  '全部测速': 'Test all',
  '全部展开': 'Expand all',
  '全部收起': 'Collapse all',
  '正在加载代理…': 'Loading proxies…',
  '正在加载代理组…': 'Loading proxy groups…',
  '测速中…': 'Testing…',
  '测试延迟': 'Test latency',
  '未被策略组选中': 'Unused by groups',
  '最近延迟走势': 'Recent latency',
  '测试 ': 'Test ',
  '的延迟': 'latency',
  '测速': 'Test',
  '已选择该节点': 'Selected',
  '该代理组没有节点。': 'This proxy group has no nodes.',
  '个代理组 ·': 'proxy groups ·',
  '没有匹配的代理': 'No matching proxies',
  '换一个搜索词试试。': 'Try another search term.',
  '在配置文件中添加 proxy-groups 后即可在这里管理节点。':
    'Add proxy-groups to your configuration to manage nodes here.',
  '无法加载代理。': 'Unable to load proxies.',
  '不可用': 'Unavailable',
  '无法加载代理': 'Unable to load proxies',
  '请检查连接后重试刷新。': 'Check the connection and refresh again.',
  '无法选择 ': 'Unable to select ',
  '的延迟失败。': ' latency test failed.',
  '已测试 ': 'Tested ',
  '个失败': 'failed',
  '已选择': 'Selected',

  // Connections
  '秒': 's',
  '分': 'min',
  '分钟': 'min',
  '小时': 'hours',
  '秒空闲': 's idle',
  '分钟空闲': 'min idle',
  '分空闲': 'min idle',
  '搜索来源、目标、规则或链路': 'Search source, target, rule, or chain',
  '网络筛选': 'Network filter',
  '全部': 'All',
  '全部关闭': 'Close all',
  '清理空闲': 'Clean idle',
  '加载中…': 'Loading…',
  '连接排序': 'Connection sort',
  '按核心返回顺序': 'Core return order',
  '默认': 'Default',
  '按网速': 'By speed',
  '按当前网速从高到低排序': 'Sort by current speed, high to low',
  '按空闲': 'By idle',
  '按空闲时间从长到短排序': 'Sort by idle time, longest first',
  '正在加载连接…': 'Loading connections…',
  '连接概览': 'Connection overview',
  '活跃连接': 'Active connections',
  '下载总量': 'Total download',
  '上传总量': 'Total upload',
  '内存': 'Memory',
  '实时吞吐': 'Live throughput',
  '累计流量': 'Total traffic',
  '分流与质量': 'Split & quality',
  '拦截': 'Blocked',
  '平均时长': 'Average duration',
  '最长连接': 'Longest connection',
  '平均流量': 'Average traffic',
  '热点主机': 'Top hosts',
  '按连接': 'By connections',
  '按流量': 'By traffic',
  '流量': 'Traffic',
  '排序': 'Sort',
  '主机': 'Host',
  '关闭连接': 'Close connection',
  '暂无连接数据。': 'No connection data.',
  '多个出口': 'Multiple exits',
  '关闭 ': 'Close ',
  ' 条空闲超过 ': ' idle connections older than ',
  ' 秒的连接': ' seconds',
  '没有超过 ': 'No connections idle for more than ',
  ' 秒未产生流量的连接': ' seconds',
  '显示 ': 'Showing ',
  ' 条 · 活跃 ': ' · active ',
  ' 条': '',
  '另有 ': '',
  ' 条未显示': ' more not shown',
  '客户端通过核心发送流量时，连接会显示在这里。':
    'Connections appear here when clients send traffic through the core.',
  '没有匹配的连接': 'No matching connections',
  '请修改筛选条件或搜索词。': 'Change the filter or search term.',
  '关闭连接 ': 'Close connection ',
  '已关闭连接。': 'Connection closed.',
  '无法关闭该连接。': 'Unable to close this connection.',
  '关闭全部连接': 'Close all connections',
  '确定关闭全部 ': 'Close all ',
  ' 条活跃连接吗？': ' active connections?',
  '正在关闭…': 'Closing…',
  '已关闭全部连接。': 'All connections closed.',
  '无法关闭连接。': 'Unable to close connections.',
  '清理空闲连接': 'Clean up idle connections',
  '确定关闭 ': 'Close ',
  ' 条超过 ': ' connections idle for over ',
  ' 秒没有流量的连接吗？长连接可能会被客户端重新建立。':
    ' seconds without traffic? Long-lived connections may be recreated by the client.',
  '清理中…': 'Cleaning…',
  '已清理 ': 'Cleaned ',
  ' 条空闲连接。': ' idle connections.',
  '无法清理空闲连接。': 'Unable to clean idle connections.',
  '无法加载连接。': 'Unable to load connections.',
  '认证失败': 'Authentication failed',
  '正在重连…': 'Reconnecting…',

  // Logs
  '调试': 'Debug',
  '信息': 'Info',
  '警告': 'Warning',
  '错误': 'Error',
  '静默': 'Silent',
  '日志级别跟随核心配置 log-level': 'Log level follows core config log-level',
  '日志级别：读取中…': 'Log level: loading…',
  '过滤日志输出': 'Filter log output',
  '开启日志输出': 'Enable log output',
  '关闭日志输出': 'Disable log output',
  '开启': 'Enable',
  '下载日志': 'Download logs',
  '清空': 'Clear',
  '日志已关闭': 'Logs are off',
  '点击上方“开启”按钮开始接收日志。': 'Click “Enable” above to start receiving logs.',
  '等待日志输出…': 'Waiting for log output…',
  '没有匹配的日志': 'No matching logs',
  '正在连接…': 'Connecting…',
  '实时': 'Live',
  '日志流已中断。': 'Log stream interrupted.',
  '日志级别：': 'Log level: ',
  '日志级别': 'Log level',
  '# Concord 日志': '# Concord Logs',
  '（默认）': ' (default)',
  '（核心配置）': ' (core config)',
  '导出时间': 'Export time',
  '条数': 'Entries',
  ' 条数：': ' Entries: ',
  '没有可下载的日志。': 'Nothing to download.',
  '已下载 ': 'Downloaded ',
  ' 条日志。': ' logs.',

  // Tools
  'GeoIP 数据库': 'GeoIP database',
  'GeoSite 数据库': 'GeoSite database',
  'ASN 数据库': 'ASN database',
  '资源': 'Resource',
  '修改': 'Edit',
  '未设置密钥': 'No secret',
  '外观': 'Appearance',
  '跟随系统': 'System',
  '主题': 'Theme',
  '浅色': 'Light',
  '深色': 'Dark',
  '面板默认跟随设备外观。浅色使用蓝色强调色，深色采用黑白蓝配色。':
    'The panel follows your device appearance by default. Light mode uses a blue accent, dark mode uses a black, white, and blue palette.',
  'Geo 资源': 'Geo resources',
  '更新全部': 'Update all',
  '自动更新：—': 'Auto update: —',
  '更新间隔：—': 'Update interval: —',
  '正在读取 Geo 资源配置…': 'Loading Geo resource configuration…',
  'Geo 数据库由核心下载并加载。更新会重新下载 geox-url 配置的资源并触发配置重载。':
    'Geo databases are downloaded and loaded by the core. Updating downloads the resources from geox-url and reloads the configuration.',
  '测速设置': 'Latency test settings',
  '自定义': 'Custom',
  '自定义测速链接': 'Custom test URL',
  '保存': 'Save',
  '恢复默认': 'Reset to default',
  '留空使用默认链接': 'Leave empty to use the default URL',
  '。自定义后，代理页测速和“测试全部代理组”都会使用该链接。':
    '. After customizing, latency tests on the proxies page and “Test all proxy groups” will use this URL.',
  '快捷操作': 'Quick actions',
  '关于': 'About',
  '这是一个独立的 Concord 控制面板，通过 Clash 兼容 API 管理核心。界面沿用 FlClash 的视觉语言：柔和的分层表面、圆角卡片、实时指标和紧凑的导航栏。':
    "A standalone Concord control panel that manages the core through a Clash-compatible API. The interface follows FlClash's visual language: soft layered surfaces, rounded cards, live metrics, and a compact navigation bar.",
  'FlClash 界面参考': 'FlClash UI reference',
  'GPL-3.0-or-later · 无需构建 · 纯静态资源': 'GPL-3.0-or-later · No build step · Static assets only',
  '已为此连接配置密钥。': 'A secret is configured for this connection.',
  '此连接未使用密钥。': 'This connection does not use a secret.',
  '已设置密钥': 'Secret set',
  '自动更新：': 'Auto update: ',
  '未开启': 'Off',
  '更新间隔：每 ': 'Update interval: every ',
  '更新间隔：未设置': 'Update interval: not set',
  '核心未返回 Geo 资源配置（geox-url）。': 'The core did not return Geo resource configuration (geox-url).',
  '自动更新：不可用': 'Auto update: unavailable',
  '无法读取 Geo 资源配置。': 'Unable to read Geo resource configuration.',
  '没有可测试的代理组。': 'No proxy groups to test.',
  '未配置下载地址': 'Download URL not configured',
  '展开代理组': 'Expand group',
  '收起代理组': 'Collapse group',
  '确定关闭核心当前处理的所有活跃连接吗？': 'Close all active connections currently handled by the core?',
  '重载配置': 'Reload configuration',
  '重新加载当前生效的配置？除非新配置发生变化，否则现有连接会保留。':
    'Reload the active configuration? Existing connections are kept unless the new configuration changes.',
  '重载': 'Reload',
  '重载中…': 'Reloading…',
  '配置已重载。': 'Configuration reloaded.',
  'DNS 缓存已清空。': 'DNS cache cleared.',
  'Fake-IP 缓存已清空。': 'Fake-IP cache cleared.',
  '核心版本 v': 'Core version v',
  '核心已响应。': 'Core responded.',
  '操作失败。': 'Operation failed.',
  '测试全部代理组': 'Test all proxy groups',
  '对每个代理组执行延迟测试。': 'Run a latency test for every proxy group.',
  '清空 DNS 缓存': 'Flush DNS cache',
  '清除核心保存的 DNS 缓存。': 'Clear the DNS cache stored by the core.',
  '清空 Fake-IP 缓存': 'Flush Fake-IP cache',
  '清除当前内存中的 Fake-IP 映射。': 'Clear the in-memory Fake-IP mappings.',
  '立即断开全部活跃连接。': 'Disconnect all active connections immediately.',
  '让独立运行的核心重新加载当前配置。': 'Make the standalone core reload its current configuration.',
  '检查核心版本': 'Check core version',
  '调用 /version 并显示核心构建版本。': 'Call /version and show the core build version.',
  '测速链接已保存。': 'Test URL saved.',
  '已恢复默认测速链接。': 'Default test URL restored.',
  '测速链接无效。': 'Invalid test URL.',
  '更新 Geo 资源': 'Update Geo resources',
  '将从配置的 geox-url 下载并替换 Geo 数据库，更新完成后核心会重新加载配置。继续吗？':
    'Download and replace Geo databases from geox-url. The core will reload the configuration afterward. Continue?',
  '更新': 'Update',
  '更新中…': 'Updating…',
  'Geo 资源已更新。': 'Geo resources updated.',
  '更新 Geo 资源失败。': 'Failed to update Geo resources.',
  'DNS 查询': 'DNS lookup',
  '通过核心的 DNS 解析器查询域名解析结果，不会修改 DNS 缓存。':
    'Resolve a domain through the core DNS resolver without changing the DNS cache.',
  '域名': 'Domain',
  '类型': 'Type',
  'DNS 记录类型': 'DNS record type',
  '查询': 'Query',
  '查询中…': 'Querying…',
  '请输入要查询的域名。': 'Enter a domain to query.',
  '没有返回解析记录。': 'No DNS records returned.',
  'DNS 查询失败。': 'DNS lookup failed.',
  'DNS 服务器': 'DNS server',
  '核心 DNS': 'Core DNS',
  '阿里 DNS': 'Ali DNS',
  'Cloudflare DNS': 'Cloudflare DNS',
  'Google DNS': 'Google DNS',

  // Rules
  '规则集': 'Rule sets',
  '搜索规则、类型或策略': 'Search rules, type, or target',
  '正在加载规则…': 'Loading rules…',
  '全部启用': 'Enable all',
  '已显示 ': 'Showing ',
  '加载更多（+': 'Load more (+',
  '显示全部': 'Show all',
  '规则已禁用。': 'Rule disabled.',
  '规则已启用。': 'Rule enabled.',
  '无法更新规则状态。': 'Unable to update rule state.',
  '已启用全部规则。': 'All rules enabled.',
  '规则不可用': 'Rules unavailable',
  ' 条规则': ' rules',
  '已禁用 ': 'Disabled ',
  '命中次数：': 'Hits: ',
  '未命中次数：': 'Misses: ',
  '最近命中：': 'Last hit: ',
  '命中': 'Hits',
  '命中 ': 'Hits ',
  '未命中': 'Misses',
  '禁用该规则': 'Disable this rule',
  '启用该规则': 'Enable this rule',
  '禁用规则 ': 'Disable rule ',
  '启用规则 ': 'Enable rule ',
  '序号': '#',
  '内容 / 策略': 'Pattern / target',
  '无法加载规则。': 'Unable to load rules.',
  '暂无规则': 'No rules',
  '当前配置文件中没有规则。': 'The current configuration has no rules.',
  '没有匹配的规则': 'No matching rules',

  // Providers
  '提供者': 'Providers',
  '代理提供者': 'Proxy providers',
  '规则提供者': 'Rule providers',
  '正在加载提供者…': 'Loading providers…',
  '提供者由核心从订阅或远程规则源加载。手动更新会重新下载；健康检查会触发核心重新测速。':
    'Providers are loaded by the core from subscriptions or remote rule sources. Updating downloads the source again; the health check asks the core to re-test.',
  '健康检查': 'Health check',
  '处理中…': 'Working…',
  '更新于 ': 'Updated ',
  '已用 ': 'Used ',
  ' · 到期 ': ' · expires ',
  '没有代理提供者。': 'No proxy providers.',
  '没有规则提供者。': 'No rule providers.',
  '无法读取代理提供者。': 'Unable to read proxy providers.',
  '无法读取规则提供者。': 'Unable to read rule providers.',
  '提供者已更新。': 'Provider updated.',
  '提供者更新失败。': 'Provider update failed.',
  '健康检查已触发。': 'Health check started.',
  '健康检查失败。': 'Health check failed.',

  // Proxy fixed selection
  '取消固定': 'Clear fixed',
  '取消固定：': 'Clear fixed: ',
  '已取消固定：': 'Fixed selection cleared: ',
  '无法取消固定。': 'Unable to clear the fixed selection.',

  // Proxy toolbar & density labels
  '标签': 'Tabs',
  '卡片': 'Cards',
  '标签模式（顶部切换策略组）': 'Tabs mode (switch groups from top bar)',
  '卡片弹窗模式': 'Cards popup mode',
  '布局': 'Layout',
  '宽松': 'Relaxed',
  '标准': 'Standard',
  '紧凑': 'Compact',
  '节点布局密度': 'Node density',
  '搜索当前组节点': 'Search nodes in current group',
  '当前': 'Current',
  '共': 'Total',
  '匹配': 'Matches',

  // Tools menu hub & runtime settings
  '规则与网络': 'Rules & Network',
  '核心与资源': 'Core & Resources',
  '系统与外观': 'System & Appearance',
  '规则列表': 'Rules',
  'Geo 资源更新': 'Geo Resources',
  '提供者管理': 'Providers',
  '核心运行参数': 'Runtime Parameters',
  '外观与测速设置': 'Appearance & Test URL',
  '核心连接': 'Core Connection',
  '关于面板': 'About',
  '返回工具': 'Back to Tools',
  '查看与搜索分流规则，启用或禁用规则': 'View and search routing rules, enable or disable rules',
  '核对国内外与 AI 网站的出口方向': 'Check outbound routes for domestic, global and AI sites',
  '查询域名 A、AAAA、CNAME 等记录解析': 'Query domain A, AAAA, CNAME and other DNS records',
  'GeoIP 与 GeoSite 数据库更新管理': 'Update and manage GeoIP and GeoSite databases',
  '代理提供者与规则提供者的更新与测速': 'Update and test proxy and rule providers',
  '全局测速、连接清理与缓存维护': 'Global speed test, connection cleanup and cache maintenance',
  'IPv6、TCP 并发与日志等级热调整': 'Hot-adjust IPv6, TCP concurrency and log level',
  '切换主题模式与自定义延迟测速链接': 'Switch theme mode and customize latency test URL',
  '管理 API 地址、密钥与连接状态': 'Manage API address, secret and connection status',
  '项目版本信息、参考链接与面板说明': 'Project version, links and dashboard notes',
  '运行参数热调整': 'Runtime Hot Settings',
  'IPv6 支持': 'IPv6 Support',
  '启用 IPv6 DNS 解析与 IPv6 出站连接（ipv6）': 'Enable IPv6 DNS resolution and IPv6 outbound connections (ipv6)',
  'TCP 并发连接': 'TCP Concurrent',
  '同时并发尝试多个连接以降低首包延迟（tcp-concurrent）': 'Try multiple connections concurrently to reduce first-packet latency (tcp-concurrent)',
  '核心日志等级': 'Core Log Level',
  '运行时日志输出级别，配合「日志」页实时查看（log-level）': 'Runtime log verbosity, view live on the Logs page (log-level)',
  '统一延迟精度（unified-delay）': 'Unified Delay (unified-delay)',
  '统一测速延迟计算精度（只读展示，核心自行控制该参数）': 'Unified latency precision (read-only, controlled by the core)',
  '开启 · 只读': 'On · Read-only',
  '关闭 · 只读': 'Off · Read-only',
  '通过 PATCH /configs 热修改核心内存参数，写入后立即读回校准，无需重启核心。在 Nikki 侧设为不覆盖对应字段后可保持；手动执行「重载配置」或重启核心后仍以磁盘配置为准。': 'Hot-patches core memory via PATCH /configs with read-back verification, no restart needed. Persists when Nikki does not override these fields; reloading config or restarting the core reverts to on-disk settings.',
  'debug（调试）': 'debug',
  'info（信息）': 'info',
  'warning（警告）': 'warning',
  'error（错误）': 'error',
  '已读取核心当前运行参数。': 'Runtime settings refreshed from the core.',
  '读取运行参数失败。': 'Failed to read runtime settings.',
  '已热更新': 'Updated ',
  '刷新详情': 'Refresh',
  '已更新该节点的延迟、历史与能力状态。': 'Node latency, history and capabilities updated.',
  '单节点接口': 'Proxy API',
  '存活': 'Online',
  '兜底 ': 'Fallback ',
  '内置': 'Built-in',
  '上次更新': 'Last updated',
  '未记录（内置/兼容源）': 'unrecorded (built-in source)',
  '未记录': 'unrecorded',
  '期望状态码': 'Expected status',
  '测试站': 'Test host',
  '已通过单组接口刷新该策略组最新状态。': 'Group state refreshed via group API.',
  '刷新策略组信息失败。': 'Failed to refresh group info.',
  '：核心未应用该值（当前为 ': ': core did not apply the value (current: ',
  '），已按真实状态显示。': '), showing actual state.',
  '刷新该策略组信息失败。': 'Failed to refresh group info.',

  // Punctuation used by interpolated messages
  '{n} 个节点': '{n} nodes',
  '覆盖 {n} 个地区': 'Covers {n} regions',
  '{n} 个可定位': '{n} located',
  '活跃 {n} 个': '{n} active',
  '测速中 {done}/{total}': 'Testing {done}/{total}',
  '{n} 连接': '{n} connections',
  '关联策略组：{groups}': 'Groups: {groups}',
  '当前活跃连接：{n}': 'Active connections: {n}',
  '当前：': 'Current: ',
  '测速中…': 'Testing…',
  '测试延迟': 'Test latency',
  '。': '.',
  '，': ', ',
  '：': ': ',
  '；': '; ',
  '、': ', ',
  '（': ' (',
  '）': ')',
  '“': '“',
  '”': '”',
};

const orderedKeys = Object.keys(DICTIONARY).sort((a, b) => b.length - a.length);
const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const pattern = orderedKeys.length
  ? new RegExp(orderedKeys.map(escapeRegExp).join('|'), 'g')
  : null;

let language = 'zh';
let observer = null;

const textOriginals = new WeakMap();
const attributeOriginals = new WeakMap();

const SKIP_TEXT_SELECTOR = [
  '[data-i18n-skip]',
  '.pti-now-name',
  '.ptc-name',
  'script',
  'style',
  'noscript',
  'textarea',
  '.node-name',
  '.node-type',
  '.group-name',
  '.group-now',
  '.group-drawer-name',
  '.group-drawer-initial',
  '.status-node',
  '.conn-source',
  '.conn-app',
  '.conn-target',
  '.conn-exit',
  '.conn-exit-name',
  '.conn-rule',
  '.conn-chain',
  '.conn-entry-badge',
  '.conn-entry-target',
  '.conn-entry-exit-name',
  '.conn-entry-rule',
  '.conn-entry-sub',
  '.conn-host-name',
  '.conn-host-exit-name',
  '.split-test-node',
  '.split-test-group',
  '.log-payload',
  '.status-ip-value',
  '.status-isp',
  '.rule-payload',
  '.provider-name',
  '.gn-name',
  '.gn-sub',
  '.gt-title',
  '.gt-sub',
  '.nd-name',
  '.rule-target-name',
  '.sd-meta',
  '.no-translate',
].join(',');

const SKIP_ATTRIBUTE_SELECTOR = [
  '[data-i18n-skip]',
  '.pti-now',
  '.proxy-tab-chip',
  '.node-name',
  '.group-name',
  '.group-now',
  '.group-drawer-name',
  '.status-node',
  '.conn-source',
  '.conn-app',
  '.conn-target',
  '.conn-exit',
  '.conn-exit-name',
  '.conn-rule',
  '.conn-chain',
  '.conn-entry-target',
  '.conn-entry-exit-name',
  '.conn-entry-rule',
  '.conn-entry-sub',
  '.conn-host-name',
  '.conn-host-exit-name',
  '.split-test-node',
  '.split-test-group',
  '.log-payload',
  '.status-isp',
  '.rule-payload',
  '.provider-name',
  '.gn-name',
  '.proxy-node',
  '.group-drawer-item',
  '.rule-target-name',
  '.no-translate',
].join(',');

const TRANSLATED_ATTRIBUTES = ['title', 'aria-label', 'placeholder', 'alt'];

export function getLanguage() {
  return language;
}

export function isEnglish() {
  return language === 'en';
}

export function translate(value) {
  if (language !== 'en' || typeof value !== 'string' || !HAN.test(value)) return value;
  return pattern ? value.replace(pattern, (match) => DICTIONARY[match] ?? match) : value;
}

export const t = translate;

// Translate template first, then interpolate values so names never get regex-translated.
export function tf(template, vars = {}) {
  const base = language === 'en' ? (DICTIONARY[template] ?? template) : template;
  return String(base).replace(/\{(\w+)\}/g, (match, key) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? String(vars[key]) : match,
  );
}

function skippedText(node) {
  const parent = node.parentElement;
  if (!parent) return true;
  return Boolean(parent.closest(SKIP_TEXT_SELECTOR));
}

function translateTextNode(node) {
  if (!node || node.nodeType !== Node.TEXT_NODE) return;
  const value = node.nodeValue ?? '';

  if (language !== 'en') {
    const record = textOriginals.get(node);
    if (record) {
      if (value === record.translated) node.nodeValue = record.source;
      textOriginals.delete(node);
    }
    return;
  }
  const previous = textOriginals.get(node);
  if (!HAN.test(value)) {
    if (previous && value !== previous.translated && value !== previous.source) {
      textOriginals.delete(node);
    }
    return;
  }
  if (skippedText(node)) return;
  const translated = translate(value);
  if (translated !== value) {
    textOriginals.set(node, { source: value, translated });
    node.nodeValue = translated;
  }
}

function skippedAttribute(element) {
  return Boolean(element.closest(SKIP_ATTRIBUTE_SELECTOR));
}

function translateAttribute(element, name) {
  const value = element.getAttribute?.(name);
  if (value === null || value === undefined) return;
  let originals = attributeOriginals.get(element);

  if (language !== 'en') {
    if (originals?.has(name)) {
      const record = originals.get(name);
      if (value === record.translated) element.setAttribute(name, record.source);
      originals.delete(name);
      if (originals.size === 0) attributeOriginals.delete(element);
    }
    return;
  }
  if (!HAN.test(value)) {
    const record = originals?.get(name);
    // Ignore the mutation fired by our own setAttribute(translated).
    if (record && value === record.translated) return;
    if (originals?.has(name)) {
      originals.delete(name);
      if (originals.size === 0) attributeOriginals.delete(element);
    }
    return;
  }

  if (skippedAttribute(element)) return;
  if (!originals) {
    originals = new Map();
    attributeOriginals.set(element, originals);
  }
  const translated = translate(value);
  if (translated !== value) {
    originals.set(name, { source: value, translated });
    element.setAttribute(name, translated);
  }
}

function translateElementAttributes(element) {
  for (const name of TRANSLATED_ATTRIBUTES) {
    if (element.hasAttribute?.(name)) translateAttribute(element, name);
  }
}

function translateElementTree(root) {
  if (!root) return;
  if (root.nodeType === Node.TEXT_NODE) {
    translateTextNode(root);
    return;
  }
  if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return;

  if (root.nodeType === Node.ELEMENT_NODE) translateElementAttributes(root);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    translateTextNode(node);
    node = walker.nextNode();
  }
  const elements = root.querySelectorAll ? root.querySelectorAll('*') : [];
  for (const element of elements) translateElementAttributes(element);
}

export function translateTree(root = typeof document !== 'undefined' ? document.body : null) {
  if (root) translateElementTree(root);
}

export function initI18n() {
  let stored = localStorage.getItem(STORAGE_KEY);
  try {
    const queryLanguage = new URLSearchParams(location.search).get('lang');
    if (queryLanguage === 'en' || queryLanguage === 'zh') {
      stored = queryLanguage;
      localStorage.setItem(STORAGE_KEY, stored);
    }
  } catch {
    // Query-string language selection is optional.
  }
  language = stored === 'en' ? 'en' : 'zh';
  applyDocumentLanguage();

  if (observer) return;
  observer = new MutationObserver((mutations) => {
    if (language !== 'en') return;
    for (const mutation of mutations) {
      if (mutation.type === 'characterData') {
        translateTextNode(mutation.target);
      } else if (mutation.type === 'attributes') {
        translateAttribute(mutation.target, mutation.attributeName);
      } else if (mutation.type === 'childList') {
        for (const node of mutation.addedNodes) {
          if (node.nodeType === Node.TEXT_NODE) translateTextNode(node);
          else translateElementTree(node);
        }
      }
    }
  });
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: TRANSLATED_ATTRIBUTES,
  });
  translateTree(document.body);
}

function applyDocumentLanguage() {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = language === 'en' ? 'en' : 'zh-CN';
  }
}

export function setLanguage(next) {
  const value = next === 'en' ? 'en' : 'zh';
  if (value === language) return;
  language = value;
  if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, language);
  applyDocumentLanguage();
  if (typeof document === 'undefined') return;
  if (observer) observer.disconnect();
  translateTree(document.body);
  if (observer) {
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: TRANSLATED_ATTRIBUTES,
    });
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('concord:languagechange'));
  }
}
