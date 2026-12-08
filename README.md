# SPANIEL — Fidèle compagnon

SPANIEL est un fidèle compagnon de séjour dédié à la préparation et à l’exploration de Paris. L’application regroupe la carte, le calendrier, les arrêts sélectionnés et le recalcul d’itinéraire dans une interface pensée pour ordinateur et téléphone.

## Fonctions

- Trois journées de séjour, avec leur programme et leurs zones de balade.
- Carte Leaflet embarquée dans le dépôt, avec fond clair OpenStreetMap et fond sombre CARTO.
- Étapes numérotées, sélection des arrêts et zones de promenade.
- Calcul des trajets via OSRM selon le profil marche, vélo ou voiture.
- GPS activé à la demande : la position n’est jamais demandée au chargement.
- Détection indicative d’un écart au parcours, en dehors des zones de promenade ; le recalcul reste manuel.
- Ajout, modification et suppression d’étapes personnelles.
- Recherche facultative d’adresse lors de l’ajout ou de la modification d’un arrêt ; les recherches sont limitées en fréquence et mises en cache pendant la session. Si la recherche échoue, l’arrêt reste au calendrier et n’est pas ajouté au tracé.
- Affichage de l’étape en cours ou de la prochaine étape.
- Export de la journée sélectionnée vers un calendrier externe au format iCalendar (.ics).
- Thème automatique selon les préférences de l’appareil, avec choix sombre ou clair.
- Préférences et étapes personnelles stockées localement.
- PWA et cache de l’interface statique ; les fonds de carte et le calcul d’itinéraire nécessitent une connexion.
- Verrou SOPP Agents et bouton de retour au hub, avec les scripts communs.

## Programme de Paris

Les données initiales couvrent le séjour du 11 au 13 décembre 2026 : Notre-Dame et le Marais le vendredi, le parcours de Noël le samedi soir, puis brunch, croisière et Trocadéro le dimanche. Les lieux qui ne sont pas encore précisément choisis restent des points indicatifs. Le transfert en métro et la croisière ne sont pas dessinés comme de faux parcours pédestres.

## Données et confidentialité

Les sélections, étapes personnelles et préférences sont conservées dans le stockage local du navigateur. La géolocalisation utilise l’API native du navigateur, uniquement après autorisation. Les coordonnées ne sont envoyées au moteur OSRM que lorsqu’un recalcul est demandé. L’adresse d’un arrêt ajouté personnellement peut être envoyée à Nominatim pour une recherche ponctuelle ; cette requête ne part qu’après validation de l’ajout. Les données personnelles ne sont pas ajoutées au dépôt GitHub.

## Développement

Application statique : aucune compilation nécessaire. Ouvrir `index.html` depuis un serveur local ou une URL HTTPS. Le GPS nécessite une origine sécurisée.

- `index.html` : structure de l’application.
- `styles.css` : interface responsive et thèmes.
- `app.js` : programme, carte, calendrier et interactions.
- `service-worker.js` : cache de l’interface.
- `icon.svg`, `favicon.svg`, `favicon.ico` et `assets/icons/` : icônes de l’application (épagneul breton), favicon, icône Apple et icônes du manifeste, dont une version adaptative (`icon-maskable.svg`). Les PNG et le `.ico` sont générés à partir des SVG.
- `assets/vendor/leaflet/` : Leaflet et ses ressources.
- `tests/spaniel.test.mjs` : contrôles de cohérence du programme.

## Cartographie et attribution

- [Leaflet](https://leafletjs.com/) — licence BSD 2-Clause.
- [OpenStreetMap](https://www.openstreetmap.org/copyright) — attribution obligatoire et politique d’utilisation des tuiles.
- [CARTO](https://carto.com/attributions) — fond sombre.
- [Nominatim](https://operations.osmfoundation.org/policies/nominatim/) — recherche d’adresse à la demande.
- [OSRM](https://project-osrm.org/) et [OSM Routing](https://routing.openstreetmap.de/) — calcul des parcours.

Les services publics de tuiles, de géocodage et de routage peuvent être soumis à des limites de débit et à des interruptions. En cas d’indisponibilité, SPANIEL indique qu’un tracé est approximatif au lieu de le présenter comme un itinéraire exact.

## Déploiement

Le workflow GitHub Actions publie le dépôt sur GitHub Pages à chaque mise à jour de `main`. Lors de la première publication, vérifier dans **Settings → Pages** que la source est configurée sur **GitHub Actions**.

Application : https://sopp24.github.io/SPANIEL/

Retour au hub : https://sopp24.github.io/SOPP-agents/
