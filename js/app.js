import * as db from './db.js';
import * as off from './off.js';
import * as ciqual from './ciqual.js';
import { scan } from './scan.js';
import { weightChart } from './chart.js';

// ---------- Utilitaires ----------
const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n) => Math.round(n).toLocaleString('fr-FR');
const sum = (arr, f) => arr.reduce((t, x) => t + f(x), 0);

const MEALS = [
  { id: 'breakfast', label: 'Petit-déjeuner', short: 'Petit-déj' },
  { id: 'lunch', label: 'Déjeuner', short: 'Déjeuner' },
  { id: 'dinner', label: 'Dîner', short: 'Dîner' },
  { id: 'snack', label: 'Collations', short: 'Collation' },
];
const mealLabel = (id) => MEALS.find((m) => m.id === id)?.label ?? id;

// Repas proposé selon l'heure : on évite une étape de choix dans le cas courant.
function mealNow(d = new Date()) {
  const h = d.getHours() + d.getMinutes() / 60;
  if (h >= 4 && h < 10.5) return 'breakfast';
  if (h >= 10.5 && h < 15) return 'lunch';
  if (h >= 18 && h < 22.5) return 'dinner';
  return 'snack';
}

const dayKey = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const addDays = (key, n) => { const d = new Date(key + 'T12:00'); d.setDate(d.getDate() + n); return dayKey(d); };
function dayTitle(key) {
  const today = dayKey();
  if (key === today) return "Aujourd'hui";
  if (key === addDays(today, -1)) return 'Hier';
  if (key === addDays(today, 1)) return 'Demain';
  return new Date(key + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
}

// Aliments : kcal100 = kcal pour 100 g/ml, ou pour 1 portion (ajout rapide).
const kcalOf = (food, qty) => (food.unit === 'portion' ? food.kcal100 * qty : (food.kcal100 * qty) / 100);
const defaultQty = (f) => f.lastQty ?? (f.unit === 'portion' ? 1 : f.serving ?? 100);
const qtyLabel = (unit, q) => (unit === 'portion' ? `${q} portion${q > 1 ? 's' : ''}` : `${q} ${unit}`);
const STEP_KCAL = 0.04; // estimation grossière : ~0,04 kcal par pas pour un adulte de 70 kg

const state = { date: dayKey(), settings: { ...db.DEFAULTS } };

// ---------- Toast ----------
let toastTimer;
function toast(msg, action) {
  const el = $('#toast');
  // Un <dialog> modal rend le reste de la page inerte : on place le toast dedans.
  const host = [...document.querySelectorAll('dialog[open]')].pop() || document.body;
  if (el.parentNode !== host) host.append(el);
  el.classList.toggle('top', host !== document.body);
  el.innerHTML = `<span>${esc(msg)}</span>${action ? `<button type="button">${esc(action.label)}</button>` : ''}`;
  if (action) el.querySelector('button').onclick = () => { el.hidden = true; action.run(); };
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), action ? 5000 : 2500);
}

// ---------- Routage ----------
const views = { jour: renderDay, poids: renderWeight, reglages: renderSettings };
function route() {
  const name = location.hash.replace('#/', '').split('?')[0] || 'jour';
  const view = views[name] ? name : 'jour';
  document.querySelectorAll('.tabbar a').forEach((a) => (a.dataset.tab === view ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  $('#fab').hidden = view !== 'jour';
  return views[view]();
}
const refresh = () => route();

// ---------- Journal du jour ----------
async function renderDay() {
  const [entries, steps] = await Promise.all([db.byIndex('entries', 'date', state.date), db.get('steps', state.date)]);
  const s = state.settings;
  const consumed = Math.round(sum(entries, (e) => e.kcal));
  const stepCount = steps?.count ?? 0;
  const stepKcal = s.addStepKcal ? Math.round(stepCount * STEP_KCAL) : 0;
  const goal = s.goalKcal + stepKcal;
  const remaining = goal - consumed;
  const ratio = goal > 0 ? Math.min(consumed / goal, 1) : 0;
  const C = 2 * Math.PI * 54;
  const isToday = state.date === dayKey();

  const meals = MEALS.map((m) => {
    const list = entries.filter((e) => e.meal === m.id).sort((a, b) => a.createdAt - b.createdAt);
    return `<section class="card meal">
      <div class="card-head"><h2>${m.label}</h2><span class="num muted">${list.length ? fmt(sum(list, (e) => e.kcal)) + ' kcal' : ''}</span></div>
      ${list.length ? `<ul>${list.map((e) => `<li><button class="entry" data-entry="${e.id}">
        <span>${esc(e.name)}<small>${esc(qtyLabel(e.unit, e.qty))}${e.brand ? ' · ' + esc(e.brand) : ''}</small></span>
        <span class="num">${fmt(e.kcal)}</span></button></li>`).join('')}</ul>` : ''}
      <button class="meal-add" data-add-meal="${m.id}">+ Ajouter</button>
    </section>`;
  }).join('');

  $('#view').innerHTML = `
    <header class="daynav">
      <button class="icon-btn" data-day="-1" aria-label="Jour précédent">‹</button>
      <h1>${esc(dayTitle(state.date))}${isToday ? '' : '<small>Toucher pour revenir à aujourd’hui</small>'}</h1>
      <button class="icon-btn" data-day="1" aria-label="Jour suivant" ${isToday ? 'disabled' : ''}>›</button>
    </header>

    <section class="card summary" aria-label="Bilan du jour">
      <div class="ring ${remaining < 0 ? 'over' : ''}">
        <svg viewBox="0 0 132 132" aria-hidden="true"><circle class="track" cx="66" cy="66" r="54"/>
          <circle class="bar" cx="66" cy="66" r="54" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - ratio)}" stroke-linecap="round"/></svg>
        <div class="ring-label"><strong class="num">${fmt(Math.abs(remaining))}</strong><span>${remaining < 0 ? 'kcal en trop' : 'kcal restantes'}</span></div>
      </div>
      <dl class="formula num">
        <div><dt>Objectif</dt><dd>${fmt(s.goalKcal)}</dd></div>
        <div><dt>Repas</dt><dd>− ${fmt(consumed)}</dd></div>
        ${s.addStepKcal ? `<div><dt>Pas</dt><dd>+ ${fmt(stepKcal)}</dd></div>` : ''}
        <div class="total"><dt>Restant</dt><dd>${remaining < 0 ? '− ' : ''}${fmt(Math.abs(remaining))}</dd></div>
      </dl>
    </section>

    <section class="card" aria-label="Pas">
      <div class="steps-row">
        <div><span class="muted">Pas</span><br><strong class="num">${fmt(stepCount)}</strong> <span class="muted num">/ ${fmt(s.stepGoal)}</span></div>
        <form class="inline-form" id="steps-form">
          <input name="steps" type="number" inputmode="numeric" min="0" max="100000" placeholder="Saisir" aria-label="Nombre de pas" value="${steps ? stepCount : ''}">
          <button class="btn small">OK</button>
        </form>
      </div>
      <div class="progress"><span style="width:${Math.min(100, (stepCount / (s.stepGoal || 1)) * 100)}%"></span></div>
    </section>

    ${meals}`;
}

// ---------- Poids ----------
let weightRange = 90;
async function renderWeight() {
  const all = (await db.all('weights')).sort((a, b) => a.date.localeCompare(b.date));
  const last = all.at(-1);
  const goal = state.settings.weightGoal;
  const from = weightRange ? addDays(dayKey(), -weightRange) : '';
  const points = all.filter((w) => w.date >= from);
  const ref = all.filter((w) => w.date <= addDays(dayKey(), -30)).at(-1) ?? all[0];
  const delta = last && ref && ref !== last ? last.kg - ref.kg : null;
  const sign = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n).toFixed(1).replace('.', ',');

  $('#view').innerHTML = `
    <header class="daynav"><h1>Poids</h1></header>
    <section class="card">
      <form class="weight-form" id="weight-form">
        <label>Pesée du jour (kg)<input name="kg" type="number" inputmode="decimal" step="0.1" min="20" max="400" required value="${last && last.date === dayKey() ? last.kg : ''}" placeholder="${last ? last.kg : '70,0'}"></label>
        <button class="btn">Enregistrer</button>
      </form>
      <div class="stats num">
        <div><strong>${last ? last.kg.toFixed(1).replace('.', ',') : '–'}</strong><span>dernier (kg)</span></div>
        <div><strong>${delta == null ? '–' : sign(delta)}</strong><span>sur ~30 jours</span></div>
        <div><strong>${goal ? (last ? sign(last.kg - goal) : goal) : '–'}</strong><span>${goal ? 'vs objectif' : 'objectif non défini'}</span></div>
      </div>
    </section>
    <section class="card">
      <div class="chips" role="radiogroup" aria-label="Période">
        ${[[30, '1 mois'], [90, '3 mois'], [365, '1 an'], [0, 'Tout']].map(([d, l]) => `<button class="chip" role="radio" aria-checked="${weightRange === d}" data-range="${d}">${l}</button>`).join('')}
      </div>
      <div class="chart">${weightChart(points, goal)}</div>
    </section>
    ${all.length ? `<section class="card"><h2>Historique</h2><ul class="history num">
      ${all.slice(-15).reverse().map((w) => `<li><span>${new Date(w.date + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</span>
        <span>${w.kg.toFixed(1).replace('.', ',')} kg <button class="icon-btn" data-del-weight="${w.date}" aria-label="Supprimer">✕</button></span></li>`).join('')}
    </ul></section>` : ''}`;
}

// ---------- Réglages ----------
async function renderSettings() {
  const s = state.settings;
  $('#view').innerHTML = `
    <header class="daynav"><h1>Réglages</h1></header>
    <form class="card" id="settings-form">
      <h2 style="margin-bottom:12px">Objectifs</h2>
      <label>Calories par jour<input name="goalKcal" type="number" inputmode="numeric" min="800" max="6000" value="${s.goalKcal}"></label>
      <label>Pas par jour<input name="stepGoal" type="number" inputmode="numeric" min="0" max="50000" value="${s.stepGoal}"></label>
      <label>Poids visé (kg)<input name="weightGoal" type="number" inputmode="decimal" step="0.1" min="20" max="400" value="${s.weightGoal ?? ''}" placeholder="facultatif"></label>
      <label class="switch">Ajouter les calories des pas à l’objectif <input name="addStepKcal" type="checkbox" ${s.addStepKcal ? 'checked' : ''}></label>
      <p class="prose">Estimation : environ 0,04 kcal par pas, soit ~320 kcal pour 8 000 pas.</p>
    </form>

    <section class="card prose">
      <h2 style="color:var(--text);margin-bottom:8px">Pourquoi saisir les pas à la main ?</h2>
      <p>Une appli web, même installée, n’a pas accès au podomètre du téléphone : ni Apple Santé ni Health Connect ne sont ouverts aux navigateurs. Recopiez le total du jour depuis l’appli Santé de votre téléphone, cela prend deux secondes.</p>
    </section>

    <section class="card">
      <h2 style="margin-bottom:8px">Vos données</h2>
      <p class="prose">Tout est stocké sur cet appareil, rien n’est envoyé ailleurs. Pensez à exporter de temps en temps.</p>
      <div class="btn-row">
        <button class="btn ghost" id="export">Exporter (JSON)</button>
        <label class="btn ghost" style="display:inline-grid;place-items:center;margin:0;color:var(--text)">Importer<input type="file" id="import" accept="application/json,.json" hidden></label>
        <button class="btn danger" id="wipe">Tout effacer</button>
      </div>
    </section>

    <section class="card prose">
      <p>Données nutritionnelles : <a href="https://world.openfoodfacts.org" target="_blank" rel="noopener">Open Food Facts</a>, base libre sous licence ODbL, pour les produits du commerce ; <a href="https://ciqual.anses.fr" target="_blank" rel="noopener">table Ciqual 2025 de l'Anses</a>, sous Licence Ouverte, pour les aliments génériques. Les valeurs peuvent être incomplètes ou erronées.</p>
    </section>`;
}

// ---------- Ajout d'un aliment ----------
const add = { meal: 'snack', date: null, done: new Set(), query: '', generic: [], remote: [], loading: false, error: false, ctrl: null };
const foodCache = new Map(); // aliments vus dans la recherche, pas encore en base

function openAdd(meal) {
  Object.assign(add, { meal: meal ?? (state.date === dayKey() ? mealNow() : 'lunch'), date: state.date, done: new Set(), query: '', generic: [], remote: [], error: false });
  $('#q').value = '';
  ciqual.load().catch(() => {}); // prépare la table pendant que l'utilisateur tape
  $('#add').showModal();
  renderAddMeals();
  renderAddList();
}

function renderAddMeals() {
  $('#add-meals').innerHTML = MEALS.map((m) => `<button class="chip" role="radio" aria-checked="${m.id === add.meal}" data-meal="${m.id}">${m.short}</button>`).join('');
}

const foodRow = (f) => `<li class="row ${add.done.has(f.id) ? 'done' : ''}">
  <button class="row-main" data-food="${esc(f.id)}">
    <span><span class="name">${esc(f.name)}</span><small>${esc([f.brand, qtyLabel(f.unit, defaultQty(f))].filter(Boolean).join(' · '))}</small></span>
    <span class="kcal num">${fmt(kcalOf(f, defaultQty(f)))}</span>
  </button>
  <button class="star" data-fav="${esc(f.id)}" aria-pressed="${!!f.fav}" aria-label="${f.fav ? 'Retirer des favoris' : 'Ajouter aux favoris'}">${f.fav ? '★' : '☆'}</button>
</li>`;

async function renderAddList() {
  const foods = await db.all('foods');
  const list = $('#add-list');
  const q = add.query.trim().toLowerCase();

  if (!q) {
    const favs = foods.filter((f) => f.fav).sort((a, b) => (b.uses ?? 0) - (a.uses ?? 0));
    const recents = foods.filter((f) => !f.fav && f.lastUsed).sort((a, b) => b.lastUsed - a.lastUsed).slice(0, 30);
    list.innerHTML = `
      <div class="tools">
        <button class="btn ghost small" id="quick-btn">+ Ajout rapide kcal</button>
        <button class="btn ghost small" id="scan-btn-2">Scanner</button>
      </div>
      ${favs.length ? `<h3 class="section-title">Favoris</h3><ul class="list">${favs.map((f) => foodRow(f)).join('')}</ul>` : ''}
      ${recents.length ? `<h3 class="section-title">Récents</h3><ul class="list">${recents.map((f) => foodRow(f)).join('')}</ul>` : ''}
      ${!favs.length && !recents.length ? '<p class="empty">Recherchez ou scannez un aliment.<br>Ceux que vous ajoutez apparaîtront ici, prêts en un tapotement.</p>' : ''}`;
    return;
  }

  const words = q.split(/\s+/);
  const local = foods.filter((f) => words.every((w) => `${f.name} ${f.brand}`.toLowerCase().includes(w)))
    .sort((a, b) => (!!b.fav - !!a.fav) || (b.uses ?? 0) - (a.uses ?? 0)).slice(0, 10);
  const localIds = new Set(local.map((f) => f.id));
  const generic = add.generic.filter((f) => !localIds.has(f.id));
  const remote = add.remote.filter((f) => !localIds.has(f.id));
  list.innerHTML = `
    ${local.length ? `<h3 class="section-title">Mes aliments</h3><ul class="list">${local.map((f) => foodRow(f)).join('')}</ul>` : ''}
    ${generic.length ? `<h3 class="section-title">Aliments génériques</h3><ul class="list">${generic.map((f) => foodRow(f)).join('')}</ul>` : ''}
    <h3 class="section-title">Produits du commerce</h3>
    ${add.loading ? '<p class="empty">Recherche…</p>'
      : add.error ? '<p class="empty">Recherche indisponible (hors ligne ?).</p>'
      : remote.length ? `<ul class="list">${remote.map((f) => foodRow(f)).join('')}</ul>`
      : q.length < 3 ? '<p class="empty">Tapez au moins 3 lettres.</p>' : '<p class="empty">Aucun résultat.</p>'}`;
}

let searchTimer;
function onSearch() {
  add.query = $('#q').value;
  clearTimeout(searchTimer);
  add.ctrl?.abort();
  const q = add.query.trim();
  add.remote = [];
  add.generic = [];
  add.error = false;
  add.loading = q.length >= 3;
  renderAddList();
  // Table Ciqual embarquée : instantanée et hors ligne.
  if (q.length >= 2) {
    ciqual.search(q).then((foods) => {
      if (add.query.trim() !== q) return;
      add.generic = foods;
      foods.forEach((f) => foodCache.set(f.id, f));
      renderAddList();
    }).catch(() => {});
  }
  if (!add.loading) return;
  searchTimer = setTimeout(async () => {
    add.ctrl = new AbortController();
    try {
      add.remote = await off.search(q, add.ctrl.signal);
      add.remote.forEach((f) => foodCache.set(f.id, f));
    } catch (e) {
      if (e.name === 'AbortError') return;
      add.error = true;
    }
    add.loading = false;
    if (add.query.trim() === q) renderAddList();
  }, 400);
}

async function findFood(id) {
  return (await db.get('foods', id)) ?? foodCache.get(id);
}

// Enregistre une ligne de journal et met à jour l'aliment (récents, dernière quantité).
async function logFood(food, qty, meal, date) {
  const known = (await db.get('foods', food.id)) ?? {};
  const entry = {
    date, meal, foodId: food.id, name: food.name, brand: food.brand || '', qty, unit: food.unit,
    kcal: Math.round(kcalOf(food, qty)), createdAt: Date.now(),
  };
  entry.id = await db.put('entries', entry);
  await db.put('foods', { ...food, ...known, fav: known.fav ?? false, lastQty: qty, lastUsed: Date.now(), uses: (known.uses ?? 0) + 1 });
  return entry;
}

async function quickLog(food, qty = defaultQty(food)) {
  const q0 = add.query;
  const entry = await logFood(food, qty, add.meal, add.date);
  add.done.add(food.id);
  navigator.vibrate?.(20);
  toast(`${food.name} · ${fmt(entry.kcal)} kcal`, { label: 'Annuler', run: async () => {
    await db.del('entries', entry.id);
    add.done.delete(food.id);
    renderAddList();
    refresh();
  } });
  // On vide la recherche après l'ajout, sauf si l'utilisateur a déjà tapé autre chose.
  if (q0 && add.query === q0) { $('#q').value = ''; add.query = ''; }
  renderAddList();
  refresh();
}

async function onFoodTap(id) {
  const food = await findFood(id);
  if (!food) return;
  // Aliment déjà utilisé : ajout direct avec la dernière quantité. Sinon, on demande la quantité.
  if (food.lastQty != null) quickLog(food);
  else openFoodSheet({ food, qty: defaultQty(food), meal: add.meal, date: add.date });
}

async function toggleFav(id) {
  const food = await findFood(id);
  if (!food) return;
  const known = (await db.get('foods', id)) ?? food;
  await db.put('foods', { ...known, fav: !known.fav });
  renderAddList();
}

async function scanAndAdd() {
  const code = await scan($('#scanner'));
  if (!code) return;
  let food = await db.get('foods', code);
  if (!food) {
    toast('Recherche du produit…');
    try { food = await off.byBarcode(code); } catch { return toast('Pas de connexion : produit introuvable.'); }
  }
  if (!food) return toast(`Produit ${code} inconnu ou sans calories.`, { label: 'Ajout rapide', run: openQuick });
  $('#toast').hidden = true;
  foodCache.set(food.id, food);
  openFoodSheet({ food, qty: defaultQty(food), meal: add.meal, date: add.date });
}

// ---------- Feuille « aliment » (ajout avec quantité, ou modification) ----------
let sheet = null;
function openFoodSheet(opts) {
  sheet = opts; // { food, qty, meal, date, entry? }
  const f = opts.food;
  const portion = f.unit === 'portion';
  const presets = portion ? [0.5, 1, 2, 3] : [...new Set([f.serving, 50, 100, 150, 200].filter(Boolean))].slice(0, 5);
  $('#food-form').innerHTML = `
    <div class="food-head">
      <h2>${esc(f.name)}</h2>
      ${opts.entry ? '' : `<button type="button" class="star" data-sheet-fav aria-pressed="${!!f.fav}" aria-label="Favori">${f.fav ? '★' : '☆'}</button>`}
    </div>
    <p class="food-meta">${esc([f.brand, portion ? `${fmt(f.kcal100)} kcal / portion` : `${fmt(f.kcal100)} kcal / 100 ${f.unit}`, f.serving ? `portion ${f.serving} ${f.unit}` : ''].filter(Boolean).join(' · '))}</p>
    <div class="qty">
      <label>Quantité (${portion ? 'portions' : f.unit})<input name="qty" type="number" inputmode="decimal" min="0" step="any" required value="${opts.qty}"></label>
      <output class="num" name="kcal"></output>
    </div>
    <div class="chips">${presets.map((p) => `<button type="button" class="chip" data-qty="${p}">${portion ? p : `${p} ${f.unit}`}${!portion && p === f.serving ? ' (portion)' : ''}</button>`).join('')}</div>
    <div class="chips" role="radiogroup" aria-label="Repas">${MEALS.map((m) => `<button type="button" class="chip" role="radio" aria-checked="${m.id === opts.meal}" data-sheet-meal="${m.id}">${m.short}</button>`).join('')}</div>
    <div class="actions">
      ${opts.entry ? '<button type="button" class="btn danger" data-delete>Supprimer</button>' : '<button value="cancel" formnovalidate class="btn ghost">Annuler</button>'}
      <button value="ok" class="btn">${opts.entry ? 'Enregistrer' : 'Ajouter'}</button>
    </div>`;
  updateSheetKcal();
  $('#food').showModal();
}

function updateSheetKcal() {
  const q = parseFloat($('#food-form').qty.value.replace(',', '.')) || 0;
  $('#food-form').kcal.innerHTML = `${fmt(kcalOf(sheet.food, q))} <small>kcal</small>`;
}

async function submitFoodSheet() {
  const qty = parseFloat($('#food-form').qty.value.replace(',', '.'));
  if (!(qty > 0)) return;
  const { food, meal, entry } = sheet;
  if (entry) {
    await db.put('entries', { ...entry, qty, meal, kcal: Math.round(kcalOf(food, qty)) });
    const known = await db.get('foods', food.id);
    if (known) await db.put('foods', { ...known, lastQty: qty });
    refresh();
  } else {
    add.meal = meal;
    renderAddMeals();
    await quickLog(food, qty);
  }
}

async function openEntry(id) {
  const entry = await db.get('entries', id);
  if (!entry) return;
  // L'aliment peut avoir disparu (import partiel) : on le reconstitue depuis la ligne.
  const food = (await db.get('foods', entry.foodId)) ?? {
    id: entry.foodId, name: entry.name, brand: entry.brand, unit: entry.unit,
    kcal100: entry.unit === 'portion' ? entry.kcal / entry.qty : (entry.kcal * 100) / entry.qty,
  };
  openFoodSheet({ food, qty: entry.qty, meal: entry.meal, date: entry.date, entry });
}

// ---------- Ajout rapide ----------
function openQuick() {
  $('#quick-form').reset();
  $('#quick').showModal();
  $('#quick-form').kcal.focus();
}

async function submitQuick() {
  const form = $('#quick-form');
  const kcal = parseInt(form.kcal.value, 10);
  if (!(kcal > 0)) return;
  const name = form.name.value.trim() || 'Ajout rapide';
  // Même nom et mêmes calories = même aliment : il remonte dans les récents au lieu de se dupliquer.
  const id = `quick:${name.toLowerCase()}:${kcal}`;
  const food = (await db.get('foods', id)) ?? { id, name, brand: '', unit: 'portion', kcal100: kcal, source: 'quick' };
  await quickLog(food, 1);
}

// ---------- Évènements ----------
document.addEventListener('click', async (e) => {
  const t = e.target.closest('button, [data-day], h1');
  if (!t) return;
  const d = t.dataset;

  if (t.id === 'fab') return openAdd();
  if (d.addMeal) return openAdd(d.addMeal);
  if (d.entry) return openEntry(Number(d.entry));
  if (d.day) { state.date = addDays(state.date, Number(d.day)); return refresh(); }
  if (t.tagName === 'H1' && t.closest('.daynav') && state.date !== dayKey() && location.hash.match(/jour|^$/)) { state.date = dayKey(); return refresh(); }

  // Feuille d'ajout
  if (d.meal) { add.meal = d.meal; return renderAddMeals(); }
  if (d.food) return onFoodTap(d.food);
  if (d.fav) return toggleFav(d.fav);
  if (t.id === 'scan-btn' || t.id === 'scan-btn-2') return scanAndAdd();
  if (t.id === 'quick-btn') return openQuick();
  if (t.matches('#add [data-close]')) return $('#add').close();

  // Feuille aliment
  if (d.qty) { $('#food-form').qty.value = d.qty; return updateSheetKcal(); }
  if (d.sheetMeal) {
    sheet.meal = d.sheetMeal;
    document.querySelectorAll('[data-sheet-meal]').forEach((b) => b.setAttribute('aria-checked', b.dataset.sheetMeal === sheet.meal));
    return;
  }
  if ('sheetFav' in d) {
    const known = (await db.get('foods', sheet.food.id)) ?? sheet.food;
    sheet.food = { ...known, fav: !known.fav };
    await db.put('foods', sheet.food);
    t.setAttribute('aria-pressed', sheet.food.fav);
    t.textContent = sheet.food.fav ? '★' : '☆';
    return renderAddList();
  }
  if ('delete' in d) {
    const entry = sheet.entry;
    await db.del('entries', entry.id);
    $('#food').close();
    refresh();
    return toast(`${entry.name} supprimé`, { label: 'Annuler', run: async () => { await db.put('entries', entry); refresh(); } });
  }

  // Poids
  if (d.range != null) { weightRange = Number(d.range); return refresh(); }
  if (d.delWeight) { await db.del('weights', d.delWeight); return refresh(); }

  // Réglages
  if (t.id === 'export') return exportData();
  if (t.id === 'wipe') {
    if (!confirm('Effacer toutes les données de cet appareil ? Cette action est définitive.')) return;
    for (const s of db.STORES) await db.clear(s);
    state.settings = await db.settings();
    return refresh();
  }
});

$('#q').addEventListener('input', onSearch);
$('#food-form').addEventListener('input', (e) => { if (e.target.name === 'qty') updateSheetKcal(); });
$('#food').addEventListener('close', () => { if ($('#food').returnValue === 'ok') submitFoodSheet(); $('#food').returnValue = ''; });
$('#quick').addEventListener('close', () => { if ($('#quick').returnValue === 'ok') submitQuick(); $('#quick').returnValue = ''; });
$('#add').addEventListener('close', () => { add.ctrl?.abort(); refresh(); });

document.addEventListener('submit', async (e) => {
  const f = e.target;
  if (f.id === 'steps-form') {
    e.preventDefault();
    const n = parseInt(f.steps.value, 10);
    if (Number.isNaN(n)) await db.del('steps', state.date);
    else await db.put('steps', { date: state.date, count: Math.max(0, n) });
    f.steps.blur();
    return refresh();
  }
  if (f.id === 'weight-form') {
    e.preventDefault();
    const kg = parseFloat(f.kg.value.replace(',', '.'));
    if (!(kg > 0)) return;
    await db.put('weights', { date: dayKey(), kg: Math.round(kg * 10) / 10 });
    toast('Pesée enregistrée');
    return refresh();
  }
  if (f.id === 'settings-form') e.preventDefault();
});

document.addEventListener('change', async (e) => {
  const el = e.target;
  if (el.form?.id === 'settings-form') {
    const v = el.type === 'checkbox' ? el.checked : el.value === '' ? null : Number(el.value);
    if (el.name !== 'weightGoal' && el.type !== 'checkbox' && !(v > 0 || (el.name === 'stepGoal' && v === 0))) return;
    await db.put('settings', v, el.name);
    state.settings = await db.settings();
    toast('Enregistré');
  }
  if (el.id === 'import' && el.files[0]) {
    try {
      await db.importAll(JSON.parse(await el.files[0].text()));
      state.settings = await db.settings();
      toast('Données importées');
      refresh();
    } catch (err) {
      toast(`Import impossible : ${err.message}`);
    }
  }
});

async function exportData() {
  const data = await db.exportAll();
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: `assiette-${dayKey()}.json` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Revenir sur l'appli un autre jour : on recale la date sur aujourd'hui.
let lastActive = dayKey();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && lastActive !== dayKey()) {
    if (state.date === lastActive) state.date = dayKey();
    lastActive = dayKey();
    refresh();
  }
});

window.addEventListener('hashchange', route);

// ---------- Démarrage ----------
(async () => {
  state.settings = await db.settings();
  await route();
  // Raccourci « Ajouter un aliment » (appui long sur l'icône de l'appli installée).
  if (location.hash.endsWith('?ajout')) { history.replaceState(null, '', '#/jour'); openAdd(); }
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    // Nouvelle version installée : on recharge une fois pour l'utiliser tout de suite.
    const hadController = !!navigator.serviceWorker.controller;
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController && !reloaded) { reloaded = true; location.reload(); }
    });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
  }
  // Demande au navigateur de ne pas purger les données locales.
  navigator.storage?.persist?.();
})();
