# Concord 控制面板

一个独立的 Web 控制面板，用于连接 Concord 的 Clash 兼容外部控制器。视觉语言参考
[FlClash](https://github.com/concord-net/FlClash)：柔和的分层表面、圆角卡片、紧凑侧边栏或移动端悬浮底栏、实时流量图表、代理组、连接和日志。

项目没有前端构建步骤，也没有运行时依赖。界面只使用原生 ES modules 和 CSS，可以直接由任意静态文件服务器托管，后续也可以原样复制到核心的 UI 目录中。

界面支持中文和 English：点击右上角的 `EN / 中` 按钮即可切换，选择会保存在浏览器中。也可以用 `?lang=en` 或 `?lang=zh` 指定初始语言。

## 在线演示

GitHub Pages 上提供了一个纯静态的在线演示，全部使用虚拟数据，不会连接任何真实核心：

<https://mocchen.github.io/Concord-control-dashboard/>

- 打开后自动进入「在线演示」模式：130 个虚拟城市节点、92 个地区，以及模拟的流量、连接、规则、日志与工具数据。
- 点击右上角的「在线演示」状态可打开连接设置，切换为连接自己的核心（受 HTTPS 页面限制，需要可用的 HTTPS 接口）；URL 加 `?demo=0` 可关闭演示模式。
- 本地静态预览也可以用 `?demo=1` 体验同一套演示数据，例如运行 `node dev-server.mjs --port 8787` 后打开 `http://127.0.0.1:8787/?demo=1`。

## 截图

![Concord 控制面板浅色主题](screenshots/preview-light.png)

![Concord 控制面板深色主题](screenshots/preview-dark.png)

![手机上的 Concord 控制面板](screenshots/preview-mobile.png)

![节点地球（3D 点阵星图）](screenshots/preview-globe.png)

以上截图均通过 `node dev-server.mjs --mock` 的虚构演示数据生成，不包含任何真实节点、IP 或内网信息。

## 预览

```sh
node dev-server.mjs --mock
```

打开 <http://127.0.0.1:8787>。Mock 模式会提供内存中的 Clash API 和示例流量、代理组、连接、规则及日志，因此不启动核心也能体验完整界面。

使用 pnpm 时：

```sh
pnpm preview
```

## 连接 Concord

先在独立运行的 Concord 配置中开启外部控制器，例如：

```yaml
external-controller: 127.0.0.1:9090
secret: change-me
log-level: info
```

然后启动面板服务：

```sh
node dev-server.mjs --port 8787
```

打开 <http://127.0.0.1:8787>，在连接弹窗中填写 API 地址和密钥。也可以用 `?api=http://127.0.0.1:9090` 传入地址；如果页面与 API 同源，会优先自动识别。`?theme=light`、`?theme=dark` 或 `?theme=system` 可以指定初始外观，`?lang=en` 或 `?lang=zh` 可以指定初始语言。

API 地址保存在 `localStorage`。勾选“在此设备上记住该连接”时密钥保存在 `localStorage`，否则只保存在 `sessionStorage`。面板通过 `Authorization: Bearer …` 携带密钥，不会把密钥放进 API URL。

## 页面

- **仪表盘**：运行状态与核心版本、当前节点、独立出口 IP 信息卡片（脱敏 IP 与 ISP，点击可查看完整地址，支持切换来源与手动刷新）（来源 ip.sb，点击 IP 可查看完整地址）、实时上传/下载速率与总量、出站模式、允许局域网、TUN、API 延迟、当前节点延迟、代理/直连分流统计、服务状态（按对应策略组检测 Google / YouTube 等网站连通性，点击右侧按钮从侧边抽屉查看全部服务）、内存、最近连接和代理组快捷入口。
- **代理**：代理组和节点列表（代理组根据窗口宽度自动显示 1 / 2 / 3 列并独立纵向堆叠，展开后的节点按两列排列）、当前选择、组级或单节点延迟测试（逐节点显示结果）、搜索和收起。手动选择组可以点击切换，自动选择组为只读；已固定选择的分组可以取消固定、恢复自动选择。代理组的 `icon` 支持内置图标名（如 `globe`、`bolt`）、emoji、`http(s)://` 地址、`data:image/...` URI、内联 SVG，以及 Dashboard 下的相对图片路径；图片加载失败时回退为组名首字母。
- **地球**：节点地理分布可视化页面，支持 **3D 星点地球**（点阵大陆、大气辉光、拖拽旋转、滚轮缩放、自动巡航）与 **2D 世界地图**（拖拽平移、连续横向循环）自由切换。内置 Natural Earth 陆地点阵数据与中/英文、旗帜国家识别，纯本地渲染、离线无 CDN 依赖；按延迟着色显示节点光点，当前出口节点带强调色圆环，正在被活跃连接使用的节点带脉冲光环并绘制大圆弧线与流动粒子；支持国家/地区快捷筛选、搜索、悬停详情提示、点击光点或列表项查看延迟走势详情与单节点测速、一键全部测速。
- **连接**：左侧实时连接列表（固定区域内独立滚动，支持 TCP/UDP 筛选、默认/按当前网速/按空闲时间排序，显示空闲状态并可手动清理空闲连接）与右侧统计侧栏（汇总卡片、实时吞吐、直连/代理/拦截分布、连接时长与流量统计、热点主机排行，按连接/按流量排序）、更详细的来源与目标信息、搜索、关闭单条连接和全部关闭。连接快照优先通过 WebSocket 推送，连接失败时自动回退为每秒轮询。
- **日志**：日志流默认关闭，点击开启后实时输出；日志级别跟随核心配置 `log-level`；支持日志搜索、关闭、清空和下载当前日志。
- **规则**：显示 `/rules` 返回的全部规则（序号、类型、内容、策略、命中次数），支持搜索、单条启用/禁用和“全部启用”。禁用只对当前运行生效，重载配置或重启核心后恢复。
- **工具**：连接设置、主题模式、Geo 资源配置显示与一键更新、自定义测速链接、DNS 查询（记录类型与 DNS 选择）、网站分流检测（按国内 / 国际 / 国际 AI 筛选查看各网站推算出口与命中策略组）、提供者卡片（代理提供者 / 规则提供者的节点数、规则数、更新时间、订阅用量，以及手动更新与健康检查）、快捷操作（测试全部代理组、清空 DNS / Fake-IP 缓存、关闭全部连接、重载配置、检查核心版本）以及关于信息。

布局会随窗口宽度自适应：宽屏使用完整侧边栏和多列卡片，中等宽度自动收起侧边栏文字，窄屏切换为悬浮底部导航和纵向卡片；连接表格也会在较窄窗口隐藏次要列。浅色主题使用蓝色强调色，深色主题采用黑白蓝配色与浅蓝强调色。

## API 接口

面板使用 Concord 的 Clash 兼容 API：

- `GET /version`、`GET/PATCH/PUT /configs`
- `POST /configs/geo`（兼容 `POST /upgrade/geo`）
- `GET /proxies`、`PUT /proxies/:group`、`DELETE /proxies/:name`（取消固定选择）、`GET /proxies/:name/delay`、`GET /group/:name/delay`
- `GET /rules`、`PATCH /rules/disable`
- `GET /providers/proxies`、`PUT /providers/proxies/:name`、`GET /providers/proxies/:name/healthcheck`
- `GET /providers/rules`、`PUT /providers/rules/:name`
- `GET /dns/query?name=…&type=…`
- `GET/DELETE /connections`、`DELETE /connections/:id`
- `GET /traffic`、`GET /memory`、`GET /logs?level=…`，按换行分隔的 JSON 流读取
- `POST /cache/dns/flush`、`POST /cache/fakeip/flush`

Clash API 的普通 `GET /connections` 返回快照；面板优先连接 `ws(s)://…/connections?interval=1000&token=…` 接收推送（Concord 仅在 WebSocket 握手中接受 `token` 查询参数），不支持时回退为每秒 `GET /connections` 轮询。流量、内存和日志使用换行分隔的 `fetch` 流，所以需要支持 `ReadableStream` 的现代浏览器。

首页的出口 IP / ISP 由浏览器直接查询，分别显示 IPv4 和 IPv6 出口：默认优先请求 `api-ipv4.ip.sb` / `api-ipv6.ip.sb`，被拒绝时回退到 `ipinfo.io`。点击 `IP · ip.sb` 可以切换首选查询服务（ip.sb / ipinfo.io），选择会保存在浏览器中。每次查询前会先关闭核心中连接到这些查询服务 host 的旧连接，避免浏览器复用绑定旧节点的长连接；host 列表从 IP 查询端点配置自动生成。它跟随浏览器的网络路径（包括系统代理），不代表核心节点的独立出口。

## 开发

```sh
node --test tests/*.test.mjs
node --check src/main.js
node dev-server.mjs --mock
```

入口是 `index.html`；`src/main.js` 负责挂载外壳和哈希路由视图。`src/api.js` 封装 REST API 和流式接口，`src/ui.js` 提供 DOM、弹窗和提示工具，`src/views/` 包含仪表盘、代理、地球、连接、规则、日志和工具七个页面。`dev-server.mjs` 中的 Mock API 只用于本地预览，不属于面板静态资源。

## 安全提示

这是本地或局域网管理界面，不应直接暴露到公网。核心的外部控制器应绑定到回环地址或可信局域网地址；只要能从回环之外访问，就必须设置密钥；如果需要对外暴露，请在反向代理上终止 TLS。不要把真实密钥提交到配置文件或查询字符串。

## 许可证

GPL-3.0-or-later，与 Concord 一致。布局和交互参考了
[FlClash](https://github.com/concord-net/FlClash)，本目录中的代码为原创。
