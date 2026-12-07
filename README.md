# Assiette

PWA mobile-first de suivi des calories, du poids et des pas. Données 100 % locales (IndexedDB), aucune dépendance, aucun build.

**En ligne : https://buhot.github.io/assiette/** (s'installe sur l'écran d'accueil depuis le navigateur du téléphone).

## Fonctionnement

L'appli a trois onglets :

- **Journal** : les repas du jour (petit-déjeuner, déjeuner, dîner, collations), le total de calories face à l'objectif et les pas du jour.
- **Poids** : saisie du poids, courbe d'évolution et écart au poids visé.
- **Réglages** : objectifs (calories, poids, prise en compte des pas), export et import des données en JSON, sources et licences.

Les aliments viennent de deux sources :

- **Open Food Facts** pour les produits du commerce, par recherche texte ou par scan du code-barres (nécessite le réseau).
- **Table Ciqual 2025** (Anses) pour les aliments génériques, embarquée dans l'appli et consultable hors ligne.

Tout est stocké sur l'appareil, dans IndexedDB. Il n'y a ni compte ni serveur : pour changer de téléphone, passer par l'export/import JSON des Réglages.

### Ajouter un repas : 2 ou 3 tapotements

- Aliment déjà utilisé (favori ou récent) : **+** puis l'aliment → ajouté avec la dernière quantité (2 tapotements). Le toast propose « Annuler ».
- Nouvel aliment : **+**, saisie, résultat, **Ajouter** (3 tapotements, la saisie au clavier n'est pas un tapotement).
- Scan : **+**, scanner, **Ajouter** (3 tapotements).
- Le repas est choisi selon l'heure, modifiable en haut de la feuille.
- Toucher une ligne du journal pour changer la quantité, le repas ou la supprimer.

### Pas

Une appli web n'a accès ni au podomètre, ni à Apple Santé, ni à Health Connect. Les pas se saisissent donc à la main (le total du jour). Option : ajouter ~0,04 kcal/pas à l'objectif.

## Lancer en local

```sh
python3 -m http.server 8000   # ou npx serve, ou n'importe quel serveur statique
```

Puis ouvrir http://localhost:8000. `localhost` suffit pour le service worker et la caméra sur ordinateur. Sur téléphone, il faut du **HTTPS** (GitHub Pages, ou `npx localtunnel --port 8000` pour tester).

## Publier sur GitHub Pages

Le site est servi par GitHub Pages depuis la branche `main`, à la racine du dépôt. Il n'y a rien à compiler : chaque push sur `main` est en ligne quelques minutes plus tard.

Avant chaque publication :

1. **Incrémenter `VERSION` dans `sw.js`** (par exemple `assiette-v3` → `assiette-v4`). Sans ça, les téléphones qui ont déjà l'appli gardent l'ancienne version en cache.
2. Si un fichier est ajouté, renommé ou supprimé, mettre à jour la liste `SHELL` de `sw.js` (les fichiers mis en cache pour le hors ligne).
3. Mettre à jour ce README si le fonctionnement, les fichiers ou la procédure changent.

Le service worker télécharge les fichiers avec `cache: 'reload'` : GitHub Pages envoie `max-age=600`, et sans ça le navigateur pourrait remettre l'ancien code sous la nouvelle `VERSION`. Après une publication, l'appli se met à jour à la réouverture suivante.

## Structure des fichiers

| Fichier | Rôle |
|---|---|
| `index.html` | Coquille : vue principale, onglets, feuilles (ajout, aliment, ajout rapide, scanner) |
| `app.css` | Styles, mobile-first |
| `manifest.webmanifest` | Nom, couleurs, icônes et raccourci « Ajouter un aliment » pour l'installation |
| `sw.js` | Service worker : hors ligne. **Incrémenter `VERSION` à chaque mise en ligne.** |
| `js/app.js` | Vues (Journal, Poids, Réglages), saisie des repas, évènements |
| `js/db.js` | Mini-wrapper IndexedDB, réglages, export/import JSON |
| `js/off.js` | Open Food Facts : code-barres et recherche texte |
| `js/ciqual.js`, `data/ciqual.json` | Table Ciqual 2025 (Anses) embarquée : ~3 300 aliments génériques, recherche hors ligne |
| `js/scan.js` | `BarcodeDetector` natif, repli sur le ponyfill zxing-wasm chargé à la demande |
| `js/chart.js` | Courbe de poids en SVG |
| `icons/` | Icônes de l'appli (SVG, PNG 192 et 512, version maskable) |

## Données et licences

Open Food Facts (ODbL) pour les produits du commerce et table Ciqual 2025 de l'Anses (Licence Ouverte, [Zenodo 17550133](https://zenodo.org/records/17550133)) pour les aliments génériques : l'attribution est affichée dans Réglages. Les boissons Ciqual sont comptées en ml avec une densité de 1.
