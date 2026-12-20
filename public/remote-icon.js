const SAMPLE = 48;
const RETRY_MS = 60000;
const MAX_TINT = 24;
const MAX_FILL = 0.6;
const MIN_SHADE = 0.7;
const MAX_STRAY = 0.04;
const MAX_LETTERING = 0.01;

const known = new Map();

export function remoteIconFile(icon) {
  return typeof icon === 'string' && icon.startsWith('custom:') ? icon.slice('custom:'.length) || null : null;
}

export function isLineIcon(pixels) {
  let inked = 0;
  let tinted = 0;
  let light = 0;
  let dark = 0;
  let black = 0;
  for (let at = 0; at < pixels.length; at += 4) {
    if (pixels[at + 3] < 128) continue;
    inked += 1;
    const low = Math.min(pixels[at], pixels[at + 1], pixels[at + 2]);
    const high = Math.max(pixels[at], pixels[at + 1], pixels[at + 2]);
    if (high - low > MAX_TINT) tinted += 1;
    if (low >= 140) light += 1;
    if (high <= 90) dark += 1;
    if (high <= 64) black += 1;
  }
  if (inked === 0 || inked > (pixels.length / 4) * MAX_FILL || tinted > inked * MAX_STRAY) return false;
  return (light >= inked * MIN_SHADE && black <= inked * MAX_STRAY) || (dark >= inked * MIN_SHADE && light <= inked * MAX_LETTERING);
}

function sampled(image) {
  const canvas = document.createElement('canvas');
  canvas.width = SAMPLE;
  canvas.height = SAMPLE;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(image, 0, 0, SAMPLE, SAMPLE);
  return context.getImageData(0, 0, SAMPLE, SAMPLE).data;
}

export function remoteIcon(url, { className = '', fallback }) {
  const seen = known.get(url);
  if (seen?.failedAt !== undefined && performance.now() - seen.failedAt < RETRY_MS) return fallback();
  const node = document.createElement('span');
  node.className = `remote-art ${className}`.trim();
  node.setAttribute('aria-hidden', 'true');
  const asLine = () => {
    node.classList.add('is-line');
    node.style.setProperty('--art', `url("${url}")`);
    node.replaceChildren();
  };
  if (seen?.line) {
    asLine();
    return node;
  }
  const image = document.createElement('img');
  image.alt = '';
  image.draggable = false;
  image.addEventListener('load', () => {
    const line = seen?.line ?? isLineIcon(sampled(image));
    known.set(url, { line });
    if (line) asLine();
  }, { once: true });
  image.addEventListener('error', () => {
    known.set(url, { failedAt: performance.now() });
    node.replaceWith(fallback());
  }, { once: true });
  image.src = url;
  node.append(image);
  return node;
}
