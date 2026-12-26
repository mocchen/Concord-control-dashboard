import { hasIcon, icon } from './icons.js';
import { h } from './ui.js?v=20261225-1';

const IMAGE_PATH = /\.(?:png|jpe?g|gif|webp|svg|avif|ico)(?:[?#].*)?$/i;
const ABSOLUTE_IMAGE = /^(?:https?:)?\/\//i;
const DATA_IMAGE = /^(?:data:image\/|blob:)/i;
const RELATIVE_PATH = /^\.{0,2}\//;
const INLINE_SVG = /^\s*(?:<\?xml[^>]*>\s*)?<svg[\s>]/i;

export function groupIconKind(raw) {
  const value = String(raw ?? '').trim();
  if (!value) return 'initial';
  if (hasIcon(value)) return 'builtin';
  if (
    INLINE_SVG.test(value) ||
    ABSOLUTE_IMAGE.test(value) ||
    DATA_IMAGE.test(value) ||
    RELATIVE_PATH.test(value) ||
    IMAGE_PATH.test(value)
  ) {
    return 'image';
  }
  if ([...value].length <= 4 && !/[A-Za-z0-9]/.test(value)) {
    return 'emoji';
  }
  return 'initial';
}

export function groupIconSrc(raw, base = typeof document !== 'undefined' ? document.baseURI : '') {
  const value = String(raw ?? '').trim();
  if (!value) return '';
  if (INLINE_SVG.test(value)) {
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(value)}`;
  }
  if (ABSOLUTE_IMAGE.test(value) || DATA_IMAGE.test(value)) return value;
  try {
    return new URL(value, base || undefined).href;
  } catch {
    return value;
  }
}

const loadedImageSrcs = new Set();
const failedImageSrcs = new Set();

export function groupIconElement(group, { size = 20 } = {}) {
  const raw = String(group?.icon ?? '').trim();
  const name = String(group?.name ?? '').trim();
  const fallback = [...name][0]?.toUpperCase() || '?';
  const kind = groupIconKind(raw);

  if (kind === 'image') {
    const src = groupIconSrc(raw);
    if (failedImageSrcs.has(src)) {
      return h('span', { class: 'group-avatar', title: name, text: fallback });
    }
    const alreadyLoaded = loadedImageSrcs.has(src);
    const node = h('span', { class: 'group-avatar has-image', title: name });
    const image = h('img', {
      src,
      alt: '',
      referrerpolicy: 'no-referrer',
    });
    if (alreadyLoaded) {
      // Cached & already decoded: no load-event swap, paints on the very first frame.
      return node.append(image) || node;
    }
    image.addEventListener('load', () => {
      if (image.naturalWidth > 0) loadedImageSrcs.add(src);
      else {
        failedImageSrcs.add(src);
        node.classList.remove('has-image');
        node.textContent = fallback;
      }
    });
    image.addEventListener('error', () => {
      failedImageSrcs.add(src);
      node.classList.remove('has-image');
      node.textContent = fallback;
    });
    node.append(image);
    return node;
  }

  const node = h('span', {
    class: 'group-avatar',
    title: name,
    text: fallback,
  });
  if (kind === 'builtin') {
    node.classList.add('has-icon');
    node.innerHTML = icon(raw, size);
  } else if (kind === 'emoji') {
    node.classList.add('has-emoji');
    node.textContent = raw;
  }
  return node;
}
