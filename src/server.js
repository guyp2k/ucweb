import { createHash } from 'node:crypto';
import http from 'node:http';
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { WebSocketServer } from 'ws';
import { HttpError } from './remote.js';
import { clearedSessionCookie, sessionCookie } from './auth.js';

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

const SECURITY_HEADERS = {
  'content-security-policy':
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; manifest-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'x-frame-options': 'DENY',
};

const IMAGE_POLICY = "default-src 'none'; img-src data:; style-src 'unsafe-inline'; frame-ancestors 'none'; sandbox";

const MAX_BODY_BYTES = 4096;

export async function assetVersion(publicDir) {
  const hash = createHash('sha256');
  const walk = async (dir) => {
    const entries = (await readdir(dir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
      } else {
        hash.update(path.relative(publicDir, full)).update('\0').update(await readFile(full)).update('\0');
      }
    }
  };
  await walk(publicDir);
  return hash.digest('hex').slice(0, 16);
}

export async function discoverThemes(publicDir) {
  const themesDir = path.join(publicDir, 'themes');
  const themes = [];
  for (const entry of await readdir(themesDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const manifest = JSON.parse(await readFile(path.join(themesDir, entry.name, 'theme.json'), 'utf8'));
    themes.push({ id: entry.name, name: manifest.name, colorScheme: manifest.colorScheme, order: manifest.order });
  }
  return themes.sort((a, b) => a.order - b.order);
}

function sendJson(res, status, body, headers = {}) {
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    'content-type': CONTENT_TYPES['.json'],
    'cache-control': 'no-store',
    ...headers,
  });
  res.end(JSON.stringify(body));
}

function sendImage(res, image, cacheControl) {
  res.writeHead(200, {
    ...SECURITY_HEADERS,
    'content-security-policy': IMAGE_POLICY,
    'content-type': image.type,
    'content-length': image.body.length,
    'cache-control': cacheControl,
  });
  res.end(image.body);
}

function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

async function readJsonBody(req) {
  if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) {
    throw new HttpError(415, 'Send the request body as application/json.');
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new HttpError(413, 'The request body is too large.');
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, 'The request body is not valid JSON.');
  }
}

async function serveStatic(publicDir, pathname, res) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return false;
  }
  const relative = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
  const file = path.resolve(publicDir, relative);
  if (file !== publicDir && !file.startsWith(publicDir + path.sep)) return false;
  let info;
  try {
    info = await stat(file);
  } catch {
    return false;
  }
  if (!info.isFile()) return false;
  const ext = path.extname(file);
  res.writeHead(200, {
    ...SECURITY_HEADERS,
    'content-type': CONTENT_TYPES[ext] ?? 'application/octet-stream',
    'cache-control': ext === '.woff2' ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  res.end(await readFile(file));
  return true;
}

export function createServer({ remotes, publicDir, themes, defaultTheme, auth, version, radioCovers = null }) {
  const root = path.resolve(publicDir);
  const byId = new Map(remotes.map((remote) => [remote.id, remote]));

  const findRemote = (id) => {
    const remote = byId.get(id);
    if (!remote) throw new HttpError(404, `There is no remote ${id}.`);
    return remote;
  };

  async function handleSession(req, res) {
    if (req.method === 'GET') {
      return sendJson(res, 200, {
        authenticated: await auth.isAuthenticated(req.headers.cookie),
        pinConfigured: await auth.pinConfigured(),
      });
    }
    if (!sameOrigin(req)) throw new HttpError(403, 'Cross-site requests are not allowed.');
    if (req.method === 'POST') {
      const { pin } = await readJsonBody(req);
      const token = await auth.login(pin, req.socket.remoteAddress);
      return sendJson(res, 200, { authenticated: true }, { 'set-cookie': sessionCookie(token) });
    }
    if (req.method === 'DELETE') {
      return sendJson(res, 200, { authenticated: false }, { 'set-cookie': clearedSessionCookie() });
    }
    throw new HttpError(405, `${req.method} is not allowed here.`);
  }

  async function handleApi(req, res, parts, query) {
    const method = req.method;
    if (parts.length === 1 && parts[0] === 'config' && method === 'GET') {
      return sendJson(res, 200, { themes, defaultTheme });
    }
    if (parts.length === 1 && parts[0] === 'session') return handleSession(req, res);
    if (!(await auth.isAuthenticated(req.headers.cookie))) throw new HttpError(401, 'Sign in with your PIN first.');
    if (parts.length === 1 && parts[0] === 'remotes' && method === 'GET') {
      return sendJson(res, 200, remotes.map((remote) => remote.snapshot()));
    }
    if (parts.length === 3 && parts[0] === 'remotes' && parts[2] === 'system') {
      const remote = findRemote(parts[1]);
      if (method !== 'POST') throw new HttpError(405, `${method} is not allowed here.`);
      if (!sameOrigin(req)) throw new HttpError(403, 'Cross-site requests are not allowed.');
      const { command } = await readJsonBody(req);
      await remote.systemCommand(command);
      return sendJson(res, 200, { ok: true });
    }
    if (parts.length === 3 && parts[0] === 'remotes' && method === 'GET' && ['profile', 'entities', 'integrations', 'backdrops'].includes(parts[2])) {
      const remote = findRemote(parts[1]);
      if (parts[2] === 'profile') return sendJson(res, 200, await remote.profilePages());
      if (parts[2] === 'entities') return sendJson(res, 200, await remote.entities());
      if (parts[2] === 'backdrops') return sendJson(res, 200, await remote.backdrops());
      return sendJson(res, 200, await remote.integrations());
    }
    if (parts.length === 5 && parts[0] === 'remotes' && parts[2] === 'entities' && parts[4] === 'control') {
      const remote = findRemote(parts[1]);
      if (method !== 'POST') throw new HttpError(405, `${method} is not allowed here.`);
      if (!sameOrigin(req)) throw new HttpError(403, 'Cross-site requests are not allowed.');
      const { action, value } = await readJsonBody(req);
      await remote.deviceCommand(parts[3], action, value);
      return sendJson(res, 200, { ok: true });
    }
    if (parts.length === 5 && parts[0] === 'remotes' && parts[2] === 'entities' && parts[4] === 'readiness' && method === 'GET') {
      return sendJson(res, 200, await findRemote(parts[1]).macroReadiness(parts[3]));
    }
    if (parts.length === 5 && parts[0] === 'remotes' && parts[2] === 'entities' && parts[4] === 'image' && method === 'GET') {
      return sendImage(res, await findRemote(parts[1]).mediaImage(parts[3]), 'private, max-age=86400');
    }
    if (parts.length === 5 && parts[0] === 'remotes' && parts[2] === 'entities' && parts[4] === 'browse' && method === 'GET') {
      const page = query.has('page') ? Number(query.get('page')) : 1;
      return sendJson(res, 200, await findRemote(parts[1]).browse(parts[3], {
        mediaId: query.has('media_id') ? query.get('media_id') : undefined,
        mediaType: query.has('media_type') ? query.get('media_type') : undefined,
        page,
      }));
    }
    if (parts.length === 6 && parts[0] === 'remotes' && parts[2] === 'entities' && parts[4] === 'thumbs' && method === 'GET') {
      if (!/^[0-9a-f]{20}$/.test(parts[5])) throw new HttpError(400, 'That is not a picture key.');
      return sendImage(res, await findRemote(parts[1]).thumbnail(parts[3], parts[5]), 'private, max-age=86400');
    }
    if (parts.length === 4 && parts[0] === 'remotes' && parts[2] === 'backgrounds' && method === 'GET') {
      if (!/^[0-9a-f]{20}$/.test(parts[3])) throw new HttpError(400, 'That is not a picture key.');
      return sendImage(res, await findRemote(parts[1]).backgroundImage(parts[3], { wide: query.get('shape') === 'wide' }), 'private, max-age=3600');
    }
    if (parts.length === 4 && parts[0] === 'remotes' && parts[2] === 'icons' && method === 'GET') {
      return sendImage(res, await findRemote(parts[1]).iconImage(parts[3]), 'private, max-age=3600');
    }
    if (parts.length === 5 && parts[0] === 'remotes' && parts[2] === 'entities' && parts[4] === 'player') {
      const remote = findRemote(parts[1]);
      if (method !== 'POST') throw new HttpError(405, `${method} is not allowed here.`);
      if (!sameOrigin(req)) throw new HttpError(403, 'Cross-site requests are not allowed.');
      const { action, value } = await readJsonBody(req);
      await remote.playerCommand(parts[3], action, value);
      return sendJson(res, 200, { ok: true });
    }
    if (parts[0] === 'remotes' && (parts[2] === 'activities' || parts[2] === 'devices') && parts.length >= 5) {
      const remote = findRemote(parts[1]);
      const activityId = parts[3];
      const kind = parts[2] === 'devices' ? 'device' : 'activity';
      if (parts.length === 5 && parts[4] === 'buttons' && method === 'GET') {
        return sendJson(res, 200, await remote.buttons(activityId, kind));
      }
      if (parts.length === 5 && parts[4] === 'pages' && method === 'GET') {
        return sendJson(res, 200, await remote.pages(activityId, kind));
      }
      if (method !== 'POST') throw new HttpError(405, `${method} is not allowed here.`);
      if (!sameOrigin(req)) throw new HttpError(403, 'Cross-site requests are not allowed.');
      const body = await readJsonBody(req);
      if (parts.length === 5 && parts[4] === 'power' && kind === 'activity') {
        if (typeof body.on !== 'boolean') throw new HttpError(400, 'Send {"on": true} or {"on": false}.');
        await remote.setActivityPower(activityId, body.on);
        return sendJson(res, 200, { ok: true });
      }
      if (parts.length === 6 && parts[4] === 'buttons') {
        if (body.long !== undefined && typeof body.long !== 'boolean') throw new HttpError(400, 'Send {"long": true} for a long press, or nothing for a short one.');
        await remote.press(activityId, parts[5], kind, { long: body.long === true });
        return sendJson(res, 200, { ok: true });
      }
      if (parts.length === 8 && parts[4] === 'pages' && parts[6] === 'items') {
        if (!/^\d{1,4}$/.test(parts[7])) throw new HttpError(400, 'The item number is not valid.');
        await remote.pressItem(activityId, parts[5], Number(parts[7]), kind);
        return sendJson(res, 200, { ok: true });
      }
    }
    throw new HttpError(404, 'Unknown API route.');
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname === '/healthz') return sendJson(res, 200, { ok: true });
      if (url.pathname.startsWith('/api/')) {
        let parts;
        try {
          parts = url.pathname.slice(5).split('/').map(decodeURIComponent);
        } catch {
          throw new HttpError(400, 'The address is not valid.');
        }
        return await handleApi(req, res, parts, url.searchParams);
      }
      if ((req.method === 'GET' || req.method === 'HEAD') && (await serveStatic(root, url.pathname, res))) return;
      sendJson(res, 404, { error: 'Not found.' });
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;
      if (!(error instanceof HttpError)) console.error(error);
      if (!res.headersSent) {
        sendJson(
          res,
          status,
          { error: error instanceof HttpError ? error.message : 'Internal error.' },
          error.retryAfter ? { 'retry-after': String(error.retryAfter) } : {},
        );
      }
    }
  });

  const sockets = new WebSocketServer({ noServer: true, maxPayload: 1024 });
  server.on('upgrade', async (req, socket, head) => {
    const { pathname } = new URL(req.url, 'http://localhost');
    let allowed = false;
    try {
      allowed = pathname === '/events' && sameOrigin(req) && (await auth.isAuthenticated(req.headers.cookie));
    } catch (error) {
      console.error(error);
    }
    if (!allowed) {
      socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
      return;
    }
    sockets.handleUpgrade(req, socket, head, (client) => sockets.emit('connection', client, req));
  });

  const broadcast = (message) => {
    const text = JSON.stringify(message);
    for (const client of sockets.clients) {
      if (client.readyState === client.OPEN) client.send(text);
    }
  };
  const listeners = remotes.map((remote) => ({
    remote,
    change: (snapshot) => broadcast({ type: 'remote', remote: snapshot }),
    entity: (entity) => broadcast({ type: 'entity', remote: remote.id, entity }),
    pages: (activity) => broadcast({ type: 'pages', remote: remote.id, activity }),
    profile: () => broadcast({ type: 'profile', remote: remote.id }),
    integrations: () => broadcast({ type: 'integrations', remote: remote.id }),
  }));
  for (const { remote, ...events } of listeners) {
    for (const [name, listener] of Object.entries(events)) remote.on(name, listener);
  }

  const heartbeat = setInterval(() => {
    for (const client of sockets.clients) {
      if (client.isAlive === false) {
        client.terminate();
        continue;
      }
      client.isAlive = false;
      client.ping();
    }
  }, 30000);
  sockets.on('connection', (client) => {
    client.isAlive = true;
    if (radioCovers) client.on('close', radioCovers.addViewer());
    client.on('pong', () => {
      client.isAlive = true;
    });
    client.send(JSON.stringify({ type: 'snapshot', version, remotes: remotes.map((remote) => remote.snapshot()) }));
  });
  server.on('close', () => {
    clearInterval(heartbeat);
    for (const { remote, ...events } of listeners) {
      for (const [name, listener] of Object.entries(events)) remote.off(name, listener);
    }
    for (const client of sockets.clients) client.terminate();
  });

  return server;
}
