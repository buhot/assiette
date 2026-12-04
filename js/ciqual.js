// Table Ciqual 2025 (Anses) : ~3 300 aliments génériques, embarqués et disponibles hors ligne.
// data/ciqual.json : [[code, nom, kcal pour 100 g, 1 si boisson ou lait], …]
// Les boissons sont comptées en ml avec une densité de 1 (valeurs Ciqual pour 100 g).

let table = null;

// Minuscules sans accents, ligatures dépliées : « Œuf » → « oeuf ».
const norm = (s) => s.toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae').normalize('NFD').replace(/[̀-ͯ]/g, '');
// « pommes » doit trouver « Pomme » : on retire le s ou x final des mots de la requête.
const stem = (w) => (w.length > 3 ? w.replace(/[sx]$/, '') : w);

export function load() {
  table ??= fetch(new URL('../data/ciqual.json', import.meta.url))
    .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
    .then((rows) => rows.map(([code, name, kcal, liquid]) => {
      const key = norm(name);
      return { food: toFood(code, name, kcal, liquid), key, words: key.split(/[^a-z0-9]+/).filter(Boolean) };
    }))
    .catch((e) => { table = null; throw e; });
  return table;
}

function toFood(code, name, kcal, liquid) {
  return { id: `ciqual:${code}`, name, brand: '', kcal100: kcal, unit: liquid ? 'ml' : 'g', serving: null, image: null, source: 'ciqual' };
}

// Chaque mot de la requête doit commencer un mot du nom. Ordre : nom exact avant la
// première virgule (« Banane, … »), puis même premier mot, puis début de nom, puis le
// reste ; à égalité, les noms les plus courts (les plus génériques) d'abord.
function tier(r, words, head) {
  if (stem(r.key.split(',')[0].trim()) === head) return 0;
  if (stem(r.words[0]) === words[0]) return 1;
  if (r.key.startsWith(head)) return 2;
  return 3;
}

export async function search(q, limit = 8) {
  const rows = await load();
  const words = norm(q).split(/[^a-z0-9]+/).filter(Boolean).map(stem);
  if (!words.length) return [];
  const head = words.join(' ');
  return rows
    .filter((r) => words.every((w) => r.words.some((x) => x.startsWith(w))))
    .map((r) => ({ r, score: tier(r, words, head) * 1000 + r.key.length }))
    .sort((a, b) => a.score - b.score)
    .slice(0, limit)
    .map(({ r }) => r.food);
}
