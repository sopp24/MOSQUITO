# SPANIEL — Fidèle compagnon

SPANIEL est un compagnon de séjour pour préparer et explorer Paris. L’interface s’inspire de Google Maps : **la carte occupe tout l’écran** et tout le reste s’organise autour d’elle — un panneau flottant sur ordinateur, une feuille coulissante en bas sur téléphone.

## Fonctions

- **Carte plein écran** (100 % de la fenêtre) sur ordinateur comme sur mobile, avec zoom, « ajuster la vue », « ma position » et « recalculer » en boutons flottants.
- **Même carte que PEPPER** : MapLibre GL avec les fonds MapTiler **Sombre** (Dark Matter), **Plan** et **Satellite**, plus un mode **Auto** (sombre la nuit, plan le jour). Le choix se fait depuis le bouton « Fonds de carte » ou le menu et il est mémorisé.
- **Vue du dessus (2D) et vue 3D « navigation »** : la vue 3D incline la carte, affiche les bâtiments en relief et suit ta position en orientant la carte dans ton sens de marche (vers l’étape visée tant que le GPS n’a pas de cap). La boussole remet le nord en haut.
- **Repli automatique** : si MapTiler ne répond pas, la carte bascule sur Dark Matter embarqué (tuiles OpenFreeMap), Esri pour le satellite, puis sur des tuiles raster en dernier recours.
- **Itinéraire** : pour chaque journée, des arrêts et des zones de balade (cercles en pointillés), chacun avec sa description, son lieu et son horaire. Filtres « Arrêts » / « Zones de balade », sélection des étapes à tracer, marquage « Fait ».
- **Agenda façon Google Agenda** : grille horaire de la journée (ou vue des trois jours), blocs positionnés à l’heure, chevauchements en colonnes, trait « maintenant », détail de l’étape au toucher.
- **« Je lance la journée »** : au lieu d’un guidage « tournez à gauche », l’application affiche en direct l’**activité en cours** (avec une barre de progression et l’heure de fin) et la **suivante** (heure, lieu, temps de trajet). Le changement d’activité suit l’horloge, sans action de ta part.
  - Pendant le séjour (11–13 décembre 2026), le bouton démarre la journée du jour avec l’heure réelle.
  - Hors séjour, un mode **simulation** propose de rejouer la journée affichée à partir de son premier horaire, en temps réel ou accéléré (1 min = 1 s). La position réelle n’est pas utilisée pendant la simulation.
- **Position en direct et recalcul** : une fois le GPS activé, ta position est suivie et le tracé « maintenant » relie ta position à l’étape visée. Si tu t’écartes du parcours (deux mesures consécutives hors tolérance, selon le mode et la précision du GPS), le **chemin le plus court** est recalculé automatiquement — ou une alerte te le propose si tu désactives le recalcul automatique. Le bouton **Recalculer** relance le calcul à tout moment depuis ta position.
- **Transports en commun de Paris** (mode « Transports », activé par défaut) : métro, RER / Transilien, bus (dont Noctilien), tramway, funiculaire. Pour chaque étape, SPANIEL calcule le meilleur trajet à l’heure prévue de départ (arrivée la plus tôt, puis moins de correspondances ; la marche l’emporte quand elle n’est pas plus lente de plus de 3 minutes) :
  - la fiche de l’étape montre les pastilles des lignes (couleurs officielles : ② ⑭ RER C…), l’heure de départ et d’arrivée, et, une fois dépliée, le détail pas à pas — à pied, ligne et direction, arrêt de montée et de descente, nombre d’arrêts, perturbations signalées ;
  - sur la carte, chaque ligne est tracée dans sa couleur, avec une pastille à la montée et un point à la descente ; les trajets à pied sont en pointillés ;
  - le transfert « en métro » du samedi et le retour à l’hôtel du dimanche ne sont plus des trous : ils sont calculés (seule la croisière reste volontairement non tracée) ;
  - pendant la journée lancée, la puce du trajet et la carte « Ensuite » indiquent la prochaine ligne à prendre, depuis ta position (« Métro 3 à Parmentier · 10:26 »), et le recalcul fonctionne comme pour les autres modes ;
  - si le service d’horaires ne répond pas, le tracé est signalé comme une estimation et des liens vers Google Maps, Citymapper et l’info trafic RATP / Île-de-France Mobilités sont proposés.
  Les modes à pied, à vélo et en voiture restent disponibles.
- **Thème sombre/clair automatique** : suit la préférence de l’appareil, ou à défaut l’heure (sombre de 18 h à 7 h 30) ; réglable dans le menu.
- **Même direction artistique que PEPPER** : noirs chauds, rose `#ed78c5`, orange `#f2a66f`, vert `#b4d58a` et cyan `#8bd9e8`, police Space Grotesk, surfaces en verre dépoli et boutons principaux en dégradé corail. Le thème clair en est la déclinaison chaude. Le logo et la disposition de l’interface ne changent pas.
- Trajets à pied, à vélo ou en voiture (OSRM) ; en cas de panne du service, le tracé est marqué comme approximatif.
- Ajout, modification et suppression d’étapes personnelles (adresse recherchée à la demande), export de la journée au format iCalendar (.ics).
- PWA : interface mise en cache ; fonds de carte et calcul d’itinéraire nécessitent une connexion.
- Verrou SOPP Agents et bouton de retour au hub, avec les scripts communs.

## Programme de Paris

Les données couvrent le séjour du 11 au 13 décembre 2026 : Notre-Dame et le Marais le vendredi, le parcours de Noël le samedi soir, puis brunch, croisière et Trocadéro le dimanche. Les lieux pas encore choisis restent des points indicatifs. Le transfert en métro et la croisière ne sont pas dessinés comme de faux parcours pédestres.

## Données et confidentialité

Les sélections, étapes personnelles et préférences sont conservées dans le stockage local du navigateur. La géolocalisation utilise l’API native du navigateur, **uniquement après une action de ta part** (bouton « Ma position », interrupteur GPS, ou « Je lance la journée »). Si une journée était lancée à la fermeture, elle est reprise à la réouverture le même jour et le GPS est alors redemandé. Les coordonnées ne sont envoyées au moteur OSRM (à pied, vélo, voiture) ou à Transitous (transports en commun, avec l’heure de départ) que pour calculer un trajet. L’adresse d’un arrêt ajouté personnellement peut être envoyée à Nominatim pour une recherche ponctuelle, après validation de l’ajout. Aucune donnée personnelle n’est ajoutée au dépôt GitHub.

## Développement

Application statique : aucune compilation. Ouvrir `index.html` depuis un serveur local ou une URL HTTPS (le GPS exige une origine sécurisée). Les tests se lancent avec `npm test` (Node 20+).

- `index.html` : structure (carte, panneau, feuille mobile, menu, dialogues).
- `styles.css` : interface responsive (≥ 900 px : panneau flottant ; sinon feuille coulissante) et thèmes.
- `data.js` : le programme des trois journées (étapes, zones, horaires, coordonnées).
- `logic.js` : logique pure et testée — horaires, activité en cours/suivante, agenda, plan de trajet, choix du chemin le plus court, sortie de parcours, thème automatique, géométrie de carte et cap de navigation.
- `transit.js` : transports en commun (requête Transitous, tracés, lignes, choix du meilleur trajet, estimation de secours), fonctions pures et testées.
- `app.js` : carte MapLibre (fonds, vues 2D/3D, caméra de suivi), rendu de l’interface, GPS, simulation, interactions.
- `service-worker.js` : cache de l’interface (réseau d’abord pour la page, cache puis mise à jour pour le reste).
- `icon.svg`, `favicon.svg`, `favicon.ico` et `assets/icons/` : icônes (épagneul breton), générées à partir des SVG.
- `basemap.js` : fonds de carte (styles MapTiler, replis, bâtiments 3D), fonctions pures et testées.
- `assets/vendor/maplibre/` et `assets/vendor/dark-matter/` : MapLibre GL et le style Dark Matter embarqué (copiés de PEPPER).
- `tests/` : tests de la logique, des fonds de carte, des transports (avec des réponses réelles de Transitous dans `tests/fixtures/`) et de la cohérence du dépôt.

Pour déboguer, `window.SPANIEL` expose l’état, `startDay()`, `recalculate()`, `selectDay()`, `setViewMode("top"|"nav")` et `setBasemap("auto"|"dark"|"plan"|"satellite")`.

## Cartographie et attribution

- [MapLibre GL JS](https://maplibre.org/) — moteur de carte, licence BSD 3-Clause.
- [MapTiler](https://www.maptiler.com/copyright/) — fonds Sombre, Plan et Satellite. La clé « navigateur » est celle de PEPPER (publique par nature, quota partagé) : à restreindre au domaine `sopp24.github.io` dans le tableau de bord MapTiler.
- [OpenStreetMap](https://www.openstreetmap.org/copyright) et [OpenMapTiles](https://openmaptiles.org/) — données des cartes ; [OpenFreeMap](https://openfreemap.org/) pour le repli.
- [Dark Matter](https://github.com/openmaptiles/dark-matter-gl-style) — style sombre embarqué (licence dans `assets/vendor/dark-matter/`).
- [Esri](https://www.esri.com/) — imagerie de repli pour le satellite.
- [Nominatim](https://operations.osmfoundation.org/policies/nominatim/) — recherche d’adresse à la demande.
- [Transitous](https://transitous.org/) — itinéraires en transports en commun (MOTIS), à partir des horaires publiés par [Île-de-France Mobilités](https://data.iledefrance-mobilites.fr/) ; les licences des jeux de données sont listées sur [transitous.org/sources](https://transitous.org/sources/). Service public gratuit : SPANIEL limite à 3 requêtes simultanées et met les trajets en cache.
- [Space Grotesk et DM Sans](https://fonts.google.com/) — polices, chargées depuis Google Fonts (comme PEPPER) ; sans connexion, les polices du système prennent le relais.
- [OSRM](https://project-osrm.org/) et [OSM Routing](https://routing.openstreetmap.de/) — calcul des parcours.

Les services publics de tuiles, de géocodage et de routage peuvent être soumis à des limites de débit et à des interruptions.

## Déploiement

Le workflow GitHub Actions publie le dépôt sur GitHub Pages à chaque mise à jour de `main`. Lors de la première publication, vérifier dans **Settings → Pages** que la source est configurée sur **GitHub Actions**.

Application : https://sopp24.github.io/SPANIEL/

Retour au hub : https://sopp24.github.io/SOPP-agents/
