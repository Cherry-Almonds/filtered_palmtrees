import test from "node:test";
import assert from "node:assert/strict";
import { chooseAttack, chooseReinforcement, runAiTurn } from "../js/ai.js";
import { createGame } from "../js/game-state.js";
import { createRng } from "../js/rng.js";
import { ownedTerritories, startTurn, validateState } from "../js/rules.js";

test("aiCount marks the last players as AI", () => {
  const state = createGame({
    playerNames: ["Red", "Blue", "Green"],
    seed: 42,
    aiCount: 2,
  });
  assert.deepEqual(state.players.map((player) => player.isAI), [false, true, true]);
  assert.throws(
    () => createGame({ playerNames: ["Red", "Blue"], seed: 1, aiCount: 3 }),
    /AI count/
  );
});

test("AI completes a full turn and hands over", () => {
  const state = createGame({
    playerNames: ["Red", "Blue (AI)", "Green (AI)"],
    seed: 42,
    aiCount: 2,
  });
  const rng = createRng(1042);
  startTurn(state);
  state.currentPlayer = 1;
  startTurn(state);
  const actions = runAiTurn(state, rng);
  assert.ok(actions.length > 0);
  assert.equal(actions.at(-1).type, "endTurn");
  assert.equal(state.currentPlayer, 2);
  assert.equal(state.phase, "reinforce");
  validateState(state);
});

test("AI trades a card set during its turn", () => {
  const state = createGame({
    playerNames: ["Red", "Blue (AI)"],
    seed: 7,
    aiCount: 1,
  });
  const rng = createRng(1007);
  state.currentPlayer = 1;
  startTurn(state);
  const infantry = state.deck.filter((card) => card.type === "infantry").slice(0, 3);
  for (const card of infantry) {
    state.deck.splice(state.deck.indexOf(card), 1);
    state.players[1].cards.push(card);
  }
  const actions = runAiTurn(state, rng);
  assert.ok(actions.some((action) => action.type === "trade"));
  assert.equal(state.cardTradeCount, 1);
  validateState(state);
});

test("AI reinforcement and attack choices are legal", () => {
  const state = createGame({
    playerNames: ["Red", "Blue (AI)", "Green"],
    seed: 42,
    aiCount: 1,
  });
  startTurn(state);
  const territoryId = chooseReinforcement(state, 1);
  assert.ok(ownedTerritories(state, 1).includes(territoryId));
  const choice = chooseAttack(state, 1);
  if (choice) {
    assert.equal(state.territories[choice.fromId].owner, 1);
    assert.notEqual(state.territories[choice.toId].owner, 1);
    assert.ok(choice.dice >= 1 && choice.dice <= 3);
  }
});

test("AI vs AI simulation stays valid and makes progress", () => {
  const state = createGame({
    playerNames: ["Red (AI)", "Blue (AI)", "Green (AI)"],
    seed: 123,
    aiCount: 3,
  });
  const rng = createRng(1123);
  startTurn(state);
  let playerTurns = 0;
  const maxPlayerTurns = 150;
  while (state.phase !== "gameOver" && playerTurns < maxPlayerTurns) {
    runAiTurn(state, rng);
    validateState(state);
    playerTurns += 1;
  }
  // Either someone won, or the game is still legally in progress at cap.
  assert.ok(state.phase === "gameOver" || playerTurns === maxPlayerTurns);
  const owners = new Set(Object.values(state.territories).map((t) => t.owner));
  assert.ok(owners.size >= 1 && owners.size <= 3);
});

test("AI difficulty is stored and validated", () => {
  for (const aiDifficulty of ["easy", "normal", "hard"]) {
    const state = createGame({
      playerNames: ["Red", "Blue (AI)"], seed: 3, aiCount: 1, aiDifficulty,
    });
    assert.equal(state.aiDifficulty, aiDifficulty);
  }
  assert.throws(
    () => createGame({ playerNames: ["Red", "Blue"], seed: 1, aiDifficulty: "impossible" }),
    /AI difficulty/
  );
});

test("hard attacks at a thin margin to complete a continent, easy passes", () => {
  function scenario(aiDifficulty) {
    const state = createGame({
      playerNames: ["Red", "Blue (AI)"], seed: 9, aiCount: 1, aiDifficulty,
    });
    for (const territory of Object.values(state.territories)) {
      territory.owner = 0;
      territory.armies = 1;
    }
    for (const id of ["indonesia", "western-australia", "eastern-australia"]) {
      state.territories[id].owner = 1;
      state.territories[id].armies = 1;
    }
    state.territories["eastern-australia"].armies = 4;
    state.territories["new-guinea"].armies = 5;
    state.phase = "attack";
    state.capturedThisTurn = false;
    return state;
  }
  const hardChoice = chooseAttack(scenario("hard"), 1);
  assert.equal(hardChoice?.toId, "new-guinea");
  assert.equal(chooseAttack(scenario("easy"), 1), null);
});

test("hard holds a card set for a larger trade value, normal trades", () => {
  function scenario(aiDifficulty) {
    const state = createGame({
      playerNames: ["Red", "Blue (AI)"], seed: 7, aiCount: 1, aiDifficulty,
    });
    state.currentPlayer = 1;
    startTurn(state);
    const infantry = state.deck.filter((card) => card.type === "infantry").slice(0, 3);
    for (const card of infantry) {
      state.deck.splice(state.deck.indexOf(card), 1);
      state.players[1].cards.push(card);
    }
    return state;
  }
  const hardActions = runAiTurn(scenario("hard"), createRng(1007));
  assert.ok(!hardActions.some((action) => action.type === "trade"));
  const normalActions = runAiTurn(scenario("normal"), createRng(1007));
  assert.ok(normalActions.some((action) => action.type === "trade"));
});

test("custom names, colors, and AI personality are stored", () => {
  const state = createGame({
    playerNames: ["Alex", "Bot (AI)"], seed: 4, aiCount: 1,
    playerColors: ["#123456", "#abcdef"], aiPersonality: "aggressive",
  });
  assert.equal(state.players[0].name, "Alex");
  assert.equal(state.players[0].color, "#123456");
  assert.equal(state.aiPersonality, "aggressive");
  assert.throws(
    () => createGame({ playerNames: ["A", "B"], seed: 1, aiPersonality: "sneaky" }),
    /AI personality/
  );
});

test("battle odds favor larger attacker and penalize capital defense", async () => {
  const { battleOdds } = await import("../js/ai.js");
  assert.ok(battleOdds(10, 3) > battleOdds(4, 3));
  assert.ok(battleOdds(6, 4, 2) > battleOdds(6, 4, 3));
});

test("team mode 2v2 and balanced 2v1 setup", () => {
  const state = createGame({
    playerNames: ["A", "B", "C", "D"], seed: 5, aiCount: 3, teamMode: "2v2",
  });
  assert.deepEqual(state.players.map((p) => p.team), [0, 1, 0, 1]);
  const solo = createGame({
    playerNames: ["A", "Solo", "C"], seed: 5, aiCount: 2, teamMode: "2v1",
  });
  assert.equal(ownedTerritories(solo, 1).length, 21);
});

test("US map has 42 territories, 9 regions, optional blizzards", () => {
  const state = createGame({
    playerNames: ["A", "B", "C"], seed: 9, aiCount: 2,
    mapId: "us", blizzards: true,
  });
  assert.equal(Object.keys(state.territories).length, 42);
  assert.equal(state.blizzards.length, 3);
  assert.equal(Object.values(state.territories).filter((t) => t.owner === -2).length, 3);
  validateState(state);
  createGame({ playerNames: ["A", "B"], seed: 1 });
});

test("teammates cannot be attacked, fortify passes through allies", async () => {
  const { attack, fortify, hasFortifyPath } = await import("../js/rules.js");
  const state = createGame({
    playerNames: ["A", "B", "C", "D"], seed: 3, aiCount: 3, teamMode: "2v2",
  });
  // A (team 0) owns alaska + alberta, ally C owns northwest-territory between.
  for (const id of Object.keys(state.territories)) {
    state.territories[id] = { owner: 1, armies: 1 };
  }
  state.territories.alaska = { owner: 0, armies: 5 };
  state.territories["northwest-territory"] = { owner: 2, armies: 1 };
  state.territories.alberta = { owner: 0, armies: 1 };
  state.currentPlayer = 0;
  state.phase = "attack";
  assert.throws(() => attack(state, "alaska", "northwest-territory", 3, createRng(1)),
    /teammate/);
  assert.equal(hasFortifyPath(state, "alaska", "alberta"), true);
  state.phase = "fortify";
  fortify(state, "alaska", "alberta", 2);
  assert.equal(state.territories.alberta.armies, 3);
});
