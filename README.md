# Assiette

PWA mobile-first de suivi des calories, du poids et des pas. Données 100 % locales (IndexedDB), aucune dépendance, aucun build.

## Lancer

```sh
python3 -m http.server 8000   # ou npx serve, ou n'importe quel serveur statique
```

Puis ouvrir http://localhost:8000. Sur téléphone, il faut du **HTTPS** pour la caméra et le service worker (GitHub Pages, Netlify, Cloudflare Pages… ou `npx localtunnel` pour tester).

## Ce qu'il y a

| Fichier | Rôle |
|---|---|
| `index.html` | Coquille : vue principale, onglets, feuilles (ajout, aliment, ajout rapide, scanner) |
| `js/app.js` | Vues (Journal, Poids, Réglages), saisie des repas, évènements |
| `js/db.js` | Mini-wrapper IndexedDB, réglages, export/import JSON |
| `js/off.js` | Open Food Facts : code-barres et recherche texte |
| `icons/` | Logo (porte-bloc, cœur et stéthoscope) en PNG : 192 et 512 à fond transparent, 512 maskable plein cadre pour Android et iOS |
| `js/ciqual.js`, `data/ciqual.json` | Table Ciqual 2025 (Anses) embarquée : ~3 300 aliments génériques, recherche hors ligne |
| `js/scan.js` | `BarcodeDetector` natif, repli sur le ponyfill zxing-wasm chargé à la demande |
| `js/chart.js` | Courbe de poids en SVG |
| `sw.js` | Hors ligne. **Incrémenter `VERSION` à chaque mise en ligne.** |

## Ajouter un repas : 2 ou 3 tapotements

- Aliment déjà utilisé (favori ou récent) : **+** puis l'aliment → ajouté avec la dernière quantité (2 tapotements). Le toast propose « Annuler ».
- Nouvel aliment : **+**, saisie, résultat, **Ajouter** (3 tapotements, la saisie au clavier n'est pas un tapotement).
- Scan : **+**, scanner, **Ajouter** (3 tapotements).
- Le repas est choisi selon l'heure, modifiable en haut de la feuille.
- Toucher une ligne du journal pour changer la quantité, le repas ou la supprimer.

## Pas

Une appli web n'a accès ni au podomètre, ni à Apple Santé, ni à Health Connect. Les pas se saisissent donc à la main (le total du jour). Option : ajouter ~0,04 kcal/pas à l'objectif.

## Données

Open Food Facts (ODbL) pour les produits du commerce et table Ciqual 2025 de l'Anses (Licence Ouverte, [Zenodo 17550133](https://zenodo.org/records/17550133)) pour les aliments génériques : l'attribution est affichée dans Réglages. Les boissons Ciqual sont comptées en ml avec une densité de 1. Pas de compte ni de serveur en v1 ; export/import JSON dans Réglages.
