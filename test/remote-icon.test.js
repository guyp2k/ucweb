import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { iconFor, TYPE_LABELS } from '../public/devices.js';
import { activityIconFor, ICONS } from '../public/icons.js';
import { isLineIcon, remoteIconFile } from '../public/remote-icon.js';
import { Remote } from '../src/remote.js';
import { HOSTNAME, KEY, startFakeRemote, waitFor } from './helpers/fake-remote.js';

const svg = { type: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg"/>' };
const png = { type: 'image/png', body: Buffer.from('89504e470d0a1a0a', 'hex') };

let keysDir;
let fake;
let remote;

async function connect(icons) {
  fake = await startFakeRemote({ icons });
  await writeFile(path.join(keysDir, `${HOSTNAME}.key`), KEY);
  remote = new Remote({ address: fake.address, keysDir, reconnectDelays: [20], heartbeatMs: 60000, powerPollMs: 60000 });
  remote.start();
  await waitFor(() => remote.snapshot().online, { message: 'online' });
}

beforeEach(async () => {
  keysDir = await mkdtemp(path.join(tmpdir(), 'ucweb-icons-'));
});

afterEach(async () => {
  remote?.stop();
  remote = null;
  await fake?.close();
  fake = null;
  await rm(keysDir, { recursive: true, force: true });
});

test('an icon uploaded to the remote is read once and then kept, whatever asks for it', async () => {
  await connect({ 'youtube-tv.svg': svg, 'My Logo.png': png });
  const [first, second] = await Promise.all([remote.iconImage('youtube-tv.svg'), remote.iconImage('youtube-tv.svg')]);
  assert.deepEqual([first.type, first.body.toString()], [svg.type, svg.body]);
  assert.equal(second, first);
  assert.equal((await remote.iconImage('My Logo.png')).type, 'image/png');
  assert.deepEqual(fake.state.iconRequests, ['youtube-tv.svg', 'My Logo.png']);
});

test('a missing icon is asked for again later, and only icon names and image files are accepted', async () => {
  await connect({ 'page.html': { type: 'text/html', body: '<p>' } });
  await assert.rejects(remote.iconImage('gone.svg'), { status: 404 });
  await assert.rejects(remote.iconImage('gone.svg'), { status: 404 });
  assert.deepEqual(fake.state.iconRequests, ['gone.svg', 'gone.svg']);
  await assert.rejects(remote.iconImage('page.html'), { status: 502 });
  for (const name of ['..', '.', '../activities', 'a\\b']) await assert.rejects(remote.iconImage(name), { status: 400 }, name);
  assert.equal(fake.state.iconRequests.length, 3);
});

test('only custom icons are files on the remote', () => {
  assert.equal(remoteIconFile('custom:youtube-tv.svg'), 'youtube-tv.svg');
  for (const icon of ['uc:house', 'custom:', null, undefined, 7]) assert.equal(remoteIconFile(icon), null, String(icon));
});

const picture = (...parts) => Uint8ClampedArray.from(parts.flatMap(([count, ...pixel]) => Array.from({ length: count }, () => pixel).flat()));

test('a one-color drawing on a clear ground follows the theme, a logo or a filled tile keeps its colors', () => {
  const clear = [70, 0, 0, 0, 0];
  assert.equal(isLineIcon(picture(clear, [30, 255, 255, 255, 255])), true, 'white lines');
  assert.equal(isLineIcon(picture(clear, [30, 20, 20, 20, 255])), true, 'black lines');
  assert.equal(isLineIcon(picture(clear, [24, 240, 240, 240, 255], [6, 110, 110, 110, 255])), true, 'white lines with gray shading');
  assert.equal(isLineIcon(picture(clear, [29, 10, 10, 10, 255], [1, 255, 255, 255, 255])), false, 'thin white letters on a black plate');
  assert.equal(isLineIcon(picture(clear, [30, 220, 30, 30, 255])), false, 'one color that is not gray');
  assert.equal(isLineIcon(picture(clear, [20, 255, 255, 255, 255], [10, 10, 10, 10, 255])), false, 'black and white');
  assert.equal(isLineIcon(picture(clear, [25, 255, 255, 255, 255], [5, 255, 0, 0, 255])), false, 'white with a red part');
  assert.equal(isLineIcon(picture([10, 0, 0, 0, 0], [90, 255, 255, 255, 255])), false, 'a filled white tile');
  assert.equal(isLineIcon(picture([100, 0, 0, 0, 0])), false, 'nothing drawn');
});

test('the integrations ucweb has its own tile for have that file, in the style of the other tiles', async () => {
  const devices = await readFile(new URL('../public/devices.js', import.meta.url), 'utf8');
  const tiles = [...devices.match(/INTEGRATION_TILES = \{([^}]*)\}/)[1].matchAll(/'([^']+)': '([^']+)'/g)].map(([, name, file]) => [name, file]);
  assert.deepEqual(tiles.map(([name]) => name), ['Android TV', 'Apple TV', 'Bang & Olufsen', 'Global Caché IR devices', 'Philips Hue', 'Roku']);
  for (const [, file] of tiles) {
    const drawing = await readFile(new URL(`../public/icons/integrations/${file}.svg`, import.meta.url), 'utf8');
    assert.match(drawing, /^<svg [^>]*viewBox="0 0 90 90" width="90" height="90"><defs><linearGradient .*<rect x="1" y="1" width="88" height="88" rx="20" fill="url\(#bg\)"\/>/, file);
    for (const [key, paths] of Object.entries(ICONS)) assert.ok(!paths.every((path) => drawing.includes(`"${path}"`)), `${file} reuses the ${key} icon, whose license needs a notice`);
  }
});

test('every entity type and class without an icon of its own gets a drawn tile, and only drawn icons have a tile color', async () => {
  const css = await readFile(new URL('../public/styles.css', import.meta.url), 'utf8');
  const colored = new Set([...css.matchAll(/\.icon-tile\[data-tile="([^"]+)"\]/g)].map(([, key]) => key));
  const slate = new Set(['remote']);
  for (const key of colored) assert.ok(ICONS[key], `${key} is drawn`);
  for (const type of Object.keys(TYPE_LABELS)) {
    const key = iconFor({ type, icon: null, deviceClass: null });
    assert.notEqual(key, 'layers', type);
    assert.ok(ICONS[key] && (colored.has(key) || slate.has(key)), `${type} has a colored ${key} tile`);
  }
  for (const deviceClass of ['temperature', 'humidity', 'tv', 'speaker', 'receiver', 'streaming_box', 'set_top_box', 'outlet', 'blind']) {
    assert.ok(colored.has(iconFor({ type: 'sensor', icon: null, deviceClass })), deviceClass);
  }
  assert.equal(iconFor({ type: 'webview', icon: 'uc:globe', deviceClass: null }), 'globe');
  assert.equal(iconFor({ type: 'webview', icon: 'uc:camera', deviceClass: null }), 'camera');
  assert.equal(TYPE_LABELS.webview, 'Web page');
  const devices = await readFile(new URL('../public/devices.js', import.meta.url), 'utf8');
  const chosen = devices.match(/export function iconOr\([^]*?\n\}/)[0] + devices.match(/function integrationIcon\([^]*?\n\}/)[0];
  assert.equal(chosen.match(/iconTile\(/g)?.length, 3, 'each fallback is a tile');
  assert.doesNotMatch(chosen, /\bicon\(/, 'no fallback is a bare line icon');
  for (const activity of [{ name: 'Watch TV' }, { name: 'DMP-A10' }, { name: 'Roon' }, { name: 'Spotify' }, { name: 'Rabbit Hole' }, { name: 'Cameras' }, { name: 'Lights' }, { name: 'Other' }]) {
    assert.ok(colored.has(activityIconFor(activity)), activity.name);
  }
});

test('album art fades in on its own rule, so an icon in the same place is never left see-through', async () => {
  const css = await readFile(new URL('../public/styles.css', import.meta.url), 'utf8');
  for (const [, selector] of css.matchAll(/([^{}]+)\{[^{}]*opacity: 0;[^{}]*\}/g)) assert.doesNotMatch(selector, /\.dev-art img/);
});

test('every view that names an activity, entity, integration or page button asks for the remote\'s icon', async () => {
  const read = (name) => readFile(new URL(`../public/${name}`, import.meta.url), 'utf8');
  const [app, devices, pages] = await Promise.all(['app.js', 'devices.js', 'pages.js'].map(read));
  assert.doesNotMatch(app, /icon\(activityIconFor/);
  assert.doesNotMatch(devices, /\bicon\((iconFor|activityIconFor)/);
  assert.equal(devices.match(/lead\.(?:append|replaceChildren)\((?:iconOr|integrationIcon)\(/g)?.length, 4);
  assert.equal(pages.match(/remoteIcon\(iconUrl\(file\)/g)?.length, 2);
});
