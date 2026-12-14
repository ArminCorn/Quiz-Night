// Quiz Night – local server
//
// - serves the pages (/screen, /host) – only on this laptop (127.0.0.1)
// - keeps the game state centrally and syncs all windows via WebSocket (/ws)
// - saves the state continuously to data/state.json
//
// Start: `npm start` (builds the frontend and starts the server)
// Development: `npm run dev` (Vite with hot reload, no build)
import express from 'express';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { ActionError, createEngine } from './engine.js';
import { loadRegistry } from './registry.js';
import { createSettingsStore } from './settings.js';
import { createStore } from './store.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEV = process.argv.includes('--dev');
const ROLES = ['screen', 'host'];
const PAGES = { '/': 'index.html', '/screen': 'screen/index.html', '/host': 'host/index.html' };
const AUDIO_EXT = new Set(['.mp3', '.ogg', '.wav', '.m4a', '.aac', '.webm', '.flac']);

const config = loadConfig();
const registry = await loadRegistry({ formatsDir: join(ROOT, 'formats'), formatOrder: config.gameOrder });
const engine = createEngine(registry, { globalPoints: config.globalPoints, halfTimeAfterGame: config.halfTimeAfterGame });
const dataDir = process.env.QUIZ_DATA_DIR ? resolve(process.env.QUIZ_DATA_DIR) : join(ROOT, 'data');
const store = createStore({ dataDir, engine, config });
const settings = createSettingsStore({ dataDir, config });

// Buzzer test mode: while the test screen in the host window is open, buzzers
// do nothing in the game. Only applies while that window is connected.
let buzzerTestOwner = null;

// ---------------------------------------------------------------- HTTP

// The server is only reachable via localhost. In addition, requests with a
// foreign Host/Origin header are rejected so that no other website in the
// laptop's browser can control the game (protection against DNS rebinding and
// cross-site WebSocket).
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
function hostnameOf(value) {
  try {
    return new URL(value.includes('://') ? value : `http://${value}`).hostname.toLowerCase();
  } catch {
    return null;
  }
}
function isLocalHost(value) {
  const name = value ? hostnameOf(value) : null;
  return name !== null && (LOCAL_HOSTS.has(name) || name.endsWith('.localhost'));
}

const app = express();
const server = createServer(app);
app.disable('x-powered-by');
app.use((req, res, next) => {
  if (isLocalHost(req.headers.host)) return next();
  res.status(403).type('text').send('Quiz Night is only reachable via localhost.');
});

// General settings for all views (title etc.)
app.get('/api/config', (req, res) => {
  res.json({ title: config.title, subtitle: config.subtitle });
});

// Sound manifest: which files are in sounds/? (name without extension → URL)
const soundsDir = join(ROOT, 'sounds');
app.get('/api/sounds', (req, res) => {
  const manifest = {};
  try {
    for (const file of readdirSync(soundsDir)) {
      const ext = extname(file).toLowerCase();
      if (!AUDIO_EXT.has(ext)) continue;
      manifest[file.slice(0, -ext.length)] = `/sounds/${encodeURIComponent(file)}`;
    }
  } catch {}
  res.set('Cache-Control', 'no-store').json(manifest);
});
app.use('/sounds', express.static(soundsDir, { fallthrough: false }));

if (DEV) {
  const { createServer: createVite } = await import('vite');
  const vite = await createVite({
    configFile: join(ROOT, 'vite.config.js'),
    server: { middlewareMode: true, hmr: { server } },
    appType: 'mpa',
  });
  // /screen → /screen/ (relative paths of the sub pages need the trailing slash)
  app.use((req, res, next) => {
    const [path, query] = req.url.split('?');
    if (PAGES[path] && path !== '/') return res.redirect(`${path}/${query ? `?${query}` : ''}`);
    next();
  });
  app.use(vite.middlewares);
} else {
  const dist = join(ROOT, 'dist');
  if (!existsSync(join(dist, 'index.html'))) {
    console.warn('\n[web] No build found (folder dist/). Please start with `npm start`.\n');
  }
  for (const [route, file] of Object.entries(PAGES)) {
    app.get(route, (req, res) => {
      const target = join(dist, file);
      if (existsSync(target)) res.set('Cache-Control', 'no-cache').sendFile(target);
      else res.status(503).type('text').send('Frontend not built. Please start with `npm start`.');
    });
  }
  app.use(express.static(dist, { index: false }));
}

// ---------------------------------------------------------------- WebSocket

const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
let seq = 0;

server.on('upgrade', (req, socket, head) => {
  if (new URL(req.url, 'http://x').pathname !== '/ws') return; // e.g. Vite HMR in dev mode
  const origin = req.headers.origin;
  if (!isLocalHost(req.headers.host) || (origin && !isLocalHost(origin))) {
    socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
    return socket.destroy();
  }
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
});

function stateMessage(role, { effects = [], animate = false } = {}) {
  const view = engine.view(store.state, role);
  if (role === 'host') view.undo = store.undoInfo();
  return JSON.stringify({ t: 'state', seq, view, effects, animate });
}

function settingsMessage() {
  return JSON.stringify({ t: 'settings', settings: settings.get(), buzzerTest: Boolean(buzzerTestOwner) });
}

function broadcastSettings() {
  const msg = settingsMessage();
  for (const client of wss.clients) if (client.readyState === 1 && client.role) client.send(msg);
}

function broadcast(result) {
  seq += 1;
  const cache = {};
  for (const client of wss.clients) {
    if (client.readyState !== 1 || !client.role) continue;
    cache[client.role] ??= stateMessage(client.role, result);
    client.send(cache[client.role]);
  }
}

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', () => (ws.isAlive = true));
  ws.on('close', () => {
    if (buzzerTestOwner === ws) {
      buzzerTestOwner = null;
      broadcastSettings();
    }
  });

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }

    if (msg.t === 'hello') {
      ws.role = ROLES.includes(msg.role) ? msg.role : 'screen';
      ws.send(stateMessage(ws.role));
      ws.send(settingsMessage());
      return;
    }

    if (msg.t === 'settings') {
      if (ws.role !== 'host') return sendError(ws, 'Only the host view may change settings.');
      try {
        settings.updateBuzzer(msg.buzzer ?? {});
        broadcastSettings();
      } catch (err) {
        sendError(ws, err.message);
        ws.send(settingsMessage()); // reset the display to the saved settings
      }
      return;
    }

    // Content check of a game (e.g. all countries at a glance) – host only, never on the TV
    if (msg.t === 'check') {
      if (ws.role !== 'host') return sendError(ws, 'Only the host view may check content.');
      const id = String(msg.id ?? '');
      const mod = registry.module(id);
      if (typeof mod?.checkView !== 'function') return sendError(ws, 'This game has no content check.');
      try {
        ws.send(JSON.stringify({ t: 'check', id, data: mod.checkView(registry.loadContent(id)) }));
      } catch (err) {
        sendError(ws, err.message);
      }
      return;
    }

    if (msg.t === 'buzzerTest') {
      if (ws.role !== 'host') return;
      if (msg.on) buzzerTestOwner = ws;
      else if (buzzerTestOwner === ws) buzzerTestOwner = null;
      broadcastSettings();
      return;
    }

    if (msg.t === 'action') {
      const isBuzz = msg.scope === 'core' && msg.name === 'buzz';
      // The screen window also reads the buzzers as a fallback, but may only buzz.
      if (ws.role !== 'host' && !(ws.role === 'screen' && isBuzz)) {
        return sendError(ws, 'Only the host view may control the game.');
      }
      if (isBuzz && buzzerTestOwner) return; // test screen open → buzz does not count
      try {
        const result = store.dispatch({ scope: msg.scope, name: msg.name, payload: msg.payload });
        if (result.changed) broadcast(result);
      } catch (err) {
        if (!(err instanceof ActionError)) console.error('[action]', msg.scope, msg.name, err);
        sendError(ws, err.message);
      }
    }
  });
});

function sendError(ws, message) {
  if (ws.readyState === 1) ws.send(JSON.stringify({ t: 'error', message }));
}

// Clean up dead connections
const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
}, 15000);
wss.on('close', () => clearInterval(heartbeat));

// ---------------------------------------------------------------- Start

const port = process.env.PORT != null ? Number(process.env.PORT) : config.port;
const HOST = '127.0.0.1'; // deliberately local only: no Wi-Fi, no other devices
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\nPort ${port} is already in use. Is Quiz Night already running in another window?`);
    console.error('Either close the other window or set a different "port" in config.json.\n');
    process.exit(1);
  }
  throw err;
});

server.listen(port, HOST, () => {
  const actual = server.address().port;
  const playable = registry.order.filter((f) => f.playable).map((f) => f.name);
  console.log('');
  console.log(`  QUIZ NIGHT is running${DEV ? ' (development mode)' : ''}`);
  console.log('');
  console.log(`  Host (laptop):         http://localhost:${actual}/host`);
  console.log(`  TV (full screen):      http://localhost:${actual}/screen`);
  console.log('  Only reachable on this laptop. No Wi-Fi and no internet needed.');
  console.log('');
  console.log(`  Playable games: ${playable.join(', ') || '–'}`);
  console.log(store.restored ? '  Last game state restored.' : '  New game created.');
  console.log('  Stop with Ctrl+C');
  console.log('');
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    console.log('\nQuiz Night is shutting down. The game state is saved.');
    process.exit(0);
  });
}

// ---------------------------------------------------------------- Helpers

function loadConfig() {
  const defaults = {
    title: 'Quiz Night',
    subtitle: '',
    teams: { A: 'Team A', B: 'Team B' },
    gameOrder: [],
    halfTimeAfterGame: null,
    globalPoints: {},
    port: 3000,
  };
  const file = join(ROOT, 'config.json');
  if (!existsSync(file)) return defaults;
  try {
    const user = JSON.parse(readFileSync(file, 'utf8'));
    return { ...defaults, ...user, teams: { ...defaults.teams, ...(user.teams ?? {}) } };
  } catch (err) {
    console.error(`config.json is not valid JSON: ${err.message}`);
    process.exit(1);
  }
}
