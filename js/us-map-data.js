// Continental United States map: 42 grouped territories, 9 regions.
// Original grouped layout; adjacency derived from shared state borders
// in Natural Earth public-domain geometry. No copied map artwork.
import { US_ADJACENCY } from "./us-map-shapes.js";
export const US_REGION_COLORS = {
  "new-england": "#27ae60", "mid-atlantic": "#8e44ad",
  "pacific-coast": "#e91e63", midwest: "#f1c40f", southeast: "#9b59b6",
  appalachian: "#2c3e50", rockies: "#16a085", southwest: "#e67e22",
  heartland: "#00acc1",
};
export const US_CONTINENTS = {
  "new-england": { name: "New England", bonus: 1 },
  "mid-atlantic": { name: "Mid-Atlantic", bonus: 2 },
  "pacific-coast": { name: "Pacific Coast", bonus: 2 },
  midwest: { name: "Midwest", bonus: 3 },
  southeast: { name: "Southeast", bonus: 3 },
  appalachian: { name: "Appalachian Highlands", bonus: 4 },
  rockies: { name: "Rocky Mountains", bonus: 4 },
  southwest: { name: "Southwest", bonus: 4 },
  heartland: { name: "Heartland", bonus: 5 },
};

// x/y anchors in 1200x620 viewBox, roughly geographic.
export const US_TERRITORIES = {
  maine: { name: "Maine", continent: "new-england", x: 1120, y: 105, neighbors: ["new-hampshire-vermont"] },
  "new-hampshire-vermont": { name: "New Hampshire + Vermont", continent: "new-england", x: 1065, y: 145, neighbors: ["maine", "massachusetts", "new-york"] },
  massachusetts: { name: "Massachusetts + Rhode Island + Connecticut", continent: "new-england", x: 1075, y: 205, neighbors: ["new-hampshire-vermont", "new-york", "new-jersey-delaware-maryland"] },
  "new-york": { name: "New York", continent: "mid-atlantic", x: 1015, y: 185, neighbors: ["new-hampshire-vermont", "massachusetts", "pennsylvania", "new-jersey-delaware-maryland"] },
  pennsylvania: { name: "Pennsylvania", continent: "mid-atlantic", x: 985, y: 245, neighbors: ["new-york", "new-jersey-delaware-maryland", "ohio", "virginia-west-virginia"] },
  "new-jersey-delaware-maryland": { name: "New Jersey + Delaware + Maryland", continent: "mid-atlantic", x: 1035, y: 275, neighbors: ["massachusetts", "new-york", "pennsylvania", "virginia-west-virginia"] },
  washington: { name: "Washington", continent: "pacific-coast", x: 95, y: 105, neighbors: ["oregon", "idaho"] },
  oregon: { name: "Oregon", continent: "pacific-coast", x: 95, y: 185, neighbors: ["washington", "california", "idaho", "nevada"] },
  california: { name: "California", continent: "pacific-coast", x: 105, y: 320, neighbors: ["oregon", "nevada", "arizona"] },
  michigan: { name: "Michigan", continent: "midwest", x: 845, y: 175, neighbors: ["wisconsin", "illinois", "indiana", "ohio"] },
  wisconsin: { name: "Wisconsin", continent: "midwest", x: 760, y: 165, neighbors: ["michigan", "minnesota", "iowa", "illinois"] },
  minnesota: { name: "Minnesota", continent: "midwest", x: 665, y: 145, neighbors: ["wisconsin", "iowa", "north-dakota", "south-dakota"] },
  iowa: { name: "Iowa", continent: "midwest", x: 665, y: 245, neighbors: ["minnesota", "wisconsin", "illinois", "missouri", "nebraska", "south-dakota"] },
  illinois: { name: "Illinois", continent: "midwest", x: 765, y: 285, neighbors: ["wisconsin", "michigan", "indiana", "kentucky", "missouri", "iowa"] },
  indiana: { name: "Indiana", continent: "midwest", x: 835, y: 285, neighbors: ["michigan", "illinois", "ohio", "kentucky"] },
  ohio: { name: "Ohio", continent: "midwest", x: 905, y: 275, neighbors: ["michigan", "indiana", "pennsylvania", "virginia-west-virginia", "kentucky"] },
  florida: { name: "Florida", continent: "southeast", x: 925, y: 545, neighbors: ["georgia", "alabama"] },
  georgia: { name: "Georgia", continent: "southeast", x: 880, y: 445, neighbors: ["florida", "alabama", "south-carolina", "north-carolina", "tennessee"] },
  alabama: { name: "Alabama", continent: "southeast", x: 800, y: 445, neighbors: ["florida", "georgia", "mississippi", "tennessee"] },
  mississippi: { name: "Mississippi", continent: "southeast", x: 725, y: 445, neighbors: ["alabama", "louisiana", "arkansas", "tennessee"] },
  louisiana: { name: "Louisiana", continent: "southeast", x: 660, y: 485, neighbors: ["mississippi", "arkansas", "texas"] },
  "south-carolina": { name: "South Carolina", continent: "southeast", x: 955, y: 405, neighbors: ["georgia", "north-carolina"] },
  "virginia-west-virginia": { name: "Virginia + West Virginia", continent: "appalachian", x: 955, y: 325, neighbors: ["pennsylvania", "new-jersey-delaware-maryland", "ohio", "kentucky", "tennessee", "north-carolina"] },
  "north-carolina": { name: "North Carolina", continent: "appalachian", x: 965, y: 375, neighbors: ["virginia-west-virginia", "south-carolina", "georgia", "tennessee"] },
  tennessee: { name: "Tennessee", continent: "appalachian", x: 815, y: 375, neighbors: ["kentucky", "virginia-west-virginia", "north-carolina", "georgia", "alabama", "mississippi", "arkansas", "missouri"] },
  kentucky: { name: "Kentucky", continent: "appalachian", x: 825, y: 335, neighbors: ["illinois", "indiana", "ohio", "virginia-west-virginia", "tennessee", "missouri"] },
  montana: { name: "Montana", continent: "rockies", x: 285, y: 125, neighbors: ["idaho", "wyoming", "north-dakota", "south-dakota"] },
  idaho: { name: "Idaho", continent: "rockies", x: 185, y: 175, neighbors: ["washington", "oregon", "nevada", "utah", "wyoming", "montana"] },
  wyoming: { name: "Wyoming", continent: "rockies", x: 315, y: 225, neighbors: ["montana", "idaho", "utah", "colorado", "nebraska", "south-dakota"] },
  colorado: { name: "Colorado", continent: "rockies", x: 365, y: 335, neighbors: ["wyoming", "utah", "arizona", "new-mexico", "oklahoma", "kansas", "nebraska"] },
  utah: { name: "Utah", continent: "rockies", x: 235, y: 305, neighbors: ["idaho", "nevada", "arizona", "colorado", "wyoming"] },
  nevada: { name: "Nevada", continent: "rockies", x: 165, y: 285, neighbors: ["oregon", "california", "arizona", "utah", "idaho"] },
  arizona: { name: "Arizona", continent: "southwest", x: 235, y: 405, neighbors: ["california", "nevada", "utah", "colorado", "new-mexico"] },
  "new-mexico": { name: "New Mexico", continent: "southwest", x: 365, y: 435, neighbors: ["arizona", "colorado", "oklahoma", "texas"] },
  texas: { name: "Texas", continent: "southwest", x: 505, y: 485, neighbors: ["new-mexico", "oklahoma", "arkansas", "louisiana"] },
  oklahoma: { name: "Oklahoma", continent: "southwest", x: 545, y: 405, neighbors: ["colorado", "kansas", "missouri", "arkansas", "texas", "new-mexico"] },
  "north-dakota": { name: "North Dakota", continent: "heartland", x: 545, y: 125, neighbors: ["montana", "south-dakota", "minnesota"] },
  "south-dakota": { name: "South Dakota", continent: "heartland", x: 545, y: 195, neighbors: ["north-dakota", "montana", "wyoming", "nebraska", "iowa", "minnesota"] },
  nebraska: { name: "Nebraska", continent: "heartland", x: 545, y: 275, neighbors: ["south-dakota", "wyoming", "colorado", "kansas", "missouri", "iowa"] },
  kansas: { name: "Kansas", continent: "heartland", x: 575, y: 345, neighbors: ["nebraska", "colorado", "oklahoma", "missouri"] },
  missouri: { name: "Missouri", continent: "heartland", x: 675, y: 345, neighbors: ["iowa", "illinois", "kentucky", "tennessee", "arkansas", "oklahoma", "kansas", "nebraska"] },
  arkansas: { name: "Arkansas", continent: "heartland", x: 685, y: 425, neighbors: ["missouri", "tennessee", "mississippi", "louisiana", "texas", "oklahoma"] },
};

for (const [id, neighbors] of Object.entries(US_ADJACENCY)) {
  US_TERRITORIES[id].neighbors = neighbors;
}

// Coastal sea route: North Carolina <-> Maine.
US_TERRITORIES["north-carolina"].neighbors.push("maine");
US_TERRITORIES.maine.neighbors.push("north-carolina");

// Contiguous state-border additions.
for (const [a, b] of [
  ["california", "nevada"], ["california", "arizona"], ["california", "oregon"],
  ["north-carolina", "virginia-west-virginia"], ["north-carolina", "tennessee"],
  ["north-carolina", "south-carolina"], ["north-carolina", "georgia"],
  ["nevada", "utah"], ["utah", "colorado"], ["colorado", "kansas"],
  ["kansas", "missouri"], ["missouri", "illinois"],
]) {
  if (US_TERRITORIES[a] && US_TERRITORIES[b]) {
    if (!US_TERRITORIES[a].neighbors.includes(b)) US_TERRITORIES[a].neighbors.push(b);
    if (!US_TERRITORIES[b].neighbors.includes(a)) US_TERRITORIES[b].neighbors.push(a);
  }
}
