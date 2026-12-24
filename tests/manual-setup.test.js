import test from "node:test";
import assert from "node:assert/strict";
import { aiSetupStep } from "../js/ai.js";
import { createGame } from "../js/game-state.js";
import { TERRITORY_IDS } from "../js/map-data.js";
import { createRng } from "../js/rng.js";
import { manualClaim, manualPlace, ownedTerritories, validateState } from "../js/rules.js";

test("manual setup drafts territories then places armies", () => {
  const state = createGame({
    playerNames: ["Red", "Blue (AI)"], seed: 11, aiCount: 1, setupMode: "manual",
  });
  assert.equal(state.phase, "setup-claim");
  const rng = createRng(11);
  let guard = 0;
  while (state.phase.startsWith("setup-") && guard < 300) {
    guard += 1;
    if (state.players[state.currentPlayer].isAI) {
      aiSetupStep(state, rng);
    } else if (state.phase === "setup-claim") {
      manualClaim(state, TERRITORY_IDS.find((id) => state.territories[id].owner === -1));
    } else {
      manualPlace(state, ownedTerritories(state, 0)[0]);
    }
    validateState(state);
  }
  assert.equal(state.phase, "reinforce");
  assert.equal(ownedTerritories(state, 0).length + ownedTerritories(state, 1).length, 42);
  const totalArmies = TERRITORY_IDS
    .reduce((sum, id) => sum + state.territories[id].armies, 0);
  assert.equal(totalArmies, 80);
});

test("hard AI drafts toward isolated continents", async () => {
  const { continentDesirability } = await import("../js/ai.js");
  assert.ok(continentDesirability("australia") > continentDesirability("asia"));
  assert.ok(continentDesirability("south-america") > continentDesirability("asia"));
  const state = createGame({
    playerNames: ["Red", "Blue (AI)"], seed: 31, aiCount: 1,
    setupMode: "manual", aiDifficulty: "hard",
  });
  state.currentPlayer = 1;
  const message = aiSetupStep(state, createRng(31));
  const claimed = ownedTerritories(state, 1);
  assert.equal(claimed.length, 1);
  assert.ok(message.includes("claimed"));
  // First hard claim should be in a defensible continent, not Asia/Europe.
  const { TERRITORIES } = await import("../js/map-data.js");
  assert.ok(["australia", "south-america", "north-america", "africa"]
    .includes(TERRITORIES[claimed[0]].continent));
});
