import { TERRITORY_IDS, setMap } from "./map-data.js";
import { createRng, shuffle } from "./rng.js";
import { createDeck } from "./cards.js";
import { EUROPE_1939_ALIGNMENT } from "./europe-map-data.js";

export const PLAYER_COLORS = ["#c0392b", "#2471a3", "#229954", "#b7950b", "#7d3c98", "#ca6f1e"];
export const STARTING_ARMIES = { 2: 40, 3: 35, 4: 30, 5: 25, 6: 20 };
export const SAVE_VERSION = 1;

// Automatic setup for v1: deal territories, 1 army each, then
// distribute each player's remaining armies randomly (seeded).
export const AI_DIFFICULTIES = ["easy", "normal", "hard"];

export const AI_PERSONALITIES = ["balanced", "aggressive", "defensive", "continent", "card-hoarder"];

export function createGame({ playerNames = ["Red", "Blue", "Green"], seed = 1, aiCount = 0, aiDifficulty = "normal", playerColors = null, cardValues = "escalating", aiPersonality = "balanced", setupMode = "auto", gameMode = "standard", teamMode = "none", mapId = "world", blizzards = false, randomOrder = false, aiDifficulties = null } = {}) {
  if (!AI_PERSONALITIES.includes(aiPersonality)) {
    throw new Error(`AI personality must be one of: ${AI_PERSONALITIES.join(", ")}.`);
  }
  if (!AI_DIFFICULTIES.includes(aiDifficulty)) {
    throw new Error(`AI difficulty must be one of: ${AI_DIFFICULTIES.join(", ")}.`);
  }
  if (playerNames.length < 2 || playerNames.length > 6) {
    throw new Error("Risk needs 2 to 6 players.");
  }
  if (!Number.isInteger(aiCount) || aiCount < 0 || aiCount > playerNames.length) {
    throw new Error("AI count must be between 0 and the number of players.");
  }
  if (!["none", "2v2", "2v1"].includes(teamMode)) {
    throw new Error("Team mode must be none, 2v2, or 2v1.");
  }
  if (teamMode === "2v2" && playerNames.length !== 4) {
    throw new Error("2v2 team mode needs exactly 4 players.");
  }
  if (teamMode === "2v1" && playerNames.length !== 3) {
    throw new Error("2v1 team mode needs exactly 3 players.");
  }
  const teams = teamMode === "2v2" ? [0, 1, 0, 1]
    : teamMode === "2v1" ? [0, 1, 0] : playerNames.map((_, id) => id);
  setMap(mapId);
  const rng = createRng(seed);
  const players = playerNames.map((name, id) => ({
    id,
    name,
    color: playerColors?.[id] ?? PLAYER_COLORS[id],
    cards: [],
    alive: true,
    // The last aiCount players are AI-controlled.
    isAI: id >= playerNames.length - aiCount,
    aiDifficulty: aiDifficulties?.[id] ?? aiDifficulty,
    team: teams[id],
  }));

  const territories = {};
  const blizzardIds = blizzards
    ? shuffle(TERRITORY_IDS, rng).slice(0, 3)
    : [];
  if (setupMode === "manual") {
    for (const territoryId of TERRITORY_IDS) {
      territories[territoryId] = blizzardIds.includes(territoryId)
        ? { owner: -2, armies: 0 }
        : { owner: -1, armies: 0 };
    }
  } else if (setupMode === "historical") {
    const spheres = { axis: 0, allies: 1 % players.length, ussr: 2 % players.length };
    for (const territoryId of TERRITORY_IDS) {
      const base = territoryId.replace(/-[ab]$/, "");
      const sphere = EUROPE_1939_ALIGNMENT[base];
      territories[territoryId] = blizzardIds.includes(territoryId)
        ? { owner: -2, armies: 0 }
        : { owner: sphere ? spheres[sphere] : Math.floor(rng() * players.length), armies: 3 };
    }
  } else {
    const dealt = shuffle(TERRITORY_IDS.filter((id) => !blizzardIds.includes(id)), rng);
    const dealOrder = teamMode === "2v1" ? [0, 1, 2, 1] : players.map((p) => p.id);
    dealt.forEach((territoryId, index) => {
      territories[territoryId] = {
        owner: dealOrder[index % dealOrder.length], armies: 1,
      };
    });
    for (const id of blizzardIds) territories[id] = { owner: -2, armies: 0 };
    for (const player of players) {
      const owned = TERRITORY_IDS.filter((id) => territories[id].owner === player.id);
      const lateBonus = player.id * 2;
      const startingArmies = (teamMode === "2v1" && player.id === 1
        ? STARTING_ARMIES[players.length] * 2
        : STARTING_ARMIES[players.length]) + lateBonus;
      let remaining = startingArmies - owned.length;
      while (remaining > 0) {
        const pick = owned[Math.floor(rng() * owned.length)];
        territories[pick].armies += 1;
        remaining -= 1;
      }
    }
  }

  return {
    version: SAVE_VERSION,
    seed,
    aiDifficulty,
    aiPersonality, cardValues,
    setupMode,
    gameMode,
    teamMode,
    mapId,
    blizzards: blizzardIds,
    capitals: {},
    capitalDraft: null,
    setup: setupMode === "manual"
      ? { stage: "claim", remainingArmies: players.map(() => 0) }
      : null,
    phase: setupMode === "manual" ? "setup-claim" : "reinforce",
    currentPlayer: randomOrder ? Math.floor(rng() * players.length) : 0,
    randomOrder,
    players,
    territories,
    reinforcements: 0,
    capturedThisTurn: false,
    fortifiedThisTurn: false,
    cardTradeCount: 0,
    deck: createDeck(rng),
    discard: [],
    lastCardDrawn: null,
    pendingCapture: null,
    lastReinforcementBreakdown: null,
    lastElimination: null,
    stats: players.map(() => ({
      attacks: 0,
      captures: 0,
      eliminations: 0,
      cardsEarned: 0,
      setsTraded: 0,
    })),
    turn: 1,
    winner: null,
    log: [`New game started with ${players.length} players (seed ${seed}).`],
  };
}

export function serializeGame(state) {
  return JSON.stringify(state);
}

export function deserializeGame(json) {
  const state = JSON.parse(json);
  if (state.version !== SAVE_VERSION) {
    throw new Error(`Unsupported save version: ${state.version}`);
  }
  return state;
}
