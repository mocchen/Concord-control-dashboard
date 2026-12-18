import { icon } from '../icons.js';
import {
  confirmDialog,
  h,
  setButtonBusy,
  toast,
} from '../ui.js';
import {
  apiDisplay,
  isAbortError,
} from '../utils.js';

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

export function renderTools(container, ctx) {
  container.innerHTML = `
    <div class="tools-grid">
      <section class="card tool-card">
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

      <section class="card tool-card">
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
        <p class="tool-hint">面板默认跟随设备外观。浅色使用蓝色强调色，深色使用暖橙色强调色，与 FlClash 一致。</p>
      </section>

      <section class="card tool-card tool-actions-card">
        <div class="card-header">
          <div class="card-label">${icon('bolt', 16)} 快捷操作</div>
        </div>
        <div class="action-list" id="tool-actions"></div>
      </section>

      <section class="card tool-card">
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
  };

  let destroyed = false;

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
            url: group.testUrl || undefined,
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
  refs.actions.addEventListener('click', (event) => {
    const button = event.target.closest('[data-action]');
    if (button) runAction(button, button.dataset.action);
  });

  buildActions();
  renderConnection();
  renderTheme();
  renderVersion(ctx.version);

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

  return () => {
    destroyed = true;
  };
}
