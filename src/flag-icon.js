import { h } from './ui.js?v=20261225-1';
import { flagForName } from './utils.js?v=2026122809';

const REGIONAL_INDICATOR_PAIR = /[\u{1F1E6}-\u{1F1FF}]{2}/u;
const REGIONAL_INDICATOR_BASE = 0x1f1e6;

export function flagCodeForFlag(flag) {
  const match = String(flag ?? '').match(REGIONAL_INDICATOR_PAIR);
  if (!match) return '';
  return [...match[0]]
    .map((char) =>
      String.fromCharCode(char.codePointAt(0) - REGIONAL_INDICATOR_BASE + 65),
    )
    .join('')
    .toLowerCase();
}

export function flagCodeForName(name) {
  return flagCodeForFlag(flagForName(name));
}

export function flagIconSrc(
  name,
  base = typeof document !== 'undefined' ? document.baseURI : '',
) {
  const code = flagCodeForName(name);
  if (!code) return '';
  const relative = `./assets/flags/4x3/${code}.svg`;
  try {
    return new URL(relative, base || undefined).href;
  } catch {
    return relative;
  }
}

export function flagIconElement(name, { className = '' } = {}) {
  const flag = flagForName(name);
  if (!flagCodeForFlag(flag)) return null;
  const classes = ['flag-icon', className].filter(Boolean).join(' ');
  const image = h('img', {
    class: classes,
    src: flagIconSrc(name),
    alt: flag,
    title: flag,
    width: 20,
    height: 15,
    decoding: 'async',
    loading: 'lazy',
    referrerpolicy: 'no-referrer',
  });
  image.addEventListener('error', () => {
    const fallback = h('span', { class: classes, text: flag, title: flag });
    image.replaceWith(fallback);
  });
  return image;
}
