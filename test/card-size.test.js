import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import vm from 'node:vm';

const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const read = (file) => readFile(path.join(publicDir, file), 'utf8');

test('the top bar offers a card size menu of Compact, Standard and Expanded, smallest first', async () => {
  const html = await read('index.html');
  const start = html.indexOf('<label class="theme-picker card-picker" title="Card size">');
  assert.ok(start > 0, 'card picker is in the page');
  const picker = html.slice(start, html.indexOf('</label>', start));
  assert.match(picker, /<svg class="theme-icon"[^>]*aria-hidden="true"/);
  const options = [...picker.matchAll(/<option value="([a-z]+)">([A-Za-z]+)<\/option>/g)].map(([, value, name]) => `${value}=${name}`);
  assert.deepEqual(options, ['compact=Compact', 'standard=Standard', 'large=Expanded']);
  assert.match(picker, /<select id="card-select" aria-label="Card size">/);
});

const topLevel = (selector) => {
  const parts = [''];
  let depth = 0;
  for (const char of selector) {
    if (char === '(') depth += 1;
    if (char === ')') depth -= 1;
    if (char === ',' && depth === 0) parts.push('');
    else parts[parts.length - 1] += char;
  }
  return parts.map((part) => part.trim());
};

test('the big launcher cards show only while the card size is not compact', async () => {
  const css = await read('styles.css');
  const selectors = [...css.matchAll(/(?:^|\n|\})\s*([^{}@]+)\{/g)].map(([, selector]) => selector.trim())
    .filter((selector) => !selector.startsWith(':root[data-cards="compact"]') && !selector.startsWith(':root[data-cards="standard"]'))
    .filter((selector) => selector.includes('.is-idle .activity-grid:not(.is-devices)') || selector.includes('.is-idle .activities > .activity-grid'));
  assert.ok(selectors.length >= 10, `found ${selectors.length} launcher rules`);
  for (const selector of selectors) {
    for (const part of topLevel(selector)) assert.match(part.trim(), /^:root:not\(\[data-cards="compact"\]\) \.is-idle /, part.trim());
  }
});

test('on a phone compact cards are one per row, like the player cards', async () => {
  const css = await readFile(path.join(publicDir, 'styles.css'), 'utf8');
  const phone = css.slice(css.indexOf('@media (max-width: 640px) {'));
  const rule = phone.match(/\n {2}:root\[data-cards="compact"\] \.activity-grid \{([^}]*)\}/);
  assert.ok(rule, 'phone rule for compact cards');
  assert.match(rule[1], /grid-template-columns: minmax\(0, 1fr\);/);
});

const ruleBody = (css, selector) => css.match(new RegExp(`\\n${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`))?.[1];

test('compact activity cards are about as big as the device cards and use the same columns', async () => {
  const css = await readFile(path.join(publicDir, 'styles.css'), 'utf8');
  const scope = ':root[data-cards="compact"] .is-idle .activity-grid:not(.is-devices)';
  assert.match(ruleBody(css, scope) ?? '', /grid-template-columns: repeat\(auto-fill, minmax\(250px, 1fr\)\);/);
  assert.match(css.match(/\n\.activity-grid\.is-devices \{([^}]*)\}/)[1], /minmax\(250px, 1fr\)/);
  const main = ruleBody(css, `${scope} .tile-main`) ?? '';
  assert.ok(Number(main.match(/min-height: (\d+)px/)?.[1]) >= 110, 'desktop card height');
  assert.match(main, /grid-template-columns: 56px minmax\(0, 1fr\);/);
  assert.match(ruleBody(css, `${scope} .tile-icon`) ?? '', /width: 56px;\s*height: 56px;/);
});

test('the last control of a device card sits on its bottom edge, so buttons line up across a row', async () => {
  const css = await readFile(path.join(publicDir, 'styles.css'), 'utf8');
  assert.match(ruleBody(css, '.dev-tile > :last-child:not(.dev-head)') ?? '', /margin-top: auto;/);
});

test('the saved card size is applied before the page paints, and only a known size is used', async () => {
  const boot = await read('theme-boot.js');
  const run = (stored) => {
    const dataset = {};
    vm.runInNewContext(boot, {
      localStorage: { getItem: (key) => stored[key] ?? null },
      document: { documentElement: { dataset }, getElementById: () => ({}) },
    });
    return dataset.cards;
  };
  assert.equal(run({ 'ucweb.cards': 'compact' }), 'compact');
  assert.equal(run({ 'ucweb.cards': 'standard' }), 'standard');
  assert.equal(run({ 'ucweb.cards': 'large' }), 'large');
  assert.equal(run({ 'ucweb.cards': 'huge' }), undefined);
  assert.equal(run({}), undefined);
});

test('choosing a card size sets it on the page and keeps it in this browser', async () => {
  const app = await read('app.js');
  assert.match(app, /cards: 'ucweb\.cards'/);
  const init = app.slice(app.indexOf('function initCardPicker()'), app.indexOf('\n}\n', app.indexOf('function initCardPicker()')));
  assert.match(init, /save\(STORAGE\.cards, select\.value\)/);
  assert.match(init, /\['compact', 'standard'\]\.includes\(saved\) \? saved : 'large'/);
  assert.match(init, /document\.documentElement\.dataset\.cards = /);
  assert.match(app, /\n {2}initCardPicker\(\);/);
});

test('standard cards sit between compact and expanded: more per row and smaller than expanded, still stacked', async () => {
  const css = await read('styles.css');
  const wide = css.slice(css.indexOf(':root[data-cards="compact"] .is-idle .activity-grid:not(.is-devices) .tile-name {'));
  const desktop = wide.slice(wide.indexOf('@media (min-width: 700px) {'));
  const scope = ':root[data-cards="standard"] .is-idle .activity-grid:not(.is-devices)';
  const inner = (selector) => desktop.match(new RegExp(`\\n {2}${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`))?.[1] ?? '';
  assert.match(inner(':root[data-cards="standard"] .is-idle .activities > .activity-grid:not(.is-devices)'), /grid-template-columns: repeat\(auto-fill, minmax\(190px, 1fr\)\);/);
  assert.equal(Number(inner(`${scope} .tile`).match(/min-height: (\d+)px/)?.[1]), 160);
  assert.match(inner(`${scope} .tile-icon`), /width: 56px;\s*height: 56px;/);
  assert.equal(Number(ruleBody(css, `${scope} .tile`)?.match(/min-height: (\d+)px/)?.[1]), 124);
  assert.match(ruleBody(css, `${scope} .tile-icon`) ?? '', /width: 44px;\s*height: 44px;/);
  assert.doesNotMatch(css, /:root\[data-cards="standard"\][^{]*\.tile-main \{[^}]*grid-template-columns/);
});
