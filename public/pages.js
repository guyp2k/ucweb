import { ICONS, resolveIcon } from './icons.js';
import { remoteIcon, remoteIconFile } from './remote-icon.js';
import { splitAt } from './layout.js';
import { snapshotAge } from './camera.js';
import { colorAt, cssColor, spotFor } from './color.js';

const SVG = 'http://www.w3.org/2000/svg';
const SWIPE_DISTANCE = 0.18;
const SWIPE_SPEED = 0.45;
const EDGE_RESISTANCE = 0.32;
const WHEEL_THRESHOLD = 60;
const WHEEL_LOCK_MS = 480;
const WIDGET_CLASSES = { media_player: 'page-media', sensor: 'page-sensor', select: 'page-select', toggle: 'page-toggle', color_wheel: 'page-color' };
const CONFIRM_MS = 4000;
const LIVE_MS = 200;
const HUE_STEP = 10;
const SATURATION_STEP = 16;
const COLOR_KEYS = { ArrowRight: [HUE_STEP, 0], ArrowLeft: [-HUE_STEP, 0], ArrowUp: [0, SATURATION_STEP], ArrowDown: [0, -SATURATION_STEP] };
const MEDIA_STATES = { PLAYING: 'Playing', PAUSED: 'Paused', BUFFERING: 'Buffering', ON: 'On', OFF: 'Off', STANDBY: 'Standby', UNAVAILABLE: 'Unavailable', UNKNOWN: 'Unknown' };

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
}

function icon(key, className = 'page-icon') {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', className);
  for (const d of ICONS[key]) {
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

function clock(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = String(total % 60).padStart(2, '0');
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
}

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const REPEAT_NEXT = { OFF: 'ALL', ALL: 'ONE', ONE: 'OFF' };

export function createPager(root, { onPress, onIndex, onBackground, imageUrl, iconUrl, onOpenPlayer, onPlayer, onColor }) {
  const title = el('div', 'pages-title');
  const name = el('h4', 'pages-name');
  const count = el('span', 'pages-count');
  title.append(name, count);
  const prev = el('button', 'pages-step');
  prev.type = 'button';
  prev.setAttribute('aria-label', 'Previous page');
  prev.append(icon('angle-left', 'pages-step-icon'));
  const next = el('button', 'pages-step');
  next.type = 'button';
  next.setAttribute('aria-label', 'Next page');
  next.append(icon('angle-right', 'pages-step-icon'));
  const home = el('button', 'pages-home');
  home.type = 'button';
  home.setAttribute('aria-label', 'Back to the first page');
  home.title = 'First page';
  home.append(icon('house', 'pages-home-icon'));
  const heading = el('div', 'pages-heading');
  heading.append(home, title);
  const bar = el('div', 'pages-bar');
  bar.append(prev, heading, next);
  const viewport = el('div', 'pages-viewport');
  viewport.tabIndex = 0;
  viewport.setAttribute('role', 'region');
  viewport.setAttribute('aria-roledescription', 'carousel');
  viewport.setAttribute('aria-label', 'Activity pages');
  const track = el('div', 'pages-track');
  viewport.append(track);
  const dots = el('div', 'pages-dots');
  root.replaceChildren(bar, viewport, dots);

  const view = { key: null, pages: [], index: 0, remoteId: null, enabled: true, media: new Map(), items: new Map() };
  const pending = new Map();
  let ticker = null;

  const pageEls = () => [...track.children];

  function fitHeight() {
    const current = pageEls()[view.index];
    if (current) viewport.style.height = `${current.offsetHeight}px`;
  }

  const resize = new ResizeObserver(() => fitHeight());

  function place(offset = 0, animate = true) {
    track.classList.toggle('is-instant', !animate);
    track.style.transform = `translate3d(calc(${-100 * view.index}% + ${offset}px), 0, 0)`;
  }

  function renderChrome(direction) {
    const page = view.pages[view.index];
    const total = view.pages.length;
    name.textContent = page?.name ?? `Page ${view.index + 1}`;
    count.textContent = total > 1 ? `${view.index + 1} / ${total}` : '';
    if (direction && !reducedMotion()) {
      title.classList.remove('is-from-left', 'is-from-right');
      void title.offsetWidth;
      title.classList.add(direction > 0 ? 'is-from-right' : 'is-from-left');
    }
    prev.disabled = view.index === 0;
    home.classList.toggle('is-shown', view.index > 0);
    home.tabIndex = view.index > 0 ? 0 : -1;
    home.setAttribute('aria-hidden', String(view.index === 0));
    next.disabled = view.index >= total - 1;
    bar.classList.toggle('is-single', total < 2);
    dots.hidden = total < 2;
    pageEls().forEach((pageEl, index) => {
      const current = index === view.index;
      pageEl.classList.toggle('is-current', current);
      pageEl.inert = !current;
      pageEl.setAttribute('aria-hidden', String(!current));
    });
    [...dots.children].forEach((dot, index) => {
      dot.classList.toggle('is-current', index === view.index);
      if (index === view.index) dot.setAttribute('aria-current', 'true');
      else dot.removeAttribute('aria-current');
    });
    onBackground?.(`${view.key}\n${page?.id}`, page?.background ?? null);
  }

  function go(index, { animate = true } = {}) {
    const target = Math.max(0, Math.min(view.pages.length - 1, index));
    const direction = Math.sign(target - view.index);
    view.index = target;
    place(0, animate);
    renderChrome(animate ? direction : 0);
    fitHeight();
    onIndex?.(view.pages[target]?.id ?? null);
  }

  function step(delta) {
    if (view.pages.length < 2) return false;
    const target = view.index + delta;
    if (target < 0 || target >= view.pages.length) {
      place(delta * -18, true);
      setTimeout(() => place(0, true), 140);
      return true;
    }
    go(target);
    return true;
  }

  function mediaPosition(entry) {
    const { entity, at } = entry;
    if (entity.position === null) return null;
    if (entity.state !== 'PLAYING') return entity.position;
    const moved = entity.position + (performance.now() - at) / 1000;
    return entity.duration ? Math.min(moved, entity.duration) : moved;
  }

  function paintProgress(node, entry) {
    const progress = node.querySelector('.media-progress');
    if (!progress) return;
    const position = mediaPosition(entry);
    const duration = entry.entity.duration;
    const show = position !== null && duration !== null;
    progress.hidden = !show;
    if (!show) return;
    progress.querySelector('.media-fill').style.transform = `scaleX(${Math.min(1, position / duration)})`;
    progress.querySelector('.media-elapsed').textContent = clock(position);
    progress.querySelector('.media-remaining').textContent = `-${clock(duration - position)}`;
  }

  function tick() {
    let playing = false;
    for (const [id, entry] of view.media) {
      if (entry.entity.state !== 'PLAYING') continue;
      playing = true;
      for (const node of track.querySelectorAll(`.page-media[data-entity="${CSS.escape(id)}"]`)) paintProgress(node, entry);
    }
    if (!playing) {
      clearInterval(ticker);
      ticker = null;
    }
  }

  function startTicker() {
    if (ticker === null && [...view.media.values()].some((entry) => entry.entity.state === 'PLAYING')) ticker = setInterval(tick, 1000);
  }

  function mediaControl(entity, action, label, key, extra = '') {
    const button = el('button', `media-control${extra}`);
    button.type = 'button';
    button.dataset.action = action;
    button.disabled = !view.enabled;
    button.setAttribute('aria-label', `${label}, ${entity.name}`);
    button.title = label;
    button.append(icon(key, 'media-control-icon'));
    return button;
  }

  function mediaControls(entity, showModes) {
    const supports = (feature) => entity.features?.includes(feature);
    const playing = entity.state === 'PLAYING';
    const transport = el('div', 'media-transport');
    if (supports('previous')) transport.append(mediaControl(entity, 'previous', 'Previous', 'previous'));
    if (supports('play_pause')) transport.append(mediaControl(entity, 'play_pause', playing ? 'Pause' : 'Play', playing ? 'pause' : 'play', ' media-main'));
    if (supports('next')) transport.append(mediaControl(entity, 'next', 'Next', 'next'));
    const extras = el('div', 'media-extras');
    if (showModes && supports('shuffle')) {
      const shuffle = mediaControl(entity, 'shuffle', 'Shuffle', 'shuffle', ' media-mode');
      shuffle.classList.toggle('is-on', entity.shuffle === true);
      shuffle.setAttribute('aria-pressed', String(entity.shuffle === true));
      extras.append(shuffle);
    }
    if (showModes && supports('repeat')) {
      const repeat = mediaControl(entity, 'repeat', 'Repeat', 'repeat', ' media-mode');
      const on = entity.repeat === 'ALL' || entity.repeat === 'ONE';
      repeat.classList.toggle('is-on', on);
      repeat.setAttribute('aria-pressed', String(on));
      if (entity.repeat === 'ONE') repeat.append(el('span', 'media-repeat-one', '1'));
      extras.append(repeat);
    }
    if (showModes && supports('browse_media')) extras.append(mediaControl(entity, 'browse_media', 'Browse the library', 'library', ' media-mode'));
    if (showModes && supports('select_source') && entity.sources?.length > 0) {
      const source = mediaControl(entity, 'select_source', entity.source ? `Source: ${entity.source}` : 'Choose a source', 'devices', ' media-mode');
      extras.append(source);
    }
    const controls = el('div', 'media-controls');
    if (transport.childElementCount > 0) controls.append(transport);
    if (extras.childElementCount > 0) controls.append(extras);
    if (controls.childElementCount === 0) return null;
    controls.addEventListener('click', (event) => {
      event.stopPropagation();
      const button = event.target.closest('[data-action]');
      if (!button || button.disabled) return;
      const current = view.media.get(entity.id)?.entity ?? entity;
      button.classList.remove('is-sent');
      void button.offsetWidth;
      button.classList.add('is-sent');
      const { action } = button.dataset;
      if (action === 'shuffle') onPlayer?.(entity.id, action, current.shuffle !== true);
      else if (action === 'repeat') onPlayer?.(entity.id, action, REPEAT_NEXT[current.repeat ?? 'OFF']);
      else onPlayer?.(entity.id, action);
    });
    return controls;
  }

  function fillMedia(node, item, entity) {
    node.classList.toggle('is-openable', Boolean(entity));
    const camera = entity?.camera === true;
    node.classList.toggle('is-camera', camera);
    const fallbackIcon = camera ? 'camera' : 'music';
    const art = el(entity ? 'button' : 'div', 'media-art');
    if (entity) {
      art.type = 'button';
      art.setAttribute('aria-label', `Open the player for ${entity.name}`);
      art.title = 'Open the player';
    }
    const backdrop = el('div', 'media-backdrop');
    node.classList.toggle('is-unavailable', !entity || entity.state === 'UNAVAILABLE');
    if (!entity) {
      art.append(icon('music', 'media-art-icon'));
      const meta = el('div', 'media-meta');
      meta.append(el('span', 'media-title', 'Player not available'), el('span', 'media-sub', 'The remote no longer has this player.'));
      const body = el('div', 'media-body');
      body.append(art, meta);
      node.replaceChildren(backdrop, body);
      return;
    }
    const hasArt = entity.image && entity.state !== 'OFF' && entity.state !== 'UNAVAILABLE';
    if (hasArt) {
      const src = imageUrl(view.remoteId, entity.id, entity.image);
      const image = el('img', 'media-art-image');
      image.alt = '';
      image.decoding = 'async';
      image.src = src;
      image.addEventListener('load', () => image.classList.add('is-loaded'), { once: true });
      image.addEventListener('error', () => {
        image.remove();
        backdrop.replaceChildren();
        art.append(icon(fallbackIcon, 'media-art-icon'));
      }, { once: true });
      art.append(image);
      const blurred = el('img', 'media-backdrop-image');
      blurred.alt = '';
      blurred.src = src;
      backdrop.append(blurred);
    } else {
      art.append(icon(fallbackIcon, 'media-art-icon'));
    }
    const playing = Boolean(entity.title);
    const meta = el('div', 'media-meta');
    meta.append(
      el('span', 'media-title', playing ? entity.title : entity.name),
      el('span', 'media-sub', playing ? [entity.artist, entity.album].filter(Boolean).join(' · ') || entity.name : MEDIA_STATES[entity.state] ?? entity.state ?? ''),
    );
    const stateName = entity.state ?? 'UNKNOWN';
    const badge = el('span', 'media-state', MEDIA_STATES[stateName] ?? stateName);
    badge.dataset.state = stateName;
    const progress = el('div', 'media-progress');
    const barEl = el('div', 'media-bar');
    barEl.append(el('span', 'media-fill'));
    const times = el('div', 'media-times');
    times.append(el('span', 'media-elapsed'), el('span', 'media-remaining'));
    progress.append(barEl, times);
    const body = el('div', 'media-body');
    body.append(art, meta, progress);
    const controls = mediaControls(entity, item.showControls);
    if (controls) body.append(controls);
    node.classList.toggle('has-controls', Boolean(controls));
    node.replaceChildren(backdrop, body);
    if (camera) {
      if (entity.imageAt !== null && entity.imageAt !== undefined) node.append(ageBadge(entity.imageAt));
    } else if (playing) {
      body.append(badge);
    }
    node.classList.toggle('has-art', Boolean(hasArt));
    node.dataset.state = stateName;
    paintProgress(node, view.media.get(entity.id));
  }

  function ageBadge(at) {
    const age = el('span', 'media-state media-age', snapshotAge(Date.now() - at));
    age.dataset.imageAt = String(at);
    return age;
  }

  function widgetLabel(item, entity) {
    if (item.showLabel) return entity?.name ?? null;
    return item.text;
  }

  function fillSensor(node, item, entity) {
    const unavailable = !entity || entity.state === 'UNAVAILABLE';
    node.classList.toggle('is-unavailable', unavailable);
    const value = el('span', 'sensor-value');
    value.append(el('span', 'sensor-number', unavailable ? 'Unavailable' : entity.value ?? 'n/a'));
    if (!unavailable && item.showUnit && entity.unit) value.append(el('span', 'sensor-unit', entity.unit));
    const children = [value];
    const label = widgetLabel(item, entity);
    if (label) children.push(el('span', 'sensor-label', label));
    node.replaceChildren(...children);
    node.title = entity ? `${entity.name}${unavailable ? ' is unavailable' : ''}` : 'This sensor is no longer on the remote.';
  }

  function fillSelect(node, item, entity) {
    const unavailable = !entity || entity.state === 'UNAVAILABLE';
    node.classList.toggle('is-unavailable', unavailable);
    const children = [];
    const label = widgetLabel(item, entity);
    if (label) children.push(el('span', 'sensor-label', label));
    children.push(el('span', 'select-value', unavailable ? 'Unavailable' : entity.option ?? 'n/a'));
    node.replaceChildren(...children);
  }

  function fillWidget(node, item) {
    const entity = view.media.get(item.entityId)?.entity ?? view.items.get(item.entityId) ?? null;
    if (item.type === 'media_player') fillMedia(node, item, entity);
    else if (item.type === 'sensor') fillSensor(node, item, entity);
    else if (item.type === 'select') fillSelect(node, item, entity);
    else {
      if (node.classList.contains('is-picking')) return;
      const focused = node.contains(document.activeElement);
      if (item.type === 'toggle') fillToggle(node, item, entity);
      else fillColor(node, item, entity);
      if (focused) node.querySelector('.toggle-key, .color-wheel')?.focus({ preventScroll: true });
    }
  }

  function refill(entityId) {
    view.pages.forEach((page, pageIndex) => {
      for (const item of page.items) {
        if (item.entityId !== entityId) continue;
        const node = pageEls()[pageIndex]?.querySelector(`[data-index="${item.index}"]`);
        if (node) fillWidget(node, item);
      }
    });
  }

  function expect(key, entityId, value, before) {
    forget(key);
    const entry = { value, before };
    entry.timer = setTimeout(() => {
      if (pending.get(key) !== entry) return;
      pending.delete(key);
      refill(entityId);
    }, CONFIRM_MS);
    pending.set(key, entry);
    refill(entityId);
    return entry;
  }

  function forget(key) {
    clearTimeout(pending.get(key)?.timer);
    pending.delete(key);
  }

  function shownValue(key, reported) {
    const entry = pending.get(key);
    if (!entry) return reported;
    if (JSON.stringify(reported) === JSON.stringify(entry.before)) return entry.value;
    forget(key);
    return reported;
  }

  async function sendExpecting(key, entityId, value, before, send) {
    const entry = expect(key, entityId, value, before);
    const accepted = await send();
    if (accepted || pending.get(key) !== entry) return;
    forget(key);
    refill(entityId);
  }

  function fillToggle(node, item, entity) {
    const reported = entity?.toggles?.[item.feature];
    const problem = !entity || entity.state === 'UNAVAILABLE' ? 'Unavailable' : reported === undefined ? 'Not supported' : null;
    const key = `${item.entityId}\n${item.feature}`;
    const on = problem ? false : shownValue(key, reported);
    const label = widgetLabel(item, entity);
    const button = el('button', 'toggle-key');
    button.type = 'button';
    button.setAttribute('role', 'switch');
    button.setAttribute('aria-checked', String(on));
    button.setAttribute('aria-label', [label ?? entity?.name ?? 'Switch', problem].filter(Boolean).join(', '));
    button.dataset.blocked = String(problem !== null);
    button.disabled = !view.enabled || problem !== null;
    node.classList.toggle('is-unavailable', problem !== null);
    node.classList.toggle('is-stacked', item.labelTop || item.width === 1);
    const lead = el('span', 'toggle-lead');
    if (item.icon) {
      const shown = resolveIcon({ icon: item.icon, hint: null });
      const file = remoteIconFile(item.icon);
      const drawn = () => {
        if (shown.key) return icon(shown.key, 'toggle-icon');
        return shown.glyph ? el('span', 'toggle-glyph', shown.glyph) : document.createDocumentFragment();
      };
      lead.append(file ? remoteIcon(iconUrl(file), { className: 'toggle-icon', fallback: drawn }) : drawn());
    }
    if (label) lead.append(el('span', 'toggle-label', label));
    if (lead.childElementCount > 0) button.append(lead);
    if (problem) button.append(el('span', 'toggle-problem', problem));
    else {
      const track = el('span', 'toggle-track');
      track.append(el('span', 'toggle-thumb'));
      button.append(track);
    }
    button.addEventListener('click', () => {
      if (button.disabled || node.dataset.sending === 'true') return;
      node.dataset.sending = 'true';
      sendExpecting(key, item.entityId, !on, reported, () => onPress(view.pages.find((page) => page.items.includes(item)).id, item.index))
        .finally(() => delete node.dataset.sending);
    });
    node.replaceChildren(button);
  }

  function fillColor(node, item, entity) {
    const supported = entity?.type === 'light' && entity.features.includes('color');
    const problem = !entity || entity.state === 'UNAVAILABLE' ? 'Unavailable' : supported ? null : 'Not supported';
    node.classList.toggle('is-unavailable', problem !== null);
    const label = widgetLabel(item, entity);
    const labelEl = label ? el('span', 'sensor-label', label) : null;
    if (problem) {
      node.replaceChildren(...[labelEl, el('span', 'toggle-problem', problem)].filter(Boolean));
      return;
    }
    const key = `${item.entityId}\ncolor`;
    const wheel = el('div', 'color-wheel');
    wheel.tabIndex = 0;
    wheel.setAttribute('role', 'slider');
    wheel.setAttribute('aria-label', `Color, ${label ?? entity.name}`);
    wheel.setAttribute('aria-valuemin', '0');
    wheel.setAttribute('aria-valuemax', '360');
    wheel.setAttribute('aria-disabled', String(!view.enabled));
    const spot = el('span', 'color-spot');
    wheel.append(spot);
    let picked = shownValue(key, entity.color);
    const paint = () => {
      spot.hidden = !picked;
      wheel.setAttribute('aria-valuenow', String(picked?.hue ?? 0));
      wheel.setAttribute('aria-valuetext', picked ? `Hue ${Math.round(picked.hue)} degrees, saturation ${Math.round((picked.saturation / 255) * 100)}%` : 'No color reported');
      if (!picked) return;
      const { x, y } = spotFor(picked);
      spot.style.left = `${50 + x * 50}%`;
      spot.style.top = `${50 + y * 50}%`;
      spot.style.background = cssColor(picked);
    };
    const commit = () => sendExpecting(key, item.entityId, picked, entity.color, () => onColor(item.entityId, picked));
    const pick = (event) => {
      const box = wheel.getBoundingClientRect();
      picked = colorAt(event.clientX - box.left - box.width / 2, event.clientY - box.top - box.height / 2, box.width / 2);
      paint();
    };
    let pointer = null;
    let liveTimer = null;
    const stop = () => {
      pointer = null;
      clearTimeout(liveTimer);
      liveTimer = null;
      node.classList.remove('is-picking');
    };
    wheel.addEventListener('pointerdown', (event) => {
      event.stopPropagation();
      if (!view.enabled || pointer !== null || (event.pointerType === 'mouse' && event.button !== 0)) return;
      pointer = event.pointerId;
      wheel.setPointerCapture(pointer);
      node.classList.add('is-picking');
      pick(event);
    });
    wheel.addEventListener('pointermove', (event) => {
      if (event.pointerId !== pointer) return;
      pick(event);
      if (!item.live || liveTimer !== null) return;
      liveTimer = setTimeout(() => {
        liveTimer = null;
        onColor(item.entityId, picked);
      }, LIVE_MS);
    });
    wheel.addEventListener('pointerup', (event) => {
      if (event.pointerId !== pointer) return;
      pick(event);
      stop();
      commit();
    });
    wheel.addEventListener('pointercancel', (event) => {
      if (event.pointerId !== pointer) return;
      stop();
      refill(item.entityId);
    });
    let keyed = false;
    wheel.addEventListener('keydown', (event) => {
      const move = COLOR_KEYS[event.key];
      if (!move) return;
      event.preventDefault();
      event.stopPropagation();
      if (!view.enabled) return;
      const from = picked ?? { hue: 0, saturation: 0 };
      picked = {
        hue: Math.round(from.hue + move[0] + 360) % 360,
        saturation: Math.min(255, Math.max(0, Math.round(from.saturation + move[1]))),
      };
      keyed = true;
      node.classList.add('is-picking');
      paint();
    });
    const commitKeys = () => {
      if (!keyed) return;
      keyed = false;
      node.classList.remove('is-picking');
      commit();
    };
    wheel.addEventListener('keyup', commitKeys);
    wheel.addEventListener('blur', commitKeys);
    paint();
    const frame = el('div', 'color-frame');
    frame.append(wheel);
    node.replaceChildren(...(item.labelTop ? [labelEl, frame] : [frame, labelEl]).filter(Boolean));
  }

  function buildItem(page, item, order) {
    const { width: cols, height: rows } = page.grid;
    if (item.x >= cols || item.y >= rows) return null;
    const width = Math.min(item.width, cols - item.x);
    const height = Math.min(item.height, rows - item.y);
    let node;
    if (item.type === 'text' || item.type === 'icon') {
      node = el(item.action ? 'button' : 'div', `page-item ${item.action ? 'page-key' : 'page-static'}`);
      if (item.action) {
        node.type = 'button';
        node.disabled = !view.enabled;
        node.addEventListener('click', () => {
          if (node.disabled) return;
          node.classList.remove('is-sent');
          void node.offsetWidth;
          node.classList.add('is-sent');
          onPress(page.id, item.index);
        });
      }
      if (item.type === 'text') {
        node.classList.add('is-text');
        node.append(el('span', 'page-key-text', item.text));
      } else {
        const shown = resolveIcon(item);
        const caption = shown.key && shown.caption ? [el('span', 'page-caption', shown.caption)] : [];
        const draw = () => {
          node.classList.remove('is-art', 'is-alone');
          if (shown.key) {
            node.classList.add('is-icon');
            node.replaceChildren(icon(shown.key), ...caption);
          } else if (shown.glyph) {
            node.classList.add('is-glyph');
            node.replaceChildren(el('span', 'page-glyph', shown.glyph));
          } else {
            node.classList.add(shown.app ? 'is-app' : 'is-text');
            node.replaceChildren(el('span', shown.app ? 'page-app-name' : 'page-key-text', shown.caption));
          }
        };
        const file = remoteIconFile(item.icon);
        if (file) {
          node.classList.add('is-icon', 'is-art');
          node.classList.toggle('is-alone', caption.length === 0);
          node.append(remoteIcon(iconUrl(file), {
            className: 'page-art',
            fallback: () => {
              node.classList.remove('is-icon');
              queueMicrotask(draw);
              return document.createDocumentFragment();
            },
          }), ...caption);
        } else {
          draw();
        }
        const label = shown.caption ?? shown.glyph ?? (shown.key ? shown.key.replace(/-/g, ' ') : null);
        if (label) node.setAttribute('aria-label', label);
        if (label && item.action) node.title = label;
      }
      if (width === 1 && height === 1) node.classList.add('is-compact');
    } else {
      node = el('div', `page-item ${WIDGET_CLASSES[item.type]}`);
      node.dataset.entity = item.entityId;
      node.dataset.index = String(item.index);
      if (item.type === 'media_player') {
        node.addEventListener('click', (event) => {
          if (event.target.closest('.media-controls')) return;
          if (view.media.has(item.entityId)) onOpenPlayer?.(item.entityId);
        });
      }
      fillWidget(node, item);
    }
    for (const [name, value] of Object.entries({ x: item.x, y: item.y, w: width, h: height })) node.style.setProperty(`--${name}`, String(value));
    node.style.setProperty('--order', String(Math.min(order, 24)));
    if (height >= 3 || (height >= 2 && width <= 2)) node.classList.add('is-tall');
    if (width >= 3) node.classList.add('is-wide');
    return node;
  }

  function buildPage(page, index, total, widest) {
    const section = el('section', 'pages-slide');
    section.setAttribute('role', 'group');
    section.setAttribute('aria-roledescription', 'page');
    section.setAttribute('aria-label', `${page.name ?? `Page ${index + 1}`}, ${index + 1} of ${total}`);
    const grid = el('div', 'page-grid');
    grid.style.setProperty('--cols', String(page.grid.width));
    grid.style.setProperty('--rows', String(page.grid.height));
    grid.style.setProperty('--span', String(page.grid.width / widest));
    const split = splitAt(page);
    const parts = split === null ? [grid] : [el('div', 'page-part is-player'), el('div', 'page-part is-keys')];
    if (split !== null) {
      grid.classList.add('is-split');
      grid.style.setProperty('--split', String(split));
      grid.append(...parts);
    }
    page.items.forEach((item, order) => {
      const node = buildItem(page, item, order);
      if (node) parts[split !== null && item.y >= split ? 1 : 0].append(node);
    });
    section.append(grid);
    return section;
  }

  function show({ key, pages, entities, pageId, remoteId }) {
    const fresh = key !== view.key;
    if (fresh) for (const waiting of [...pending.keys()]) forget(waiting);
    view.key = key;
    view.remoteId = remoteId;
    view.pages = pages;
    view.media.clear();
    view.items.clear();
    const now = performance.now();
    for (const entity of Object.values(entities)) {
      if (entity.type === 'media_player') view.media.set(entity.id, { entity, at: now });
      else view.items.set(entity.id, entity);
    }
    const remembered = pages.findIndex((page) => page.id === pageId);
    const current = fresh ? Math.max(0, remembered) : Math.min(view.index, Math.max(0, pages.length - 1));
    const widest = Math.max(...pages.map((page) => page.grid.width));
    resize.disconnect();
    track.replaceChildren(...pages.map((page, index) => buildPage(page, index, pages.length, widest)));
    for (const pageEl of pageEls()) resize.observe(pageEl);
    dots.replaceChildren(...pages.map((page, index) => {
      const dot = el('button', 'pages-dot');
      dot.type = 'button';
      dot.setAttribute('aria-label', `Show ${page.name ?? `page ${index + 1}`}`);
      dot.addEventListener('click', () => go(index));
      return dot;
    }));
    root.hidden = pages.length === 0;
    root.classList.toggle('is-entering', fresh && !reducedMotion());
    view.index = current;
    place(0, false);
    renderChrome(0);
    requestAnimationFrame(fitHeight);
    clearInterval(ticker);
    ticker = null;
    startTicker();
    if (fresh) setTimeout(() => root.classList.remove('is-entering'), 900);
  }

  function updateEntity(entity) {
    if (entity.type === 'media_player') {
      if (entity.missing) view.media.delete(entity.id);
      else view.media.set(entity.id, { entity, at: performance.now() });
    } else if (entity.missing) {
      view.items.delete(entity.id);
    } else {
      view.items.set(entity.id, entity);
    }
    refill(entity.id);
    startTicker();
  }

  function setEnabled(enabled) {
    view.enabled = enabled;
    for (const key of track.querySelectorAll('.page-key, .media-control, .toggle-key')) key.disabled = !enabled || key.dataset.blocked === 'true';
    for (const wheel of track.querySelectorAll('.color-wheel')) wheel.setAttribute('aria-disabled', String(!enabled));
  }

  function clear() {
    for (const key of [...pending.keys()]) forget(key);
    view.key = null;
    view.pages = [];
    view.media.clear();
    view.items.clear();
    clearInterval(ticker);
    ticker = null;
    resize.disconnect();
    track.replaceChildren();
    dots.replaceChildren();
    root.hidden = true;
    onBackground?.(null, null);
  }

  prev.addEventListener('click', () => step(-1));
  home.addEventListener('click', () => {
    if (view.index > 0) go(0);
  });
  next.addEventListener('click', () => step(1));

  viewport.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    if (event.target !== viewport) return;
    event.preventDefault();
    event.stopPropagation();
    step(event.key === 'ArrowLeft' ? -1 : 1);
  });

  let wheel = 0;
  let wheelLocked = false;
  viewport.addEventListener('wheel', (event) => {
    if (Math.abs(event.deltaX) <= Math.abs(event.deltaY) || view.pages.length < 2) return;
    event.preventDefault();
    if (wheelLocked) return;
    wheel += event.deltaX;
    if (Math.abs(wheel) < WHEEL_THRESHOLD) return;
    step(wheel > 0 ? 1 : -1);
    wheel = 0;
    wheelLocked = true;
    setTimeout(() => {
      wheelLocked = false;
    }, WHEEL_LOCK_MS);
  }, { passive: false });

  let drag = null;
  let swallowClick = false;
  viewport.addEventListener('pointerdown', (event) => {
    if (view.pages.length < 2 || (event.pointerType === 'mouse' && event.button !== 0)) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, t: performance.now(), dx: 0, active: false };
  });
  viewport.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.active) {
      if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy)) {
        if (Math.abs(dy) > 12) drag = null;
        return;
      }
      drag.active = true;
      drag.x = event.clientX;
      drag.t = performance.now();
      viewport.setPointerCapture(event.pointerId);
      viewport.classList.add('is-dragging');
      return;
    }
    const atEdge = (dx > 0 && view.index === 0) || (dx < 0 && view.index === view.pages.length - 1);
    drag.dx = atEdge ? dx * EDGE_RESISTANCE : dx;
    place(drag.dx, false);
  });
  const endDrag = (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const { active, dx, t } = drag;
    drag = null;
    viewport.classList.remove('is-dragging');
    if (!active) return;
    swallowClick = true;
    setTimeout(() => {
      swallowClick = false;
    }, 0);
    const speed = Math.abs(dx) / Math.max(1, performance.now() - t);
    const far = Math.abs(dx) > viewport.clientWidth * SWIPE_DISTANCE;
    const target = (far || speed > SWIPE_SPEED) && dx !== 0 ? view.index - Math.sign(dx) : view.index;
    if (target !== view.index && target >= 0 && target < view.pages.length) go(target);
    else place(0, true);
  };
  viewport.addEventListener('pointerup', endDrag);
  viewport.addEventListener('pointercancel', endDrag);
  viewport.addEventListener('click', (event) => {
    if (!swallowClick) return;
    event.preventDefault();
    event.stopPropagation();
  }, true);

  return {
    show,
    updateEntity,
    setEnabled,
    clear,
    step,
    home: () => view.index > 0 && go(0),
    media: (entityId) => view.media.get(entityId) ?? null,
    get key() { return view.key; },
    get hasPages() { return view.pages.length > 0; },
  };
}
