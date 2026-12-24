import test from "node:test";
import assert from "node:assert/strict";
import { createGame } from "../js/game-state.js";
import { createRng, rollDice } from "../js/rng.js";
import { startTurn, validateState } from "../js/rules.js";
import {
  clearSave,
  loadFromStorage,
  parseSave,
  saveToStorage,
  serializeSave,
} from "../js/save.js";

function fakeStorage() {
  const data = new Map();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  };
}

function midGame() {
  const state = createGame({ playerNames: ["Red", "Blue", "Green"], seed: 42 });
  startTurn(state);
  state.territories.alaska.armies = 9;
  state.players[0].cards.push(state.deck.pop());
  state.capturedThisTurn = true;
  const rng = createRng(1042);
  rollDice(3, rng); // advance the sequence, as attacks would
  return { state, rng };
}

test("save round-trips state, cards, and phase", () => {
  const { state, rng } = midGame();
  const loaded = parseSave(serializeSave(state, rng));
  assert.deepEqual(loaded.state.territories, state.territories);
  assert.deepEqual(loaded.state.players, state.players);
  assert.equal(loaded.state.phase, state.phase);
  assert.equal(loaded.state.deck.length, state.deck.length);
  assert.equal(loaded.state.capturedThisTurn, true);
  validateState(loaded.state);
});

test("rng state resumes the dice sequence instead of repeating it", () => {
  const { state, rng } = midGame();
  const expected = [rollDice(3, rng), rollDice(3, rng)];

  const { rng: rng2 } = midGame();
  const loaded = parseSave(serializeSave(state, rng2));
  const resumed = createRng(1042, loaded.rngState);
  assert.deepEqual([rollDice(3, resumed), rollDice(3, resumed)], expected);

  // A fresh rng with the same seed would repeat earlier rolls.
  const fresh = createRng(1042);
  assert.notDeepEqual(rollDice(3, fresh), expected[0]);
});

test("storage save, load, and clear", () => {
  const storage = fakeStorage();
  assert.equal(loadFromStorage(storage), null);
  const { state, rng } = midGame();
  saveToStorage(storage, state, rng);
  const loaded = loadFromStorage(storage);
  assert.equal(loaded.state.turn, state.turn);
  clearSave(storage);
  assert.equal(loadFromStorage(storage), null);
});

test("invalid saves are rejected with readable errors", () => {
  assert.throws(() => parseSave("not json"), /not valid JSON/);
  assert.throws(
    () => parseSave(JSON.stringify({ version: 99, state: {} })),
    /Unsupported save version/
  );
  const { state, rng } = midGame();
  const broken = JSON.parse(serializeSave(state, rng));
  delete broken.state.territories.alaska;
  assert.throws(() => parseSave(JSON.stringify(broken)), /missing territories/);

  const badPhase = JSON.parse(serializeSave(state, rng));
  badPhase.state.phase = "dance";
  assert.throws(() => parseSave(JSON.stringify(badPhase)), /unknown phase/);

  const badCards = JSON.parse(serializeSave(state, rng));
  badCards.state.deck.pop();
  assert.throws(() => parseSave(JSON.stringify(badCards)), /Cards must total 44/);
});
