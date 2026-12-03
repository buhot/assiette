// Mini-wrapper IndexedDB : promesses, aucune dépendance.
const DB_NAME = 'kcal';
const DB_VERSION = 1;

let dbPromise;

function open() {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      // Aliments connus (Open Food Facts ou saisis à la main), avec favori et usage.
      const foods = db.createObjectStore('foods', { keyPath: 'id' });
      foods.createIndex('lastUsed', 'lastUsed');
      // Lignes du journal : une par aliment consommé.
      const entries = db.createObjectStore('entries', { keyPath: 'id', autoIncrement: true });
      entries.createIndex('date', 'date');
      db.createObjectStore('weights', { keyPath: 'date' });
      db.createObjectStore('steps', { keyPath: 'date' });
      db.createObjectStore('settings');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

const wrap = (req) => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

async function store(name, mode = 'readonly') {
  const db = await open();
  return db.transaction(name, mode).objectStore(name);
}

export const get = async (s, key) => wrap((await store(s)).get(key));
export const put = async (s, value, key) => wrap((await store(s, 'readwrite')).put(value, key));
export const del = async (s, key) => wrap((await store(s, 'readwrite')).delete(key));
export const all = async (s) => wrap((await store(s)).getAll());
export const clear = async (s) => wrap((await store(s, 'readwrite')).clear());
export const byIndex = async (s, index, query) => wrap((await store(s)).index(index).getAll(query));

export const STORES = ['foods', 'entries', 'weights', 'steps', 'settings'];

// Réglages : petit magasin clé/valeur avec valeurs par défaut.
export const DEFAULTS = { goalKcal: 2000, stepGoal: 8000, weightGoal: null, addStepKcal: false };

export async function settings() {
  const s = await store('settings');
  const [keys, values] = await Promise.all([wrap(s.getAllKeys()), wrap(s.getAll())]);
  return { ...DEFAULTS, ...Object.fromEntries(keys.map((k, i) => [k, values[i]])) };
}

// Sauvegarde / restauration JSON de toute la base.
export async function exportAll() {
  const out = { app: 'kcal', version: DB_VERSION, exportedAt: new Date().toISOString() };
  for (const s of STORES) out[s] = s === 'settings' ? await settings() : await all(s);
  return out;
}

export async function importAll(data) {
  if (data?.app !== 'kcal') throw new Error('Fichier non reconnu');
  for (const s of STORES) {
    if (!data[s]) continue;
    await clear(s);
    if (s === 'settings') for (const [k, v] of Object.entries(data[s])) await put(s, v, k);
    else for (const row of data[s]) await put(s, row);
  }
}
