import { CONTINENTS, TERRITORIES, territoriesInContinent } from "./map-data.js";
import {
  attack,
  endAttackPhase,
  endTurn,
  findCardSets,
  fortify,
  hasFortifyPath,
  ownedTerritories,
  placeReinforcement,
  tradeCards,
} from "./rules.js";

// Heuristic AI. It only calls the same engine actions a human uses,
// so phase, card, and dice rules apply equally. No hidden information:
// decisions use territory ownership, army counts, and its own cards.

function enemyNeighbors(state, territoryId, playerId) {
  return TERRITORIES[territoryId].neighbors.filter(
    (id) => state.territories[id].owner !== playerId
  );
}

function continentProgress(state, playerId, continentId) {
  const ids = territoriesInContinent(continentId);
  const owned = ids.filter((id) => state.territories[id].owner === playerId).length;
  return { owned, total: ids.length, bonus: CONTINENTS[continentId].bonus };
}

export function chooseReinforcement(state, playerId) {
  const owned = ownedTerritories(state, playerId);
  const border = owned.filter((id) => enemyNeighbors(state, id, playerId).length > 0);
  const candidates = border.length ? border : owned;
  let best = candidates[0];
  let bestScore = -Infinity;
  for (const id of candidates) {
    const enemies = enemyNeighbors(state, id, playerId);
    const threat = enemies.reduce((sum, enemyId) => sum + state.territories[enemyId].armies, 0);
    const progress = continentProgress(state, playerId, TERRITORIES[id].continent);
    const nearContinent = progress.total - progress.owned <= 2 ? progress.bonus * 2 : 0;
    const score = threat - state.territories[id].armies * 1.5 + nearContinent;
    if (score > bestScore) {
      bestScore = score;
      best = id;
    }
  }
  return best;
}

export function chooseAttack(state, playerId) {
  let best = null;
  let bestScore = -Infinity;
  for (const fromId of ownedTerritories(state, playerId)) {
    const from = state.territories[fromId];
    if (from.armies < 3) continue;
    for (const toId of enemyNeighbors(state, fromId, playerId)) {
      const to = state.territories[toId];
      const margin = from.armies - to.armies;
      // Late game: accept even odds so AI games do not stalemate.
      const threshold = state.turn > 25 ? 0 : state.capturedThisTurn ? 2 : 1;
      if (margin < threshold) continue;
      const progress = continentProgress(state, playerId, TERRITORIES[toId].continent);
      const completesContinent = progress.total - progress.owned === 1;
      const enemyProgress = continentProgress(state, to.owner, TERRITORIES[toId].continent);
      const eliminates = ownedTerritories(state, to.owner).length === 1;
      const score = margin * 2
        + (completesContinent ? 12 + progress.bonus : 0)
        + (enemyProgress.owned === enemyProgress.total ? 8 + enemyProgress.bonus : 0)
        + (eliminates ? 15 : 0)
        - to.armies * 0.5;
      if (score > bestScore) {
        bestScore = score;
        best = { fromId, toId, dice: Math.min(3, from.armies - 1) };
      }
    }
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
      const threat = enemyNeighbors(state, toId, playerId)
        .reduce((sum, enemyId) => sum + state.territories[enemyId].armies, 0);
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

function* tradeAndPlace(state, playerId, name) {
  while (true) {
    const hand = state.players[playerId].cards;
    const [set] = findCardSets(hand);
    const mustTrade = hand.length >= 5
      || (state.phase !== "reinforce" && hand.length >= 6);
    if (!set || !(mustTrade || state.phase === "reinforce")) break;
    const result = tradeCards(state, set);
    yield {
      type: "trade",
      message: `${name} traded a card set for ${result.armies} armies` +
        (result.bonusTerritory ? `, plus 2 on ${TERRITORIES[result.bonusTerritory].name}.` : "."),
    };
  }
  while (state.reinforcements > 0) {
    const territoryId = chooseReinforcement(state, playerId);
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
export function* aiTurnSteps(state, rng, { maxAttacks = 30 } = {}) {
  const playerId = state.currentPlayer;
  const name = state.players[playerId].name;
  if (state.phase === "gameOver") return;

  if (state.phase === "reinforce") {
    yield* tradeAndPlace(state, playerId, name);
  }

  if (state.phase === "attack") {
    let attacks = 0;
    while (attacks < maxAttacks && state.phase === "attack") {
      if (state.players[playerId].cards.length >= 6) {
        yield* tradeAndPlace(state, playerId, name);
      }
      const choice = chooseAttack(state, playerId);
      if (!choice) break;
      const defenderName = state.players[state.territories[choice.toId].owner].name;
      const result = attack(state, choice.fromId, choice.toId, choice.dice, rng);
      attacks += 1;
      yield {
        type: "attack",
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
      const move = chooseFortify(state, playerId);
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
    endTurn(state, rng);
    if (state.lastCardDrawn) {
      yield { type: "card", message: `${name} earned a card.` };
    }
    yield {
      type: "endTurn",
      message: `${state.players[state.currentPlayer].name} to move.`,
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
