import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { Remote, toEntityView, toPages } from '../src/remote.js';
import { activity, HOSTNAME, KEY, startFakeRemote, waitFor } from './helpers/fake-remote.js';

const entity = (id, type, features, attributes) => ({ entity_id: id, entity_type: type, name: { en: id }, features, attributes });

const ENTITIES = {
  'light.lamp': entity('light.lamp', 'light', ['toggle', 'dim', 'color'], { state: 'ON', hue: 30, saturation: 200 }),
  'light.white': entity('light.white', 'light', ['dim'], { state: 'OFF' }),
  'switch.fan': entity('switch.fan', 'switch', [], { state: 'ON' }),
  'climate.hall': entity('climate.hall', 'climate', ['on_off', 'heat'], { state: 'HEAT' }),
  'media.amp': entity('media.amp', 'media_player', ['on_off', 'mute', 'unmute', 'shuffle'], { state: 'STANDBY', muted: true, shuffle: false }),
  'media.tv': entity('media.tv', 'media_player', ['toggle', 'mute_toggle'], { state: 'ON', muted: false }),
  'sensor.temp': entity('sensor.temp', 'sensor', [], { state: 'ON', value: '20' }),
  'remote.avr': {
    ...entity('remote.avr', 'remote', ['on_off', 'send_cmd'], { state: 'OFF' }),
    options: { user_interface: { pages: [{ page_id: 'main', grid: { width: 4, height: 6 }, items: [{ type: 'toggle', text: 'Power', location: { x: 0, y: 0 }, size: { width: 2, height: 1 } }] }] } },
  },
};

const at = (y, width = 2, height = 1) => ({ location: { x: 0, y }, size: { width, height } });
const toggle = (entityId, feature, y) => ({ type: 'toggle', toggle: { entity_id: entityId, ...(feature ? { feature } : {}) }, ...at(y) });

const UI = {
  pages: [{
    page_id: 'main',
    grid: { width: 4, height: 12 },
    items: [
      toggle('light.lamp', null, 0),
      toggle('light.white', 'on_off', 1),
      toggle('switch.fan', null, 2),
      toggle('climate.hall', null, 3),
      toggle('media.amp', null, 4),
      toggle('media.amp', 'mute', 5),
      toggle('media.amp', 'shuffle', 6),
      toggle('media.tv', 'mute', 7),
      toggle('media.tv', 'on_off', 8),
      toggle('sensor.temp', null, 9),
      { type: 'color_wheel', color_wheel: { entity_id: 'light.lamp' }, ...at(10, 3, 2) },
    ],
  }],
};

let keysDir;
let fake;
let remote;

async function connect() {
  fake = await startFakeRemote({ activities: [activity('act.tv', 'Watch TV')], uis: { 'act.tv': structuredClone(UI) }, entities: structuredClone(ENTITIES) });
  await writeFile(path.join(keysDir, `${HOSTNAME}.key`), KEY);
  remote = new Remote({ address: fake.address, keysDir, reconnectDelays: [20], heartbeatMs: 60000, powerPollMs: 60000 });
  remote.start();
  await waitFor(() => remote.snapshot().online, { message: 'online' });
}

const change = (id, type, attributes) => fake.emit('entity_change', { entity_type: type, entity_id: id, event_type: 'CHANGE', new_state: { attributes } });
const sent = () => fake.state.commands.map((command) => [command.entityId, command.body]);

beforeEach(async () => {
  keysDir = await mkdtemp(path.join(tmpdir(), 'ucweb-widgets-'));
});

afterEach(async () => {
  remote?.stop();
  remote = null;
  await fake?.close();
  fake = null;
  await rm(keysDir, { recursive: true, force: true });
});

const only = (item) => toPages({ pages: [{ page_id: 'p', grid: { width: 4, height: 6 }, items: [{ ...at(0), ...item }] }] }).pages[0].items[0];

test('a toggle keeps its entity, feature, icon and label settings, and defaults to on and off with the label on the left', () => {
  const plain = only({ type: 'toggle', toggle: { entity_id: 'light.lamp' } });
  assert.deepEqual([plain.entityId, plain.feature, plain.labelTop, plain.showLabel, plain.icon, plain.text], ['light.lamp', 'on_off', false, false, null, null]);
  const full = only({ type: 'toggle', text: 'Mute', icon: 'uc:volume-xmark', toggle: { entity_id: 'media.amp', feature: 'mute', label_position: 'top', show_name: true } });
  assert.deepEqual([full.entityId, full.feature, full.labelTop, full.showLabel, full.icon, full.text], ['media.amp', 'mute', true, true, 'uc:volume-xmark', 'Mute']);
});

test('a color wheel keeps its light, label position and update mode, and sends on release unless the page says live', () => {
  const plain = only({ type: 'color_wheel', color_wheel: { entity_id: 'light.lamp' } });
  assert.deepEqual([plain.entityId, plain.labelTop, plain.live, plain.showLabel], ['light.lamp', true, false, false]);
  const full = only({ type: 'color_wheel', color_wheel: { entity_id: 'light.lamp', label_position: 'bottom', update_mode: 'live', show_name: true } });
  assert.deepEqual([full.labelTop, full.live, full.showLabel], [false, true, true]);
});

test('a media widget shows its controls unless the page hides them', () => {
  const controls = (settings) => only({ type: 'media_player', media_player_id: 'media.tv', ...settings }).showControls;
  assert.equal(controls({}), true);
  assert.equal(controls({ media_player: {} }), true);
  assert.equal(controls({ media_player: { show_controls: true } }), true);
  assert.equal(controls({ media_player: { show_controls: false } }), false);
});

test('an entity reports on or off for exactly the features a toggle can drive on it', async () => {
  const toggles = (id, attributes = {}) => toEntityView({ ...ENTITIES[id], attributes: { ...ENTITIES[id].attributes, ...attributes }, positionAt: null }).toggles;
  assert.deepEqual(toggles('light.lamp'), { on_off: true });
  assert.deepEqual(toggles('light.white'), { on_off: false });
  assert.deepEqual(toggles('light.lamp', { state: 'UNKNOWN' }), { on_off: false });
  assert.deepEqual(toggles('climate.hall'), { on_off: true });
  for (const state of ['OFF', 'UNKNOWN', 'UNAVAILABLE', undefined]) assert.deepEqual(toggles('climate.hall', { state }), { on_off: false }, String(state));
  assert.deepEqual(toggles('media.amp'), { on_off: true, mute: true, shuffle: false });
  assert.deepEqual(toggles('media.tv'), { mute: false });
  assert.deepEqual(toggles('remote.avr'), { on_off: false });
  assert.equal(toggles('sensor.temp'), undefined);
});

test('a light reports its color only when the remote gives both hue and saturation', () => {
  const color = (attributes) => toEntityView({ ...ENTITIES['light.lamp'], attributes, positionAt: null }).color;
  assert.deepEqual(color({ state: 'ON', hue: 30, saturation: 200 }), { hue: 30, saturation: 200 });
  assert.deepEqual(color({ state: 'ON', hue: 0, saturation: 0 }), { hue: 0, saturation: 0 });
  assert.equal(color({ state: 'ON', hue: 30 }), null);
});

test('a toggle sends the entity\'s toggle command if it has one, or else the opposite of its state', async () => {
  await connect();
  await remote.pages('act.tv');
  for (let index = 0; index <= 7; index += 1) await remote.pressItem('act.tv', 'main', index);
  assert.deepEqual(sent(), [
    ['light.lamp', { cmd_id: 'light.toggle' }],
    ['light.white', { cmd_id: 'light.on' }],
    ['switch.fan', { cmd_id: 'switch.off' }],
    ['climate.hall', { cmd_id: 'climate.off' }],
    ['media.amp', { cmd_id: 'media_player.off' }],
    ['media.amp', { cmd_id: 'media_player.unmute' }],
    ['media.amp', { cmd_id: 'media_player.shuffle', params: { shuffle: true } }],
    ['media.tv', { cmd_id: 'media_player.mute_toggle' }],
  ]);
  const known = new Set(JSON.parse(await readFile(new URL('./fixtures/entity-command-ids.json', import.meta.url), 'utf8')));
  assert.deepEqual(sent().filter(([, body]) => !known.has(body.cmd_id)), []);
});

test('a toggle follows live changes, so the next press undoes the state the entity is in now', async () => {
  await connect();
  await remote.pages('act.tv');
  const seen = [];
  remote.on('entity', (view) => seen.push(view));
  change('light.white', 'light', { state: 'ON' });
  await waitFor(() => seen.length > 0, { message: 'the change' });
  assert.deepEqual([seen[0].id, seen[0].toggles], ['light.white', { on_off: true }]);
  await remote.pressItem('act.tv', 'main', 1);
  assert.deepEqual(sent(), [['light.white', { cmd_id: 'light.off' }]]);
});

test('a toggle sends nothing when the entity cannot do it, is unavailable or is gone', async () => {
  await connect();
  await remote.pages('act.tv');
  await assert.rejects(remote.pressItem('act.tv', 'main', 8), { status: 409 });
  await assert.rejects(remote.pressItem('act.tv', 'main', 9), { status: 409 });
  const seen = [];
  remote.on('entity', (view) => seen.push(view));
  change('light.lamp', 'light', { state: 'UNAVAILABLE' });
  fake.emit('entity_change', { entity_type: 'switch', entity_id: 'switch.fan', event_type: 'DELETE' });
  await waitFor(() => seen.length >= 2, { message: 'both changes' });
  await assert.rejects(remote.pressItem('act.tv', 'main', 0), { status: 409 });
  await assert.rejects(remote.pressItem('act.tv', 'main', 2), { status: 404 });
  assert.deepEqual(sent(), []);
});

test('a toggle on a remote device\'s own page drives that device', async () => {
  await connect();
  const { pages, entities } = await remote.pages('remote.avr', 'device');
  assert.equal(pages[0].items[0].entityId, 'remote.avr');
  assert.deepEqual(entities['remote.avr'].toggles, { on_off: false });
  await remote.pressItem('remote.avr', 'main', 0, 'device');
  assert.deepEqual(sent(), [['remote.avr', { cmd_id: 'remote.on' }]]);
});

test('picking a color turns the light on with that hue and saturation and leaves its brightness alone', async () => {
  await connect();
  await remote.deviceCommand('light.lamp', 'color', { hue: 240, saturation: 255 });
  assert.deepEqual(sent(), [['light.lamp', { cmd_id: 'light.on', params: { hue: 240, saturation: 255 } }]]);
});

test('a color is refused for a light without color and for values off the wheel', async () => {
  await connect();
  await assert.rejects(remote.deviceCommand('light.white', 'color', { hue: 1, saturation: 1 }), { status: 409 });
  for (const value of [undefined, null, 12, { hue: 361, saturation: 1 }, { hue: -1, saturation: 1 }, { hue: 1, saturation: 256 }, { hue: 1.5, saturation: 1 }, { hue: 1 }]) {
    await assert.rejects(remote.deviceCommand('light.lamp', 'color', value), { status: 400 }, JSON.stringify(value));
  }
  assert.deepEqual(sent(), []);
});

test('the wheel reads hue as the angle and saturation as the distance from its center, and stays on the rim beyond it', async () => {
  const { colorAt, spotFor } = await import('../public/color.js');
  assert.deepEqual(colorAt(0, 0, 50), { hue: 0, saturation: 0 });
  assert.deepEqual(colorAt(0, -50, 50), { hue: 0, saturation: 255 });
  assert.deepEqual(colorAt(50, 0, 50), { hue: 90, saturation: 255 });
  assert.deepEqual(colorAt(0, 25, 50), { hue: 180, saturation: 128 });
  assert.deepEqual(colorAt(-500, 0, 50), { hue: 270, saturation: 255 });
  for (const color of [{ hue: 45, saturation: 255 }, { hue: 200, saturation: 100 }, { hue: 359, saturation: 180 }]) {
    const { x, y } = spotFor(color);
    assert.deepEqual(colorAt(x * 50, y * 50, 50), color);
  }
});

test('a widget is updated by its own place on the page, so two widgets of one entity both follow it', async () => {
  const source = await readFile(new URL('../public/pages.js', import.meta.url), 'utf8');
  assert.match(source, /node\.dataset\.index = /);
  assert.match(source, /\[data-index="\$\{item\.index\}"\]/);
});
