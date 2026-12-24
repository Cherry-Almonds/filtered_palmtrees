// AI simulation harness: run all-AI games across seeds and report
// win rates, game length, and stalemates. Use it to tune AI weights:
// change one weight, rerun the same seeds, compare.
//
// Usage:
//   node tools/simulate-ai.mjs [games] [difficulty] [players]
//   node tools/simulate-ai.mjs 50 hard 3
import { runAiTurn } from "../js/ai.js";
import { createGame } from "../js/game-state.js";
import { createRng } from "../js/rng.js";
import { ownedTerritories, startTurn, validateState } from "../js/rules.js";

const games = Number(process.argv[2] ?? 20);
const difficulty = process.argv[3] ?? "normal";
const playerCount = Number(process.argv[4] ?? 3);
const names = ["Red", "Blue", "Green", "Yellow", "Purple", "Orange"]
  .slice(0, playerCount).map((name) => `${name} (AI)`);

let wins = new Array(playerCount).fill(0);
let stalemates = 0;
let totalTurns = 0;
let finished = 0;

for (let game = 0; game < games; game++) {
  const seed = 1000 + game * 37;
  const state = createGame({
    playerNames: names, seed, aiCount: playerCount, aiDifficulty: difficulty,
  });
  const rng = createRng(seed + 1000);
  startTurn(state);
  let playerTurns = 0;
  while (state.phase !== "gameOver" && playerTurns < 400) {
    runAiTurn(state, rng);
    playerTurns += 1;
    validateState(state);
  }
  totalTurns += playerTurns;
  if (state.phase === "gameOver" && state.winner !== null) {
    wins[state.winner] += 1;
    finished += 1;
  } else {
    stalemates += 1;
    const counts = state.players.map((p) => ownedTerritories(state, p.id).length);
    console.log(`stalemate seed=${seed} territories=${counts.join("/")}`);
  }
}

console.log(`games=${games} difficulty=${difficulty} players=${playerCount}`);
console.log(`finished=${finished} stalemates=${stalemates}`);
console.log(`wins by seat=${wins.join("/")}`);
console.log(`average player turns=${(totalTurns / games).toFixed(1)}`);
