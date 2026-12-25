import { icon } from './icons.js';

export function h(tag, props = {}, ...children) {
  const element = document.createElement(tag);
  if (props) {
    for (const [key, value] of Object.entries(props)) {
      if (value === null || value === undefined || value === false) continue;
      if (key === 'class') element.className = value;
      else if (key === 'html') element.innerHTML = value;
      else if (key === 'text') element.textContent = value;
      else if (key === 'style' && typeof value === 'object') {
        Object.assign(element.style, value);
      } else if (key === 'dataset') {
        Object.assign(element.dataset, value);
      } else if (key === 'on') {
        for (const [event, handler] of Object.entries(value)) {
          element.addEventListener(event, handler);
        }
      } else if (value === true) {
        element.setAttribute(key, '');
      } else {
        element.setAttribute(key, String(value));
      }
    }
  }
  appendChildren(element, children);
  return element;
}

export function appendChildren(element, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    if (child instanceof Node) element.append(child);
    else element.append(document.createTextNode(String(child)));
  }
  return element;
}

export function iconElement(name, size = 20, className = '') {
  const holder = document.createElement('span');
  holder.className = 'icon-holder';
  holder.innerHTML = icon(name, size, className);
  return holder.firstElementChild;
}

export function emptyState(iconName, title, detail = '') {
  const node = h('div', { class: 'empty-state' });
  node.append(
    h('div', { class: 'empty-icon', html: icon(iconName, 26) }),
    h('div', { class: 'empty-title', text: title }),
  );
  if (detail) node.append(h('div', { class: 'empty-detail', text: detail }));
  return node;
}

const modalRoot = () => document.getElementById('modal-root') ?? document.body;

export function openModal({
  title,
  content,
  size = 'md',
  dismissible = true,
  onClose,
} = {}) {
  const backdrop = h('div', { class: 'modal-backdrop' });
  const panel = h('div', {
    class: `modal-panel modal-${size}`,
    role: 'dialog',
    'aria-modal': 'true',
    'aria-label': title,
  });
  const head = h('div', { class: 'modal-head' }, h('h2', { class: 'modal-title', text: title }));
  if (dismissible) {
    head.append(
      h('button', {
        class: 'icon-btn subtle compact modal-close',
        type: 'button',
        'aria-label': '关闭',
        html: icon('x', 18),
      }),
    );
  }
  const body = h('div', { class: 'modal-body' });
  if (content instanceof Node) body.append(content);
  else body.append(h('div', { text: String(content ?? '') }));
  panel.append(head, body);
  backdrop.append(panel);

  let closed = false;
  const previousFocus = document.activeElement;
  const close = () => {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey);
    backdrop.classList.add('is-leaving');
    const activeBackdrops = document.querySelectorAll('.modal-backdrop:not(.is-leaving)').length;
    document.body.classList.toggle('modal-open', activeBackdrops > 0);
    if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    window.setTimeout(() => {
      backdrop.remove();
    }, 170);
    onClose?.();
  };
  const onKey = (event) => {
    if (!dismissible) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    }
  };
  if (dismissible) {
    head.querySelector('.modal-close')?.addEventListener('click', close);
    backdrop.addEventListener('pointerdown', (event) => {
      if (event.target === backdrop) close();
    });
    document.addEventListener('keydown', onKey);
  }
  modalRoot().append(backdrop);
  document.body.classList.add('modal-open');
  requestAnimationFrame(() => {
    const focusable =
      panel.querySelector('input, select, textarea') ||
      panel.querySelector('button, [href], [tabindex]:not([tabindex="-1"])');
    focusable?.focus();
  });
  return { element: panel, body, close };
}

export function confirmDialog({
  title,
  message,
  confirmLabel = '确认',
  cancelLabel = '取消',
  danger = false,
}) {
  return new Promise((resolve) => {
    let confirmed = false;
    const content = h('div', { class: 'confirm-content' });
    content.append(h('p', { class: 'confirm-message', text: message }));
    const actions = h('div', { class: 'modal-actions' });
    const cancel = h('button', {
      type: 'button',
      class: 'btn ghost',
      text: cancelLabel,
    });
    const accept = h('button', {
      type: 'button',
      class: `btn ${danger ? 'danger' : 'primary'}`,
      text: confirmLabel,
    });
    actions.append(cancel, accept);
    content.append(actions);
    const modal = openModal({
      title,
      content,
      size: 'sm',
      onClose: () => resolve(confirmed),
    });
    cancel.addEventListener('click', () => modal.close());
    accept.addEventListener('click', () => {
      confirmed = true;
      modal.close();
    });
  });
}

export function toast(message, tone = 'info', { duration = 3200 } = {}) {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const icons = { success: 'check', error: 'x', info: 'info' };
  const node = h('div', { class: `toast ${tone}`, role: 'status' });
  node.append(
    h('span', { class: 'toast-icon', html: icon(icons[tone] ?? icons.info, 16) }),
    h('span', { class: 'toast-text', text: message }),
  );
  root.append(node);
  requestAnimationFrame(() => node.classList.add('show'));
  const remove = () => {
    node.classList.remove('show');
    node.classList.add('leaving');
    setTimeout(() => node.remove(), 240);
  };
  const timer = setTimeout(remove, duration);
  node.addEventListener('click', () => {
    clearTimeout(timer);
    remove();
  });
}

export function setButtonBusy(button, busy, busyLabel) {
  if (busy) {
    button.dataset.label = button.innerHTML;
    button.disabled = true;
    button.classList.add('is-busy');
    if (busyLabel) {
      button.innerHTML = `<span class="button-spinner"></span>${busyLabel}`;
    }
  } else {
    button.disabled = false;
    button.classList.remove('is-busy');
    if (button.dataset.label) {
      button.innerHTML = button.dataset.label;
      delete button.dataset.label;
    }
  }
}
