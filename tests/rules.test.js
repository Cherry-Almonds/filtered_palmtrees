import test from "node:test";
import assert from "node:assert/strict";
import { createGame } from "../js/game-state.js";
import { createRng } from "../js/rng.js";
import {
  attack,
  calculateReinforcements,
  cardTradeValue,
  endTurn,
  fortify,
  hasFortifyPath,
  isValidCardSet,
  placeReinforcement,
  startTurn,
  validateState,
} from "../js/rules.js";

function freshGame() {
  const state = createGame({ playerNames: ["Red", "Blue", "Green"], seed: 42 });
  validateState(state);
  return state;
}

test("setup deals all territories and starting armies", () => {
  const state = freshGame();
  const totalArmies = Object.values(state.territories).reduce((sum, t) => sum + t.armies, 0);
  assert.equal(Object.keys(state.territories).length, 42);
  assert.equal(totalArmies, 35 * 3 + 0 + 2 + 4);
});

test("same seed gives same setup", () => {
  assert.deepEqual(freshGame().territories, freshGame().territories);
});

test("reinforcements are at least 3", () => {
  const state = freshGame();
  for (const id of Object.keys(state.territories)) state.territories[id].owner = 1;
  state.territories.alaska.owner = 0;
  assert.equal(calculateReinforcements(state, 0), 3);
});

test("continent bonus is added", () => {
  const state = freshGame();
  for (const id of Object.keys(state.territories)) state.territories[id].owner = 1;
  for (const id of ["indonesia", "new-guinea", "western-australia", "eastern-australia"]) {
    state.territories[id].owner = 0;
  }
  // max(3, floor(4/3)) + Australia bonus 2
  assert.equal(calculateReinforcements(state, 0), 5);
});

test("placing reinforcements moves to attack phase when done", () => {
  const state = freshGame();
  startTurn(state);
  const own = Object.keys(state.territories).find((id) => state.territories[id].owner === 0);
  const before = state.territories[own].armies;
  placeReinforcement(state, own, state.reinforcements);
  assert.ok(state.territories[own].armies > before);
  assert.equal(state.phase, "attack");
  validateState(state);
});

test("dice combat: ties go to defender, capture moves armies in", () => {
  const state = freshGame();
  state.phase = "attack";
  state.currentPlayer = 0;
  state.territories.alaska = { owner: 0, armies: 5 };
  state.territories.kamchatka = { owner: 1, armies: 1 };
  const result = attack(state, "alaska", "kamchatka", 2, createRng(1), {
    attacker: [6, 6],
    defender: [6],
  });
  // 6 vs 6 is a tie, so attacker loses 1 and does not capture.
  assert.equal(result.attackerLosses, 1);
  assert.equal(result.captured, false);

  state.territories.alaska.armies = 5;
  state.territories.kamchatka = { owner: 1, armies: 1 };
  const capture = attack(state, "alaska", "kamchatka", 2, createRng(1), {
    attacker: [6, 1],
    defender: [5],
  });
  assert.equal(capture.captured, true);
  assert.equal(state.territories.kamchatka.owner, 0);
  assert.ok(state.territories.kamchatka.armies >= 1);
  assert.ok(state.territories.alaska.armies >= 1);
  validateState(state);
});

test("illegal attacks are rejected", () => {
  const state = freshGame();
  state.phase = "attack";
  state.territories.alaska = { owner: 0, armies: 5 };
  state.territories.brazil = { owner: 1, armies: 3 };
  assert.throws(() => attack(state, "alaska", "brazil", 1, createRng(1)), /border/);
});

test("fortify requires a connected path through own territories", () => {
  const state = freshGame();
  state.phase = "fortify";
  state.currentPlayer = 0;
  state.territories.alaska = { owner: 0, armies: 5 };
  state.territories.alberta = { owner: 0, armies: 1 };
  state.territories.ontario = { owner: 0, armies: 1 };
  assert.equal(hasFortifyPath(state, "alaska", "ontario"), true);
  fortify(state, "alaska", "ontario", 3);
  assert.equal(state.territories.alaska.armies, 2);
  assert.equal(state.territories.ontario.armies, 4);

  state.territories.alberta.owner = 1;
  state.territories["northwest-territory"].owner = 1;
  assert.equal(hasFortifyPath(state, "alaska", "ontario"), false);
});

test("card sets and escalating trade values", () => {
  assert.equal(isValidCardSet([{ type: "infantry" }, { type: "infantry" }, { type: "infantry" }]), true);
  assert.equal(isValidCardSet([{ type: "infantry" }, { type: "cavalry" }, { type: "artillery" }]), true);
  assert.equal(isValidCardSet([{ type: "infantry" }, { type: "infantry" }, { type: "cavalry" }]), false);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map(cardTradeValue), [4, 6, 8, 10, 12, 15, 20]);
});

test("fortify is once per turn and cannot target itself", () => {
  const state = freshGame();
  state.phase = "fortify";
  state.currentPlayer = 0;
  state.fortifiedThisTurn = false;
  state.territories.alaska = { owner: 0, armies: 5 };
  state.territories.alberta = { owner: 0, armies: 1 };
  assert.throws(() => fortify(state, "alaska", "alaska", 1), /different territory/);
  fortify(state, "alaska", "alberta", 2);
  assert.throws(() => fortify(state, "alaska", "alberta", 1), /already fortified/);
});

test("end turn is blocked until the fortify phase", () => {
  const state = freshGame();
  startTurn(state);
  assert.equal(state.phase, "reinforce");
  assert.throws(() => endTurn(state), /before ending your turn/);
  state.phase = "attack";
  assert.throws(() => endTurn(state), /before ending your turn/);
  state.phase = "fortify";
  endTurn(state);
  assert.equal(state.currentPlayer, 1);
  assert.equal(state.phase, "reinforce");
  assert.equal(state.fortifiedThisTurn, false);
});

test("capture move count is chosen and validated before mutation", () => {
  const state = freshGame();
  state.phase = "attack";
  state.currentPlayer = 0;
  state.territories.alaska = { owner: 0, armies: 6 };
  state.territories.kamchatka = { owner: 1, armies: 1 };
  assert.throws(
    () => attack(state, "alaska", "kamchatka", 1, createRng(1),
                 { attacker: [6], defender: [1] }, 99),
    /Move 1 to 5 armies/
  );
  // Failed validation must not have applied the attack.
  assert.equal(state.territories.alaska.armies, 6);
  assert.equal(state.territories.kamchatka.owner, 1);
  assert.equal(state.territories.kamchatka.armies, 1);

  const result = attack(state, "alaska", "kamchatka", 1, createRng(1),
                        { attacker: [6], defender: [1] }, 4);
  assert.equal(result.captured, true);
  assert.equal(result.movedArmies, 4);
  assert.equal(state.territories.alaska.armies, 2);
  assert.equal(state.territories.kamchatka.armies, 4);
  validateState(state);
});

test("defender dice choice and capture move confirmation", async () => {
  const { attack, confirmCaptureMove, reinforcementBreakdown } =
    await import("../js/rules.js");
  const state = createGame({ playerNames: ["Red", "Blue"], seed: 5, aiCount: 0 });
  for (const territory of Object.values(state.territories)) {
    territory.owner = 0;
    territory.armies = 1;
  }
  state.territories["alaska"].armies = 10;
  state.territories["kamchatka"].owner = 1;
  state.territories["japan"].owner = 1;
  state.territories["kamchatka"].armies = 2;
  state.phase = "attack";
  const result = attack(state, "alaska", "kamchatka", 3, createRng(1),
                        { attacker: [6, 6, 6], defender: [1] }, null,
                        { defenderDice: 1 });
  assert.equal(result.defenderRolls.length, 1);
  assert.equal(result.captured, false);
  state.territories["kamchatka"].armies = 1;
  const capture = attack(state, "alaska", "kamchatka", 3, createRng(2),
                         { attacker: [6, 6, 6], defender: [1] });
  assert.equal(capture.captured, true);
  assert.ok(state.pendingCapture);
  assert.throws(() => attack(state, "alaska", "kamchatka", 1, createRng(3)),
                /Confirm how many/);
  confirmCaptureMove(state, state.pendingCapture.maxMove);
  assert.equal(state.pendingCapture, null);
  assert.equal(state.territories["alaska"].armies, 1);
  const breakdown = reinforcementBreakdown(state, 0);
  assert.equal(breakdown.total,
               breakdown.territoryArmies
               + breakdown.continents.reduce((sum, c) => sum + c.bonus, 0));
});
