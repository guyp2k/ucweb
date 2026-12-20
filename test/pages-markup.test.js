import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const TOKEN = /^[a-z][a-z0-9-]*$/;

function classesMadeBy(source) {
  const classes = new Set();
  const add = (text) => text.split(/\s+/).filter((name) => TOKEN.test(name)).forEach((name) => classes.add(name));
  for (const [, list] of source.matchAll(/el\([^,]+, [`']([^`']+)[`']/g)) add(list.replace(/\$\{[^}]*\}/g, ' '));
  for (const [, args] of source.matchAll(/classList\.(?:add|toggle)\(([^;]*?)\)[;,]/g)) {
    for (const [, name] of args.matchAll(/'([^']+)'/g)) add(name);
  }
  for (const [, name] of source.matchAll(/setAttribute\('class', '([^']+)'\)/g)) add(name);
  for (const [, body] of source.matchAll(/_CLASSES = \{([^}]*)\}/g)) {
    for (const [, name] of body.matchAll(/'([^']+)'/g)) add(name);
  }
  return classes;
}

test('page parts never reuse a class name the app shell styles', async () => {
  const made = classesMadeBy(await readFile(path.join(publicDir, 'pages.js'), 'utf8'));
  const html = await readFile(path.join(publicDir, 'index.html'), 'utf8');
  const shell = new Set([...html.matchAll(/<[^>]*class="([^"]+)"[^>]*>/g)]
    .filter(([tag]) => !tag.includes('id="pages"'))
    .flatMap(([, list]) => list.split(/\s+/)));
  assert.ok(made.has('page-media') && made.has('pages-dot') && made.size > 40, `read ${made.size} page classes`);
  assert.ok(shell.has('page') && shell.size > 40, `read ${shell.size} shell classes`);
  assert.deepEqual([...made].filter((name) => shell.has(name)), []);
});

test('each view switch tab controls a panel that exists, and each view hides the other panel', async () => {
  const html = await readFile(path.join(publicDir, 'index.html'), 'utf8');
  const css = await readFile(path.join(publicDir, 'styles.css'), 'utf8');
  const tabs = [...html.matchAll(/role="tab" data-view="([a-z]+)" aria-controls="([a-z]+)"/g)].map(([, view, panel]) => ({ view, panel }));
  assert.deepEqual(tabs, [{ view: 'pages', panel: 'pages' }, { view: 'controls', panel: 'pad' }]);
  for (const { panel } of tabs) assert.match(html, new RegExp(`id="${panel}" role="tabpanel"`), panel);
  const hiding = css.match(/\.control-panel\[data-view="pages"\] \.pad,\s*\.control-panel\[data-view="controls"\] \.pages \{\s*display: none;/);
  assert.ok(hiding, 'pages view hides the pad and controls view hides the pages');
});

test('button labels, app names, sensor values and select values share one type scale and are centered', async () => {
  const css = await readFile(path.join(publicDir, 'styles.css'), 'utf8');
  const rule = (selector) => {
    const match = css.match(new RegExp(`(?:^|\\n)${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:,[^{]*)? \\{([^}]*)\\}`));
    assert.ok(match, `${selector} has a rule`);
    return Object.fromEntries(match[1].split(';').map((line) => line.split(':').map((part) => part.trim())).filter(([key]) => key));
  };
  const scale = (selector) => {
    const { 'font-family': family, 'font-size': size, 'font-weight': weight } = rule(selector);
    return { family, size, weight };
  };
  const label = scale('.page-key-text');
  for (const selector of ['.page-app-name', '.sensor-number']) assert.deepEqual(scale(selector), label, selector);
  const tiles = rule('.page-sensor');
  assert.equal(tiles['text-align'], 'center');
  assert.equal(tiles['justify-content'], 'center');
  assert.equal(rule('.sensor-value')['justify-content'], 'center');
});

test('every panel on the main page has a titled section head', async () => {
  const html = await readFile(path.join(publicDir, 'index.html'), 'utf8');
  const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
  const sections = [...main.matchAll(/<section class="section[^"]*"[^>]*aria-labelledby="([a-z-]+)"[^>]*>\s*<header class="section-head">\s*<h2 class="section-title" id="([a-z-]+)">([^<]+)<\/h2>/g)];
  assert.deepEqual(sections.map(([, labelledBy, id, title]) => [labelledBy === id, title]), [[true, 'Status'], [true, 'Remote'], [true, 'Activities'], [true, 'Control'], [true, 'Entities']]);
  assert.equal((main.match(/<section\b/g) ?? []).length, 5);
  assert.match(main, /<div class="status" id="status" aria-live="polite"><\/div>/);
});

test('now-playing art is shown whole at any shape, and only the blurred backdrops crop', async () => {
  const css = await readFile(path.join(publicDir, 'styles.css'), 'utf8');
  const fit = (selector) => css.match(new RegExp(`\\n${selector.replace(/[.]/g, '\\.')} \\{[^}]*?object-fit: ([a-z]+);`))?.[1];
  for (const selector of ['.media-art-image', '.player-art-image', '.dev-art > img']) assert.equal(fit(selector), 'contain', selector);
  for (const selector of ['.media-backdrop-image', '.player-backdrop-image']) assert.equal(fit(selector), 'cover', selector);
  const rule = (selector) => css.match(new RegExp(`\\n${selector.replace(/[.]/g, '\\.')} \\{([^}]*)\\}`))[1];
  for (const [image, frame] of [['.media-art-image', '.media-art'], ['.player-art-image', '.player-art']]) {
    assert.match(rule(image), /position: absolute;\s*inset: 0;/, `${image} is pinned to its frame, so a tall image cannot overflow and be clipped`);
    assert.match(rule(frame), /position: relative;/, `${frame} is the frame the image is pinned to`);
  }
});
