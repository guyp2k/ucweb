import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import vm from 'node:vm';

const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const read = (file) => readFile(path.join(publicDir, file), 'utf8');

function mediaBlock(css, query) {
  const start = css.indexOf(`@media (${query}) {\n  .${query.startsWith('min') ? 'menu-button' : 'nav-fold'}`);
  assert.ok(start >= 0, `${query} block`);
  return css.slice(start, css.indexOf('\n}\n', start));
}

test('the sidebar has a named button that folds it, outside the page list', async () => {
  const html = await read('index.html');
  const nav = html.match(/<nav class="nav"[\s\S]*?<\/nav>/)[0];
  assert.match(nav, /<button class="nav-fold" id="nav-fold" type="button" aria-label="Show icons only" title="Show icons only" aria-controls="nav">/);
  assert.ok(nav.indexOf('id="nav-fold"') < nav.indexOf('id="nav-pages"'));
});

test('the folded look applies only where the sidebar is pinned, so the slide-out menu always has names', async () => {
  const css = await read('styles.css');
  const pinned = mediaBlock(css, 'min-width: 1200px');
  const rules = [...css.matchAll(/:root\[data-nav="icons"\] [^{}]+\{/g)].map(([rule]) => rule);
  const outside = rules.filter((rule) => !pinned.includes(rule));
  assert.ok(rules.length >= 8, `found ${rules.length} folded rules`);
  assert.deepEqual(outside, [':root[data-nav="icons"] .nav-fold-in {']);
  assert.match(mediaBlock(css, 'max-width: 1199px'), /\.nav-fold,\s*\.nav-tip \{\s*display: none;/);
});

test('folded page names stay readable for screen readers', async () => {
  const pinned = mediaBlock(await read('styles.css'), 'min-width: 1200px');
  const names = pinned.match(/:is\(\.nav-text, \.nav-count\) \{([^}]*)\}/)[1];
  assert.match(names, /clip-path: inset\(50%\);/);
  assert.doesNotMatch(names, /display: none|visibility: hidden/);
});

test('a saved sidebar choice is applied before the page is drawn, and anything else is ignored', async () => {
  const script = await read('theme-boot.js');
  const boot = (value) => {
    const dataset = {};
    vm.runInNewContext(script, {
      localStorage: { getItem: (key) => (key === 'ucweb.nav' ? value : null) },
      document: { documentElement: { dataset }, getElementById: () => ({}) },
    });
    return dataset.nav;
  };
  assert.equal(boot('icons'), 'icons');
  assert.equal(boot('names'), 'names');
  assert.equal(boot(null), undefined);
  assert.equal(boot('<b>'), undefined);
});
