import { EventEmitter } from 'node:events';

const MAX_STATUS_BYTES = 8 * 1024 * 1024;
const MAX_SONGS = 200;

const plain = (value) => (typeof value === 'string'
  ? value.normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  : '');

function songKey(title, artist, album) {
  const [song, by, on] = [plain(title), plain(artist), plain(album)];
  return song && by ? `${song}|${by}|${on}` : null;
}

export function radioSong(attributes = {}) {
  if (attributes.media_type === 'video' || (plain(attributes.media_album) && attributes.media_duration > 0)) return null;
  return songKey(attributes.media_title, attributes.media_artist, attributes.media_album);
}

function webAddress(value) {
  if (typeof value !== 'string' || !URL.canParse(value)) return null;
  const { protocol, href } = new URL(value);
  return protocol === 'http:' || protocol === 'https:' ? href : null;
}

export function coversIn(status) {
  const covers = new Map();
  for (const zone of Array.isArray(status?.zones) ? status.zones : []) {
    const now = zone?.now_playing;
    const cover = now?.radio_enrichment?.radioArtworkResolved === false ? null : webAddress(now?.radio_enrichment?.imageUrl);
    if (!cover || !now.radio_lookup) continue;
    const names = [
      [now.two_line?.line1, now.two_line?.line2],
      [now.three_line?.line1, now.three_line?.line2, now.three_line?.line3],
      [now.radio_lookup.title, now.radio_lookup.artist],
    ];
    for (const name of names) {
      const key = songKey(...name);
      if (key) covers.set(key, cover);
    }
  }
  return covers;
}

async function readStatus(response) {
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > MAX_STATUS_BYTES) throw new Error('the answer is too large');
    chunks.push(chunk);
  }
  const status = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (!Array.isArray(status?.zones)) throw new Error('the answer lists no zones');
  return status;
}

export class RadioCovers extends EventEmitter {
  #url;
  #timeoutMs;
  #retryDelays;
  #pauseMs;
  #viewers = 0;
  #playing = new Map();
  #songs = new Map();
  #pausedUntil = 0;
  #timer = null;
  #reading = false;
  #stopped = false;
  #failing = false;

  constructor({ url, timeoutMs = 3000, retryDelays = [5000, 15000], pauseMs = 60000 }) {
    super();
    this.setMaxListeners(0);
    this.#url = new URL('/api/status/live', url).href;
    this.#timeoutMs = timeoutMs;
    this.#retryDelays = retryDelays;
    this.#pauseMs = pauseMs;
  }

  cover(attributes) {
    return this.#songs.get(radioSong(attributes))?.cover ?? null;
  }

  follow(playerId, attributes) {
    const key = attributes?.state === 'PLAYING' ? radioSong(attributes) : null;
    const before = this.#playing.get(playerId) ?? null;
    if (key === before) return;
    if (key) this.#playing.set(playerId, key);
    else this.#playing.delete(playerId);
    if (before && !this.#songs.get(before)?.cover && ![...this.#playing.values()].includes(before)) this.#songs.delete(before);
    if (key && !this.#songs.has(key)) this.#songs.set(key, { cover: null, misses: 0, readAt: Date.now() });
    this.#plan();
  }

  addViewer() {
    this.#viewers += 1;
    this.#plan();
    let here = true;
    return () => {
      if (!here) return;
      here = false;
      this.#viewers -= 1;
      this.#plan();
    };
  }

  stop() {
    this.#stopped = true;
    this.#plan();
  }

  #waiting() {
    return [...new Set(this.#playing.values())]
      .map((key) => [key, this.#songs.get(key)])
      .filter(([, song]) => song.readAt !== null);
  }

  #plan() {
    clearTimeout(this.#timer);
    this.#timer = null;
    if (this.#stopped || this.#reading || this.#viewers === 0) return;
    const waiting = this.#waiting();
    if (waiting.length === 0) return;
    const at = Math.max(this.#pausedUntil, Math.min(...waiting.map(([, song]) => song.readAt)));
    this.#timer = setTimeout(() => this.#read(), Math.max(0, at - Date.now()));
    this.#timer.unref();
  }

  async #read() {
    this.#reading = true;
    const asked = this.#waiting();
    try {
      const response = await fetch(this.#url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(this.#timeoutMs) });
      const covers = coversIn(await readStatus(response));
      this.#failing = false;
      const found = asked.filter(([key, song]) => this.#settle(song, covers.get(key))).length > 0;
      this.#trim();
      if (found && !this.#stopped) this.emit('covers');
    } catch (error) {
      this.#pausedUntil = Date.now() + this.#pauseMs;
      if (!this.#failing) this.emit('warning', `Rabbit Hole did not give radio covers (${error.cause?.code ?? error.message}). Showing the station's picture and trying again later.`);
      this.#failing = true;
    } finally {
      this.#reading = false;
      this.#plan();
    }
  }

  #settle(song, cover) {
    if (cover) {
      song.cover = cover;
      song.readAt = null;
      return true;
    }
    const delay = this.#retryDelays[song.misses];
    song.misses += 1;
    song.readAt = delay === undefined ? null : Date.now() + delay;
    return false;
  }

  #trim() {
    const playing = new Set(this.#playing.values());
    for (const key of this.#songs.keys()) {
      if (this.#songs.size <= MAX_SONGS) return;
      if (!playing.has(key)) this.#songs.delete(key);
    }
  }
}
