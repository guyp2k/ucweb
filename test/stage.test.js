import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ICONS, activityIconFor } from '../public/icons.js';
import { contrast, createBackdropChoice, mix, veilFor } from '../public/stage.js';
import { splitAt } from '../public/layout.js';

const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const NAVY = [15, 26, 42];
const PALE = [251, 251, 251];
const WHITE = [255, 255, 255];
const BLACK = [0, 0, 0];
const player = (y, height, width = 4) => ({ type: 'media_player', x: 0, y, width, height });
const key = (x, y, extra = {}) => ({ type: 'icon', x, y, width: 1, height: 1, ...extra });
const page = (items, height = 6) => ({ grid: { width: 4, height }, items });

test('text over the background keeps its contrast whatever the picture is, in dark and light themes', () => {
  for (const [background, text] of [[NAVY, [234, 240, 250]], [PALE, [5, 5, 6]]]) {
    for (const samples of [[WHITE], [BLACK], [WHITE, BLACK, [200, 30, 90]]]) {
      const veil = veilFor({ background, samples, inks: [{ color: text, ratio: 4.5 }] });
      for (const sample of samples) {
        const behind = mix(sample, background, veil / 100);
        assert.ok(contrast(text, behind) >= 4.5, `${sample} under ${veil}% gives ${contrast(text, behind).toFixed(2)}:1`);
      }
    }
  }
});

test('a picture that is already easy to read on keeps the dimming set on the remote', () => {
  const dark = { background: NAVY, samples: [[20, 10, 30]], inks: [{ color: [234, 240, 250], ratio: 4.5 }] };
  assert.equal(veilFor({ ...dark, dim: 40 }), 40);
  assert.equal(veilFor({ ...dark, dim: 0 }), 0);
  assert.equal(veilFor({ ...dark, dim: 80 }), 80);
});

test('a page with a full-width player over buttons can split below the player, also with a heading above it', () => {
  assert.equal(splitAt(page([player(0, 4), key(0, 4), key(3, 5)])), 4);
  assert.equal(splitAt(page([{ type: 'text', x: 0, y: 0, width: 4, height: 1 }, player(1, 4), key(0, 5), key(0, 7)], 8)), 5);
});

test('a page keeps its own arrangement when it has no full-width player with something below it', () => {
  assert.equal(splitAt(page([key(0, 0), key(0, 5)])), null);
  assert.equal(splitAt(page([player(0, 6)])), null);
  assert.equal(splitAt(page([player(0, 4, 2), key(0, 5)])), null);
  assert.equal(splitAt(page([player(2, 4), key(0, 0)])), null);
  assert.equal(splitAt(page([player(0, 2), key(0, 1, { height: 3 }), key(0, 5)])), null);
  assert.equal(splitAt(page([player(0, 2), player(2, 2), key(0, 5)])), null);
});

test('an activity gets an icon for what it is, from its icon name first and its own name second', () => {
  const shown = (icon, name) => activityIconFor({ icon, name });
  assert.equal(shown('custom:icon-rh.svg', 'ES-TV-RH'), 'rabbit-hole');
  assert.equal(shown('custom:icon-cameras.svg', 'Security Cameras'), 'camera');
  assert.equal(shown('custom:icon-es-tv.svg', 'Eversolo TV'), 'tv');
  assert.equal(shown('custom:icon-es-dmp-a6.svg', 'Office A6'), 'streamer');
  assert.equal(shown('custom:icon-kodi-round.svg', 'Watch Kodi'), 'tv');
  assert.equal(shown('custom:a1b2c3.png', 'Listen to Music'), 'music');
  assert.equal(shown('uc:headphones', 'Anything'), 'headphones');
  assert.equal(shown(null, 'Something Else'), 'play');
  for (const icon of ['rabbit-hole', 'camera', 'tv', 'streamer', 'music', 'play']) assert.ok(ICONS[icon], icon);
});

test('the see-through look is used only while a background is showing', async () => {
  const css = await readFile(path.join(publicDir, 'styles.css'), 'utf8');
  const root = css.match(/:root \{([^}]*)\}/)[1];
  assert.match(root, /--glass: var\(--surface-glass\);/);
  assert.match(css, /html\.has-stage \{[^}]*--glass: color-mix\(/);
  for (const selector of ['.tile', '.status', '.control-panel', '.system-button']) {
    const rule = css.match(new RegExp(`\\n${selector.replace('.', '\\.')} \\{([^}]*)\\}`))[1];
    assert.match(rule, /background: var\(--(glass|glass-panel)\);/, selector);
  }
});

test('phones never blur what is behind a panel, which is slow on them', async () => {
  const css = await readFile(path.join(publicDir, 'styles.css'), 'utf8');
  assert.match(css.match(/:root \{([^}]*)\}/)[1], /--glass-blur: none;/);
  const wide = css.slice(css.indexOf('@media (min-width: 900px) {'));
  assert.match(wide, /--glass-blur: blur\(/);
  for (const selector of ['.tile', '.status', '.control-panel', '.system-button']) {
    assert.match(css.match(new RegExp(`\\n${selector.replace('.', '\\.')} \\{([^}]*)\\}`))[1], /backdrop-filter: var\(--glass-blur\);/, selector);
  }
});

test('the background follows whichever was used last, the menu or the pages of the running activity', () => {
  const choice = createBackdropChoice();
  const seen = () => choice.pick({ menu: 'menu', fallback: 'fallback' });
  assert.equal(seen(), 'menu', 'nothing running');
  choice.open('music p1', 'activity');
  assert.equal(seen(), 'activity', 'an activity opens');
  choice.useMenu();
  assert.equal(seen(), 'menu', 'a menu page is clicked');
  choice.open('music p1', 'activity');
  assert.equal(seen(), 'menu', 'the same page is only refreshed');
  choice.open('music p2', 'activity');
  assert.equal(seen(), 'activity', 'a swipe, also to a page with the same image');
  choice.useMenu();
  choice.useActivity();
  assert.equal(seen(), 'activity', 'the running activity is tapped');
});

test('without an image for the side used last, the background is the other side\'s, then the fallback', () => {
  const choice = createBackdropChoice();
  choice.open('music p1', 'activity');
  choice.useMenu();
  assert.equal(choice.pick({ fallback: 'fallback' }), 'activity');
  choice.open('music p2', null);
  assert.equal(choice.pick({ menu: 'menu' }), 'menu');
  assert.equal(choice.pick({ fallback: 'fallback' }), 'fallback');
  assert.equal(choice.pick(), null);
});
