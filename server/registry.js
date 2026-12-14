// Loads the game registry (formats/index.js), checks which games are playable
// (folder with server.js + client.js) and loads their server logic.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/;

export async function loadRegistry({ formatsDir, formatOrder = [] }) {
  const { default: entries } = await import(pathToFileURL(join(formatsDir, 'index.js')).href);
  if (!Array.isArray(entries)) throw new Error('formats/index.js must export an array.');

  const byId = new Map();
  for (const entry of entries) {
    if (!entry || !ID_PATTERN.test(entry.id ?? '')) {
      throw new Error(`Invalid game id in formats/index.js: ${JSON.stringify(entry?.id)}`);
    }
    if (byId.has(entry.id)) throw new Error(`Duplicate game id: ${entry.id}`);
    byId.set(entry.id, {
      id: entry.id,
      name: String(entry.name ?? entry.id),
      color: String(entry.color ?? '#C9C6BD'),
      playable: false,
    });
  }

  // Load the server modules of the playable games.
  const modules = new Map();
  for (const format of byId.values()) {
    const dir = join(formatsDir, format.id);
    const serverFile = join(dir, 'server.js');
    const clientFile = join(dir, 'client.js');
    if (!existsSync(serverFile)) continue;
    if (!existsSync(clientFile)) {
      console.warn(`[games] ${format.id}: server.js found, but client.js is missing. Game stays disabled.`);
      continue;
    }
    const { default: mod } = await import(pathToFileURL(serverFile).href);
    validateServerModule(format.id, mod);
    modules.set(format.id, mod);
    format.playable = true;
  }

  // Order as in config.json; unknown ids are ignored, missing ones appended.
  const order = [];
  for (const id of formatOrder) {
    if (!byId.has(id)) {
      console.warn(`[config] gameOrder contains unknown game "${id}" – ignored.`);
      continue;
    }
    if (!order.includes(id)) order.push(id);
  }
  for (const id of byId.keys()) if (!order.includes(id)) order.push(id);

  return {
    order: order.map((id) => byId.get(id)),
    get: (id) => byId.get(id) ?? null,
    module: (id) => modules.get(id) ?? null,
    /** Reads formats/<id>/content.json fresh from disk (changes apply the next time the game starts). */
    loadContent(id) {
      const file = join(formatsDir, id, 'content.json');
      if (!existsSync(file)) return null;
      try {
        return JSON.parse(readFileSync(file, 'utf8'));
      } catch (err) {
        throw new Error(`formats/${id}/content.json is not valid JSON: ${err.message}`);
      }
    },
  };
}

function validateServerModule(id, mod) {
  const problems = [];
  if (!mod || typeof mod !== 'object') problems.push('no default export');
  else {
    if (typeof mod.init !== 'function') problems.push('init(content, api) is missing');
    if (mod.actions != null && typeof mod.actions !== 'object') problems.push('actions must be an object');
    if (mod.view != null && typeof mod.view !== 'function') problems.push('view(state, role) must be a function');
    if (mod.onBuzz != null && typeof mod.onBuzz !== 'function') problems.push('onBuzz(state, team, api) must be a function');
    if (mod.checkView != null && typeof mod.checkView !== 'function') problems.push('checkView(content) must be a function');
  }
  if (problems.length) throw new Error(`formats/${id}/server.js: ${problems.join(', ')}`);
}
