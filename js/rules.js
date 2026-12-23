import { CONTINENTS, TERRITORIES, TERRITORY_IDS, territoriesInContinent } from "./map-data.js";
import { rollDice } from "./rng.js";

// Engine rules. UI and AI both call these; neither edits state directly.
// Illegal actions throw an Error with a player-readable message.

export function ownedTerritories(state, playerId) {
  return TERRITORY_IDS.filter((id) => state.territories[id].owner === playerId);
}

export function continentBonus(state, playerId) {
  let bonus = 0;
  for (const [continentId, continent] of Object.entries(CONTINENTS)) {
    const ids = territoriesInContinent(continentId);
    if (ids.every((id) => state.territories[id].owner === playerId)) {
      bonus += continent.bonus;
    }
  }
  return bonus;
}

export function calculateReinforcements(state, playerId) {
  const territoryCount = ownedTerritories(state, playerId).length;
  return Math.max(3, Math.floor(territoryCount / 3)) + continentBonus(state, playerId);
}

export function startTurn(state) {
  state.phase = "reinforce";
  state.capturedThisTurn = false;
  state.fortifiedThisTurn = false;
  state.reinforcements = calculateReinforcements(state, state.currentPlayer);
  return state;
}

export function placeReinforcement(state, territoryId, count = 1) {
  if (state.phase !== "reinforce") throw new Error("You can only place armies in the reinforce phase.");
  if (count < 1) throw new Error("Place at least 1 army.");
  if (count > state.reinforcements) throw new Error("Not enough reinforcements left.");
  const territory = state.territories[territoryId];
  if (!territory) throw new Error(`Unknown territory: ${territoryId}`);
  if (territory.owner !== state.currentPlayer) throw new Error("You can only reinforce your own territory.");
  territory.armies += count;
  state.reinforcements -= count;
  if (state.reinforcements === 0) state.phase = "attack";
  return state;
}

export function validateAttack(state, fromId, toId, diceCount) {
  if (state.phase !== "attack") throw new Error("You can only attack in the attack phase.");
  const from = state.territories[fromId];
  const to = state.territories[toId];
  if (!from || !to) throw new Error("Unknown territory.");
  if (from.owner !== state.currentPlayer) throw new Error("Attack from your own territory.");
  if (to.owner === state.currentPlayer) throw new Error("You cannot attack your own territory.");
  if (!TERRITORIES[fromId].neighbors.includes(toId)) throw new Error("Those territories do not border each other.");
  if (from.armies < 2) throw new Error("Attacking territory needs at least 2 armies.");
  const maxDice = Math.min(3, from.armies - 1);
  if (diceCount < 1 || diceCount > maxDice) throw new Error(`Attack with 1 to ${maxDice} dice.`);
  return { maxDice, defenderDice: Math.min(2, to.armies) };
}

// diceOverride is for tests: { attacker: [6, 4], defender: [5] }
// moveCount is optional: armies to move in on capture. Default is the
// minimum legal move. Validation happens before state is mutated, so
// an illegal move count cannot leave a half-applied attack behind.
export function attack(state, fromId, toId, diceCount, rng, diceOverride = null, moveCount = null) {
  const { defenderDice } = validateAttack(state, fromId, toId, diceCount);
  const attackerRolls = diceOverride?.attacker ?? rollDice(diceCount, rng);
  const defenderRolls = diceOverride?.defender ?? rollDice(defenderDice, rng);
  const pairs = Math.min(attackerRolls.length, defenderRolls.length);
  let attackerLosses = 0;
  let defenderLosses = 0;
  for (let i = 0; i < pairs; i += 1) {
    if (attackerRolls[i] > defenderRolls[i]) defenderLosses += 1;
    else attackerLosses += 1; // ties go to defender
  }

  const fromArmiesAfter = state.territories[fromId].armies - attackerLosses;
  const toArmiesAfter = state.territories[toId].armies - defenderLosses;
  const captured = toArmiesAfter === 0;
  let move = 0;
  if (captured) {
    const maxMove = fromArmiesAfter - 1;
    const minMove = Math.min(diceCount, maxMove);
    move = moveCount ?? minMove;
    if (!Number.isInteger(move) || move < minMove || move > maxMove) {
      throw new Error(`Move ${minMove} to ${maxMove} armies into the captured territory.`);
    }
  }

  state.territories[fromId].armies = fromArmiesAfter;
  state.territories[toId].armies = toArmiesAfter;
  if (captured) {
    const previousOwner = state.territories[toId].owner;
    state.territories[toId].owner = state.currentPlayer;
    state.territories[fromId].armies -= move;
    state.territories[toId].armies = move;
    state.capturedThisTurn = true;
    if (ownedTerritories(state, previousOwner).length === 0) {
      state.players[previousOwner].alive = false;
    }
    checkWinner(state);
  }
  return { attackerRolls, defenderRolls, attackerLosses, defenderLosses, captured, movedArmies: move };
}

export function hasFortifyPath(state, fromId, toId) {
  const owner = state.territories[fromId]?.owner;
  if (owner === undefined || state.territories[toId]?.owner !== owner) return false;
  const seen = new Set([fromId]);
  const queue = [fromId];
  while (queue.length) {
    const current = queue.shift();
    if (current === toId) return true;
    for (const neighbor of TERRITORIES[current].neighbors) {
      if (!seen.has(neighbor) && state.territories[neighbor].owner === owner) {
        seen.add(neighbor);
        queue.push(neighbor);
      }
    }
  }
  return false;
}

export function fortify(state, fromId, toId, count) {
  if (state.phase !== "fortify") throw new Error("You can only fortify in the fortify phase.");
  if (state.fortifiedThisTurn) throw new Error("You have already fortified this turn.");
  if (fromId === toId) throw new Error("Fortify to a different territory.");
  const from = state.territories[fromId];
  const to = state.territories[toId];
  if (!from || !to) throw new Error("Unknown territory.");
  if (from.owner !== state.currentPlayer || to.owner !== state.currentPlayer) {
    throw new Error("Fortify between your own territories.");
  }
  if (count < 1 || count >= from.armies) throw new Error("Leave at least 1 army behind.");
  if (!hasFortifyPath(state, fromId, toId)) throw new Error("No connected path through your territories.");
  from.armies -= count;
  to.armies += count;
  state.fortifiedThisTurn = true;
  return state;
}

export function cardTradeValue(tradeCount) {
  const values = [4, 6, 8, 10, 12, 15];
  if (tradeCount < values.length) return values[tradeCount];
  return 15 + (tradeCount - values.length + 1) * 5;
}

export function isValidCardSet(cards) {
  if (cards.length !== 3) return false;
  const types = cards.map((card) => card.type);
  const wilds = types.filter((type) => type === "wild").length;
  const nonWild = types.filter((type) => type !== "wild");
  if (wilds >= 1) return true;
  return new Set(nonWild).size === 1 || new Set(nonWild).size === 3;
}

export function checkWinner(state) {
  const owners = new Set(TERRITORY_IDS.map((id) => state.territories[id].owner));
  if (owners.size === 1) {
    state.winner = [...owners][0];
    state.phase = "gameOver";
  }
  return state.winner;
}

export function endAttackPhase(state) {
  if (state.phase !== "attack") throw new Error("You are not in the attack phase.");
  state.phase = "fortify";
  return state;
}

export function endTurn(state) {
  if (state.phase === "gameOver") return state;
  if (state.phase !== "fortify") {
    throw new Error("Finish reinforcing and attacking, then end the attack phase before ending your turn.");
  }
  do {
    state.currentPlayer = (state.currentPlayer + 1) % state.players.length;
    if (state.currentPlayer === 0) state.turn += 1;
  } while (!state.players[state.currentPlayer].alive);
  return startTurn(state);
}

// Invariants: run after any action in tests / debug mode.
export function validateState(state) {
  const errors = [];
  for (const id of TERRITORY_IDS) {
    const territory = state.territories[id];
    if (!territory) errors.push(`Missing territory ${id}`);
    else {
      if (!state.players[territory.owner]) errors.push(`${id} has invalid owner`);
      if (!Number.isInteger(territory.armies) || territory.armies < 1) {
        errors.push(`${id} must have at least 1 army`);
      }
    }
  }
  if (!state.players[state.currentPlayer]?.alive && state.phase !== "gameOver") {
    errors.push("Current player is not alive");
  }
  if (errors.length) throw new Error(errors.join("; "));
  return true;
}
