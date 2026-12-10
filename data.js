/*
 * Programme du week-end à Paris (11–13 décembre 2026).
 *
 * Chaque étape a un identifiant stable (utilisé pour enregistrer « fait » / « sur la carte »
 * dans le navigateur). `kind: "zone"` = zone de balade (cercle indicatif de `radius` mètres) ;
 * `breakBefore` = l’étape démarre après un transfert qui n’est pas tracé à pied (métro, bateau) ;
 * `lat`/`lon` à null = étape sans position (hors tracé) ; `transit: true` = l’itinéraire vers cette étape se calcule en transports en commun ; `color` = numéro de couleur du jour (0 à 3).
 */
export const DAYS = [
  {
    id: "thu", tag: "Arrivée", date: "2026-12-10", short: "JEU", number: "10", name: "Jeudi 10 décembre", color: 3,
    subtitle: "Train Bordeaux → Paris et arrivée à l’hôtel",
    theme: "Arrivée à Paris",
    stops: [
      { id:"thu-train", start:"20:46", end:"23:22", title:"Train OUIGO Bordeaux → Paris", place:"Bordeaux Saint-Jean → Paris-Montparnasse · direct, 2 h 36", lat:null, lon:null, category:"Train", note:"OUIGO Grande Vitesse, direct. Voiture, place et numéro de train à compléter d’après le billet. Se présenter en gare un peu avant le départ.", selected:false },
      { id:"thu-arrival", start:"23:22", end:"23:40", title:"Arrivée à Paris-Montparnasse", place:"Gare Montparnasse · Hall 1 & 2, 75015", lat:48.8412, lon:2.3207, category:"Gare", note:"Descendre du train (halls 1 et 2) puis rejoindre le métro : la station Montparnasse-Bienvenüe est reliée à la gare.", selected:true },
      { id:"thu-metro", start:"23:40", end:"23:55", title:"Trajet en métro vers l’hôtel", place:"De Montparnasse à Parmentier", lat:null, lon:null, category:"Métro", breakBefore:true, note:"Itinéraire probable : ligne 4 jusqu’à Réaumur-Sébastopol, puis ligne 3 jusqu’à Parmentier (environ 35 à 40 min). À vérifier avant de partir, surtout l’heure des derniers métros ; sinon taxi ou VTC. Le trajet en métro n’est pas tracé sur la carte.", selected:false },
      { id:"thu-hotel", start:"23:55", end:"23:59", title:"Arrivée à l’hôtel", place:"Hôtel Léonard de Vinci · 22 rue des Trois Bornes, 75011", lat:48.8664, lon:2.3727, category:"Hébergement", breakBefore:true, transit:true, note:"Arrivée prévue vers minuit. La station Parmentier est à environ 3 min à pied de l’hôtel. Prévenir l’hôtel de l’arrivée tardive : 01 43 57 55 46 ou hldvresa@gmail.com. Le site de l’hôtel indique un service ouvert 24 h/24 et un ascenseur.", selected:true }
    ]
  },
  {
    id: "fri", tag: "Patrimoine", date: "2026-12-11", short: "VEN", number: "11", name: "Vendredi 11 décembre", color: 0,
    subtitle: "Notre-Dame, l’Île de la Cité et le Marais",
    theme: "Patrimoine & balade",
    stops: [
      { id:"fri-hotel-start", start:"09:30", end:"10:00", title:"Départ de l’hôtel", place:"Hôtel Léonard de Vinci · 22 rue des Trois Bornes, 75011", lat:48.8664, lon:2.3727, category:"Départ", note:"Point de départ du week-end.", selected:true },
      { id:"fri-breakfast", start:"10:00", end:"10:45", title:"Petit-déjeuner", place:"Le Départ Saint-Michel · 1 place Saint-Michel, 75005", lat:48.8539, lon:2.3447, category:"Café", note:"Pause café sur la place Saint-Michel, à deux pas de la Seine.", selected:true },
      { id:"fri-notredame", start:"10:45", end:"12:15", title:"Visite de Notre-Dame de Paris", place:"Parvis Notre-Dame · Île de la Cité, 75004", lat:48.8530, lon:2.3499, category:"Patrimoine", note:"Prévoir un peu de marge pour l’accès et les contrôles.", selected:true },
      { id:"fri-lunch", start:"12:15", end:"13:15", title:"Déjeuner dans le quartier", place:"Île de la Cité · zone à choisir sur place", lat:48.8550, lon:2.3458, category:"Zone de pause", kind:"zone", radius:220, note:"Le restaurant n’est pas encore fixé : point cartographique indicatif.", selected:true },
      { id:"fri-rivoli", start:"13:15", end:"14:30", title:"Découverte du 59 Rivoli", place:"59 rue de Rivoli, 75001", lat:48.8602, lon:2.3477, category:"Culture", note:"Galerie d’art et ateliers d’artistes. Ouverture annoncée du mardi au dimanche, 13 h–20 h.", selected:true },
      { id:"fri-photobooth", start:"15:00", end:"15:15", title:"Photomaton vintage", place:"14 rue Portefoin, 75003", lat:48.8625, lon:2.3611, category:"Souvenir", note:"Cabine indiquée dans le programme initial ; vérifier sa présence sur place.", selected:true },
      { id:"fri-marais", start:"15:15", end:"16:45", title:"Balade dans le Marais", place:"Rue des Francs-Bourgeois · Place des Vosges", lat:48.8581, lon:2.3617, category:"Zone de balade", kind:"zone", radius:430, note:"Flâner dans les boutiques, rejoindre la place des Vosges et profiter des ruelles du quartier.", selected:true },
      { id:"fri-hotel-return", start:"16:45", end:"17:15", title:"Retour à l’hôtel", place:"Hôtel Léonard de Vinci · 22 rue des Trois Bornes", lat:48.8664, lon:2.3727, category:"Trajet", note:"Prévoir le temps de revenir depuis le Marais.", selected:true },
      { id:"fri-hotel-rest", start:"17:15", end:"19:15", title:"Repos à l’hôtel", place:"Hôtel Léonard de Vinci · 22 rue des Trois Bornes", lat:48.8664, lon:2.3727, category:"Pause", note:"Garder ce temps de récupération avant le spectacle.", selected:true },
      { id:"fri-dinner", start:"19:30", end:"20:30", title:"Dîner avant le théâtre", place:"Quartier du Théâtre des Mathurins · 8e arrondissement", lat:48.8743, lon:2.3252, category:"Dîner", kind:"zone", radius:180, breakBefore:true, note:"Restaurant à choisir autour de la rue des Mathurins. Prévoir le trajet depuis l’hôtel.", selected:true },
      { id:"fri-theatre-arrival", start:"20:30", end:"21:00", title:"Arrivée au théâtre", place:"Théâtre des Mathurins · 36 rue des Mathurins, 75008", lat:48.8742, lon:2.3253, category:"Spectacle", note:"Garder une marge avant le début de la représentation.", selected:true },
      { id:"fri-theatre", start:"21:00", end:"", title:"Spectacle", place:"Théâtre des Mathurins, Paris 8e", lat:48.8742, lon:2.3253, category:"Spectacle", note:"Horaire de fin indicatif : se référer au billet.", selected:true }
    ]
  },
  {
    id: "sat", tag: "Illuminations", date: "2026-12-12", short: "SAM", number: "12", name: "Samedi 12 décembre", color: 1,
    subtitle: "Opéra, Champs-Élysées, parcours de Noël et scintillement de la Tour Eiffel",
    theme: "Paris & illuminations",
    stops: [
      { id:"sat-hotel", start:"09:30", end:"10:00", title:"Départ de l’hôtel", place:"Hôtel Léonard de Vinci · 22 rue des Trois Bornes, 75011", lat:48.8664, lon:2.3727, category:"Départ", note:"Départ vers le quartier Opéra.", selected:true },
      { id:"sat-grolet", start:"10:00", end:"10:45", title:"Petit-déjeuner chez Cédric Grolet", place:"35 avenue de l’Opéra, 75002", lat:48.8687, lon:2.3327, category:"Gourmandise", note:"Le salon de thé est au 1er étage, ouvert le samedi de 9 h à 16 h, mais demande une réservation préalable en ligne. À confirmer avant le départ.", selected:true },
      { id:"sat-opera-walk", start:"10:45", end:"12:15", title:"Balade dans le quartier Opéra", place:"Opéra Garnier · place de l’Opéra, 75009", lat:48.8718, lon:2.3316, category:"Zone de balade", kind:"zone", radius:220, note:"Profiter des façades et des rues autour de l’Opéra.", selected:true },
      { id:"sat-lunch", start:"12:15", end:"13:15", title:"Déjeuner", place:"Quartier Opéra · adresse à choisir", lat:48.8702, lon:2.3331, category:"Déjeuner", kind:"zone", radius:180, note:"Point central indicatif, le restaurant n’est pas précisé.", selected:true },
      { id:"sat-starbucks", start:"13:15", end:"14:00", title:"Pause café", place:"Starbucks · secteur Opéra", lat:48.8700, lon:2.3317, category:"Café", kind:"zone", radius:100, note:"Adresse précise à confirmer selon le café choisi autour de l’Opéra.", selected:true },
      { id:"sat-madeleine", start:"14:00", end:"14:45", title:"Découverte de la place de la Madeleine", place:"Place de la Madeleine, 75008", lat:48.8704, lon:2.3249, category:"Patrimoine", note:"Passage par l’église et les rues gourmandes du quartier.", selected:true },
      { id:"sat-champs", start:"14:45", end:"17:30", title:"Balade, boutiques et marché de Noël", place:"Avenue des Champs-Élysées, 75008", lat:48.8702, lon:2.3064, category:"Zone de balade", kind:"zone", radius:720, note:"Le marché de Noël des Champs-Élysées est annoncé du 22 novembre 2026 au 4 janvier 2027 sur l’avenue. Le village des Tuileries est aussi ouvert à proximité de la Concorde.", selected:true },
      { id:"sat-transfer", start:"17:30", end:"18:00", title:"Transfert en métro vers le centre", place:"Depuis les Champs-Élysées · arrivée secteur Pont-Neuf", lat:null, lon:null, category:"Métro", breakBefore:true, note:"Le parcours piéton de Noël commence à la Samaritaine. Le trajet en métro n’est pas tracé sur la carte.", selected:false },
      { id:"sat-samaritaine", start:"18:00", end:"18:30", title:"Illuminations de la Samaritaine", place:"9 rue de la Monnaie, 75001", lat:48.8578, lon:2.3420, category:"Noël", breakBefore:true, note:"Première étape du parcours du soir. Vitrines et façade ; fermeture annoncée à 20 h le samedi.", selected:true },
      { id:"sat-louvre", start:"18:30", end:"18:40", title:"Passage par le Louvre", place:"Cour Napoléon · rue de Rivoli, 75001", lat:48.8606, lon:2.3376, category:"Patrimoine", note:"Passage extérieur et photos en direction du jardin des Tuileries.", selected:true },
      { id:"sat-tuileries", start:"18:40", end:"19:00", title:"Jardin des Tuileries", place:"Bassin octogonal · jardin des Tuileries, 75001", lat:48.8638, lon:2.3267, category:"Noël", note:"Traverser le jardin en direction de la Concorde et se placer avec une vue dégagée vers la Tour Eiffel avant 19 h.", selected:true },
      { id:"sat-sparkle", start:"19:00", end:"19:05", title:"Scintillement de la Tour Eiffel", place:"Jardin des Tuileries · vue vers la Tour Eiffel", lat:48.8638, lon:2.3267, category:"Moment photo", note:"La Tour Eiffel scintille cinq minutes au début de chaque heure après la tombée de la nuit. Vue à vérifier sur place : se déplacer un peu si les arbres ou la foule gênent.", selected:true },
      { id:"sat-vendome", start:"19:15", end:"19:30", title:"Place Vendôme illuminée", place:"Place Vendôme, 75001", lat:48.8674, lon:2.3294, category:"Noël", note:"Pause photo autour de la place décorée.", selected:true },
      { id:"sat-rue-paix", start:"19:30", end:"19:40", title:"Rue de la Paix", place:"Rue de la Paix, 75002", lat:48.8692, lon:2.3311, category:"Noël", note:"Liaison piétonne vers l’Opéra et les grands magasins.", selected:true },
      { id:"sat-opera-evening", start:"19:40", end:"19:50", title:"Façade de l’Opéra Garnier", place:"Place de l’Opéra, 75009", lat:48.8718, lon:2.3316, category:"Noël", note:"Arrêt photo avant de rejoindre le boulevard Haussmann.", selected:true },
      { id:"sat-galeries", start:"19:50", end:"20:10", title:"Galeries Lafayette Haussmann", place:"40 boulevard Haussmann, 75009", lat:48.8739, lon:2.3328, category:"Vitrines & illuminations", note:"Coupole, grand sapin et vitrines. Fermeture annoncée à 20 h 30 le samedi : visite intérieure courte.", selected:true },
      { id:"sat-printemps", start:"20:10", end:"20:35", title:"Printemps Haussmann", place:"64 boulevard Haussmann, 75009", lat:48.8737, lon:2.3277, category:"Vitrines & illuminations", note:"Dernier arrêt devant les vitrines et la façade. Les horaires peuvent différer selon les espaces.", selected:true },
      { id:"sat-dinner", start:"20:45", end:"22:00", title:"Dîner libre", place:"Quartier Haussmann / Opéra · selon l’envie", lat:48.8717, lon:2.3295, category:"Dîner", kind:"zone", radius:260, note:"Créneau souple après les illuminations.", selected:false }
    ]
  },
  {
    id: "sun", tag: "Seine", date: "2026-12-13", short: "DIM", number: "13", name: "Dimanche 13 décembre", color: 2,
    subtitle: "Brunch, bateau-mouche et scintillement de la Tour Eiffel",
    theme: "Seine & dernière journée",
    stops: [
      { id:"sun-hotel", start:"10:30", end:"11:00", title:"Départ de l’hôtel", place:"Hôtel Léonard de Vinci · 22 rue des Trois Bornes, 75011", lat:48.8664, lon:2.3727, category:"Départ", note:"Départ pour le brunch dans le 8e. Laisser les valises à la bagagerie gratuite de l’hôtel pour la journée (à confirmer à la réception : 01 43 57 55 46).", selected:true },
      { id:"sun-brunch", start:"11:00", end:"12:30", title:"Brunch chez Moka Ponthieu", place:"44 rue de Ponthieu, 75008", lat:48.8721, lon:2.3072, category:"Brunch", note:"Adresse de la succursale de la rue de Ponthieu. Prévoir une éventuelle attente.", selected:true },
      { id:"sun-ponthieu", start:"12:30", end:"14:15", title:"Temps libre, boutiques et balade", place:"Quartier Ponthieu / Champs-Élysées", lat:48.8711, lon:2.3052, category:"Zone de balade", kind:"zone", radius:500, note:"Créneau libre à adapter selon les boutiques et l’envie du moment.", selected:true },
      { id:"sun-port", start:"14:15", end:"15:15", title:"Trajet vers l’embarcadère", place:"Port de la Conférence · pont de l’Alma, 75008", lat:48.8633, lon:2.3018, category:"Embarcadère", note:"Arriver en avance pour retrouver le bon bateau et l’accès à l’embarcadère.", selected:true },
      { id:"sun-cruise", start:"15:30", end:"16:30", title:"Croisière en bateau-mouche", place:"Départ et retour au Port de la Conférence", lat:48.8633, lon:2.3018, category:"Croisière", note:"Durée d’environ une heure selon la rotation réservée. Le tracé sur la Seine n’est pas simulé sur la carte.", selected:true },
      { id:"sun-trocadero", start:"16:30", end:"17:55", title:"Promenade vers le Trocadéro", place:"Jardins du Trocadéro · 75016", lat:48.8628, lon:2.2875, category:"Zone de balade", kind:"zone", radius:330, breakBefore:true, note:"Après la croisière, rejoindre l’esplanade, profiter du panorama et se placer avant le scintillement.", selected:true },
      { id:"sun-sparkle", start:"18:00", end:"18:05", title:"Scintillement de la Tour Eiffel", place:"Esplanade du Trocadéro · vue sur la Tour Eiffel", lat:48.8628, lon:2.2875, category:"Moment photo", note:"La Tour Eiffel scintille cinq minutes au début de chaque heure après la tombée de la nuit.", selected:true },
      { id:"sun-dinner", start:"18:15", end:"19:15", title:"Dîner dans le quartier", place:"Trocadéro / Passy · adresse à choisir", lat:48.8631, lon:2.2869, category:"Dîner", kind:"zone", radius:260, note:"Choisir un restaurant dans le secteur pour éviter un détour avant le retour à l’hôtel.", selected:true },
      { id:"sun-hotel-bags", start:"19:15", end:"20:35", title:"Retour à l’hôtel & récupération des affaires", place:"Hôtel Léonard de Vinci · 22 rue des Trois Bornes", lat:48.8664, lon:2.3727, category:"Bagages", breakBefore:true, note:"Retour en métro ou taxi depuis le Trocadéro (environ 35 min), puis récupération des valises à la bagagerie gratuite de l’hôtel (réception : 01 43 57 55 46).", selected:true },
      { id:"sun-metro", start:"20:35", end:"21:24", title:"Trajet en métro vers la gare Montparnasse", place:"De Parmentier à Montparnasse", lat:null, lon:null, category:"Métro", breakBefore:true, note:"Itinéraire probable : ligne 3 jusqu’à Réaumur-Sébastopol, puis ligne 4 jusqu’à Montparnasse-Bienvenüe (environ 35 à 40 min). Départ de l’hôtel vers 20 h 35 pour être en gare à 21 h 24. Le trajet en métro n’est pas tracé sur la carte.", selected:false },
      { id:"sun-station", start:"21:24", end:"21:39", title:"Arrivée en gare, 15 min avant le départ", place:"Gare Montparnasse · Hall 1 & 2, 75015", lat:48.8412, lon:2.3207, category:"Gare", breakBefore:true, transit:true, note:"Être en gare à 21 h 24, soit 15 minutes avant le départ du train de 21 h 39. Vérifier la voie sur les panneaux et garder une marge pour le métro.", selected:true },
      { id:"sun-train", start:"21:39", end:"23:59", title:"Train TGV inOui Paris → Bordeaux", place:"Paris-Montparnasse → Bordeaux Saint-Jean · direct, arrivée à 00 h 44", lat:null, lon:null, category:"Train", note:"TGV inOui direct, départ 21 h 39 de Paris-Montparnasse (halls 1 et 2), arrivée 00 h 44 à Bordeaux Saint-Jean. Voiture, place et numéro de train à compléter d’après le billet.", selected:false }
    ]
  }
];
