import { EUROPE_ADJACENCY } from "./europe-map-shapes.js";
export const EUROPE_CONTINENTS = {
  "british-isles": { name: "British Isles", bonus: 2 },
  scandinavia: { name: "Scandinavia", bonus: 3 },
  "western-europe": { name: "Western Europe", bonus: 4 },
  "central-europe": { name: "Central Europe", bonus: 5 },
  "southern-europe": { name: "Southern Europe", bonus: 4 },
  "eastern-europe": { name: "Eastern Europe", bonus: 4 },
  ussr: { name: "USSR", bonus: 5 },
  mediterranean: { name: "Mediterranean", bonus: 5 },
};
export const EUROPE_REGION_COLORS = {
  "british-isles": "#2471a3", scandinavia: "#5dade2",
  "western-europe": "#229954", "central-europe": "#c0392b",
  "southern-europe": "#e67e22", "eastern-europe": "#8e44ad",
  ussr: "#922b21", mediterranean: "#b7950b",
};
const T = (name, continent) => ({ name, continent, x: 0, y: 0, neighbors: [] });
export const EUROPE_TERRITORIES = {
  iceland: T("Iceland", "british-isles"), ireland: T("Ireland", "british-isles"),
  britain: T("Britain", "british-isles"), norway: T("Norway", "scandinavia"),
  sweden: T("Sweden", "scandinavia"), finland: T("Finland", "scandinavia"),
  denmark: T("Denmark", "scandinavia"), netherlands: T("Netherlands", "western-europe"),
  "belgium-luxembourg": T("Belgium + Luxembourg", "western-europe"),
  france: T("France", "western-europe"), spain: T("Spain", "western-europe"),
  portugal: T("Portugal", "western-europe"), germany: T("Germany", "central-europe"),
  austria: T("Austria", "central-europe"), czechoslovakia: T("Czechoslovakia", "central-europe"),
  poland: T("Poland", "central-europe"), hungary: T("Hungary", "central-europe"),
  switzerland: T("Switzerland", "central-europe"), italy: T("Italy", "southern-europe"),
  yugoslavia: T("Yugoslavia", "southern-europe"), albania: T("Albania", "southern-europe"),
  greece: T("Greece", "southern-europe"), bulgaria: T("Bulgaria", "southern-europe"),
  romania: T("Romania", "southern-europe"), estonia: T("Estonia", "eastern-europe"),
  latvia: T("Latvia", "eastern-europe"), lithuania: T("Lithuania", "eastern-europe"),
  belarus: T("Belarus", "eastern-europe"), ukraine: T("Ukraine", "eastern-europe"),
  moldova: T("Moldova", "eastern-europe"), "russia-north": T("Russia North", "ussr"),
  "russia-central": T("Russia Central", "ussr"), "russia-south": T("Russia South", "ussr"),
  caucasus: T("Caucasus", "ussr"), turkey: T("Turkey", "mediterranean"),
  morocco: T("Morocco", "mediterranean"), algeria: T("Algeria", "mediterranean"),
  tunisia: T("Tunisia", "mediterranean"), libya: T("Libya", "mediterranean"),
  egypt: T("Egypt", "mediterranean"), levant: T("Levant", "mediterranean"),
  iraq: T("Iraq", "mediterranean"),
};
for (const [id, neighbors] of Object.entries(EUROPE_ADJACENCY)) {
  EUROPE_TERRITORIES[id].neighbors = neighbors;
}
// 1939 alignments: Axis, Allies, USSR, Neutral spheres for scenario setup.
export const EUROPE_1939_ALIGNMENT = {
  germany: "axis", austria: "axis", czechoslovakia: "axis", italy: "axis",
  albania: "axis", britain: "allies", france: "allies", poland: "allies",
  "russia-north": "ussr", "russia-central": "ussr", "russia-south": "ussr",
  caucasus: "ussr", belarus: "ussr", ukraine: "ussr",
};

// Requested sea routes.
for (const [a, b] of [
  ["greece", "egypt"], ["yugoslavia", "libya"],
  ["morocco", "spain"], ["algeria", "france"], ["tunisia", "italy"],
  ["iceland", "britain"], ["iceland", "ireland"],
  ["france", "britain"], ["netherlands", "britain"],
  ["turkey", "egypt"], ["levant", "egypt"],
]) {
  if (!EUROPE_TERRITORIES[a].neighbors.includes(b)) EUROPE_TERRITORIES[a].neighbors.push(b);
  if (!EUROPE_TERRITORIES[b].neighbors.includes(a)) EUROPE_TERRITORIES[b].neighbors.push(a);
}

// Sea route corrections: only West Africa to Southern Europe,
// South Eastern Europe to North Africa and Orient/Turkey.
for (const [a, b] of [["albania", "libya"], ["italy", "libya"], ["yugoslavia", "libya"], ["greece", "egypt"]]) {
  EUROPE_TERRITORIES[a].neighbors = EUROPE_TERRITORIES[a].neighbors.filter((n) => n !== b);
  EUROPE_TERRITORIES[b].neighbors = EUROPE_TERRITORIES[b].neighbors.filter((n) => n !== a);
}
for (const [a, b] of [["morocco", "italy"], ["greece", "libya"], ["greece", "turkey"]]) {
  if (!EUROPE_TERRITORIES[a].neighbors.includes(b)) EUROPE_TERRITORIES[a].neighbors.push(b);
  if (!EUROPE_TERRITORIES[b].neighbors.includes(a)) EUROPE_TERRITORIES[b].neighbors.push(a);
}
