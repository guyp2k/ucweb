import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { Remote, toPages } from '../src/remote.js';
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

async function connect(options) {
  fake = await startFakeRemote({ activities: [activity('act.tv', 'Watch TV')], ...options });
  await writeFile(path.join(keysDir, `${HOSTNAME}.key`), KEY);
  remote = new Remote({ address: fake.address, keysDir, reconnectDelays: [20], heartbeatMs: 60000, powerPollMs: 60000 });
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
