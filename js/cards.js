import { TERRITORY_IDS } from "./map-data.js";
import { shuffle } from "./rng.js";

export const CARD_TYPES = ["infantry", "cavalry", "artillery", "wild"];

// 44-card deck: one card per territory, types split evenly
// (14 infantry / 14 cavalry / 14 artillery), plus 2 wilds.
export function createDeck(rng) {
  const types = ["infantry", "cavalry", "artillery"];
  const deck = TERRITORY_IDS.slice(0, 42).map((territoryId, index) => ({
    id: `card-${territoryId}`,
    territoryId,
    type: types[index % 3],
  }));
  deck.push({ id: "card-wild-1", territoryId: null, type: "wild" });
  deck.push({ id: "card-wild-2", territoryId: null, type: "wild" });
  return shuffle(deck, rng);
}

export function cardLabel(card, territoryName) {
  if (card.type === "wild") return "Wild";
  return `${territoryName} (${card.type})`;
}
