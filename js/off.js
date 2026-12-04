// Client Open Food Facts : produit par code-barres et recherche texte.
// Docs : https://openfoodfacts.github.io/openfoodfacts-server/api/
const FIELDS = 'code,product_name,product_name_fr,brands,nutriments,serving_quantity,serving_size,product_quantity_unit,image_front_small_url';

// search-a-licious renvoie parfois des tableaux là où l'API classique renvoie du texte
// (ex. brands: ["xx:Classic"] au lieu de "Classic,…").
const text = (v) => (Array.isArray(v) ? v[0] : typeof v === 'string' ? v : '')?.trim() || '';
function firstBrand(b) {
  const first = Array.isArray(b) ? b[0] : String(b || '').split(',')[0];
  return text(first).replace(/^[a-z]{2}:/, '');
}

// Convertit un produit OFF en aliment de l'appli, ou null s'il n'a pas de calories.
export function toFood(p) {
  if (!p) return null;
  const n = p.nutriments || {};
  let kcal100 = n['energy-kcal_100g'];
  if (kcal100 == null && n.energy_100g != null) kcal100 = n.energy_100g / 4.184; // kJ -> kcal
  const name = text(p.product_name_fr) || text(p.product_name);
  if (kcal100 == null || !name) return null;
  const serving = Number(p.serving_quantity) > 0 ? Math.round(Number(p.serving_quantity)) : null;
  return {
    id: String(p.code),
    name,
    brand: firstBrand(p.brands),
    kcal100: Math.round(kcal100),
    unit: /ml|cl|l/i.test(p.product_quantity_unit || '') ? 'ml' : 'g',
    serving,
    image: p.image_front_small_url || null,
    source: 'off',
  };
}

async function getJSON(url, signal) {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function byBarcode(code) {
  const data = await getJSON(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}?fields=${FIELDS}&lc=fr`);
  return data.status === 1 ? toFood({ code, ...data.product }) : null;
}

// Recherche : moteur « search-a-licious » (rapide), avec repli sur l'ancienne API.
export async function search(q, signal) {
  const enc = encodeURIComponent(q);
  let products;
  try {
    const data = await getJSON(`https://search.openfoodfacts.org/search?q=${enc}&page_size=25&langs=fr&fields=${FIELDS}`, signal);
    products = data.hits;
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    const data = await getJSON(`https://world.openfoodfacts.org/cgi/search.pl?search_terms=${enc}&search_simple=1&action=process&json=1&page_size=25&lc=fr&fields=${FIELDS}`, signal);
    products = data.products;
  }
  // Un produit mal formé ne doit pas faire échouer toute la recherche.
  return (products || []).map((p) => { try { return toFood(p); } catch { return null; } }).filter(Boolean);
}
