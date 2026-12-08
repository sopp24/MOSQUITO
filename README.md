# SPANIEL — Fidèle compagnon

SPANIEL est un compagnon de séjour pour préparer et explorer Paris. L’interface s’inspire de Google Maps : **la carte occupe tout l’écran** et tout le reste s’organise autour d’elle — un panneau flottant sur ordinateur, une feuille coulissante en bas sur téléphone.

## Fonctions

- **Carte plein écran** (100 % de la fenêtre) sur ordinateur comme sur mobile, avec zoom, « ajuster la vue », « ma position » et « recalculer » en boutons flottants.
- **Itinéraire** : pour chaque journée, des arrêts et des zones de balade (cercles en pointillés), chacun avec sa description, son lieu et son horaire. Filtres « Arrêts » / « Zones de balade », sélection des étapes à tracer, marquage « Fait ».
- **Agenda façon Google Agenda** : grille horaire de la journée (ou vue des trois jours), blocs positionnés à l’heure, chevauchements en colonnes, trait « maintenant », détail de l’étape au toucher.
- **« Je lance la journée »** : au lieu d’un guidage « tournez à gauche », l’application affiche en direct l’**activité en cours** (avec une barre de progression et l’heure de fin) et la **suivante** (heure, lieu, temps de trajet). Le changement d’activité suit l’horloge, sans action de ta part.
  - Pendant le séjour (11–13 décembre 2026), le bouton démarre la journée du jour avec l’heure réelle.
  - Hors séjour, un mode **simulation** propose de rejouer la journée affichée à partir de son premier horaire, en temps réel ou accéléré (1 min = 1 s). La position réelle n’est pas utilisée pendant la simulation.
- **Position en direct et recalcul** : une fois le GPS activé, ta position est suivie et le tracé « maintenant » relie ta position à l’étape visée. Si tu t’écartes du parcours (deux mesures consécutives hors tolérance, selon le mode et la précision du GPS), le **chemin le plus court** est recalculé automatiquement — ou une alerte te le propose si tu désactives le recalcul automatique. Le bouton **Recalculer** relance le calcul à tout moment depuis ta position.
- **Thème sombre/clair automatique** : suit la préférence de l’appareil, ou à défaut l’heure (sombre de 18 h à 7 h 30) ; réglable dans le menu.
- Trajets à pied, à vélo ou en voiture (OSRM) ; en cas de panne du service, le tracé est marqué comme approximatif.
- Ajout, modification et suppression d’étapes personnelles (adresse recherchée à la demande), export de la journée au format iCalendar (.ics).
- PWA : interface mise en cache ; fonds de carte et calcul d’itinéraire nécessitent une connexion.
- Verrou SOPP Agents et bouton de retour au hub, avec les scripts communs.

## Programme de Paris

Les données couvrent le séjour du 11 au 13 décembre 2026 : Notre-Dame et le Marais le vendredi, le parcours de Noël le samedi soir, puis brunch, croisière et Trocadéro le dimanche. Les lieux pas encore choisis restent des points indicatifs. Le transfert en métro et la croisière ne sont pas dessinés comme de faux parcours pédestres.

## Données et confidentialité

Les sélections, étapes personnelles et préférences sont conservées dans le stockage local du navigateur. La géolocalisation utilise l’API native du navigateur, **uniquement après une action de ta part** (bouton « Ma position », interrupteur GPS, ou « Je lance la journée »). Si une journée était lancée à la fermeture, elle est reprise à la réouverture le même jour et le GPS est alors redemandé. Les coordonnées ne sont envoyées au moteur OSRM que pour calculer un trajet. L’adresse d’un arrêt ajouté personnellement peut être envoyée à Nominatim pour une recherche ponctuelle, après validation de l’ajout. Aucune donnée personnelle n’est ajoutée au dépôt GitHub.

## Développement

Application statique : aucune compilation. Ouvrir `index.html` depuis un serveur local ou une URL HTTPS (le GPS exige une origine sécurisée). Les tests se lancent avec `npm test` (Node 20+).

- `index.html` : structure (carte, panneau, feuille mobile, menu, dialogues).
- `styles.css` : interface responsive (≥ 900 px : panneau flottant ; sinon feuille coulissante) et thèmes.
- `data.js` : le programme des trois journées (étapes, zones, horaires, coordonnées).
- `logic.js` : logique pure et testée — horaires, activité en cours/suivante, agenda, plan de trajet, choix du chemin le plus court, sortie de parcours, thème automatique.
- `app.js` : carte Leaflet, rendu de l’interface, GPS, simulation, interactions.
- `service-worker.js` : cache de l’interface (réseau d’abord pour la page, cache puis mise à jour pour le reste).
- `icon.svg`, `favicon.svg`, `favicon.ico` et `assets/icons/` : icônes (épagneul breton), générées à partir des SVG.
- `assets/vendor/leaflet/` : Leaflet et ses ressources.
- `tests/logic.test.mjs`, `tests/spaniel.test.mjs` : tests de la logique et de la cohérence du dépôt.

Pour déboguer, `window.SPANIEL` expose l’état, `startDay()`, `recalculate()` et `selectDay()`.

## Cartographie et attribution

- [Leaflet](https://leafletjs.com/) — licence BSD 2-Clause.
- [OpenStreetMap](https://www.openstreetmap.org/copyright) — attribution obligatoire et politique d’utilisation des tuiles.
- [CARTO](https://carto.com/attributions) — fonds de carte clair et sombre.
- [Nominatim](https://operations.osmfoundation.org/policies/nominatim/) — recherche d’adresse à la demande.
- [OSRM](https://project-osrm.org/) et [OSM Routing](https://routing.openstreetmap.de/) — calcul des parcours.

Les services publics de tuiles, de géocodage et de routage peuvent être soumis à des limites de débit et à des interruptions.

## Déploiement

Le workflow GitHub Actions publie le dépôt sur GitHub Pages à chaque mise à jour de `main`. Lors de la première publication, vérifier dans **Settings → Pages** que la source est configurée sur **GitHub Actions**.

Application : https://sopp24.github.io/SPANIEL/

Retour au hub : https://sopp24.github.io/SOPP-agents/
