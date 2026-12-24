import { US_CONTINENTS, US_TERRITORIES } from "./us-map-data.js";
import { EUROPE_CONTINENTS, EUROPE_TERRITORIES } from "./europe-map-data.js";
import { EUROPE84_CONTINENTS, EUROPE84_TERRITORIES } from "./europe84-map-data.js";

// Classic 42-territory structure, original coordinates/layout.
// Adjacency is data, not drawing code, so it can be tested directly.

export let CONTINENTS = {
  "north-america": { name: "North America", bonus: 5 },
  "south-america": { name: "South America", bonus: 2 },
  europe: { name: "Europe", bonus: 5 },
  africa: { name: "Africa", bonus: 3 },
  asia: { name: "Asia", bonus: 7 },
  australia: { name: "Australia", bonus: 2 },
};

// x/y are positions in a 1000 x 620 SVG viewBox.
export let TERRITORIES = {
  alaska: { name: "Alaska", continent: "north-america", x: 70, y: 95, neighbors: ["northwest-territory", "alberta", "kamchatka"] },
  "northwest-territory": { name: "Northwest Territory", continent: "north-america", x: 165, y: 85, neighbors: ["alaska", "alberta", "ontario", "greenland"] },
  alberta: { name: "Alberta", continent: "north-america", x: 150, y: 155, neighbors: ["alaska", "northwest-territory", "ontario", "western-united-states"] },
  ontario: { name: "Ontario", continent: "north-america", x: 235, y: 150, neighbors: ["alberta", "northwest-territory", "greenland", "quebec", "eastern-united-states", "western-united-states"] },
  quebec: { name: "Quebec", continent: "north-america", x: 305, y: 145, neighbors: ["ontario", "greenland", "eastern-united-states"] },
  greenland: { name: "Greenland", continent: "north-america", x: 345, y: 70, neighbors: ["northwest-territory", "ontario", "quebec", "iceland"] },
  "western-united-states": { name: "Western United States", continent: "north-america", x: 165, y: 225, neighbors: ["alberta", "ontario", "eastern-united-states", "central-america"] },
  "eastern-united-states": { name: "Eastern United States", continent: "north-america", x: 255, y: 230, neighbors: ["central-america", "western-united-states", "ontario", "quebec"] },
  "central-america": { name: "Central America", continent: "north-america", x: 190, y: 300, neighbors: ["western-united-states", "eastern-united-states", "venezuela"] },

  venezuela: { name: "Venezuela", continent: "south-america", x: 250, y: 360, neighbors: ["central-america", "brazil", "peru"] },
  peru: { name: "Peru", continent: "south-america", x: 245, y: 440, neighbors: ["venezuela", "brazil", "argentina"] },
  brazil: { name: "Brazil", continent: "south-america", x: 330, y: 425, neighbors: ["venezuela", "peru", "argentina", "north-africa"] },
  argentina: { name: "Argentina", continent: "south-america", x: 270, y: 530, neighbors: ["peru", "brazil"] },

  iceland: { name: "Iceland", continent: "europe", x: 425, y: 95, neighbors: ["greenland", "great-britain", "scandinavia"] },
  "great-britain": { name: "Great Britain", continent: "europe", x: 445, y: 165, neighbors: ["iceland", "scandinavia", "northern-europe", "western-europe"] },
  scandinavia: { name: "Scandinavia", continent: "europe", x: 520, y: 110, neighbors: ["iceland", "great-britain", "northern-europe", "ukraine"] },
  "northern-europe": { name: "Northern Europe", continent: "europe", x: 520, y: 185, neighbors: ["great-britain", "scandinavia", "ukraine", "southern-europe", "western-europe"] },
  "western-europe": { name: "Western Europe", continent: "europe", x: 455, y: 240, neighbors: ["great-britain", "northern-europe", "southern-europe", "north-africa"] },
  "southern-europe": { name: "Southern Europe", continent: "europe", x: 540, y: 250, neighbors: ["western-europe", "northern-europe", "ukraine", "middle-east", "egypt", "north-africa"] },
  ukraine: { name: "Ukraine", continent: "europe", x: 610, y: 165, neighbors: ["scandinavia", "northern-europe", "southern-europe", "ural", "afghanistan", "middle-east"] },

  "north-africa": { name: "North Africa", continent: "africa", x: 470, y: 345, neighbors: ["brazil", "western-europe", "southern-europe", "egypt", "east-africa", "congo"] },
  egypt: { name: "Egypt", continent: "africa", x: 565, y: 330, neighbors: ["north-africa", "southern-europe", "middle-east", "east-africa"] },
  congo: { name: "Congo", continent: "africa", x: 525, y: 445, neighbors: ["north-africa", "east-africa", "south-africa"] },
  "east-africa": { name: "East Africa", continent: "africa", x: 600, y: 430, neighbors: ["egypt", "north-africa", "congo", "south-africa", "madagascar", "middle-east"] },
  "south-africa": { name: "South Africa", continent: "africa", x: 545, y: 535, neighbors: ["congo", "east-africa", "madagascar"] },
  madagascar: { name: "Madagascar", continent: "africa", x: 640, y: 525, neighbors: ["east-africa", "south-africa"] },

  ural: { name: "Ural", continent: "asia", x: 675, y: 130, neighbors: ["ukraine", "siberia", "china", "afghanistan"] },
  afghanistan: { name: "Afghanistan", continent: "asia", x: 665, y: 220, neighbors: ["ukraine", "ural", "china", "india", "middle-east"] },
  "middle-east": { name: "Middle East", continent: "asia", x: 625, y: 295, neighbors: ["southern-europe", "ukraine", "afghanistan", "india", "east-africa", "egypt"] },
  india: { name: "India", continent: "asia", x: 715, y: 315, neighbors: ["middle-east", "afghanistan", "china", "siam"] },
  siam: { name: "Siam", continent: "asia", x: 785, y: 345, neighbors: ["india", "china", "indonesia"] },
  china: { name: "China", continent: "asia", x: 770, y: 245, neighbors: ["afghanistan", "ural", "siberia", "mongolia", "siam", "india"] },
  siberia: { name: "Siberia", continent: "asia", x: 745, y: 105, neighbors: ["ural", "yakutsk", "irkutsk", "mongolia", "china"] },
  yakutsk: { name: "Yakutsk", continent: "asia", x: 825, y: 85, neighbors: ["siberia", "irkutsk", "kamchatka"] },
  irkutsk: { name: "Irkutsk", continent: "asia", x: 820, y: 155, neighbors: ["siberia", "yakutsk", "kamchatka", "mongolia"] },
  mongolia: { name: "Mongolia", continent: "asia", x: 820, y: 215, neighbors: ["siberia", "irkutsk", "kamchatka", "japan", "china"] },
  kamchatka: { name: "Kamchatka", continent: "asia", x: 905, y: 105, neighbors: ["yakutsk", "irkutsk", "mongolia", "japan", "alaska"] },
  japan: { name: "Japan", continent: "asia", x: 905, y: 215, neighbors: ["kamchatka", "mongolia"] },

  indonesia: { name: "Indonesia", continent: "australia", x: 815, y: 440, neighbors: ["siam", "new-guinea", "western-australia"] },
  "new-guinea": { name: "New Guinea", continent: "australia", x: 910, y: 435, neighbors: ["indonesia", "western-australia", "eastern-australia"] },
  "western-australia": { name: "Western Australia", continent: "australia", x: 840, y: 535, neighbors: ["indonesia", "new-guinea", "eastern-australia"] },
  "eastern-australia": { name: "Eastern Australia", continent: "australia", x: 930, y: 530, neighbors: ["western-australia", "new-guinea"] },
};

export let TERRITORY_IDS = Object.keys(TERRITORIES);
export let ACTIVE_MAP_ID = "world";
const WORLD_CONTINENTS = CONTINENTS;
const WORLD_TERRITORIES = TERRITORIES;
export function setMap(mapId = "world") {
  ACTIVE_MAP_ID = ["us", "europe", "europe84"].includes(mapId) ? mapId : "world";
  CONTINENTS = ACTIVE_MAP_ID === "us" ? US_CONTINENTS
    : ACTIVE_MAP_ID === "europe" ? EUROPE_CONTINENTS
    : ACTIVE_MAP_ID === "europe84" ? EUROPE84_CONTINENTS : WORLD_CONTINENTS;
  TERRITORIES = ACTIVE_MAP_ID === "us" ? US_TERRITORIES
    : ACTIVE_MAP_ID === "europe" ? EUROPE_TERRITORIES
    : ACTIVE_MAP_ID === "europe84" ? EUROPE84_TERRITORIES : WORLD_TERRITORIES;
  TERRITORY_IDS = Object.keys(TERRITORIES);
  return ACTIVE_MAP_ID;
}

export function territoriesInContinent(continentId) {
  return TERRITORY_IDS.filter((id) => TERRITORIES[id].continent === continentId);
}
