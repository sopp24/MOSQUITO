# MOSQUITO — Fidèle compagnon

MOSQUITO est un compagnon de séjour pour préparer et explorer Paris. L’interface s’inspire de Google Maps : **la carte occupe tout l’écran** et tout le reste s’organise autour d’elle — un panneau flottant sur ordinateur, une feuille coulissante en bas sur téléphone.

## Fonctions

- **Responsive audité** : Mac / ordinateur (panneau flottant, raccourcis clavier, grands écrans jusqu’à 5K), tablette et iPhone en portrait (feuille basculante, encoche et barre d’accueil respectées), iPhone en paysage (panneau compact à gauche) ; cibles tactiles ≥ 44 px, contrastes AA en clair comme en sombre ; installable sur l’écran d’accueil.
- **Carte plein écran** (100 % de la fenêtre) sur ordinateur comme sur mobile, avec zoom, « ajuster la vue », « ma position » et « recalculer » en boutons flottants.
- **Même carte que PEPPER** : MapLibre GL avec les fonds MapTiler **Plan** et **Satellite**, plus un mode **Auto** choisi par défaut : fond sombre (Dark Matter) en thème sombre, plan en thème clair. Il n’y a pas de choix « Sombre » à part. Le choix se fait depuis le bouton « Fonds de carte » ou le menu et il est mémorisé.
- **Vue du dessus (2D) et vue 3D « navigation »** : la vue 3D incline la carte, affiche les bâtiments en relief et suit ta position en orientant la carte dans ton sens de marche (vers l’étape visée tant que le GPS n’a pas de cap). La boussole remet le nord en haut.
- **Repli automatique** : si MapTiler ne répond pas, la carte bascule sur Dark Matter embarqué (tuiles OpenFreeMap) en thème sombre, OpenFreeMap en thème clair, Esri pour le satellite, puis sur des tuiles raster en dernier recours.
- **Itinéraire** : pour chaque journée, des arrêts et des zones de balade (cercles en pointillés), chacun avec sa description, son lieu et son horaire. Filtres « Arrêts » / « Zones de balade », sélection des étapes à tracer, marquage « Fait ».
- **Deux modes d’affichage** (bascule « Carte | Calendrier » en haut à droite, touches **M** / **C**) : le mode **Carte** (façon Google Maps) est toujours celui du démarrage ; le mode **Calendrier** (façon Google Agenda) passe en plein écran avec la grille horaire sur 3 jours ou sur un jour, le trait « maintenant », la météo de chaque jour, un volet de détail (météo prévue à l’heure de l’étape, « Voir sur la carte », « Fait ») et « Je lance la journée ». Lien direct : `?vue=calendrier`.
- **Météo des prochaines heures** (bouton ☁ + température, touche **W**) : température, ressenti, humidité, vent, résumé de pluie et grille des 24 prochaines heures (température, pluie, détail au survol) et bilan min/max, pluie cumulée et vent max, à l’endroit de ta position GPS quand elle est active, sinon autour de l’itinéraire du jour. Données [Open-Meteo](https://open-meteo.com/) (gratuites, sans clé), actualisées toutes les 15 min ; seules des coordonnées arrondies sont envoyées.
- **Recentrer sur ma position** (bouton ◎, touche **L**, comme dans PEPPER) : un appui localise et suit ta position ; dès que tu déplaces la carte, le bouton passe en « Recentrer » (halo rose) pour revenir d’un appui.
- **« Je lance la journée » = vraie navigation pas à pas** : la carte passe en 3D et suit ta position. Un **bandeau vert** en haut donne la prochaine manœuvre (icône de virage, distance, nom de la rue, consigne en français, « Ensuite… » quand le virage suivant est proche) et une **barre d’arrivée** en bas la durée restante, la distance et l’heure d’arrivée, au-dessus de l’activité en cours (barre de progression, « Terminé »). Les consignes viennent du service d’itinéraire OSRM (trajet le plus court à pied, à vélo ou en voiture) ; sans position ou sans réponse du service, le bandeau indique simplement la direction de la prochaine activité. L’activité en cours et la suivante suivent l’horloge, sans action de ta part.
  - Pendant le séjour (10–13 décembre 2026), le bouton démarre la journée du jour avec l’heure réelle.
  - Hors séjour, un mode **simulation** propose de rejouer la journée affichée à partir de son premier horaire, en temps réel ou accéléré (1 min = 1 s). La position réelle n’est pas utilisée pendant la simulation.
- **Position en direct et recalcul** : une fois le GPS activé, ta position est suivie et le tracé « maintenant » relie ta position à l’étape visée. Si tu t’écartes du parcours (deux mesures consécutives hors tolérance, selon le mode et la précision du GPS), le **chemin le plus court** est recalculé automatiquement — ou une alerte te le propose si tu désactives le recalcul automatique. Le bouton **Recalculer** relance le calcul à tout moment depuis ta position.
- **Téléphone et ordinateur** : sur téléphone, le bandeau de guidage couvre le haut de l’écran et la barre d’arrivée forme la feuille du bas (la liste des étapes se rouvre avec « Itinéraire »). Sur ordinateur, le bandeau et la barre se placent à droite du panneau, qui reste visible avec le programme.
- **Flèche et boussole** : en journée lancée, le rond orange de ta position devient une **flèche** de même couleur, et la carte **tourne avec toi** (comme dans Maps) grâce à la boussole / au gyroscope de l’appareil ; sans capteur, elle suit la direction du GPS. Sur iPhone, Safari demande l’autorisation « Mouvement et orientation » au moment de « Je lance la journée ». Après la journée, le rond revient.
- **Plusieurs fonds de carte** (comme PEPPER), sur ordinateur **et** téléphone : Auto (par défaut), Plan ou Satellite, depuis le bouton « Fonds de carte » de la carte.
- **Thème sombre/clair automatique** : suit la préférence de l’appareil, ou à défaut l’heure (sombre de 18 h à 7 h 30) ; réglable dans le menu.
- **Même direction artistique que PEPPER** : noirs chauds, rose `#ed78c5`, orange `#f2a66f`, vert `#b4d58a` et cyan `#8bd9e8`, police Space Grotesk, surfaces en verre dépoli et boutons principaux en dégradé corail. Le thème clair en est la déclinaison chaude. Le logo et la disposition de l’interface ne changent pas.
- Trajets à pied, à vélo ou en voiture (OSRM) ; en cas de panne du service, le tracé est marqué comme approximatif.
- Ajout, modification et suppression d’étapes personnelles (adresse recherchée à la demande), export de la journée au format iCalendar (.ics).
- **Pratique au quotidien** : « Ouvrir dans Plans » (iPhone, Mac) ou « Ouvrir dans Maps » (ailleurs) pour lancer le guidage vers une étape, « Copier l’adresse », partage du programme du jour (feuille de partage de l’iPhone, sinon presse-papiers), impression propre du programme (⌘P) et conseils affichés selon la journée.
- **Tracé toujours lisible** : l’itinéraire est dessiné au premier plan, au-dessus des noms de rues et des pictogrammes du fond de carte (tous les fonds, 2D et 3D).
- **Icônes d’étape** : les mêmes familles que PEPPER (manger, visite, balade, sortie, boutiques, trajet, hébergement), à la place des numéros, dans la liste et sur la carte.
- **Trajets serrés signalés** : quand l’estimation du trajet entre deux étapes dépasse la marge prévue (par exemple 42 min à pied pour 0 min de marge), la carte de l’étape l’indique et suggère le métro.
- **Toujours à l’heure de Paris** : « en cours », « ensuite » et « aujourd’hui » suivent l’heure de Paris, même avec un téléphone réglé sur un autre fuseau ; l’export .ics déclare le fuseau Europe/Paris.
- **Léger** : police hébergée (22 Ko, aucun service tiers), icônes recompressées, aucune activité en arrière-plan quand l’écran est au repos, tout l’essentiel disponible hors ligne une fois chargé.
- PWA : interface mise en cache ; fonds de carte et calcul d’itinéraire nécessitent une connexion.
- Verrou SOPP Agents et bouton de retour au hub, avec les scripts communs.

## Programme de Paris

Les données couvrent le séjour du 10 au 13 décembre 2026 : le train Bordeaux → Paris du jeudi soir (arrivée à Montparnasse, métro, hôtel Léonard de Vinci), Notre-Dame et le Marais le vendredi, le parcours de Noël le samedi soir, puis brunch, croisière et Trocadéro le dimanche, avant le retour en métro et l’arrivée en gare Montparnasse 15 minutes avant le TGV de 21 h 39 (arrivée à Bordeaux à 00 h 44). Les lieux pas encore choisis restent des points indicatifs. Le transfert en métro et la croisière ne sont pas dessinés comme de faux parcours pédestres.

## Données et confidentialité

Les sélections, étapes personnelles et préférences sont conservées dans le stockage local du navigateur. La géolocalisation utilise l’API native du navigateur, **uniquement après une action de ta part** (bouton « Ma position », interrupteur GPS, ou « Je lance la journée »). Si une journée était lancée à la fermeture, elle est reprise à la réouverture le même jour et le GPS est alors redemandé. Les coordonnées ne sont envoyées au moteur OSRM que pour calculer un trajet. L’adresse d’un arrêt ajouté personnellement peut être envoyée à Nominatim pour une recherche ponctuelle, après validation de l’ajout. Aucune donnée personnelle n’est ajoutée au dépôt GitHub.

## Développement

Application statique : aucune compilation. Ouvrir `index.html` depuis un serveur local ou une URL HTTPS (le GPS exige une origine sécurisée). Les tests se lancent avec `npm test` (Node 20+).

- `index.html` : structure (carte, panneau, feuille mobile, menu, dialogues).
- `styles.css` : interface responsive (≥ 900 px : panneau flottant ; sinon feuille coulissante) et thèmes.
- `data.js` : le programme des quatre journées (étapes, zones, horaires, coordonnées).
- `logic.js` : logique pure et testée — horaires, activité en cours/suivante, agenda, plan de trajet, choix du chemin le plus court, sortie de parcours, thème automatique, géométrie de carte et cap de navigation.
- `app.js` : carte MapLibre (fonds, vues 2D/3D, caméra de suivi), rendu de l’interface, GPS, simulation, interactions.
- `service-worker.js` : cache de l’interface (réseau d’abord et revalidé pour la page, les scripts et les styles, pour qu’ils restent de la même version ; cache puis mise à jour pour la carte, la police et les icônes).
- `icon.svg`, `favicon.svg`, `favicon.ico` et `assets/icons/` : icônes (épagneul breton), générées à partir des SVG.
- `basemap.js` : fonds de carte (styles MapTiler, replis, bâtiments 3D), fonctions pures et testées.
- `assets/fonts/` : Space Grotesk (sous-ensemble latin, variable 400–700).
- `assets/vendor/maplibre/` et `assets/vendor/dark-matter/` : MapLibre GL et le style Dark Matter embarqué (copiés de PEPPER).
- `tests/` : tests de la logique, des fonds de carte et de la cohérence du dépôt.

Pour déboguer, `window.MOSQUITO` (alias `window.SPANIEL`) expose l’état, `startDay()`, `recalculate()`, `selectDay()`, `setViewMode("top"|"nav")` et `setBasemap("auto"|"dark"|"plan"|"satellite")`.

## Cartographie et attribution

- [MapLibre GL JS](https://maplibre.org/) — moteur de carte, licence BSD 3-Clause.
- [MapTiler](https://www.maptiler.com/copyright/) — fonds Plan et Satellite. La clé « navigateur » est celle de PEPPER (publique par nature, quota partagé) : à restreindre au domaine `sopp24.github.io` dans le tableau de bord MapTiler.
- [OpenStreetMap](https://www.openstreetmap.org/copyright) et [OpenMapTiles](https://openmaptiles.org/) — données des cartes ; [OpenFreeMap](https://openfreemap.org/) pour le repli.
- [Dark Matter](https://github.com/openmaptiles/dark-matter-gl-style) — style sombre embarqué (licence dans `assets/vendor/dark-matter/`).
- [Esri](https://www.esri.com/) — imagerie de repli pour le satellite.
- [Nominatim](https://operations.osmfoundation.org/policies/nominatim/) — recherche d’adresse à la demande.
- [Space Grotesk](https://github.com/floriankarsten/space-grotesk) — police (licence SIL OFL), hébergée avec l’application dans `assets/fonts/`.
- [OSRM](https://project-osrm.org/) et [OSM Routing](https://routing.openstreetmap.de/) — calcul des parcours.

Les services publics de tuiles, de géocodage et de routage peuvent être soumis à des limites de débit et à des interruptions.

## Déploiement

Le workflow GitHub Actions publie le dépôt sur GitHub Pages à chaque mise à jour de `main`. Lors de la première publication, vérifier dans **Settings → Pages** que la source est configurée sur **GitHub Actions**.

Application : https://sopp24.github.io/MOSQUITO/

Retour au hub : https://sopp24.github.io/SOPP-agents/
