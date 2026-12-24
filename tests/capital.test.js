import test from "node:test";
import assert from "node:assert/strict";
import { aiCapitalStep } from "../js/ai.js";
import { createGame } from "../js/game-state.js";
import { createRng } from "../js/rng.js";
import {
  capitalExposure,
  chooseCapital,
  ownedTerritories,
  reinforcementBreakdown,
  startCapitalDraft,
  validateAttack,
} from "../js/rules.js";

test("capital draft is reverse order with exposure ratings", () => {
  const state = createGame({
    playerNames: ["Red", "Blue (AI)", "Green (AI)"],
    seed: 21, aiCount: 2, gameMode: "capital",
  });
  startCapitalDraft(state);
  assert.equal(state.phase, "capital-draft");
  assert.equal(state.currentPlayer, 2);
  const rng = createRng(21);
  aiCapitalStep(state, rng);
  aiCapitalStep(state, rng);
  assert.equal(state.currentPlayer, 0);
  const own = ownedTerritories(state, 0);
  const exposure = capitalExposure(state, 0, own[0]);
  assert.ok(["Safe", "Balanced", "Exposed"].includes(exposure.rating));
  let chosen = null;
  for (const id of own) {
    try {
      chooseCapital(state, id);
      chosen = id;
      break;
    } catch {
      // Draft restrictions: try the next territory.
    }
  }
  assert.ok(chosen);
  assert.equal(state.phase, "reinforce");
  assert.equal(Object.keys(state.capitals).length, 3);
  const breakdown = reinforcementBreakdown(state, 0);
  assert.equal(breakdown.capitalBonus, 1);
});

test("capital defenders roll up to 3 dice", () => {
  const state = createGame({
    playerNames: ["Red", "Blue"], seed: 22, aiCount: 0, gameMode: "capital",
  });
  for (const territory of Object.values(state.territories)) {
    territory.owner = 0;
    territory.armies = 5;
  }
  state.territories["kamchatka"].owner = 1;
  state.territories["japan"].owner = 1;
  state.capitals = { 0: "alaska", 1: "kamchatka" };
  state.phase = "attack";
  const { maxDefenderDice } = validateAttack(state, "alaska", "kamchatka", 3);
  assert.equal(maxDefenderDice, 3);
});
