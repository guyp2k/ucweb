import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { pickBackdrops, Remote, toPages } from '../src/remote.js';
import { activity, HOSTNAME, KEY, startFakeRemote, waitFor } from './helpers/fake-remote.js';

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const grid = { width: 4, height: 6 };
const page = (id, background) => ({ page_id: id, grid, items: [], ...(background ? { background } : {}) });
const backgrounds = (ui) => toPages(ui).pages.map((each) => each.background);
const settings = (background) => {
  const { scale, align, dim } = backgrounds({ pages: [page('p', { image: 'custom:a.png', ...background })] })[0];
  return { scale, align, dim };
};

let keysDir;
let fake;
let remote;

async function connect(options, backgroundsDir = null) {
  fake = await startFakeRemote({ activities: [activity('act.tv', 'Watch TV')], ...options });
  await writeFile(path.join(keysDir, `${HOSTNAME}.key`), KEY);
  remote = new Remote({ address: fake.address, keysDir, backgroundsDir, reconnectDelays: [20], heartbeatMs: 60000, powerPollMs: 60000 });
  remote.start();
  await waitFor(() => remote.snapshot().online, { message: 'online' });
}

beforeEach(async () => {
  keysDir = await mkdtemp(path.join(tmpdir(), 'ucweb-backgrounds-'));
});

afterEach(async () => {
  remote?.stop();
  remote = null;
  await fake?.close();
  fake = null;
  await rm(keysDir, { recursive: true, force: true });
});

test('a page shows its own background, or else the activity\'s default, or else none', () => {
  const own = { image: 'custom:own.png', scale: 'fit', align: 'top', dim: 10 };
  const shared = { image: 'custom:shared.png', scale: 'fill', align: 'center', dim: 40 };
  const [first, second] = backgrounds({ background: shared, pages: [page('a', own), page('b')] });
  assert.deepEqual([first.scale, first.align, first.dim], ['fit', 'top', 10]);
  assert.deepEqual([second.scale, second.align, second.dim], ['fill', 'center', 40]);
  assert.match(first.key, /^[0-9a-f]{20}$/);
  assert.notEqual(first.key, second.key);
  assert.deepEqual(backgrounds({ pages: [page('a')] }), [null]);
});

test('missing or unknown background settings use the remote\'s defaults, and a dim of 0 is kept', () => {
  const defaults = { scale: 'fill', align: 'center', dim: 40 };
  assert.deepEqual(settings({}), defaults);
  assert.deepEqual(settings({ scale: 'tile', align: 'left', dim: 'dark' }), defaults);
  assert.deepEqual(settings({ dim: 81 }), defaults);
  assert.deepEqual(settings({ scale: 'none', align: 'bottom', dim: 0 }), { scale: 'none', align: 'bottom', dim: 0 });
});

test('a background that is not an image stored on the remote is not shown', () => {
  for (const image of [undefined, '', 'custom:', 'uc:lightbulb', 'http://example.com/a.png', 'custom:../../cfg', 7]) {
    assert.deepEqual(backgrounds({ pages: [page('a', { image })] }), [null], String(image));
  }
});

test('a background is read from the remote with the API key, only for a page that was opened', async () => {
  await connect({ uis: { 'act.tv': { background: { image: 'custom:den night.png' }, pages: [page('a')] } }, backgroundImages: { 'den night.png': PNG } });
  const key = toPages({ background: { image: 'custom:den night.png' }, pages: [page('a')] }).pages[0].background.key;
  await assert.rejects(remote.backgroundImage(key), { status: 404 });
  const { pages } = await remote.pages('act.tv');
  assert.equal(pages[0].background.key, key);
  const image = await remote.backgroundImage(key);
  assert.equal(image.type, 'image/png');
  assert.deepEqual(image.body, PNG);
});

test('a background the remote no longer has is refused, not served as an empty picture', async () => {
  await connect({ uis: { 'act.tv': { pages: [page('a', { image: 'custom:gone.png' })] } } });
  const { pages } = await remote.pages('act.tv');
  await assert.rejects(remote.backgroundImage(pages[0].background.key), { status: 502 });
});

test('a remote device\'s own pages keep their default background', async () => {
  await connect({
    entities: { 'remote.avr': { entity_id: 'remote.avr', entity_type: 'remote', name: { en: 'AVR' }, features: ['send_cmd'], attributes: { state: 'ON' }, options: { user_interface: { background: { image: 'custom:remotes.png', dim: 25 }, pages: [page('a')] } } } },
  });
  const { pages } = await remote.pages('remote.avr', 'device');
  assert.equal(pages[0].background?.dim, 25);
});

const look = (file) => toPages({ background: { image: `custom:${file}`, dim: 25 } }).looks;
const menuPage = (name, ...ids) => ({ id: name, name, items: ids.map((entityId) => ({ entityId })) });
const picks = (options) => {
  const { pages, fallback } = pickBackdrops({ files: [], ...options });
  return { ...Object.fromEntries([...pages].map(([id, each]) => [id, each?.file ?? null])), fallback: fallback?.file ?? null };
};

test('a menu page gets the image with its own name from the set the activities use, never a same-named image from elsewhere', () => {
  const looks = new Map([['a', look('bg14-watch.png')]]);
  const files = ['music.jpg', 'title13-music.png', 'bg14-music.png', 'bg14-smart-home.png', 'title13-LMS.png'];
  assert.deepEqual(picks({ looks, files, pages: [menuPage('Music'), menuPage('Smart Home'), menuPage('LMS')] }), {
    Music: 'bg14-music.png', 'Smart Home': 'bg14-smart-home.png', LMS: 'bg14-watch.png', fallback: 'bg14-watch.png',
  });
});

test('a menu page without an image of its own gets the one most of its activities use, also inside groups', () => {
  const looks = new Map([['a', look('x.png')], ['b', look('y.png')], ['c', look('y.png')], ['d', look('x.png')], ['e', look('x.png')]]);
  const grouped = { id: 'G', name: 'G', items: [{ group: { items: [{ entityId: 'b' }] } }] };
  assert.deepEqual(picks({ looks, pages: [menuPage('One', 'a', 'b', 'c'), menuPage('Lights', 'light.1'), grouped] }), {
    One: 'y.png', Lights: 'x.png', G: 'y.png', fallback: 'x.png',
  });
  assert.deepEqual(picks({ looks: new Map([['a', []]]), files: ['bg14-one.png'], pages: [menuPage('One', 'a')] }), { One: null, fallback: null });
});

test('an image picked for a menu page keeps the dimming of its set and can be read from the remote', async () => {
  await connect({
    uis: { 'act.tv': { background: { image: 'custom:bg-watch.png', dim: 25 }, pages: [page('a')] } },
    backgroundImages: { 'bg-watch.png': PNG, 'bg-lights.png': PNG },
    profiles: [{ profile_id: 'home', name: 'Home' }],
    profilePages: { home: [{ page_id: 'n1', profile_id: 'home', name: 'Lights', pos: 1, items: [] }] },
  });
  const { pages, fallback } = await remote.backdrops();
  assert.equal(pages.n1.dim, 25);
  assert.notEqual(pages.n1.key, fallback.key);
  for (const { key } of [pages.n1, fallback]) assert.deepEqual((await remote.backgroundImage(key)).body, PNG);
});

test('one activity whose pages cannot be read does not cost the others their backgrounds', async () => {
  await connect({
    activities: [activity('act.broken', 'Broken'), activity('act.tv', 'Watch TV')],
    uis: { 'act.tv': { background: { image: 'custom:a.png' }, pages: [] } },
  });
  assert.ok((await remote.backdrops()).fallback);
});

test('a menu page with only media players and no image of its own gets the music image of the set', () => {
  const looks = new Map([['a', look('bg14-watch.png')]]);
  const files = ['bg14-music.png', 'bg14-roon.png'];
  const listed = (name, ...types) => ({ id: name, name, items: types.map((type, index) => ({ entityId: index === 0 && type === 'activity' ? 'a' : `e.${index}`, type })) });
  const grouped = { id: 'Speakers', name: 'Speakers', items: [{ group: { items: [{ entityId: 'e.1', type: 'media_player' }] } }] };
  const pages = [listed('LMS', 'media_player', 'media_player'), grouped, listed('Roon', 'media_player'), listed('Mixed', 'media_player', 'light'), listed('Films', 'activity', 'media_player'), listed('Empty')];
  assert.deepEqual(picks({ looks, files, pages }), {
    LMS: 'bg14-music.png', Speakers: 'bg14-music.png', Roon: 'bg14-roon.png', Mixed: 'bg14-watch.png', Films: 'bg14-watch.png', Empty: 'bg14-watch.png', fallback: 'bg14-watch.png',
  });
  assert.equal(picks({ looks, files: [], pages: [listed('LMS', 'media_player')] }).LMS, 'bg14-watch.png');
  assert.equal(picks({ looks, files: [...files, 'bg14-LMS.png'], pages: [listed('LMS', 'media_player')] }).LMS, 'bg14-LMS.png');
});

const SHARP = Buffer.concat([PNG, Buffer.from('sharp')]);
const WIDE = Buffer.concat([PNG, Buffer.from('wide')]);

async function sharpFolder(files) {
  const dir = path.join(keysDir, 'backgrounds');
  await mkdir(dir, { recursive: true });
  for (const [name, body] of Object.entries(files)) await writeFile(path.join(dir, name), body);
  return dir;
}

async function openedKey(file) {
  const { pages } = await remote.pages('act.tv');
  assert.ok(pages[0].background, `${file} is shown`);
  return pages[0].background.key;
}

test('a sharper copy of a background in the backgrounds folder is shown instead of the remote\'s', async () => {
  const dir = await sharpFolder({ 'bg-watch.png': SHARP });
  await connect({ uis: { 'act.tv': { background: { image: 'custom:bg-watch.png' }, pages: [page('a')] } }, backgroundImages: { 'bg-watch.png': PNG } }, dir);
  const key = await openedKey('bg-watch.png');
  assert.deepEqual((await remote.backgroundImage(key)).body, SHARP);
  assert.deepEqual((await remote.backgroundImage(key, { wide: true })).body, SHARP);
});

test('a wide window gets the wide copy of a background, and a tall one the tall copy', async () => {
  const dir = await sharpFolder({ 'bg-watch.png': SHARP, 'bg-watch.wide.png': WIDE });
  await connect({ uis: { 'act.tv': { background: { image: 'custom:bg-watch.png' }, pages: [page('a')] } }, backgroundImages: { 'bg-watch.png': PNG } }, dir);
  const key = await openedKey('bg-watch.png');
  assert.deepEqual((await remote.backgroundImage(key, { wide: true })).body, WIDE);
  assert.deepEqual((await remote.backgroundImage(key)).body, SHARP);
});

test('a wide copy alone serves wide windows, and tall ones still get the remote\'s picture', async () => {
  const dir = await sharpFolder({ 'bg-watch.wide.png': WIDE });
  await connect({ uis: { 'act.tv': { background: { image: 'custom:bg-watch.png' }, pages: [page('a')] } }, backgroundImages: { 'bg-watch.png': PNG } }, dir);
  const key = await openedKey('bg-watch.png');
  assert.deepEqual((await remote.backgroundImage(key, { wide: true })).body, WIDE);
  assert.deepEqual((await remote.backgroundImage(key)).body, PNG);
});

test('without a copy in the folder, or without the folder, the remote\'s background is shown', async () => {
  const dir = await sharpFolder({ 'other.png': SHARP });
  await connect({ uis: { 'act.tv': { background: { image: 'custom:bg-watch.png' }, pages: [page('a')] } }, backgroundImages: { 'bg-watch.png': PNG } }, dir);
  assert.deepEqual((await remote.backgroundImage(await openedKey('bg-watch.png'), { wide: true })).body, PNG);
  remote.stop();
  await fake.close();
  await connect({ uis: { 'act.tv': { background: { image: 'custom:bg-watch.png' }, pages: [page('a')] } }, backgroundImages: { 'bg-watch.png': PNG } }, path.join(keysDir, 'missing'));
  assert.deepEqual((await remote.backgroundImage(await openedKey('bg-watch.png'))).body, PNG);
});

test('a file in the backgrounds folder that is not a picture is refused, not shown', async () => {
  const dir = await sharpFolder({ 'bg-watch.png': Buffer.from('not a picture') });
  await connect({ uis: { 'act.tv': { background: { image: 'custom:bg-watch.png' }, pages: [page('a')] } }, backgroundImages: { 'bg-watch.png': PNG } }, dir);
  await assert.rejects(remote.backgroundImage(await openedKey('bg-watch.png')), { status: 502 });
});

test('a hidden file in the backgrounds folder is never shown, and a background named .. is not shown at all', async () => {
  const dir = await sharpFolder({ '.night.png': SHARP });
  await connect({ uis: { 'act.tv': { background: { image: 'custom:.night.png' }, pages: [page('a')] } }, backgroundImages: { '.night.png': PNG } }, dir);
  assert.deepEqual((await remote.backgroundImage(await openedKey('.night.png'))).body, PNG);
  assert.deepEqual(backgrounds({ pages: [page('a', { image: 'custom:..' })] }), [null]);
});
