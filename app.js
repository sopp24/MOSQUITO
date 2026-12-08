(function () {
  "use strict";

  const DAYS = [
    {
      id: "fri", date: "2026-12-11", short: "VEN", number: "11", name: "Vendredi 11 décembre",
      subtitle: "Notre-Dame, l’Île de la Cité et le Marais",
      theme: "Patrimoine & balade", color: "#68d6c3", icon: "⌂",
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
      id: "sat", date: "2026-12-12", short: "SAM", number: "12", name: "Samedi 12 décembre",
      subtitle: "Opéra, Champs-Élysées et parcours de Noël dès 18 h",
      theme: "Paris & illuminations", color: "#f29a7a", icon: "✧",
      stops: [
        { id:"sat-hotel", start:"09:30", end:"10:00", title:"Départ de l’hôtel", place:"Hôtel Léonard de Vinci · 22 rue des Trois Bornes, 75011", lat:48.8664, lon:2.3727, category:"Départ", note:"Départ vers le quartier Opéra.", selected:true },
        { id:"sat-grolet", start:"10:00", end:"10:45", title:"Petit-déjeuner chez Cédric Grolet", place:"35 avenue de l’Opéra, 75002", lat:48.8687, lon:2.3327, category:"Gourmandise", note:"Le salon de thé est au 1er étage, ouvert le samedi de 9 h à 16 h, mais demande une réservation préalable en ligne. À confirmer avant le départ.", selected:true },
        { id:"sat-starbucks", start:"10:45", end:"11:30", title:"Pause café", place:"Starbucks · secteur Opéra", lat:48.8700, lon:2.3317, category:"Café", kind:"zone", radius:100, note:"Adresse précise à confirmer selon le café choisi autour de l’Opéra.", selected:true },
        { id:"sat-opera-walk", start:"11:30", end:"12:15", title:"Balade dans le quartier Opéra", place:"Opéra Garnier · place de l’Opéra, 75009", lat:48.8718, lon:2.3316, category:"Zone de balade", kind:"zone", radius:220, note:"Profiter des façades et des rues autour de l’Opéra.", selected:true },
        { id:"sat-lunch", start:"12:15", end:"13:15", title:"Déjeuner", place:"Quartier Opéra · adresse à choisir", lat:48.8702, lon:2.3331, category:"Déjeuner", kind:"zone", radius:180, note:"Point central indicatif, le restaurant n’est pas précisé.", selected:true },
        { id:"sat-madeleine", start:"13:15", end:"14:00", title:"Découverte de la place de la Madeleine", place:"Place de la Madeleine, 75008", lat:48.8704, lon:2.3249, category:"Patrimoine", note:"Passage par l’église et les rues gourmandes du quartier.", selected:true },
        { id:"sat-champs", start:"14:00", end:"16:50", title:"Balade, boutiques et marché de Noël", place:"Avenue des Champs-Élysées, 75008", lat:48.8702, lon:2.3064, category:"Zone de balade", kind:"zone", radius:720, note:"Le marché de Noël des Champs-Élysées est annoncé du 22 novembre 2026 au 4 janvier 2027 sur l’avenue. Le village des Tuileries est aussi ouvert à proximité de la Concorde.", selected:true },
        { id:"sat-drink", start:"17:00", end:"18:00", title:"Verre avec les amis", place:"Rue de Ponthieu / Franklin Roosevelt, 75008", lat:48.8721, lon:2.3073, category:"Pause", kind:"zone", radius:230, note:"Secteur pratique pour rejoindre ensuite le centre en métro.", selected:true },
        { id:"sat-transfer", start:"18:00", end:"18:30", title:"Transfert en métro vers le centre", place:"Depuis la rue de Ponthieu · arrivée secteur Pont-Neuf", lat:null, lon:null, category:"Métro", breakBefore:true, note:"Le parcours piéton de Noël commence à la Samaritaine. Le trajet en métro n’est pas tracé sur la carte.", selected:false },
        { id:"sat-samaritaine", start:"18:30", end:"19:00", title:"Illuminations de la Samaritaine", place:"9 rue de la Monnaie, 75001", lat:48.8578, lon:2.3420, category:"Noël", breakBefore:true, note:"Première étape du parcours du soir. Vitrines et façade ; fermeture annoncée à 20 h le samedi.", selected:true },
        { id:"sat-louvre", start:"19:00", end:"19:10", title:"Passage par le Louvre", place:"Cour Napoléon · rue de Rivoli, 75001", lat:48.8606, lon:2.3376, category:"Patrimoine", note:"Passage extérieur et photos en direction de la place Vendôme.", selected:true },
        { id:"sat-vendome", start:"19:10", end:"19:25", title:"Place Vendôme illuminée", place:"Place Vendôme, 75001", lat:48.8674, lon:2.3294, category:"Noël", note:"Pause photo autour de la place décorée.", selected:true },
        { id:"sat-rue-paix", start:"19:25", end:"19:35", title:"Rue de la Paix", place:"Rue de la Paix, 75002", lat:48.8692, lon:2.3311, category:"Noël", note:"Liaison piétonne vers l’Opéra et les grands magasins.", selected:true },
        { id:"sat-opera-evening", start:"19:35", end:"19:45", title:"Façade de l’Opéra Garnier", place:"Place de l’Opéra, 75009", lat:48.8718, lon:2.3316, category:"Noël", note:"Arrêt photo avant de rejoindre le boulevard Haussmann.", selected:true },
        { id:"sat-galeries", start:"19:45", end:"20:05", title:"Galeries Lafayette Haussmann", place:"40 boulevard Haussmann, 75009", lat:48.8739, lon:2.3328, category:"Vitrines & illuminations", note:"Coupole, grand sapin et vitrines. Fermeture annoncée à 20 h 30 le samedi : visite intérieure courte.", selected:true },
        { id:"sat-printemps", start:"20:05", end:"20:30", title:"Printemps Haussmann", place:"64 boulevard Haussmann, 75009", lat:48.8737, lon:2.3277, category:"Vitrines & illuminations", note:"Dernier arrêt devant les vitrines et la façade. Les horaires peuvent différer selon les espaces.", selected:true },
        { id:"sat-dinner", start:"20:45", end:"22:00", title:"Dîner libre", place:"Quartier Haussmann / Opéra · selon l’envie", lat:48.8717, lon:2.3295, category:"Dîner", kind:"zone", radius:260, note:"Créneau souple après les illuminations.", selected:false }
      ]
    },
    {
      id: "sun", date: "2026-12-13", short: "DIM", number: "13", name: "Dimanche 13 décembre",
      subtitle: "Brunch, bateau-mouche et scintillement de la Tour Eiffel",
      theme: "Seine & dernière journée", color: "#bca4f2", icon: "⌁",
      stops: [
        { id:"sun-hotel", start:"10:30", end:"11:00", title:"Départ de l’hôtel", place:"Hôtel Léonard de Vinci · 22 rue des Trois Bornes, 75011", lat:48.8664, lon:2.3727, category:"Départ", note:"Départ pour le brunch dans le 8e.", selected:true },
        { id:"sun-brunch", start:"11:00", end:"12:30", title:"Brunch chez Moka Ponthieu", place:"44 rue de Ponthieu, 75008", lat:48.8721, lon:2.3072, category:"Brunch", note:"Adresse de la succursale de la rue de Ponthieu. Prévoir une éventuelle attente.", selected:true },
        { id:"sun-ponthieu", start:"12:30", end:"14:15", title:"Temps libre, boutiques et balade", place:"Quartier Ponthieu / Champs-Élysées", lat:48.8711, lon:2.3052, category:"Zone de balade", kind:"zone", radius:500, note:"Créneau libre à adapter selon les boutiques et l’envie du moment.", selected:true },
        { id:"sun-port", start:"14:15", end:"15:15", title:"Trajet vers l’embarcadère", place:"Port de la Conférence · pont de l’Alma, 75008", lat:48.8633, lon:2.3018, category:"Embarcadère", note:"Arriver en avance pour retrouver le bon bateau et l’accès à l’embarcadère.", selected:true },
        { id:"sun-cruise", start:"15:30", end:"16:30", title:"Croisière en bateau-mouche", place:"Départ et retour au Port de la Conférence", lat:48.8633, lon:2.3018, category:"Croisière", note:"Durée d’environ une heure selon la rotation réservée. Le tracé sur la Seine n’est pas simulé sur la carte.", selected:true },
        { id:"sun-trocadero", start:"16:30", end:"17:55", title:"Promenade vers le Trocadéro", place:"Jardins du Trocadéro · 75016", lat:48.8628, lon:2.2875, category:"Zone de balade", kind:"zone", radius:330, breakBefore:true, note:"Après la croisière, rejoindre l’esplanade, profiter du panorama et se placer avant le scintillement.", selected:true },
        { id:"sun-sparkle", start:"18:00", end:"18:05", title:"Scintillement de la Tour Eiffel", place:"Esplanade du Trocadéro · vue sur la Tour Eiffel", lat:48.8628, lon:2.2875, category:"Moment photo", note:"La Tour Eiffel scintille cinq minutes au début de chaque heure après la tombée de la nuit.", selected:true },
        { id:"sun-dinner", start:"18:15", end:"19:15", title:"Dîner dans le quartier", place:"Trocadéro / Passy · adresse à choisir", lat:48.8631, lon:2.2869, category:"Dîner", kind:"zone", radius:260, note:"Choisir un restaurant dans le secteur pour éviter un détour avant le retour à l’hôtel.", selected:true },
        { id:"sun-hotel-bags", start:"19:15", end:"20:15", title:"Retour à l’hôtel & récupération des affaires", place:"Hôtel Léonard de Vinci · 22 rue des Trois Bornes", lat:48.8664, lon:2.3727, category:"Bagages", breakBefore:true, note:"Retour en métro ou taxi ; garder une marge pour le trajet et la récupération des bagages.", selected:true },
        { id:"sun-station", start:"20:45", end:"22:00", title:"Départ vers la gare puis départ de Paris", place:"Gare à compléter selon le billet", lat:null, lon:null, category:"Départ", note:"La gare n’est pas précisée dans le programme : compléter l’adresse avant le trajet.", selected:false }
      ]
    }
  ];

  const $ = (selector, root) => (root || document).querySelector(selector);
  const $$ = (selector, root) => Array.from((root || document).querySelectorAll(selector));
  const state = {
    dayIndex: 0, mode: "walk", theme: "auto", location: null, watchId: null, gpsRequestPending:false,
    offRoute: false, offCount: 0, zonesVisible: true, recalculating: false, calcToken: 0,
    routeCoords: [], routeSegments: [], map: null, tiles: null, layers: null,
    markers: null, zones: null, routeLayer: null, userLayer: null, userMarker: null,
    lastLocationCenter: false
  };

  let editingPersonalStopId = null;

  const PALETTE = ["#68d6c3", "#f29a7a", "#bca4f2"];
  const ROUTERS = {
    walk: "https://routing.openstreetmap.de/routed-foot/route/v1/driving/",
    bike: "https://routing.openstreetmap.de/routed-bike/route/v1/driving/",
    car: "https://routing.openstreetmap.de/routed-car/route/v1/driving/"
  };

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[ch];
    });
  }
  function parseMinutes(value) {
    if (!value) return null;
    const p = value.split(":").map(Number);
    return p.length === 2 ? p[0] * 60 + p[1] : null;
  }
  function day() { return DAYS[state.dayIndex]; }
  function todayISO() {
    const d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth()+1).padStart(2,"0") + "-" + String(d.getDate()).padStart(2,"0");
  }
  function routeOriginForSelectedDay() { return day().date === todayISO() ? state.location : null; }
  function currentThemeIsDark() {
    return state.theme === "dark" || (state.theme === "auto" && window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
  }
  function saveState() {
    try {
      const payload = {
        theme: state.theme, mode: state.mode, dayIndex: state.dayIndex,
        stops: DAYS.map(d => d.stops.map(s => ({ id:s.id, selected:s.selected, done:!!s.done }))),
        customStops: DAYS.map(d => d.stops.filter(s => s.custom).map(s => ({ ...s })))
      };
      localStorage.setItem("spaniel-state-v1", JSON.stringify(payload));
    } catch (e) { /* stockage local optionnel */ }
  }
  function restoreState() {
    try {
      const saved = JSON.parse(localStorage.getItem("spaniel-state-v1") || "null");
      if (!saved) return;
      if (["auto","dark","light"].includes(saved.theme)) state.theme = saved.theme;
      if (["walk","bike","car"].includes(saved.mode)) state.mode = saved.mode;
      if (Number.isInteger(saved.dayIndex) && saved.dayIndex >= 0 && saved.dayIndex < DAYS.length) state.dayIndex = saved.dayIndex;
      if (Array.isArray(saved.stops)) {
        DAYS.forEach((d, di) => {
          const savedDay = saved.stops[di] || [];
          d.stops.forEach(s => {
            const found = savedDay.find(x => x && x.id === s.id);
            if (found) {
              if (typeof found.selected === "boolean") s.selected = found.selected;
              if (typeof found.done === "boolean") s.done = found.done;
            }
          });
        });
      }
      if (Array.isArray(saved.customStops)) {
        DAYS.forEach((d, di) => {
          const custom = Array.isArray(saved.customStops[di]) ? saved.customStops[di] : [];
          custom.forEach(s => {
            if (!s || typeof s.id !== "string" || d.stops.some(existing => existing.id === s.id)) return;
            const hasCoordinates = s.lat !== null && s.lat !== undefined && s.lon !== null && s.lon !== undefined;
            const lat = hasCoordinates ? Number(s.lat) : NaN, lon = hasCoordinates ? Number(s.lon) : NaN;
            d.stops.push({
              id:s.id, title:String(s.title || "Étape personnelle").slice(0,100),
              place:String(s.place || "").slice(0,180), note:String(s.note || "").slice(0,240),
              start:/^([01]\d|2[0-3]):[0-5]\d$/.test(s.start || "") ? s.start : "",
              end:/^([01]\d|2[0-3]):[0-5]\d$/.test(s.end || "") ? s.end : "",
              category:"Ajout personnel", custom:true,
              lat:Number.isFinite(lat) && Math.abs(lat)<=90 ? lat : null,
              lon:Number.isFinite(lon) && Math.abs(lon)<=180 ? lon : null,
              selected:!!s.selected, done:!!s.done
            });
          });
          d.stops.sort((a,b) => (parseMinutes(a.start) ?? 9999) - (parseMinutes(b.start) ?? 9999));
        });
      }
    } catch (e) { /* état illisible : valeurs initiales */ }
  }

  function showToast(message) {
    const toast = $("#toast");
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add("is-visible");
    window.clearTimeout(showToast.timer);
    showToast.timer = window.setTimeout(() => toast.classList.remove("is-visible"), 2800);
  }

  function applyTheme() {
    const dark = currentThemeIsDark();
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    const button = $("#theme-button");
    if (button) {
      button.innerHTML = (state.theme === "auto" ? "◐" : state.theme === "dark" ? "☾" : "☼") + " <span>" + (state.theme === "auto" ? "Auto" : state.theme === "dark" ? "Sombre" : "Clair") + "</span>";
      button.title = state.theme === "auto" ? "Thème automatique (selon ton appareil)" : state.theme === "dark" ? "Thème sombre" : "Thème clair";
      button.setAttribute("aria-label", button.title);
    }
    const meta = $('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", dark ? "#0b1017" : "#eef2f4");
    if (state.map) {
      const url = dark
        ? "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
        : "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
      const attr = dark ? "&copy; OpenStreetMap &copy; CARTO" : "&copy; OpenStreetMap contributors";
      if (state.tiles) state.map.removeLayer(state.tiles);
      state.tiles = L.tileLayer(url, { maxZoom:19, subdomains: dark ? "abcd" : "abc", attribution:attr, crossOrigin:true });
      state.tiles.addTo(state.map);
    }
  }

  function renderTabs() {
    const host = $("#day-tabs");
    host.innerHTML = DAYS.map((d, index) => {
      const isOn = index === state.dayIndex;
      const symbol = index === 0 ? "⌂" : index === 1 ? "✧" : "⌁";
      return '<button class="day-tab' + (isOn ? ' is-active' : '') + '" data-day="' + index + '" type="button" aria-pressed="' + isOn + '">' +
        '<span class="day-symbol">' + symbol + '</span><span class="day-tab-copy"><strong>' + d.short + ' ' + d.number + ' DÉC.</strong><small>' + escapeHtml(d.theme) + '</small></span></button>';
    }).join("");
  }

  function renderHeading() {
    const d = day();
    $("#day-heading").textContent = d.name;
    $("#day-subtitle").textContent = d.subtitle;
    $("#date-chip").textContent = d.short + " · " + d.number + " DÉC.";
    $("#active-stop-count").textContent = d.stops.filter(s => s.selected && !s.done).length;
  }

  function renderTimeline() {
    const d = day();
    const active = d.stops.filter(s => s.selected && !s.done).length;
    const zones = d.stops.filter(s => s.kind === "zone" && s.selected && !s.done).length;
    const total = d.stops.length;
    const durations = d.stops.reduce((sum, s) => {
      const a = parseMinutes(s.start), b = parseMinutes(s.end);
      return sum + (a != null && b != null ? Math.max(0, b - a) : 0);
    }, 0);
    $("#calendar-summary").innerHTML = "<span>" + active + " arrêts sélectionnés · " + zones + " zones de balade</span><span>" + formatDuration(durations * 60) + " au programme</span>";
    $("#calendar-total").textContent = total + " étapes";
    $("#timeline").innerHTML = d.stops.map(s => {
      const colour = s.color || d.color;
      const selected = !!s.selected;
      const done = !!s.done;
      const hasGeo = Number.isFinite(s.lat) && Number.isFinite(s.lon);
      const time = s.start ? '<strong>' + escapeHtml(s.start) + '</strong><small>' + escapeHtml(s.end || "") + '</small>' : '<strong>—</strong>';
      const kind = s.category || "Étape";
      return '<article class="event-block" id="event-' + escapeHtml(s.id) + '" style="--event-color:' + colour + '">' +
        '<div class="event-time">' + time + '<i aria-hidden="true"></i></div>' +
        '<div class="event-card' + (!selected ? ' is-excluded' : '') + (done ? ' is-done' : '') + '" data-focus="' + escapeHtml(s.id) + '">' +
          '<div class="event-copy"><span class="event-kind">' + escapeHtml(kind) + (s.kind === "zone" ? " · point indicatif" : "") + '</span>' +
            '<strong class="event-title">' + escapeHtml(s.title) + '</strong>' +
            '<span class="event-place">' + escapeHtml(s.place || "Lieu à préciser") + '</span>' +
            (s.note ? '<p class="event-note">' + escapeHtml(s.note) + '</p>' : "") +
            (s.breakBefore ? '<span class="event-tag">↗ Transfert séparé du parcours piéton</span>' : '') +
            (!hasGeo ? '<span class="event-tag">Position non définie · hors tracé</span>' : '') +
          '</div>' +
          '<div class="event-toggles">' +
            '<label class="route-toggle" title="Inclure cet arrêt dans le trajet"><input type="checkbox" data-select="' + escapeHtml(s.id) + '" ' + (selected ? "checked" : "") + (hasGeo ? "" : " disabled") + ' aria-label="Inclure ' + escapeHtml(s.title) + ' dans le trajet"><span></span></label>' +
            '<button class="done-toggle' + (done ? ' is-done' : '') + '" type="button" data-done="' + escapeHtml(s.id) + '" title="' + (done ? "Marquer comme non visité" : "Marquer comme visité") + '" aria-label="' + (done ? "Marquer comme non visité" : "Marquer comme visité") + '">' + (done ? "✓" : "○") + '</button>' +
            (s.custom ? '<button class="edit-stop" type="button" data-edit-stop="' + escapeHtml(s.id) + '" aria-label="Modifier ' + escapeHtml(s.title) + '" title="Modifier cet arrêt">✎</button><button class="remove-stop" type="button" data-delete="' + escapeHtml(s.id) + '" aria-label="Supprimer ' + escapeHtml(s.title) + '" title="Supprimer cet arrêt">×</button>' : '') +
          '</div>' +
        '</div></article>';
    }).join("");
  }

  function renderNextStop() {
    const host = $("#next-stop-card");
    if (!host) return;
    const d = day(), now = new Date(), isToday = d.date === todayISO();
    const nowMin = now.getHours()*60 + now.getMinutes();
    const active = d.stops.filter(s => s.selected && !s.done && s.start);
    let current = null, next = null;
    active.forEach(s => {
      const start = parseMinutes(s.start), end = parseMinutes(s.end) ?? (start == null ? null : start + 30);
      if (isToday && start != null && end != null && start <= nowMin && nowMin < end) current = s;
      else if (!next && (!isToday || start == null || start > nowMin)) next = s;
    });
    const target = current || next;
    if (!target) {
      host.innerHTML = '<div class="next-stop-empty"><span class="next-stop-icon">✓</span><div><strong>' +
        (active.length ? "Plus d’étape à venir aujourd’hui" : "Aucune étape sélectionnée") +
        '</strong><small>Tu peux modifier le programme ou ajouter un arrêt.</small></div></div>';
      host.classList.remove("is-current");
      return;
    }
    const label = current ? "EN COURS" : "PROCHAINE ÉTAPE";
    host.classList.toggle("is-current", !!current);
    host.innerHTML = '<div class="next-stop-icon">' + (current ? "●" : "↗") + '</div><div class="next-stop-copy"><span class="eyebrow">' + label +
      '</span><strong>' + escapeHtml(target.title) + '</strong><small>' + escapeHtml(target.start || "") +
      (target.end ? " – " + escapeHtml(target.end) : "") + (target.place ? " · " + escapeHtml(target.place) : "") +
      '</small></div><button type="button" class="small-button" data-next-focus="' + escapeHtml(target.id) + '" aria-label="Afficher cette étape sur la carte">Voir</button>';
  }

  const personalGeoCache = new Map();
  let lastPersonalGeocodeAt = 0;
  function openPersonalStopDialog(id) {
    const form = $("#stop-form");
    form.reset();
    $("#stop-form-status").textContent = "";
    editingPersonalStopId = id || null;
    const existing = editingPersonalStopId ? day().stops.find(s => s.id === editingPersonalStopId && s.custom) : null;
    if (existing) {
      form.elements.title.value = existing.title || "";
      form.elements.start.value = existing.start || "";
      form.elements.end.value = existing.end || "";
      form.elements.place.value = existing.place || "";
      form.elements.note.value = existing.note || "";
      $("#stop-dialog-title").textContent = "Modifier un arrêt";
      form.querySelector('button[type="submit"]').textContent = "Enregistrer les modifications";
    } else {
      $("#stop-dialog-title").textContent = "Ajouter un arrêt";
      form.querySelector('button[type="submit"]').textContent = "Enregistrer l’arrêt";
    }
    $("#stop-dialog").showModal();
  }

  function geocodePersonalStop(query) {
    const key = String(query || "").trim().toLocaleLowerCase("fr");
    if (personalGeoCache.has(key)) return Promise.resolve(personalGeoCache.get(key));
    const pause = Math.max(0,1100 - (Date.now() - lastPersonalGeocodeAt));
    return new Promise(resolve => window.setTimeout(resolve,pause)).then(() => {
      lastPersonalGeocodeAt = Date.now();
      const url = "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=fr&q=" + encodeURIComponent(query);
      const signal = typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(9000) : undefined;
      return fetch(url, { headers:{ "Accept-Language":"fr" }, signal });
    }).then(response => {
      if (!response.ok) throw new Error("Géolocalisation indisponible");
      return response.json();
    }).then(rows => {
      let result = null;
      if (Array.isArray(rows) && rows.length) {
        const lat = Number(rows[0].lat), lon = Number(rows[0].lon);
        if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat)<=90 && Math.abs(lon)<=180) {
          result = { lat, lon, label: rows[0].display_name || query };
        }
      }
      personalGeoCache.set(key,result);
      return result;
    });
  }

  async function submitPersonalStop(event) {
    event.preventDefault();
    const form = $("#stop-form"), status = $("#stop-form-status"), data = new FormData(form);
    const submitButton = form.querySelector('button[type="submit"]');
    const title = String(data.get("title") || "").trim();
    const place = String(data.get("place") || "").trim();
    const note = String(data.get("note") || "").trim();
    const start = String(data.get("start") || "").trim();
    const end = String(data.get("end") || "").trim();
    if (!title) { status.textContent = "Indique le nom de l’étape."; form.elements.title.focus(); return; }
    if ((start && parseMinutes(start) == null) || (end && parseMinutes(end) == null)) { status.textContent = "Vérifie les horaires."; return; }
    if (end && !start) { status.textContent = "Indique l’heure de début avant l’heure de fin."; return; }
    if (start && end && parseMinutes(end) <= parseMinutes(start)) { status.textContent = "L’heure de fin doit être après l’heure de début."; return; }
    const existing = editingPersonalStopId ? day().stops.find(s => s.id === editingPersonalStopId && s.custom) : null;
    if (editingPersonalStopId && !existing) { status.textContent = "Cet arrêt n’existe plus dans le programme."; return; }
    submitButton.disabled = true;
    let geo = existing && place === existing.place && Number.isFinite(existing.lat) && Number.isFinite(existing.lon) ? {lat:existing.lat,lon:existing.lon} : null;
    if (place && !geo) {
      status.textContent = "Recherche de l’adresse…";
      try { geo = await geocodePersonalStop(place); }
      catch (error) { status.textContent = "Adresse non localisée. L’arrêt restera au calendrier sans point GPS."; }
    }
    const id = existing ? existing.id : "custom-" + (window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2,8));
    const updated = {
      id, title, place, note:note || (geo ? "Étape ajoutée au programme." : "Adresse à localiser pour l’ajouter au tracé."),
      start, end, category:"Ajout personnel", custom:true,
      lat:geo ? geo.lat : null, lon:geo ? geo.lon : null,
      selected:!!geo, done:existing ? !!existing.done : false
    };
    if (existing) Object.assign(existing,updated);
    else day().stops.push(updated);
    day().stops.sort((a,b) => (parseMinutes(a.start) ?? 9999) - (parseMinutes(b.start) ?? 9999));
    saveState();
    $("#stop-dialog").close();
    form.reset();
    status.textContent = "";
    editingPersonalStopId = null;
    submitButton.disabled = false;
    renderHeading(); renderTimeline(); renderNextStop(); renderMap();
    calculateRoute(routeOriginForSelectedDay());
    if (geo) showToast(existing ? "Arrêt modifié et localisé." : "Arrêt ajouté et localisé.");
    else showToast(existing ? "Arrêt modifié au calendrier ; adresse non localisée." : "Arrêt ajouté au calendrier ; son adresse reste à localiser.");
  }

  function removePersonalStop(id) {
    const d = day(), stop = d.stops.find(s => s.id === id);
    if (!stop || !stop.custom) return;
    if (!window.confirm("Supprimer l’arrêt « " + stop.title + " » ?")) return;
    d.stops = d.stops.filter(s => s.id !== id);
    saveState();
    renderHeading(); renderTimeline(); renderNextStop(); renderMap();
    calculateRoute(routeOriginForSelectedDay());
    showToast("Arrêt supprimé.");
  }

  function exportDayCalendar() {
    const d = day(), entries = d.stops.filter(s => s.start);
    if (!entries.length) { showToast("Aucune étape avec horaire à exporter."); return; }
    const pad = n => String(n).padStart(2,"0");
    const escapeICS = value => String(value || "").replace(/\\/g,"\\\\").replace(/;/g,"\\;").replace(/,/g,"\\,").replace(/\r?\n/g,"\\n");
    const stamp = new Date().toISOString().replace(/[-:]/g,"").replace(/\.\d{3}Z$/,"Z");
    const events = entries.map(s => {
      const start = d.date.replace(/-/g,"") + "T" + s.start.replace(":","") + "00";
      let end = s.end;
      if (!end) { const mins = (parseMinutes(s.start) || 0) + 30; end = pad(Math.floor(mins/60)%24) + ":" + pad(mins%60); }
      const finish = d.date.replace(/-/g,"") + "T" + end.replace(":","") + "00";
      const uid = escapeICS(s.id) + "@spaniel";
      return "BEGIN:VEVENT\r\nUID:" + uid + "\r\nDTSTAMP:" + stamp + "\r\nDTSTART:" + start + "\r\nDTEND:" + finish +
        "\r\nSUMMARY:" + escapeICS(s.title) + "\r\nLOCATION:" + escapeICS(s.place) + "\r\nDESCRIPTION:" + escapeICS(s.note) + "\r\nEND:VEVENT";
    }).join("\r\n");
    const blob = new Blob(["BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//SPANIEL//Paris itinerary//FR\r\nCALSCALE:GREGORIAN\r\n" + events + "\r\nEND:VCALENDAR"], {type:"text/calendar;charset=utf-8"});
    const url = URL.createObjectURL(blob), link = document.createElement("a");
    link.href = url; link.download = "spaniel-" + d.date + ".ics"; document.body.appendChild(link); link.click(); link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url),1000);
    showToast("Calendrier exporté au format .ics.");
  }

  function formatDistance(m) {
    if (!Number.isFinite(m)) return "—";
    if (m < 1000) return Math.round(m / 10) * 10 + " m";
    return (m / 1000).toFixed(1).replace(".", ",") + " km";
  }
  function formatDuration(seconds) {
    const mins = Math.max(0, Math.round(seconds / 60));
    if (mins < 60) return mins + " min";
    const hrs = Math.floor(mins / 60), rem = mins % 60;
    return hrs + " h" + (rem ? " " + rem + " min" : "");
  }
  function haversine(a, b) {
    const rad = n => n * Math.PI / 180;
    const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
    const h = Math.sin(dLat/2) * Math.sin(dLat/2) + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon/2) * Math.sin(dLon/2);
    return 6371008.8 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1-h));
  }
  function distancePointSegment(p, a, b) {
    const rad = n => n * Math.PI / 180, k = Math.cos(rad(p.lat));
    const x = q => rad(q.lon) * k * 6371008.8, y = q => rad(q.lat) * 6371008.8;
    const px=x(p), py=y(p), ax=x(a), ay=y(a), bx=x(b), by=y(b);
    const dx=bx-ax, dy=by-ay, l=dx*dx+dy*dy;
    const t=l?Math.max(0,Math.min(1,((px-ax)*dx+(py-ay)*dy)/l)):0;
    return Math.hypot(px-(ax+t*dx),py-(ay+t*dy));
  }
  function distanceToLine(point, coords) {
    if (!coords || coords.length < 2) return Infinity;
    let best = Infinity;
    for (let i=0;i<coords.length-1;i++) {
      const a={lat:coords[i][0],lon:coords[i][1]}, b={lat:coords[i+1][0],lon:coords[i+1][1]};
      best=Math.min(best,distancePointSegment(point,a,b));
    }
    return best;
  }

  function getSegments(stops) {
    const result = [];
    let current = [];
    stops.forEach(s => {
      if (s.breakBefore && current.length) { result.push(current); current = []; }
      if (!current.length) current = [];
      current.push(s);
    });
    if (current.length) result.push(current);
    return result;
  }

  async function fetchRoute(points) {
    const base = ROUTERS[state.mode];
    const compact = points.filter((p,i) => i === 0 || haversine(points[i-1],p) > 18);
    if (compact.length < 2) return { coords:points.map(p => [p.lat,p.lon]), distance:0, duration:0, approx:true };
    const coords = compact.map(p => Number(p.lon).toFixed(6) + "," + Number(p.lat).toFixed(6)).join(";");
    const url = base + coords + "?overview=full&geometries=geojson&steps=false&alternatives=false";
    try {
      const response = await fetch(url, { signal: typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(11000) : undefined });
      if (!response.ok) throw new Error("routing_http_" + response.status);
      const data = await response.json();
      const route = data && data.code === "Ok" && data.routes && data.routes[0];
      if (!route || !route.geometry || !Array.isArray(route.geometry.coordinates)) throw new Error("no_route");
      const line = route.geometry.coordinates.map(c => [c[1],c[0]]);
      return { coords:line, distance:Number(route.distance)||0, duration:Number(route.duration)||0, approx:false };
    } catch (error) {
      let distance = 0;
      for (let i=1;i<compact.length;i++) distance += haversine(compact[i-1],compact[i]) * 1.28;
      const speed = state.mode === "walk" ? 1.25 : state.mode === "bike" ? 4.2 : 8.5;
      const line = compact.map(p => [p.lat,p.lon]);
      return { coords:line, distance:distance, duration:distance/speed, approx:true };
    }
  }

  function initMap() {
    const target = $("#map");
    if (!window.L || !L.map) {
      target.innerHTML = '<div class="map-fallback">La carte n’a pas pu être chargée. Vérifie ta connexion internet pour charger Leaflet.</div>';
      return;
    }
    state.map = L.map(target, { zoomControl:false, preferCanvas:true }).setView([48.864,2.337],13);
    L.control.zoom({ position:"bottomright" }).addTo(state.map);
    state.markers = L.layerGroup().addTo(state.map);
    state.zones = L.layerGroup().addTo(state.map);
    state.routeLayer = L.layerGroup().addTo(state.map);
    state.userLayer = L.layerGroup().addTo(state.map);
    applyTheme();
    renderMap();
    window.setTimeout(() => state.map && state.map.invalidateSize(), 200);
  }

  function renderMap() {
    if (!state.map || !window.L) return;
    state.markers.clearLayers();
    state.zones.clearLayers();
    const d = day();
    const visible = d.stops.filter(s => Number.isFinite(s.lat) && Number.isFinite(s.lon));
    visible.forEach((s) => {
      const index = d.stops.indexOf(s) + 1;
      const active = s.selected && !s.done;
      const icon = L.divIcon({
        className:"stop-marker" + (active ? "" : " is-muted"),
        html:'<span style="--marker-color:' + d.color + '"><b>' + index + '</b></span>',
        iconSize:[29,29], iconAnchor:[14,28], tooltipAnchor:[0,-22]
      });
      const marker = L.marker([s.lat,s.lon], { icon:icon, keyboard:true, title:s.title }).addTo(state.markers);
      marker.bindTooltip(escapeHtml(s.title), { direction:"top", offset:[0,-14] });
      marker.on("click", () => focusStop(s.id));
      if (s.kind === "zone" && state.zonesVisible) {
        L.circle([s.lat,s.lon], {
          radius:s.radius || 220, color:d.color, weight:1.2, opacity:.7,
          fillColor:d.color, fillOpacity:.08, dashArray:"5 7"
        }).addTo(state.zones);
      }
    });
    if (state.location) drawUserMarker();
    if (state.routeCoords.length) drawRouteLinesFromStored();
  }

  function drawUserMarker() {
    if (!state.map || !state.userLayer || !state.location) return;
    state.userLayer.clearLayers();
    const icon = L.divIcon({ className:"", html:'<span class="user-marker"></span>', iconSize:[18,18], iconAnchor:[9,9] });
    state.userMarker = L.marker([state.location.lat,state.location.lon], { icon:icon, zIndexOffset:1000, title:"Ta position" }).addTo(state.userLayer);
    state.userMarker.bindTooltip("Ta position", { direction:"top" });
  }

  function drawRouteLinesFromStored() {
    // Les tracés sont également recréés lors d’un changement de thème ou de journée.
    if (!state.routeLayer || !state.routeSegments.length) return;
    state.routeLayer.clearLayers();
    state.routeSegments.forEach(seg => {
      L.polyline(seg.coords, {
        color:day().color, weight:5, opacity:.9, lineCap:"round", lineJoin:"round",
        dashArray:seg.approx ? "8 9" : null
      }).addTo(state.routeLayer);
    });
  }

  function fitMap() {
    if (!state.map) return;
    const points = day().stops.filter(s => s.selected && Number.isFinite(s.lat) && Number.isFinite(s.lon));
    const latlngs = points.map(s => [s.lat,s.lon]);
    if (state.location) latlngs.push([state.location.lat,state.location.lon]);
    if (latlngs.length > 1) state.map.fitBounds(L.latLngBounds(latlngs).pad(.16), { maxZoom:15 });
    else if (latlngs.length === 1) state.map.setView(latlngs[0],15);
  }

  async function calculateRoute(originOverride) {
    const calcId = ++state.calcToken;
    const d = day();
    const stops = d.stops.filter(s => s.selected && !s.done && Number.isFinite(s.lat) && Number.isFinite(s.lon));
    $("#route-status").textContent = "Calcul en cours…";
    $("#route-distance").textContent = "Calcul du trajet…";
    $("#route-duration").textContent = "Connexion au moteur d’itinéraire";
    $("#route-stop-count").textContent = stops.length + " arrêts";
    state.routeCoords = [];
    state.routeSegments = [];
    if (state.routeLayer) state.routeLayer.clearLayers();
    if (stops.length < 2) {
      $("#route-distance").textContent = stops.length + " arrêt sélectionné";
      $("#route-duration").textContent = "Coche au moins deux étapes pour tracer un parcours.";
      $("#route-status").textContent = "Sélection incomplète";
      return;
    }
    const segments = getSegments(stops);
    const nowDate = new Date();
    const todayIso = nowDate.getFullYear() + "-" + String(nowDate.getMonth()+1).padStart(2,"0") + "-" + String(nowDate.getDate()).padStart(2,"0");
    const isToday = !!originOverride && d.date === todayIso;
    const nowMin = nowDate.getHours() * 60 + nowDate.getMinutes();
    let targetSegmentIndex = 0;
    let applyOrigin = !!originOverride;
    if (isToday) {
      const candidate = segments.findIndex(seg => seg.some(s => {
        const finish = parseMinutes(s.end || s.start);
        return finish == null || finish >= nowMin;
      }));
      targetSegmentIndex = candidate < 0 ? segments.length : candidate;
      if (targetSegmentIndex < segments.length) {
        const starts = segments[targetSegmentIndex].map(s => parseMinutes(s.start)).filter(v => v != null);
        const segmentStart = starts.length ? Math.min.apply(null,starts) : null;
        const beginsAfterTransfer = !!segments[targetSegmentIndex][0].breakBefore && segmentStart != null && nowMin < segmentStart;
        if (beginsAfterTransfer) applyOrigin = false;
      }
    }
    let totalDistance = 0, totalDuration = 0, approximate = false;
    for (let i=0;i<segments.length;i++) {
      if (isToday && i < targetSegmentIndex) continue;
      let part = segments[i];
      let points = part.map(s => ({ lat:s.lat, lon:s.lon }));
      if (originOverride && applyOrigin && i === targetSegmentIndex) {
        const future = part.filter(s => parseMinutes(s.end || s.start) == null || parseMinutes(s.end || s.start) >= nowMin);
        if (!future.length) continue;
        part = future;
        points = [{ lat:originOverride.lat, lon:originOverride.lon }].concat(part.map(s => ({lat:s.lat,lon:s.lon})));
        if (points.length > 1 && haversine(points[0],points[1]) < 22) points.splice(1,1);
      }
      if (points.length < 2) continue;
      const route = await fetchRoute(points);
      if (calcId !== state.calcToken) return;
      state.routeSegments.push(route);
      state.routeCoords.push(route.coords);
      totalDistance += route.distance;
      totalDuration += route.duration;
      approximate = approximate || route.approx;
    }
    drawRouteLinesFromStored();
    if (state.location) drawUserMarker();
    const flattened = state.routeCoords.reduce((all, coords) => all.concat(coords), []);
    const bounds = flattened.length ? flattened.map(c => [c[0],c[1]]) : stops.map(s => [s.lat,s.lon]);
    if (bounds.length && state.map && !originOverride) state.map.fitBounds(L.latLngBounds(bounds).pad(.16), { maxZoom:15 });
    if (!state.routeSegments.length && originOverride && isToday) {
      $("#route-distance").textContent = "Aucune étape à venir";
      $("#route-duration").textContent = "Tous les arrêts sélectionnés sont déjà passés ou terminés.";
      $("#route-status").textContent = "Journée terminée";
      return;
    }
    $("#route-distance").textContent = formatDistance(totalDistance) + " de trajet";
    $("#route-duration").textContent = formatDuration(totalDuration) + (approximate ? " · estimation indicative" : " · réseau " + modeLabel(state.mode));
    $("#route-status").textContent = approximate ? "Tracé approximatif" : "Parcours calculé";
    $("#route-stop-count").textContent = stops.length + " arrêts";
    $("#active-stop-count").textContent = d.stops.filter(s => s.selected && !s.done).length;
    if (originOverride) {
      state.offRoute = false; state.offCount = 0;
      $("#offroute-banner").hidden = true;
      showToast("Itinéraire recalculé depuis ta position.");
    }
  }

  function modeLabel(mode) { return mode === "bike" ? "vélo" : mode === "car" ? "routier" : "piéton"; }

  function focusStop(id) {
    const stop = day().stops.find(s => s.id === id);
    if (!stop) return;
    if (Number.isFinite(stop.lat) && Number.isFinite(stop.lon) && state.map) state.map.flyTo([stop.lat,stop.lon],16,{duration:.7});
    $$(".event-card").forEach(card => card.classList.toggle("is-focused",card.dataset.focus === id));
    const card = $("#event-" + CSS.escape(id));
    if (card) card.scrollIntoView({ block:"nearest",behavior:"smooth" });
  }

  function selectDay(index) {
    state.dayIndex = index;
    state.offRoute = false;
    state.offCount = 0;
    $("#offroute-banner").hidden = true;
    saveState();
    renderTabs();
    renderHeading();
    renderTimeline();
    renderNextStop();
    renderMap();
    calculateRoute(routeOriginForSelectedDay());
    fitMap();
  }

  function toggleStop(id, selected) {
    const stop = day().stops.find(s => s.id === id);
    if (!stop) return;
    stop.selected = selected;
    if (!selected) stop.done = false;
    saveState();
    renderHeading();
    renderTimeline();
    renderMap();
    calculateRoute(routeOriginForSelectedDay());
  }

  function toggleDone(id) {
    const stop = day().stops.find(s => s.id === id);
    if (!stop) return;
    stop.done = !stop.done;
    saveState();
    renderHeading();
    renderTimeline();
    renderMap();
    calculateRoute(routeOriginForSelectedDay());
    showToast(stop.done ? "Étape marquée comme visitée." : "Étape réintégrée au parcours.");
  }

  async function recalculateFromLocation() {
    if (state.recalculating) return;
    if (!state.location) {
      showToast("Active d’abord « Ma position » pour recalculer depuis le GPS.");
      return;
    }
    state.recalculating = true;
    const buttons = [$("#recalc-button"),$("#mobile-recalc"),$("#offroute-recalc")].filter(Boolean);
    buttons.forEach(b => { b.disabled = true; b.textContent = "↻ Recalcul…"; });
    try {
      await calculateRoute(state.location);
    } finally {
      state.recalculating = false;
      buttons.forEach(b => { b.disabled = false; b.textContent = b.id === "mobile-recalc" ? "↻ Recalculer" : b.id === "offroute-recalc" ? "Recalculer" : "↻ Recalculer l’itinéraire"; });
    }
  }

  function setLocationButton(active) {
    const button = $("#location-button");
    if (!button) return;
    button.innerHTML = "◎ <span>" + (active ? "GPS actif" : "Ma position") + "</span>";
    button.title = active ? "Désactiver le suivi GPS" : "Activer ma position";
    button.setAttribute("aria-label",button.title);
  }

  function gpsError(error) {
    state.gpsRequestPending = false;
    const gpsButton = $("#location-button");
    if (gpsButton) gpsButton.disabled = false;
    const status = $("#gps-indicator");
    status.classList.remove("is-on");
    state.location = null;
    state.userLayer && state.userLayer.clearLayers();
    $("#offroute-banner").hidden = true;
    setLocationButton(state.watchId != null);
    const text = error && error.code === 1 ? "Localisation refusée" : error && error.code === 2 ? "Position indisponible" : "Délai GPS dépassé";
    status.querySelector("span").textContent = text;
    showToast(error && error.code === 1 ? "Autorise la localisation dans les réglages du navigateur." : "Le GPS n’a pas pu obtenir une position fiable.");
  }

  function handlePosition(position) {
    const coords = position.coords;
    state.location = { lat:coords.latitude, lon:coords.longitude, accuracy:coords.accuracy || 0 };
    const status = $("#gps-indicator");
    status.classList.add("is-on");
    status.querySelector("span").textContent = "GPS actif · ±" + Math.round(state.location.accuracy) + " m";
    setLocationButton(true);
    drawUserMarker();
    if (!state.lastLocationCenter && state.map) {
      state.map.setView([state.location.lat,state.location.lon],15);
      state.lastLocationCenter = true;
    }
    const activeDay = day();
    const lines = state.routeSegments.filter(seg => !seg.approx).map(seg => seg.coords);
    const todayIso = new Date().getFullYear() + "-" + String(new Date().getMonth()+1).padStart(2,"0") + "-" + String(new Date().getDate()).padStart(2,"0");
    const trackingTripDay = activeDay.date === todayIso;
    if (trackingTripDay && lines.length && state.location.accuracy <= 150) {
      let nearest = Infinity;
      lines.forEach(line => { nearest = Math.min(nearest,distanceToLine(state.location,line)); });
      const tolerance = Math.max(85, Math.min(190,state.location.accuracy * 1.5));
      const insidePlannedZone = activeDay.stops.some(s => s.selected && !s.done && s.kind === "zone" &&
        Number.isFinite(s.lat) && Number.isFinite(s.lon) && haversine(state.location,s) <= (s.radius || 200));
      const outsideRoute = !insidePlannedZone && nearest > tolerance;
      if (outsideRoute) state.offCount += 1;
      else {
        state.offCount = 0;
        if (state.offRoute) {
          state.offRoute = false;
          $("#offroute-banner").hidden = true;
        }
      }
      if (state.offCount >= 2 && !state.offRoute) {
        state.offRoute = true;
        $("#offroute-banner").hidden = false;
        showToast("Tu sembles sorti du parcours. Recalcule quand tu veux.");
      }
    }
  }

  function startGps() {
    if (!navigator.geolocation || typeof navigator.geolocation.watchPosition !== "function") {
      showToast("La géolocalisation n’est pas disponible sur cet appareil.");
      return;
    }
    if (location.protocol !== "https:" && location.hostname !== "localhost") {
      showToast("Le GPS nécessite une connexion sécurisée HTTPS.");
      return;
    }
    if (state.watchId != null) {
      navigator.geolocation.clearWatch(state.watchId);
      state.watchId = null;
      state.location = null;
      state.lastLocationCenter = false;
      state.offRoute = false;
      state.offCount = 0;
      state.userLayer && state.userLayer.clearLayers();
      $("#gps-indicator").classList.remove("is-on");
      $("#gps-indicator").querySelector("span").textContent = "Localisation inactive";
      setLocationButton(false);
      $("#offroute-banner").hidden = true;
      showToast("Suivi GPS désactivé.");
      return;
    }
    if (state.gpsRequestPending) return;
    state.gpsRequestPending = true;
    const gpsButton = $("#location-button");
    gpsButton.disabled = true;
    gpsButton.querySelector("span").textContent = "Recherche…";
    $("#gps-indicator").querySelector("span").textContent = "Demande d’autorisation…";
    navigator.geolocation.getCurrentPosition(function (position) {
      state.gpsRequestPending = false;
      gpsButton.disabled = false;
      handlePosition(position);
      state.watchId = navigator.geolocation.watchPosition(handlePosition,gpsError,{
        enableHighAccuracy:true,maximumAge:2500,timeout:20000
      });
      showToast("Localisation activée sur cet appareil.");
    },gpsError,{
      enableHighAccuracy:true,maximumAge:1000,timeout:15000
    });
  }

  function applyMode(value) {
    if (!["walk","bike","car"].includes(value)) return;
    state.mode = value;
    $("#travel-mode").value = value;
    $("#mobile-mode").value = value;
    saveState();
    calculateRoute(routeOriginForSelectedDay());
  }

  function bindEvents() {
    $("#day-tabs").addEventListener("click",event => {
      const button = event.target.closest("[data-day]");
      if (button) selectDay(Number(button.dataset.day));
    });
    $("#timeline").addEventListener("change",event => {
      const input = event.target.closest("[data-select]");
      if (input) toggleStop(input.dataset.select,input.checked);
    });
    $("#timeline").addEventListener("click",event => {
      const edit = event.target.closest("[data-edit-stop]");
      if (edit) { openPersonalStopDialog(edit.dataset.editStop); return; }
      const remove = event.target.closest("[data-delete]");
      if (remove) { removePersonalStop(remove.dataset.delete); return; }
      const done = event.target.closest("[data-done]");
      if (done) { toggleDone(done.dataset.done); return; }
      const card = event.target.closest("[data-focus]");
      if (card && !event.target.closest(".event-toggles")) focusStop(card.dataset.focus);
    });
    $("#next-stop-card").addEventListener("click",event => { const next = event.target.closest("[data-next-focus]"); if (next) focusStop(next.dataset.nextFocus); });
    $("#theme-button").addEventListener("click",() => {
      state.theme = state.theme === "auto" ? "dark" : state.theme === "dark" ? "light" : "auto";
      saveState(); applyTheme();
    });
    const media = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
    if (media && media.addEventListener) media.addEventListener("change",() => { if (state.theme === "auto") applyTheme(); });
    $("#location-button").addEventListener("click",startGps);
    $("#add-stop").addEventListener("click",() => openPersonalStopDialog(null));
    $("#close-stop-dialog").addEventListener("click",() => { editingPersonalStopId = null; $("#stop-dialog").close(); });
    $("#cancel-stop").addEventListener("click",() => { editingPersonalStopId = null; $("#stop-dialog").close(); });
    $("#stop-form").addEventListener("submit",submitPersonalStop);
    $("#export-day").addEventListener("click",exportDayCalendar);
    $("#recalc-button").addEventListener("click",recalculateFromLocation);
    $("#mobile-recalc").addEventListener("click",recalculateFromLocation);
    $("#offroute-recalc").addEventListener("click",recalculateFromLocation);
    $("#travel-mode").addEventListener("change",event => applyMode(event.target.value));
    $("#mobile-mode").addEventListener("change",event => applyMode(event.target.value));
    $("#fit-button").addEventListener("click",fitMap);
    $("#layers-button").addEventListener("click",() => {
      state.zonesVisible = !state.zonesVisible;
      renderMap();
      showToast(state.zonesVisible ? "Zones de balade affichées." : "Zones de balade masquées.");
    });
    $$("[data-nav]").forEach(button => button.addEventListener("click",() => {
      $$("[data-nav]").forEach(b => b.classList.toggle("is-active",b === button));
      const target = button.dataset.nav === "calendar" ? $("#calendar-panel") : button.dataset.nav === "notes" ? $("#notes-panel") : $("#map-panel");
      target.scrollIntoView({behavior:"smooth",block:"start"});
    }));
    window.addEventListener("resize",() => state.map && state.map.invalidateSize());
    window.setInterval(renderNextStop,60000);
  }

  function renderAll() {
    renderTabs(); renderHeading(); renderTimeline(); renderNextStop();
    $("#travel-mode").value = state.mode;
    $("#mobile-mode").value = state.mode;
    applyTheme();
    if (state.map) {
      renderMap();
      calculateRoute(routeOriginForSelectedDay());
      fitMap();
    }
  }

  restoreState();
  bindEvents();
  initMap();
  renderAll();
  if ("serviceWorker" in navigator && location.protocol === "https:") { window.addEventListener("load",() => navigator.serviceWorker.register("./service-worker.js").catch(() => {}),{once:true}); }
  window.SPANIEL = {
    days: DAYS,
    recalculate: recalculateFromLocation,
    locate: startGps,
    selectDay: selectDay
  };
})();