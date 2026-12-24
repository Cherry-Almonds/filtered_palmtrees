import { EUROPE_TERRITORIES } from "./europe-map-data.js";
export const EUROPE84_CONTINENTS = {
  iceland: { name: "Iceland", bonus: 2 },
  "british-empire": { name: "British Empire", bonus: 3 },
  "western-europe": { name: "Western Europe", bonus: 4 },
  "south-western-europe": { name: "South Western Europe", bonus: 4 },
  "west-africa": { name: "West Africa", bonus: 6 },
  "north-africa": { name: "North Africa", bonus: 3 },
  orient: { name: "Orient", bonus: 6 },
  "south-eastern-europe": { name: "South Eastern Europe", bonus: 4 },
  alps: { name: "Dinaric Alps", bonus: 4 },
  "southern-europe": { name: "Southern Europe", bonus: 4 },
  "central-europe": { name: "Central Europe", bonus: 5 },
  "eastern-europe": { name: "Eastern Europe", bonus: 8 },
  "russian-empire": { name: "Russian Empire", bonus: 7 },
  scandinavia: { name: "Scandinavia", bonus: 3 },
};
export const EUROPE84_REGION_COLORS = {
  iceland: "#2ecc71", "british-empire": "#2471a3",
  "western-europe": "#229954", "south-western-europe": "#e67e22",
  "west-africa": "#8e44ad", "north-africa": "#5dade2",
  orient: "#a569bd", "south-eastern-europe": "#ca6f1e",
  alps: "#d35400", "southern-europe": "#e67e22",
  "central-europe": "#c0392b", "eastern-europe": "#17202a",
  "russian-empire": "#616a6b", scandinavia: "#5dade2",
};
const REGION_OF = {
  iceland: "iceland", ireland: "british-empire", britain: "british-empire",
  norway: "scandinavia", sweden: "scandinavia", finland: "scandinavia",
  denmark: "scandinavia", netherlands: "western-europe",
  "belgium-luxembourg": "western-europe", france: "western-europe",
  spain: "south-western-europe", portugal: "south-western-europe",
  germany: "central-europe", austria: "central-europe",
  czechoslovakia: "central-europe", poland: "eastern-europe",
  hungary: "central-europe", switzerland: "alps", italy: "southern-europe",
  yugoslavia: "alps", albania: "south-eastern-europe",
  greece: "south-eastern-europe", bulgaria: "south-eastern-europe",
  romania: "eastern-europe", estonia: "eastern-europe",
  latvia: "eastern-europe", lithuania: "eastern-europe",
  belarus: "eastern-europe", ukraine: "eastern-europe",
  moldova: "eastern-europe", "russia-north": "russian-empire",
  "russia-central": "russian-empire", "russia-south": "russian-empire",
  caucasus: "russian-empire", turkey: "orient", morocco: "west-africa",
  algeria: "west-africa", tunisia: "north-africa", libya: "north-africa",
  egypt: "north-africa", levant: "orient", iraq: "orient",
};
export const EUROPE84_TERRITORIES = {};
for (const [id, territory] of Object.entries(EUROPE_TERRITORIES)) {
  for (const suffix of ["a", "b"]) {
    const zoneId = `${id}-${suffix}`;
    EUROPE84_TERRITORIES[zoneId] = {
      name: `${territory.name} ${suffix.toUpperCase()}`,
      continent: REGION_OF[id] ?? "central-europe",
      x: 0, y: 0,
      neighbors: [
        `${id}-${suffix === "a" ? "b" : "a"}`,
        ...territory.neighbors.map((neighbor) => `${neighbor}-${suffix}`),
      ],
    };
  }
}
