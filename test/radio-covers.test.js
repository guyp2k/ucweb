import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import WebSocket from 'ws';
import { loadConfig } from '../src/config.js';
import { coversIn, RadioCovers, radioSong } from '../src/radio-covers.js';
import { Remote } from '../src/remote.js';
import { createServer } from '../src/server.js';
import { HOSTNAME, KEY, startFakeRemote, waitFor } from './helpers/fake-remote.js';

const LOGO = Buffer.from('ffd8ffe0', 'hex');
const COVER = Buffer.from('ffd8ffe1', 'hex');
const song = { state: 'PLAYING', media_title: 'Test FM: Lounge', media_artist: 'Some Band - A Song', media_album: '' };

let cleanups;
let hole;

const zone = (imageUrl, { station = 'Test FM: Lounge', artist = 'Some Band', title = 'A Song', ...enrichment } = {}) => ({
  now_playing: {
    two_line: { line1: station, line2: `${artist} - ${title}` },
    radio_lookup: { artist, title },
    ...(imageUrl ? { radio_enrichment: { radioArtworkResolved: true, imageUrl, ...enrichment } } : {}),
  },
});

async function startHole() {
  const state = { zones: [], status: 200, reads: [], paths: [] };
  const server = http.createServer((req, res) => {
    state.reads.push(Date.now());
    state.paths.push(`${req.method} ${req.url}`);
    res.writeHead(state.status, { 'content-type': 'application/json' });
    res.end(state.body ?? JSON.stringify({ zones: state.zones }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  cleanups.push(() => new Promise((resolve) => {
    server.close(resolve);
    server.closeAllConnections();
  }));
  state.url = `http://127.0.0.1:${server.address().port}`;
  return state;
}

function startCovers(options = {}) {
  const covers = new RadioCovers({ url: hole.url, retryDelays: [20, 20], pauseMs: 60000, ...options });
  cleanups.push(() => covers.stop());
  return covers;
}

async function startRemote(covers, attributes = song) {
  const keysDir = await mkdtemp(path.join(tmpdir(), 'ucweb-radio-'));
  await writeFile(path.join(keysDir, `${HOSTNAME}.key`), KEY);
  const fake = await startFakeRemote({
    art: { 'logo.jpg': { type: 'image/jpeg', body: LOGO }, 'cover.jpg': { type: 'image/jpeg', body: COVER } },
    uis: { 'act.tv': { pages: [{ page_id: 'p', grid: { width: 4, height: 6 }, items: [{ type: 'media_player', media_player_id: 'media.roon', location: { x: 0, y: 0 }, size: { width: 4, height: 4 } }] }] } },
  });
  const art = (name) => `http://${fake.address}/art/${name}`;
  fake.state.entities['media.roon'] = {
    entity_id: 'media.roon', entity_type: 'media_player', name: { en: 'Roon' }, features: ['play_pause'],
    attributes: { ...attributes, media_image_url: art('logo.jpg') },
  };
  const remote = new Remote({ address: fake.address, keysDir, reconnectDelays: [20], radioCovers: covers });
  cleanups.push(async () => {
    remote.stop();
    await fake.close();
    await rm(keysDir, { recursive: true, force: true });
  });
  const seen = [];
  remote.on('entity', (view) => seen.push(view));
  remote.start();
  await waitFor(() => remote.snapshot().online, { message: 'online' });
  return { remote, fake, art, seen };
}

beforeEach(async () => {
  cleanups = [];
  hole = await startHole();
});

afterEach(async () => {
  for (const cleanup of cleanups.reverse()) await cleanup();
});

test('a radio song shows the cover Rabbit Hole found, live, in place of the station logo', async () => {
  const covers = startCovers();
  covers.addViewer();
  const { remote, art, seen } = await startRemote(covers);
  hole.zones = [zone(art('cover.jpg'))];
  const before = (await remote.pages('act.tv')).entities['media.roon'].image;
  const update = await waitFor(() => seen.find((view) => view.image !== before), { message: 'cover shown' });
  assert.equal(update.id, 'media.roon');
  assert.deepEqual((await remote.mediaImage('media.roon')).body, COVER);
  assert.deepEqual(hole.paths, ['GET /api/status/live']);
});

test('the next song goes back to the station logo until its own cover is found', async () => {
  const covers = startCovers();
  covers.addViewer();
  const { remote, fake, art, seen } = await startRemote(covers);
  hole.zones = [zone(art('cover.jpg'))];
  const logo = (await remote.pages('act.tv')).entities['media.roon'].image;
  await waitFor(() => seen.some((view) => view.image !== logo), { message: 'cover shown' });
  fake.emit('entity_change', { entity_type: 'media_player', entity_id: 'media.roon', event_type: 'CHANGE', new_state: { attributes: { media_artist: 'Other Band - Other Song' } } });
  const next = await waitFor(() => seen.find((view) => view.artist === 'Other Band - Other Song'), { message: 'next song' });
  assert.equal(next.image, logo);
  assert.deepEqual((await remote.mediaImage('media.roon')).body, LOGO);
});

test('a cover that cannot be loaded falls back to the station logo', async () => {
  const covers = startCovers();
  covers.addViewer();
  const { remote, art, seen } = await startRemote(covers);
  hole.zones = [zone(art('gone.jpg'))];
  const logo = (await remote.pages('act.tv')).entities['media.roon'].image;
  await waitFor(() => seen.some((view) => view.image !== logo), { message: 'cover announced' });
  assert.deepEqual((await remote.mediaImage('media.roon')).body, LOGO);
});

const split = { state: 'PLAYING', media_title: 'Test FM: Lounge', media_artist: 'A Song', media_album: 'Some Band', media_duration: 0 };
const splitZone = (imageUrl, artist = 'Some Band') => {
  const each = zone(imageUrl, { artist });
  each.now_playing.two_line.line2 = `${artist} - A Song`;
  each.now_playing.three_line = { line1: 'Test FM: Lounge', line2: 'A Song', line3: artist };
  return each;
};

test('a radio song that arrives with its artist in the album field gets its cover too', async () => {
  const covers = startCovers();
  covers.addViewer();
  const { remote, art, seen } = await startRemote(covers, split);
  hole.zones = [splitZone(art('cover.jpg'))];
  const logo = (await remote.pages('act.tv')).entities['media.roon'].image;
  await waitFor(() => seen.some((view) => view.image !== logo), { message: 'cover shown' });
  assert.deepEqual((await remote.mediaImage('media.roon')).body, COVER);
});

test('two songs with the same name on one station never swap covers when the artists differ', () => {
  const found = coversIn({ zones: [splitZone('https://art.example/a.jpg')] });
  assert.equal(found.get(radioSong(split)), 'https://art.example/a.jpg');
  assert.equal(found.get(radioSong({ ...split, media_album: 'Other Band' })), undefined);
});

test('a track with an album and a length keeps its own cover and Rabbit Hole is not asked', async () => {
  const covers = startCovers();
  covers.addViewer();
  const { remote, art } = await startRemote(covers, { ...song, media_album: 'An Album', media_duration: 206 });
  hole.zones = [zone(art('cover.jpg'))];
  await remote.pages('act.tv');
  await sleep(80);
  assert.equal(hole.reads.length, 0);
  assert.deepEqual((await remote.mediaImage('media.roon')).body, LOGO);
});

test('a song counts as radio unless it has both an album and a length', () => {
  assert.equal(radioSong(song), 'test fm lounge|some band a song|');
  assert.equal(radioSong({ ...song, media_artist: '' }), null);
  assert.equal(radioSong({ ...song, media_title: undefined }), null);
  assert.equal(radioSong({ ...song, media_album: 'An Album', media_duration: 206 }), null);
  assert.equal(radioSong({ ...song, media_type: 'video' }), null);
  assert.equal(radioSong({ media_title: 'Песня', media_artist: 'Группа' }), 'песня|группа|');
});

test('a cover is taken only for the same song, and only from a web address Rabbit Hole resolved', () => {
  const found = coversIn({ zones: [zone('https://art.example/a.jpg')] });
  assert.equal(found.get(radioSong(song)), 'https://art.example/a.jpg');
  assert.equal(found.get(radioSong({ media_title: 'A song', media_artist: 'Some Bánd' })), 'https://art.example/a.jpg');
  assert.equal(found.get(radioSong({ ...song, media_artist: 'Some Band - A Song (Live)' })), undefined);
  assert.equal(coversIn({ zones: [zone('file:///etc/passwd')] }).size, 0);
  assert.equal(coversIn({ zones: [zone('/api/image/1')] }).size, 0);
  assert.equal(coversIn({ zones: [zone('https://art.example/a.jpg', { radioArtworkResolved: false })] }).size, 0);
  assert.equal(coversIn({ zones: [zone(null), {}, null] }).size, 0);
});

test('Rabbit Hole is asked once per song however often the player reports, and not again when it comes back', async () => {
  const covers = startCovers();
  covers.addViewer();
  hole.zones = [zone('https://art.example/a.jpg')];
  for (let report = 0; report < 20; report += 1) covers.follow('a', { ...song, media_position: report });
  covers.follow('b', song);
  await waitFor(() => covers.cover(song), { message: 'cover' });
  covers.follow('a', { ...song, state: 'PAUSED' });
  covers.follow('a', song);
  await sleep(80);
  assert.equal(hole.reads.length, 1);
});

test('a song Rabbit Hole has no cover for is asked three times and then left alone', async () => {
  const covers = startCovers();
  covers.addViewer();
  hole.zones = [zone(null)];
  covers.follow('a', song);
  await waitFor(() => hole.reads.length === 3, { message: 'three reads' });
  await sleep(120);
  assert.equal(hole.reads.length, 3);
  assert.equal(covers.cover(song), null);
});

test('a cover Rabbit Hole finds a moment later is picked up by the retry', async () => {
  const covers = startCovers({ retryDelays: [60, 60] });
  covers.addViewer();
  covers.follow('a', song);
  await waitFor(() => hole.reads.length === 1, { message: 'first read' });
  hole.zones = [zone('https://art.example/a.jpg')];
  await waitFor(() => covers.cover(song), { message: 'cover' });
  assert.equal(hole.reads.length, 2);
});

test('Rabbit Hole is left alone while no browser is open, and asked when one opens', async () => {
  const covers = startCovers();
  hole.zones = [zone('https://art.example/a.jpg')];
  covers.follow('a', song);
  await sleep(80);
  assert.equal(hole.reads.length, 0);
  covers.addViewer();
  await waitFor(() => covers.cover(song), { message: 'cover' });
  assert.equal(hole.reads.length, 1);
});

test('an open browser counts as a viewer until its connection closes', async () => {
  const covers = startCovers({ retryDelays: [] });
  const auth = { isAuthenticated: async () => true };
  const server = createServer({ remotes: [], publicDir: '.', themes: [], defaultTheme: 'miyara', auth, radioCovers: covers, version: '1' });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  cleanups.push(() => new Promise((resolve) => server.close(resolve)));
  const { port } = server.address();
  covers.follow('a', song);
  const client = new WebSocket(`ws://127.0.0.1:${port}/events`, { origin: `http://127.0.0.1:${port}` });
  await waitFor(() => hole.reads.length === 1, { message: 'asked for the open browser' });
  client.close();
  await new Promise((resolve) => client.once('close', resolve));
  await sleep(50);
  covers.follow('a', { ...song, media_artist: 'Other Band - Other Song' });
  await sleep(80);
  assert.equal(hole.reads.length, 1);
});

test('when Rabbit Hole fails, ucweb warns once, waits before asking again and then recovers', async () => {
  for (const broken of [{ status: 500 }, { body: 'not json' }, { body: '{}' }]) {
    hole = await startHole();
    Object.assign(hole, broken);
    const covers = startCovers({ pauseMs: 100 });
    const warnings = [];
    covers.on('warning', (message) => warnings.push(message));
    covers.addViewer();
    covers.follow('a', song);
    await waitFor(() => hole.reads.length === 2, { message: 'second try' });
    assert.ok(hole.reads[1] - hole.reads[0] >= 95, `waited ${hole.reads[1] - hole.reads[0]} ms`);
    assert.equal(warnings.length, 1);
    Object.assign(hole, { status: 200, body: undefined, zones: [zone('https://art.example/a.jpg')] });
    await waitFor(() => covers.cover(song), { message: 'recovered' });
  }
});

test('the Rabbit Hole address is off by default and must be a plain web address', async () => {
  const load = (url) => loadConfig({ UC_REMOTES: 'a', UCWEB_RABBIT_HOLE_URL: url }).rabbitHoleUrl;
  assert.equal(load(undefined), null);
  assert.equal(load(' '), null);
  assert.equal(load('http://192.168.1.30:3777'), 'http://192.168.1.30:3777');
  for (const bad of ['192.168.1.30:3777', 'ftp://host', 'http://user:pw@host', 'http://host/path']) {
    assert.throws(() => load(bad), /UCWEB_RABBIT_HOLE_URL must be the address/, bad);
  }
  for (const file of ['README.md', 'unraid/ucweb.xml']) {
    assert.match(await readFile(new URL(`../${file}`, import.meta.url), 'utf8'), /UCWEB_RABBIT_HOLE_URL/, file);
  }
});
