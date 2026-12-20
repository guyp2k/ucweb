const SAMPLE = 16;
const STEP = 2;
const MAX_VEIL = 94;
const CLEAR_MS = 250;

const channel = (value) => {
  const part = value / 255;
  return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
};
const luminance = ([r, g, b]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);

export const mix = (from, to, share) => from.map((value, index) => value + (to[index] - value) * share);

export function contrast(a, b) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

export function veilFor({ background, samples, inks, dim = 0 }) {
  const readable = (veil) => samples.every((sample) => {
    const behind = mix(sample, background, veil / 100);
    return inks.every(({ color, ratio }) => contrast(color, behind) >= ratio);
  });
  let veil = dim;
  while (veil < MAX_VEIL && !readable(veil)) veil = Math.min(MAX_VEIL, veil + STEP);
  return veil;
}

export function createStage(root, { html = document.documentElement } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = SAMPLE;
  canvas.height = SAMPLE;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  let wanted = null;
  let shown = null;
  let clearing = null;

  function pixels() {
    const { data } = context.getImageData(0, 0, SAMPLE, SAMPLE);
    return Array.from({ length: SAMPLE * SAMPLE }, (_, index) => [...data.slice(index * 4, index * 4 + 3)]);
  }

  function themeColor(name) {
    context.fillStyle = '#000';
    context.fillStyle = getComputedStyle(html).getPropertyValue(name).trim();
    context.fillRect(0, 0, SAMPLE, SAMPLE);
    return pixels()[0];
  }

  function refresh() {
    if (!shown) return;
    const background = themeColor('--bg');
    const text = themeColor('--text');
    const inks = [{ color: mix(text, background, 0.18), ratio: 4.5 }, { color: themeColor('--accent'), ratio: 3 }];
    root.style.setProperty('--veil', `${veilFor({ background, samples: shown.samples, inks, dim: shown.dim })}%`);
  }

  function clear() {
    clearing = null;
    wanted = null;
    shown = null;
    html.classList.remove('has-stage');
    root.replaceChildren();
  }

  function show(url, background) {
    if (!url) {
      if (wanted !== null && clearing === null) clearing = setTimeout(clear, CLEAR_MS);
      return;
    }
    clearTimeout(clearing);
    clearing = null;
    const key = JSON.stringify([url, background]);
    if (key === wanted) return;
    wanted = key;
    const image = new Image();
    image.className = 'stage-image';
    image.alt = '';
    image.dataset.scale = background.scale;
    image.dataset.align = background.align;
    image.addEventListener('load', () => {
      if (wanted !== key) return;
      context.fillStyle = '#000';
      context.fillRect(0, 0, SAMPLE, SAMPLE);
      context.drawImage(image, 0, 0, SAMPLE, SAMPLE);
      shown = { samples: pixels(), dim: background.dim };
      refresh();
      const previous = [...root.children];
      root.append(image);
      html.classList.add('has-stage');
      const drop = () => previous.forEach((node) => node.remove());
      if (previous.length === 0 || matchMedia('(prefers-reduced-motion: reduce)').matches) drop();
      else image.addEventListener('animationend', drop, { once: true });
    }, { once: true });
    image.addEventListener('error', () => {
      if (wanted !== key) return;
      clear();
      wanted = key;
    }, { once: true });
    image.src = url;
  }

  return { show, refresh };
}

export function createBackdropChoice() {
  let opened = null;
  let own = null;
  let menuLast = false;
  return {
    open(id, background) {
      if (id !== opened) menuLast = false;
      opened = id;
      own = background;
    },
    useMenu() {
      menuLast = true;
    },
    useActivity() {
      menuLast = false;
    },
    pick({ menu = null, fallback = null } = {}) {
      return (menuLast ? menu : null) ?? own ?? menu ?? fallback;
    },
  };
}
