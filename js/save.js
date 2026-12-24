import { SAVE_VERSION } from "./game-state.js";
import { TERRITORY_IDS } from "./map-data.js";
import { ensureStats, validateState } from "./rules.js";

export const SAVE_KEY = "risk-game-save-v1";
const PHASES = ["reinforce", "attack", "fortify", "gameOver"];

// A save is the full game state plus the RNG position, so dice and
// deck shuffles continue where they left off instead of repeating.
export function serializeSave(state, rng) {
  return JSON.stringify({
    version: SAVE_VERSION,
    savedAt: new Date().toISOString(),
    rngState: rng?.getState ? rng.getState() : null,
    state,
  });
}

export function parseSave(json) {
  let data;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error("Save file is not valid JSON.");
  }
  if (!data || data.version !== SAVE_VERSION) {
    throw new Error(`Unsupported save version: ${data?.version}`);
  }
  const state = data.state;
  if (!state || !Array.isArray(state.players) || state.players.length < 2
      || state.players.length > 6) {
    throw new Error("Save file has no valid players.");
  }
  if (!PHASES.includes(state.phase)) {
    throw new Error(`Save file has unknown phase: ${state.phase}`);
  }
  if (!state.territories
      || TERRITORY_IDS.some((id) => !state.territories[id])) {
    throw new Error("Save file is missing territories.");
  }
  if (!Array.isArray(state.deck) || !Array.isArray(state.discard)) {
    throw new Error("Save file is missing the card deck.");
  }
  for (const player of state.players) {
    if (!Array.isArray(player.cards)) player.cards = [];
  }
  if (!["easy", "normal", "hard"].includes(state.aiDifficulty)) {
    state.aiDifficulty = "normal";
  }
  if (state.pendingCapture === undefined) state.pendingCapture = null;
  if (!state.aiPersonality) state.aiPersonality = "balanced";
  if (!state.gameMode) state.gameMode = "standard";
  if (!state.capitals) state.capitals = {};
  ensureStats(state);
  validateState(state);
  return {
    state,
    rngState: Number.isInteger(data.rngState) ? data.rngState : null,
    savedAt: data.savedAt ?? null,
  };
}

// Storage is injectable so tests can use a fake instead of localStorage.
export function saveToStorage(storage, state, rng) {
  storage.setItem(SAVE_KEY, serializeSave(state, rng));
}

export function loadFromStorage(storage) {
  const json = storage.getItem(SAVE_KEY);
  if (!json) return null;
  return parseSave(json);
}

export function clearSave(storage) {
  storage.removeItem(SAVE_KEY);
}
