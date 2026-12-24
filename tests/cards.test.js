import test from "node:test";
import assert from "node:assert/strict";
import { createDeck } from "../js/cards.js";
import { createGame } from "../js/game-state.js";
import { createRng } from "../js/rng.js";
import {
  attack,
  drawCard,
  endTurn,
  findCardSets,
  isValidCardSet,
  placeReinforcement,
  startTurn,
  tradeCards,
  validateState,
} from "../js/rules.js";

function freshGame() {
  const state = createGame({ playerNames: ["Red", "Blue", "Green"], seed: 42 });
  startTurn(state);
  return state;
}

function takeCards(state, playerId, ids) {
  const cards = ids.map((id) => {
    const index = state.deck.findIndex((card) => card.id === id);
    assert.notEqual(index, -1, `card in deck: ${id}`);
    return state.deck.splice(index, 1)[0];
  });
  state.players[playerId].cards.push(...cards);
  return cards;
}

test("deck has 44 cards: 14 of each type, 2 wilds, one per territory", () => {
  const deck = createDeck(createRng(7));
  assert.equal(deck.length, 44);
  for (const type of ["infantry", "cavalry", "artillery"]) {
    assert.equal(deck.filter((card) => card.type === type).length, 14);
  }
  assert.equal(deck.filter((card) => card.type === "wild").length, 2);
  const territoryIds = deck.map((card) => card.territoryId).filter(Boolean);
  assert.equal(new Set(territoryIds).size, 42);
  assert.equal(new Set(deck.map((card) => card.id)).size, 44);
});

test("valid sets: three of a kind, one of each, wild fills either", () => {
  const card = (type) => ({ id: type + Math.random(), territoryId: null, type });
  assert.equal(isValidCardSet([card("infantry"), card("infantry"), card("infantry")]), true);
  assert.equal(isValidCardSet([card("infantry"), card("cavalry"), card("artillery")]), true);
  assert.equal(isValidCardSet([card("infantry"), card("infantry"), card("wild")]), true);
  assert.equal(isValidCardSet([card("infantry"), card("cavalry"), card("wild")]), true);
  assert.equal(isValidCardSet([card("infantry"), card("infantry"), card("cavalry")]), false);
  assert.equal(isValidCardSet([card("infantry"), card("bogus"), card("wild")]), false);
});

test("trading a set adds escalating armies and discards the cards", () => {
  const state = freshGame();
  state.currentPlayer = 0;
  state.phase = "reinforce";
  const before = state.reinforcements;
  // First three infantry cards in deck order are a valid set.
  const infantry = state.deck.filter((card) => card.type === "infantry").slice(0, 3);
  takeCards(state, 0, infantry.map((card) => card.id));
  const result = tradeCards(state, infantry.map((card) => card.id));
  assert.equal(result.armies, 4);
  assert.equal(result.nextTradeValue, 6);
  assert.equal(state.reinforcements, before + 4);
  assert.equal(state.players[0].cards.length, 0);
  assert.equal(state.discard.length, 3);
  validateState(state);
});

test("territory bonus adds 2 on one owned traded territory only", () => {
  const state = freshGame();
  state.currentPlayer = 0;
  state.phase = "reinforce";
  const owned = Object.keys(state.territories).filter(
    (id) => state.territories[id].owner === 0
  );
  // Build a set from cards of two owned territories plus a wild.
  takeCards(state, 0, [`card-${owned[0]}`, `card-${owned[1]}`, "card-wild-1"]);
  const armiesBefore = owned.map((id) => state.territories[id].armies);
  const result = tradeCards(state, [`card-${owned[0]}`, `card-${owned[1]}`, "card-wild-1"]);
  assert.equal(result.bonusTerritory, owned[0]);
  assert.equal(state.territories[owned[0]].armies, armiesBefore[0] + 2);
  assert.equal(state.territories[owned[1]].armies, armiesBefore[1]);
});

test("invalid trade is rejected without changing the hand", () => {
  const state = freshGame();
  state.currentPlayer = 0;
  state.phase = "reinforce";
  const infantry = state.deck.filter((card) => card.type === "infantry").slice(0, 2);
  const cavalry = state.deck.filter((card) => card.type === "cavalry").slice(0, 1);
  const ids = [...infantry, ...cavalry].map((card) => card.id);
  takeCards(state, 0, ids);
  assert.throws(() => tradeCards(state, ids), /Not a valid set/);
  assert.equal(state.players[0].cards.length, 3);
  assert.equal(state.discard.length, 0);
});

test("5 or more cards forces a trade before placing armies", () => {
  const state = freshGame();
  state.currentPlayer = 0;
  state.phase = "reinforce";
  takeCards(state, 0, state.deck.slice(0, 5).map((card) => card.id));
  const owned = Object.keys(state.territories).find(
    (id) => state.territories[id].owner === 0
  );
  assert.throws(() => placeReinforcement(state, owned, 1), /trade a set/);
  const [set] = findCardSets(state.players[0].cards);
  assert.ok(set, "any 5-card hand contains a valid set");
  tradeCards(state, set);
  assert.equal(state.players[0].cards.length, 2);
  placeReinforcement(state, owned, 1); // no longer blocked
});

test("end of turn draws a card only if a territory was captured", () => {
  const state = freshGame();
  state.currentPlayer = 0;
  state.phase = "fortify";
  state.capturedThisTurn = false;
  endTurn(state, createRng(1));
  assert.equal(state.lastCardDrawn, null);
  assert.equal(state.players[0].cards.length, 0);

  state.currentPlayer = 0;
  state.phase = "fortify";
  state.capturedThisTurn = true;
  const deckBefore = state.deck.length;
  endTurn(state, createRng(1));
  assert.ok(state.lastCardDrawn);
  assert.equal(state.players[0].cards.length, 1);
  assert.equal(state.deck.length, deckBefore - 1);
  validateState(state);
});

test("elimination transfers cards and 6+ cards blocks attacking", () => {
  const state = freshGame();
  state.phase = "attack";
  state.currentPlayer = 0;
  // Blue holds only Kamchatka; Red attacks it from Alaska.
  for (const territory of Object.values(state.territories)) {
    if (territory.owner === 1) territory.owner = 2;
  }
  state.territories.alaska = { owner: 0, armies: 6 };
  state.territories.kamchatka = { owner: 1, armies: 1 };
  takeCards(state, 1, state.deck.slice(0, 4).map((card) => card.id));
  takeCards(state, 0, state.deck.slice(0, 3).map((card) => card.id));

  const result = attack(state, "alaska", "kamchatka", 1, createRng(1),
                        { attacker: [6], defender: [1] });
  assert.equal(result.eliminatedPlayer, 1);
  assert.equal(result.transferredCards, 4);
  assert.equal(state.players[1].alive, false);
  assert.equal(state.players[1].cards.length, 0);
  assert.equal(state.players[0].cards.length, 7);
  validateState(state);

  // Holding 7 cards: must trade down before attacking again.
  state.territories.alaska.armies = 6;
  assert.throws(
    () => attack(state, "alaska", "kamchatka", 1, createRng(1)),
    /6 or more cards/
  );
  // Forced trade is allowed mid-attack-phase.
  const [set] = findCardSets(state.players[0].cards);
  tradeCards(state, set);
  assert.equal(state.players[0].cards.length, 4);
  validateState(state);
});

test("empty deck reshuffles the discard pile", () => {
  const state = freshGame();
  state.discard = state.deck.splice(0, 5);
  state.deck = [];
  const card = drawCard(state, 0, createRng(3));
  assert.ok(card);
  assert.equal(state.players[0].cards.length, 1);
  assert.equal(state.deck.length, 4);
  assert.equal(state.discard.length, 0);
});
