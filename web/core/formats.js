// Automatically loads every game that has a folder formats/<id>/client.js.
// No entry in the core needed – Vite finds the files itself when building.

const modules = import.meta.glob('../../formats/*/client.js', { eager: true, import: 'default' });

const clients = {};
for (const [path, mod] of Object.entries(modules)) {
  const id = path.split('/').at(-2);
  clients[id] = mod;
}

/** Client module of a game (or null). */
export function formatClient(id) {
  return (id && clients[id]) || null;
}

/** Resolve a label: text or function(view) → text */
export function resolveLabel(label, view) {
  return typeof label === 'function' ? label(view) : label;
}

/** All client modules (id → module), e.g. to check for key conflicts. */
export function allFormatClients() {
  return { ...clients };
}
