import { createGame } from "../js/game-state.js";
import { chooseAttack, chooseReinforcement } from "../js/ai.js";
import { createRng } from "../js/rng.js";

// Spoiler: enemy holds Australia, AI in Siam should attack Indonesia.
let state = createGame({ playerNames: ["AI", "Enemy", "Other"], seed: 7, aiCount: 1, aiDifficulty: "hard" });
for (const id of ["indonesia", "new-guinea", "western-australia", "eastern-australia"]) {
  state.territories[id] = { owner: 1, armies: 2 };
}
state.territories.siam = { owner: 0, armies: 10 };
console.log("spoiler attack:", chooseAttack(state, 0, createRng(1)));

// Stack defense: enemy stacks beside AI border.
state = createGame({ playerNames: ["AI", "Enemy", "Other"], seed: 7, aiCount: 1, aiDifficulty: "hard" });
for (const id of Object.keys(state.territories)) state.territories[id] = { owner: 2, armies: 1 };
state.territories.siam = { owner: 0, armies: 3 };
state.territories.china = { owner: 0, armies: 3 };
state.territories.india = { owner: 1, armies: 12 };
console.log("stack defense reinforcement:", chooseReinforcement(state, 0, createRng(1)));
