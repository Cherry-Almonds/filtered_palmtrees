import test from "node:test";
import assert from "node:assert/strict";
import { createGame } from "../js/game-state.js";
import { createRng } from "../js/rng.js";
import { attack, checkWinner, endTurn, startTurn, tradeCards } from "../js/rules.js";
import { parseSave, serializeSave } from "../js/save.js";

function freshGame() {
  const state = createGame({ playerNames: ["Red", "Blue", "Green"], seed: 42, aiCount: 2 });
  startTurn(state);
  return state;
}

test("stats track attacks, captures, and eliminations", () => {
  const state = freshGame();
  state.phase = "attack";
  state.currentPlayer = 0;
  for (const territory of Object.values(state.territories)) {
    if (territory.owner === 1) territory.owner = 2;
  }
  state.territories.alaska = { owner: 0, armies: 6 };
  state.territories.kamchatka = { owner: 1, armies: 1 };
  const result = attack(state, "alaska", "kamchatka", 1, createRng(1),
                        { attacker: [6], defender: [1] });
  assert.equal(result.eliminatedPlayer, 1);
  assert.equal(state.stats[0].attacks, 1);
  assert.equal(state.stats[0].captures, 1);
  assert.equal(state.stats[0].eliminations, 1);
  assert.deepEqual(state.lastElimination, { playerId: 1, byPlayerId: 0, turn: 1 });
});

test("stats track sets traded and cards earned", () => {
  const state = freshGame();
  state.currentPlayer = 0;
  state.phase = "reinforce";
  const infantry = state.deck.filter((card) => card.type === "infantry").slice(0, 3);
  for (const card of infantry) {
    state.deck.splice(state.deck.indexOf(card), 1);
    state.players[0].cards.push(card);
  }
  tradeCards(state, infantry.map((card) => card.id));
  assert.equal(state.stats[0].setsTraded, 1);

  state.phase = "fortify";
  state.capturedThisTurn = true;
  endTurn(state, createRng(1));
  assert.equal(state.stats[0].cardsEarned, 1);
});

test("winner is set when one player owns every territory", () => {
  const state = freshGame();
  for (const territory of Object.values(state.territories)) {
    territory.owner = 2;
  }
  assert.equal(checkWinner(state), 2);
  assert.equal(state.winner, 2);
  assert.equal(state.phase, "gameOver");
});

test("old saves without stats or isAI are backfilled", () => {
  const state = freshGame();
  const rng = createRng(1042);
  const data = JSON.parse(serializeSave(state, rng));
  delete data.state.stats;
  delete data.state.lastElimination;
  for (const player of data.state.players) delete player.isAI;
  const loaded = parseSave(JSON.stringify(data));
  assert.equal(loaded.state.stats.length, 3);
  assert.equal(loaded.state.stats[0].captures, 0);
  assert.equal(loaded.state.lastElimination, null);
  assert.deepEqual(loaded.state.players.map((player) => player.isAI),
                   [false, false, false]);
});
