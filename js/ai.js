import { CONTINENTS, TERRITORIES, territoriesInContinent } from "./map-data.js";
import {
  attack,
  cardTradeValue,
  confirmCaptureMove,
  endAttackPhase,
  endTurn,
  findCardSets,
  fortify,
  hasFortifyPath,
  capitalExposure,
  chooseCapital,
  manualClaim,
  manualPlace,
  ownedTerritories,
  placeReinforcement,
  tradeCards,
} from "./rules.js";

// Heuristic AI. It only calls the same engine actions a human uses,
// so phase, card, and dice rules apply equally. No hidden information:
// decisions use territory ownership, army counts, and its own cards.
//
// Difficulty changes judgment, not dice or rules:
// - easy: cautious attacks, weak continent focus, random mistakes,
//   trades cards immediately, poor border defense.
// - normal: balanced heuristics (original behavior).
// - hard: continent completion/breaking and eliminations prioritized,
//   defends claimed continent borders, holds card sets for larger
//   trade values, attacks at thinner margins for strategic gains,
//   reinforces threatened continent borders first.

const DIFFICULTY = {
  easy: {
    attackMargin: 3, continentWeight: 0.3, breakWeight: 0.3,
    eliminateWeight: 0.4, mistakeRate: 0.35, holdCardsUntil: 0,
    defendContinent: 0,
  },
  normal: {
    attackMargin: 1, continentWeight: 1, breakWeight: 1,
    eliminateWeight: 1, mistakeRate: 0, holdCardsUntil: 0,
    defendContinent: 4,
  },
  hard: {
    attackMargin: 0, continentWeight: 1.8, breakWeight: 1.8,
    eliminateWeight: 1.6, mistakeRate: 0, holdCardsUntil: 8,
    defendContinent: 14,
  },
};

export function aiConfig(state, playerId = state.currentPlayer) {
  const difficulty = state.players[playerId]?.aiDifficulty ?? state.aiDifficulty;
  const base = { ...(DIFFICULTY[difficulty] ?? DIFFICULTY.normal) };
  switch (state.aiPersonality) {
    case "aggressive":
      base.attackMargin -= 1;
      break;
    case "defensive":
      base.attackMargin += 1;
      base.defendContinent += 8;
      break;
    case "continent":
      base.continentWeight *= 1.7;
      base.breakWeight *= 1.4;
      break;
    case "card-hoarder":
      base.holdCardsUntil = Math.max(base.holdCardsUntil, 10);
      break;
    default:
      break;
  }
  return base;
}

function enemyNeighbors(state, territoryId, playerId) {
  const team = state.players[playerId]?.team ?? playerId;
  return TERRITORIES[territoryId].neighbors.filter((id) => {
    const owner = state.territories[id].owner;
    return owner >= 0 && (state.players[owner]?.team ?? owner) !== team;
  });
}

function continentProgress(state, playerId, continentId) {
  const ids = territoriesInContinent(continentId);
  const owned = ids.filter((id) => state.territories[id].owner === playerId).length;
  return { owned, total: ids.length, bonus: CONTINENTS[continentId].bonus };
}

// Approximate win probability for an attack using dice counts and
// army totals, so AI judges odds like a player instead of raw margin.
export function battleOdds(attackerArmies, defenderArmies, defenderDiceCap = 2) {
  const attackerDice = Math.min(3, Math.max(1, attackerArmies - 1));
  const defenderDice = Math.min(defenderDiceCap, Math.max(1, defenderArmies));
  // Expected exchange edge per roll from dice count, scaled by totals.
  const diceEdge = (attackerDice - defenderDice) * 0.18;
  const armyEdge = (attackerArmies - defenderArmies) * 0.07;
  return Math.max(0.02, Math.min(0.98, 0.42 + diceEdge + armyEdge));
}

function strongestThreat(state, territoryId, playerId) {
  return enemyNeighbors(state, territoryId, playerId)
    .reduce((max, enemyId) => Math.max(max, state.territories[enemyId].armies), 0);
}

export function chooseReinforcement(state, playerId, rng = null) {
  const owned = ownedTerritories(state, playerId);
  const border = owned.filter((id) => enemyNeighbors(state, id, playerId).length > 0);
  const candidates = border.length ? border : owned;
  const config = aiConfig(state, playerId);
  if (rng && rng() < config.mistakeRate) {
    return candidates[Math.floor(rng() * candidates.length)];
  }
  let best = candidates[0];
  let bestScore = -Infinity;
  for (const id of candidates) {
    const enemies = enemyNeighbors(state, id, playerId);
    const threat = strongestThreat(state, id, playerId) * 2
      + enemies.reduce((sum, enemyId) => sum + state.territories[enemyId].armies, 0) * 0.4;
    const progress = continentProgress(state, playerId, TERRITORIES[id].continent);
    const isContinentEntry = enemies.some(
      (enemyId) => TERRITORIES[enemyId].continent !== TERRITORIES[id].continent);
    const chokepoint = isContinentEntry
      ? (progress.owned === progress.total ? 14 : 5)
      : 0;
    const nearContinent = progress.total - progress.owned <= 2
      ? progress.bonus * 2 * config.continentWeight : 0;
    const holdsContinent = progress.owned === progress.total
      ? config.defendContinent + progress.bonus : 0;
    const stackingEnemy = enemies.some(
      (enemyId) => state.territories[enemyId].armies >= state.territories[id].armies + 4);
    const stackDefense = (state.players[playerId]?.aiDifficulty ?? state.aiDifficulty) === "hard" && stackingEnemy ? 40 : 0;
    const score = threat - state.territories[id].armies * 1.5 + stackDefense
      + nearContinent + holdsContinent + chokepoint;
    if (score > bestScore) {
      bestScore = score;
      best = id;
    }
  }
  return best;
}

export function chooseAttack(state, playerId, rng = null) {
  const config = aiConfig(state, playerId);
  const options = [];
  let best = null;
  let bestScore = -Infinity;
  for (const fromId of ownedTerritories(state, playerId)) {
    const from = state.territories[fromId];
    if (from.armies < 3) continue;
    for (const toId of enemyNeighbors(state, fromId, playerId)) {
      const to = state.territories[toId];
      const margin = from.armies - to.armies;
      const progress = continentProgress(state, playerId, TERRITORIES[toId].continent);
      const completesContinent = progress.total - progress.owned === 1;
      const enemyProgress = continentProgress(state, to.owner, TERRITORIES[toId].continent);
      const breaksContinent = enemyProgress.owned === enemyProgress.total;
      const eliminates = ownedTerritories(state, to.owner).length === 1;
      const strategic = completesContinent || breaksContinent || eliminates;
      // Late game: accept even odds so AI games do not stalemate.
      // Hard accepts thinner margins for strategic gains; easy needs
      // a clear advantage and often passes up continent plays.
      let threshold = state.turn > 25 ? 0
        : state.capturedThisTurn ? config.attackMargin + 1 : config.attackMargin;
      if (strategic && (state.players[playerId]?.aiDifficulty ?? state.aiDifficulty) === "hard") threshold = Math.min(threshold, -1);
      const odds = battleOdds(from.armies, to.armies,
        state.gameMode === "capital" && state.capitals?.[to.owner] === toId ? 3 : 2);
      const minOdds = (state.players[playerId]?.aiDifficulty ?? state.aiDifficulty) === "hard" ? 0.38
        : (state.players[playerId]?.aiDifficulty ?? state.aiDifficulty) === "easy" ? 0.62 : 0.5;
      if (margin < threshold && !(strategic && odds >= minOdds)) continue;
      if (!strategic && odds < minOdds && state.turn <= 25) continue;
      const continentPath = progress.owned / progress.total;
      const enemyContinentPath = enemyProgress.owned / enemyProgress.total;
      const exposedAfterCapture = enemyNeighbors(state, toId, playerId)
        .filter((id) => id !== fromId).length;
      const sabotage = breaksContinent
        ? 20 + enemyProgress.bonus * 8
        : enemyProgress.total - enemyProgress.owned <= 1
          ? enemyProgress.bonus * 6 : 0;
      const easyTarget = to.armies <= 2 ? 6 : to.armies <= 4 ? 3 : 0;
      const leaderTerritories = Math.max(
        ...state.players.map((_, index) => ownedTerritories(state, index).length));
      const enemyIncome = Math.floor(ownedTerritories(state, to.owner).length / 3);
      const incomeTarget = enemyIncome >= 6 ? 4 : 0;
      const leaderTarget = ownedTerritories(state, to.owner).length === leaderTerritories
        && to.owner !== playerId ? 4 : 0;
      const strategist = (state.players[playerId]?.aiDifficulty ?? state.aiDifficulty) === "hard"
        ? continentPath * progress.bonus * 3
          + enemyContinentPath * enemyProgress.bonus * 2
          - exposedAfterCapture * 0.8
          + (state.players[to.owner].cards.length >= 4 ? 5 : 0)
          + sabotage * 0.5 + easyTarget * 0.5 + leaderTarget * 2 + incomeTarget
        : 0;
      const score = margin * 2 + odds * 14 + strategist
        + (completesContinent ? (12 + progress.bonus) * config.continentWeight : 0)
        + (breaksContinent ? (8 + enemyProgress.bonus) * config.breakWeight : 0)
        + (eliminates ? (15 + state.players[to.owner].cards.length * 6) * config.eliminateWeight : 0)
        - to.armies * 0.5;
      options.push({ fromId, toId, dice: Math.min(3, from.armies - 1), score });
      if (score > bestScore) {
        bestScore = score;
        best = options[options.length - 1];
      }
    }
  }
  if (rng && options.length > 1 && rng() < config.mistakeRate) {
    return options[Math.floor(rng() * options.length)];
  }
  return best;
}

export function chooseFortify(state, playerId) {
  const owned = ownedTerritories(state, playerId);
  const border = owned.filter((id) => enemyNeighbors(state, id, playerId).length > 0);
  let best = null;
  let bestScore = -Infinity;
  for (const fromId of owned) {
    const from = state.territories[fromId];
    if (from.armies < 2) continue;
    const isInterior = enemyNeighbors(state, fromId, playerId).length === 0;
    for (const toId of border) {
      if (toId === fromId) continue;
      if (!hasFortifyPath(state, fromId, toId)) continue;
      const threat = strongestThreat(state, toId, playerId) * 2;
      const score = (isInterior ? 20 : 0) + threat
        - state.territories[toId].armies * 2 + from.armies;
      if (score > bestScore) {
        bestScore = score;
        best = { fromId, toId, count: from.armies - 1 };
      }
    }
  }
  return best;
}

function* tradeAndPlace(state, playerId, name, rng = null) {
  while (true) {
    const hand = state.players[playerId].cards;
    const [set] = findCardSets(hand);
    const mustTrade = state.phase === "reinforce"
      ? hand.length >= 5
      : hand.length >= 6;
    // Hard holds a set for a larger trade value unless forced.
    const holdForValue = !mustTrade
      && cardTradeValue(state.cardTradeCount) < aiConfig(state, playerId).holdCardsUntil;
    if (!set || holdForValue || !(mustTrade || state.phase === "reinforce")) break;
    const result = tradeCards(state, set);
    yield {
      type: "trade",
      message: `${name} traded a card set for ${result.armies} armies` +
        (result.bonusTerritory ? `, plus 2 on ${TERRITORIES[result.bonusTerritory].name}.` : "."),
    };
  }
  while (state.reinforcements > 0) {
    const territoryId = chooseReinforcement(state, playerId, rng);
    placeReinforcement(state, territoryId, 1);
    yield {
      type: "reinforce",
      message: `${name} reinforced ${TERRITORIES[territoryId].name} ` +
        `(${state.territories[territoryId].armies} armies).`,
    };
  }
}

// Generator so the UI can animate each step with delays, while tests
// can exhaust it synchronously. Handles resuming mid-turn phases.
export function* aiTurnSteps(state, rng, { maxAttacks = 80 } = {}) {
  const playerId = state.currentPlayer;
  const name = state.players[playerId].name;
  if (state.phase === "gameOver") return;

  if (state.phase === "reinforce") {
    yield* tradeAndPlace(state, playerId, name, rng);
  }

  if (state.phase === "attack") {
    let attacks = 0;
    while (attacks < maxAttacks && state.phase === "attack") {
      if (state.players[playerId].cards.length >= 6) {
        yield* tradeAndPlace(state, playerId, name, rng);
      }
      const choice = chooseAttack(state, playerId, rng);
      if (!choice) break;
      const defenderName = state.players[state.territories[choice.toId].owner].name;
      const result = attack(state, choice.fromId, choice.toId, choice.dice, rng);
      if (state.pendingCapture) {
        // AI advances all but one on Hard, minimum otherwise.
        const pending = state.pendingCapture;
        confirmCaptureMove(state,
          (state.players[playerId]?.aiDifficulty ?? state.aiDifficulty) === "hard" ? pending.maxMove : pending.minMove);
      }
      attacks += 1;
      yield {
        type: "attack",
        fromId: choice.fromId, toId: choice.toId,
        attackerRolls: result.attackerRolls,
        defenderRolls: result.defenderRolls,
        attackerLosses: result.attackerLosses,
        defenderLosses: result.defenderLosses,
        captured: result.captured,
        message: `${name} attacked ${TERRITORIES[choice.toId].name} (${defenderName}) ` +
          `from ${TERRITORIES[choice.fromId].name}: ` +
          `${result.attackerRolls.join(",")} vs ${result.defenderRolls.join(",")}` +
          (result.captured ? ", captured." : "."),
      };
      if (result.eliminatedPlayer !== null) {
        yield {
          type: "eliminate",
          message: `${state.players[result.eliminatedPlayer].name} eliminated; ` +
            `${name} took ${result.transferredCards} card(s).`,
        };
      }
      if (state.phase === "gameOver") return;
    }
    if (state.phase === "attack") endAttackPhase(state);
  }

  if (state.phase === "fortify") {
    if (!state.fortifiedThisTurn) {
      const skipFortify = rng && rng() < aiConfig(state, playerId).mistakeRate;
      const move = skipFortify ? null : chooseFortify(state, playerId);
      if (move && move.count >= 1) {
        fortify(state, move.fromId, move.toId, move.count);
        yield {
          type: "fortify",
          message: `${name} fortified ${move.count} ` +
            `arm${move.count === 1 ? "y" : "ies"} from ` +
            `${TERRITORIES[move.fromId].name} to ${TERRITORIES[move.toId].name}.`,
        };
      }
    }
    const territoriesBefore = ownedTerritories(state, playerId).length;
    endTurn(state, rng);
    if (state.lastCardDrawn) {
      yield { type: "card", message: `${name} earned a card.` };
    }
    yield {
      type: "endTurn",
      message: `${name} ended turn holding ${territoriesBefore} territories` +
        `${state.capturedThisTurn ? "" : ""}. ` +
        `${state.players[state.currentPlayer].name} to move.`,
    };
  }
}

export function runAiTurn(state, rng, options) {
  const actions = [];
  for (const action of aiTurnSteps(state, rng, options)) {
    actions.push(action);
  }
  return actions;
}


// One manual-setup action for an AI player: claim toward a continent,
// then place on threatened borders.
function continentEntryBorders(continentId) {
  const inside = new Set(territoriesInContinent(continentId));
  const entries = new Set();
  for (const id of inside) {
    for (const neighbor of TERRITORIES[id].neighbors) {
      if (!inside.has(neighbor)) entries.add(neighbor);
    }
  }
  return entries.size;
}

// How attractive a continent is to draft toward: bonus value against
// size and how isolated it is. Australia and South America score
// well because few entry borders defend the bonus; Asia scores
// poorly despite +7 because it is large and exposed.
export function continentDesirability(continentId) {
  const continent = CONTINENTS[continentId];
  const total = territoriesInContinent(continentId).length;
  const entries = continentEntryBorders(continentId);
  return continent.bonus * 2.2 / Math.max(1, total + entries) * 4 - total * 0.35 - entries * 0.9;
}

export function aiSetupStep(state, rng = null) {
  const playerId = state.currentPlayer;
  const name = state.players[playerId].name;
  const config = aiConfig(state, playerId);
  if (state.phase === "setup-claim") {
    const unclaimed = Object.keys(TERRITORIES)
      .filter((id) => state.territories[id].owner === -1);
    let best = unclaimed[0];
    let bestScore = -Infinity;
    for (const id of unclaimed) {
      const continentId = TERRITORIES[id].continent;
      const progress = continentProgress(state, playerId, continentId);
      const opponentsInContinent = territoriesInContinent(continentId)
        .filter((tid) => state.territories[tid].owner >= 0
          && state.territories[tid].owner !== playerId).length;
      // Block an opponent who is one territory from a continent.
      const opponentNearContinent = state.players.some((player) => {
        if (player.id === playerId) return false;
        const theirs = continentProgress(state, player.id, continentId);
        return theirs.total - theirs.owned === 1;
      });
      const opponentDominating = Math.max(0, ...state.players
        .filter((player) => player.id !== playerId)
        .map((player) => {
          const theirs = continentProgress(state, player.id, continentId);
          return theirs.owned / theirs.total;
        }));
      const spoilClaim = opponentDominating >= 0.5
        ? opponentDominating * progress.bonus * 8 * config.breakWeight : 0;
      const chokepoint = TERRITORIES[id].neighbors
        .some((neighbor) => TERRITORIES[neighbor].continent !== continentId) ? 1.2 : 0;
      const score = progress.owned * 4 * config.continentWeight
        + continentDesirability(continentId) * config.continentWeight
        - opponentsInContinent * 1.6
        + (opponentNearContinent ? 25 * config.breakWeight : 0) + spoilClaim
        + chokepoint
        - TERRITORIES[id].neighbors.length * 0.15
        + (rng && rng() < config.mistakeRate ? rng() * 8 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = id;
      }
    }
    manualClaim(state, best);
    return `${name} claimed ${TERRITORIES[best].name}.`;
  }
  if (state.phase === "setup-place") {
    const territoryId = chooseReinforcement(state, playerId, rng);
    manualPlace(state, territoryId);
    return `${name} placed a setup army on ${TERRITORIES[territoryId].name}.`;
  }
  return null;
}

export function aiCapitalStep(state, rng = null) {
  if (state.phase !== "capital-draft") return null;
  const playerId = state.currentPlayer;
  const name = state.players[playerId].name;
  const candidates = ownedTerritories(state, playerId);
  let best = null;
  let bestScore = Infinity;
  for (const id of candidates) {
    const exposure = capitalExposure(state, playerId, id);
    const noise = rng && rng() < aiConfig(state, playerId).mistakeRate ? rng() * 6 : 0;
    const score = exposure.score + noise;
    if (score < bestScore) {
      // Respect draft restrictions; skip illegal picks.
      try {
        const probe = structuredClone(state);
        chooseCapital(probe, id);
      } catch {
        continue;
      }
      bestScore = score;
      best = id;
    }
  }
  chooseCapital(state, best ?? candidates[0]);
  return `${name} chose ${TERRITORIES[best ?? candidates[0]].name} as capital.`;
}
