import { CONTINENTS, TERRITORIES, TERRITORY_IDS, territoriesInContinent } from "./map-data.js";
import { rollDice, shuffle } from "./rng.js";

// Engine rules. UI and AI both call these; neither edits state directly.
// Illegal actions throw an Error with a player-readable message.

export function ensureStats(state) {
  if (!Array.isArray(state.stats)) state.stats = [];
  state.players.forEach((player, index) => {
    if (!state.stats[index]) {
      state.stats[index] = {
        attacks: 0, captures: 0, eliminations: 0, cardsEarned: 0, setsTraded: 0,
      };
    }
    if (player.isAI === undefined) player.isAI = false;
  });
  if (state.lastElimination === undefined) state.lastElimination = null;
  return state;
}

export function ownedTerritories(state, playerId) {
  return TERRITORY_IDS.filter((id) => state.territories[id].owner === playerId);
}

export function teamOf(state, playerId) {
  return state.players[playerId]?.team ?? playerId;
}
export function isTeammate(state, a, b) {
  return a !== b && teamOf(state, a) === teamOf(state, b);
}
export function continentBonus(state, playerId) {
  let bonus = 0;
  for (const [continentId, continent] of Object.entries(CONTINENTS)) {
    const ids = territoriesInContinent(continentId);
    if (ids.filter((id) => state.territories[id].owner !== -2).every((id) => teamOf(state, state.territories[id].owner) === teamOf(state, playerId))) {
      bonus += continent.bonus;
    }
  }
  return bonus;
}

export function reinforcementBreakdown(state, playerId) {
  const territoryCount = ownedTerritories(state, playerId).length;
  const territoryArmies = Math.max(3, Math.floor(territoryCount / 3));
  const continents = Object.entries(CONTINENTS)
    .filter(([continentId]) =>
      territoriesInContinent(continentId)
        .filter((id) => state.territories[id].owner !== -2)
        .every((id) => teamOf(state, state.territories[id].owner) === teamOf(state, playerId)))
    .map(([, continent]) => ({ name: continent.name, bonus: continent.bonus }));
  const capitalBonus = state.gameMode === "capital"
    && state.capitals?.[playerId]
    && state.territories[state.capitals[playerId]]?.owner === playerId ? 1 : 0;
  const total = territoryArmies
    + continents.reduce((sum, continent) => sum + continent.bonus, 0)
    + capitalBonus;
  return { territoryCount, territoryArmies, continents, capitalBonus, total };
}

export function calculateReinforcements(state, playerId) {
  return reinforcementBreakdown(state, playerId).total;
}

export function startTurn(state) {
  state.phase = "reinforce";
  state.capturedThisTurn = false;
  state.fortifiedThisTurn = false;
  const breakdown = reinforcementBreakdown(state, state.currentPlayer);
  state.reinforcements = breakdown.total;
  state.lastReinforcementBreakdown = breakdown;
  return state;
}

export function placeReinforcement(state, territoryId, count = 1) {
  // Normally reinforce phase only. Exception: armies from a forced
  // mid-turn card trade (6+ cards after an elimination) are placed
  // immediately, during the attack phase.
  if (state.phase !== "reinforce" && state.reinforcements === 0) {
    throw new Error("You can only place armies in the reinforce phase.");
  }
  if (state.phase === "reinforce" && state.players[state.currentPlayer].cards.length >= 5) {
    throw new Error("You have 5 or more cards: trade a set before placing armies.");
  }
  if (count < 1) throw new Error("Place at least 1 army.");
  if (count > state.reinforcements) throw new Error("Not enough reinforcements left.");
  const territory = state.territories[territoryId];
  if (!territory) throw new Error(`Unknown territory: ${territoryId}`);
  if (territory.owner !== state.currentPlayer) throw new Error("You can only reinforce your own territory.");
  territory.armies += count;
  state.reinforcements -= count;
  if (state.reinforcements === 0 && state.phase === "reinforce") state.phase = "attack";
  return state;
}

export function validateAttack(state, fromId, toId, diceCount, defenderDiceChoice = null) {
  if (state.phase !== "attack") throw new Error("You can only attack in the attack phase.");
  if (state.players[state.currentPlayer].cards.length >= 6) {
    throw new Error("You have 6 or more cards: trade sets until you hold 4 or fewer before attacking again.");
  }
  if (state.pendingCapture) throw new Error("Confirm how many armies move into the captured territory first.");
  const from = state.territories[fromId];
  const to = state.territories[toId];
  if (!from || !to) throw new Error("Unknown territory.");
  if (from.owner !== state.currentPlayer) throw new Error("Attack from your own territory.");
  if (to.owner === state.currentPlayer) throw new Error("You cannot attack your own territory.");
  if (to.owner === -2) throw new Error("Blizzard territory cannot be attacked.");
  if (isTeammate(state, from.owner, to.owner)) throw new Error("You cannot attack a teammate.");
  if (!TERRITORIES[fromId].neighbors.includes(toId)) throw new Error("Those territories do not border each other.");
  if (from.armies < 2) throw new Error("Attacking territory needs at least 2 armies.");
  const maxDice = Math.min(3, from.armies - 1);
  if (diceCount < 1 || diceCount > maxDice) throw new Error(`Attack with 1 to ${maxDice} dice.`);
  const maxDefenderDice = Math.min(state.gameMode === "capital"
    && Object.values(state.capitals ?? {}).includes(toId) ? 3 : 2, to.armies);
  const defenderDice = defenderDiceChoice ?? maxDefenderDice;
  if (!Number.isInteger(defenderDice) || defenderDice < 1 || defenderDice > maxDefenderDice) {
    throw new Error(`Defender rolls 1 to ${maxDefenderDice} dice.`);
  }
  return { maxDice, defenderDice, maxDefenderDice };
}

// diceOverride is for tests: { attacker: [6, 4], defender: [5] }
// moveCount is optional: armies to move in on capture. Default is the
// minimum legal move. Validation happens before state is mutated, so
// an illegal move count cannot leave a half-applied attack behind.
export function attack(state, fromId, toId, diceCount, rng, diceOverride = null, moveCount = null, options = {}) {
  const { defenderDice } = validateAttack(state, fromId, toId, diceCount, options.defenderDice ?? null);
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
  let eliminatedPlayer = null;
  let transferredCards = 0;
  if (captured) {
    const maxMove = fromArmiesAfter - 1;
    const minMove = Math.min(diceCount, maxMove);
    move = moveCount ?? minMove;
    if (!Number.isInteger(move) || move < minMove || move > maxMove) {
      throw new Error(`Move ${minMove} to ${maxMove} armies into the captured territory.`);
    }
  }

  ensureStats(state);
  state.stats[state.currentPlayer].attacks += 1;
  state.territories[fromId].armies = fromArmiesAfter;
  state.territories[toId].armies = toArmiesAfter;
  if (captured) {
    const previousOwner = state.territories[toId].owner;
    state.territories[toId].owner = state.currentPlayer;
    state.territories[fromId].armies -= move;
    state.territories[toId].armies = move;
    state.capturedThisTurn = true;
    state.stats[state.currentPlayer].captures += 1;
    if (ownedTerritories(state, previousOwner).length === 0) {
      state.players[previousOwner].alive = false;
      eliminatedPlayer = previousOwner;
      transferredCards = state.players[previousOwner].cards.length;
      state.players[state.currentPlayer].cards.push(...state.players[previousOwner].cards);
      state.players[previousOwner].cards = [];
      state.stats[state.currentPlayer].eliminations += 1;
      state.lastElimination = {
        playerId: previousOwner,
        byPlayerId: state.currentPlayer,
        turn: state.turn,
      };
    }
    state.pendingCapture = {
      fromId, toId, minMove: move, maxMove: fromArmiesAfter - 1, moved: move,
    };
    if (state.pendingCapture.maxMove <= state.pendingCapture.minMove) {
      state.pendingCapture = null;
    }
    checkWinner(state);
  }
  return { attackerRolls, defenderRolls, attackerLosses, defenderLosses, captured,
           movedArmies: move, eliminatedPlayer, transferredCards,
           pendingCapture: state.pendingCapture ?? null };
}

// After a capture, choose the total armies that advance (between the
// minimum already moved and all but one). Clears the pending state.
export function confirmCaptureMove(state, totalMove) {
  const pending = state.pendingCapture;
  if (!pending) throw new Error("No captured territory is waiting for a move choice.");
  if (!Number.isInteger(totalMove) || totalMove < pending.minMove || totalMove > pending.maxMove) {
    throw new Error(`Move ${pending.minMove} to ${pending.maxMove} armies into the captured territory.`);
  }
  const extra = totalMove - pending.moved;
  state.territories[pending.fromId].armies -= extra;
  state.territories[pending.toId].armies += extra;
  state.pendingCapture = null;
  return state;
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
      const neighborOwner = state.territories[neighbor].owner;
      const passable = neighborOwner === owner
        || isTeammate(state, owner, neighborOwner);
      if (!seen.has(neighbor) && passable) {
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
  if (!hasFortifyPath(state, fromId, toId)) throw new Error("No connected path through your or allied territories.");
  from.armies -= count;
  to.armies += count;
  state.fortifiedThisTurn = true;
  return state;
}

export function cardTradeValue(tradeCount, mode = "escalating") {
  if (mode === "fixed") return 8;
  const values = [4, 6, 8, 10, 12, 15];
  if (tradeCount < values.length) return values[tradeCount];
  return 15 + (tradeCount - values.length + 1) * 5;
}

export function isValidCardSet(cards) {
  if (cards.length !== 3) return false;
  const types = cards.map((card) => card.type);
  if (types.some((type) => !["infantry", "cavalry", "artillery", "wild"].includes(type))) return false;
  const wilds = types.filter((type) => type === "wild").length;
  const nonWild = types.filter((type) => type !== "wild");
  if (wilds >= 1) return true;
  return new Set(nonWild).size === 1 || new Set(nonWild).size === 3;
}

export function findCardSets(hand) {
  const sets = [];
  for (let i = 0; i < hand.length; i += 1) {
    for (let j = i + 1; j < hand.length; j += 1) {
      for (let k = j + 1; k < hand.length; k += 1) {
        if (isValidCardSet([hand[i], hand[j], hand[k]])) {
          sets.push([hand[i].id, hand[j].id, hand[k].id]);
        }
      }
    }
  }
  return sets;
}

// Trade a set of 3 cards for escalating armies, added to the current
// player's reinforcements. Allowed in the reinforce phase, or in any
// phase while holding 6+ cards after an elimination (forced trade).
// Classic territory bonus: +2 armies directly on one traded territory
// the player owns, at most once per set.
export function tradeCards(state, cardIds) {
  const player = state.players[state.currentPlayer];
  const forced = player.cards.length >= 6;
  if (state.phase !== "reinforce" && !forced) {
    throw new Error("Trade cards in the reinforce phase.");
  }
  if (!Array.isArray(cardIds) || cardIds.length !== 3 || new Set(cardIds).size !== 3) {
    throw new Error("Select exactly 3 different cards to trade.");
  }
  const cards = cardIds.map((id) => player.cards.find((card) => card.id === id));
  if (cards.some((card) => !card)) throw new Error("Those cards are not in your hand.");
  if (!isValidCardSet(cards)) {
    throw new Error("Not a valid set: three of a kind, one of each, or any set with a wild.");
  }
  player.cards = player.cards.filter((card) => !cardIds.includes(card.id));
  state.discard.push(...cards);
  const armies = cardTradeValue(state.cardTradeCount, state.cardValues);
  state.cardTradeCount += 1;
  ensureStats(state);
  state.stats[state.currentPlayer].setsTraded += 1;
  state.reinforcements += armies;
  let bonusTerritory = null;
  for (const card of cards) {
    if (card.territoryId && state.territories[card.territoryId].owner === state.currentPlayer) {
      bonusTerritory = card.territoryId;
      state.territories[card.territoryId].armies += 2;
      break;
    }
  }
  return { armies, bonusTerritory, nextTradeValue: cardTradeValue(state.cardTradeCount, state.cardValues) };
}

export function drawCard(state, playerId, rng) {
  if (state.deck.length === 0 && state.discard.length > 0) {
    state.deck = shuffle(state.discard, rng);
    state.discard = [];
  }
  if (state.deck.length === 0) return null;
  const card = state.deck.pop();
  state.players[playerId].cards.push(card);
  return card;
}

export function checkWinner(state) {
  if (state.gameMode === "capital" && state.capitals
      && Object.keys(state.capitals).length === state.players.length) {
    const capitalOwners = new Set(Object.values(state.capitals)
      .map((id) => teamOf(state, state.territories[id].owner)));
    if (capitalOwners.size === 1) {
      state.winner = state.players.find(
        (p) => teamOf(state, p.id) === [...capitalOwners][0]).id;
      state.phase = "gameOver";
      return state.winner;
    }
  }
  const owners = new Set(TERRITORY_IDS
    .filter((id) => state.territories[id].owner !== -2)
    .map((id) => teamOf(state, state.territories[id].owner)));
  if (owners.size === 1 && [...owners][0] !== -1) {
    state.winner = state.players.find(
      (p) => teamOf(state, p.id) === [...owners][0]).id;
    state.phase = "gameOver";
  }
  return state.winner;
}

export function endAttackPhase(state) {
  if (state.pendingCapture) throw new Error("Confirm how many armies move into the captured territory first.");
  if (state.phase !== "attack") throw new Error("You are not in the attack phase.");
  state.phase = "fortify";
  return state;
}

export function recordHistory(state) {
  state.history ??= [];
  const counts = state.players.map((player) =>
    Object.values(state.territories).filter((t) => t.owner === player.id).length);
  state.history.push({ turn: state.turn, counts });
  return state;
}

export function endTurn(state, rng = null) {
  if (state.phase === "gameOver") return state;
  if (state.phase !== "fortify") {
    throw new Error("Finish reinforcing and attacking, then end the attack phase before ending your turn.");
  }
  state.lastCardDrawn = state.capturedThisTurn
    ? drawCard(state, state.currentPlayer, rng ?? Math.random)
    : null;
  if (state.lastCardDrawn) {
    ensureStats(state);
    state.stats[state.currentPlayer].cardsEarned += 1;
  }
  recordHistory(state);
  do {
    state.currentPlayer = (state.currentPlayer + 1) % state.players.length;
    if (state.currentPlayer === 0) state.turn += 1;
  } while (!state.players[state.currentPlayer].alive);
  return startTurn(state);
}

// Invariants: run after any action in tests / debug mode.
function advanceSetupPlayer(state) {
  state.currentPlayer = (state.currentPlayer + 1) % state.players.length;
}

export function capitalExposure(state, playerId, territoryId) {
  const territory = TERRITORIES[territoryId];
  const enemyBorders = territory.neighbors
    .filter((id) => state.territories[id].owner !== playerId).length;
  const continentBonus = CONTINENTS[territory.continent].bonus;
  const armies = state.territories[territoryId].armies;
  const score = enemyBorders * 2 - continentBonus - Math.min(armies, 5) * 0.4;
  const rating = score <= 1 ? "Safe" : score <= 5 ? "Balanced" : "Exposed";
  return { enemyBorders, continentBonus, armies, score, rating };
}

export function startCapitalDraft(state) {
  state.gameMode = "capital";
  state.capitals = {};
  // Reverse turn order offsets first-move advantage.
  const order = state.players.map((player) => player.id).reverse();
  state.capitalDraft = { order, index: 0 };
  state.currentPlayer = order[0];
  state.phase = "capital-draft";
  return state;
}

export function chooseCapital(state, territoryId) {
  if (state.phase !== "capital-draft") throw new Error("Capitals are chosen during the capital draft.");
  const territory = state.territories[territoryId];
  if (!territory) throw new Error(`Unknown territory: ${territoryId}`);
  if (territory.owner !== state.currentPlayer) {
    throw new Error("Choose your capital from your own territories.");
  }
  const chosen = Object.values(state.capitals ?? {});
  const chosenContinents = chosen.map((id) => TERRITORIES[id].continent);
  const ownContinents = new Set(ownedTerritories(state, state.currentPlayer)
    .map((id) => TERRITORIES[id].continent));
  const hasDifferentContinent = [...ownContinents]
    .some((continent) => !chosenContinents.includes(continent));
  if (hasDifferentContinent && chosenContinents.includes(TERRITORIES[territoryId].continent)) {
    throw new Error("Capitals must be in different continents where possible.");
  }
  const hasNonAdjacent = ownedTerritories(state, state.currentPlayer)
    .some((id) => !chosen.some((capital) => TERRITORIES[capital].neighbors.includes(id)));
  if (hasNonAdjacent && chosen.some((capital) => TERRITORIES[capital].neighbors.includes(territoryId))) {
    throw new Error("Capitals cannot start adjacent to another capital where avoidable.");
  }
  state.capitals[state.currentPlayer] = territoryId;
  state.capitalDraft.index += 1;
  if (state.capitalDraft.index >= state.capitalDraft.order.length) {
    state.capitalDraft = null;
    state.currentPlayer = 0;
    startTurn(state);
  } else {
    state.currentPlayer = state.capitalDraft.order[state.capitalDraft.index];
  }
  return state;
}

export function manualClaim(state, territoryId) {
  if (state.phase !== "setup-claim") throw new Error("Territories are claimed during manual setup.");
  const territory = state.territories[territoryId];
  if (!territory) throw new Error(`Unknown territory: ${territoryId}`);
  if (territory.owner !== -1) throw new Error("That territory is already claimed.");
  territory.owner = state.currentPlayer;
  territory.armies = 1;
  const unclaimed = TERRITORY_IDS.filter((id) => state.territories[id].owner === -1);
  if (unclaimed.length === 0) {
    state.phase = "setup-place";
    state.setup.stage = "place";
    state.setup.remainingArmies = state.players.map((player) => {
      let starting = { 2: 40, 3: 35, 4: 30, 5: 25, 6: 20 }[state.players.length];
      if (state.teamMode === "2v1" && player.id === 1) starting *= 2;
      return starting - ownedTerritories(state, player.id).length;
    });
    state.currentPlayer = 0;
  } else {
    advanceSetupPlayer(state);
  }
  return state;
}

export function manualPlace(state, territoryId) {
  if (state.phase !== "setup-place") throw new Error("Armies are placed during manual setup.");
  const territory = state.territories[territoryId];
  if (!territory) throw new Error(`Unknown territory: ${territoryId}`);
  if (territory.owner !== state.currentPlayer) {
    throw new Error("Place setup armies on your own territory.");
  }
  if (state.setup.remainingArmies[state.currentPlayer] <= 0) {
    throw new Error("No setup armies left for this player.");
  }
  territory.armies += 1;
  state.setup.remainingArmies[state.currentPlayer] -= 1;
  if (state.setup.remainingArmies.every((count) => count === 0)) {
    state.setup = null;
    state.currentPlayer = 0;
    if (state.gameMode === "capital") {
      startCapitalDraft(state);
    } else {
      startTurn(state);
    }
  } else {
    do {
      advanceSetupPlayer(state);
    } while (state.setup.remainingArmies[state.currentPlayer] === 0);
  }
  return state;
}

export function validateState(state) {
  const errors = [];
  for (const id of TERRITORY_IDS) {
    const territory = state.territories[id];
    if (!territory) errors.push(`Missing territory ${id}`);
    else {
      const inSetup = state.phase?.startsWith("setup-");
      if (!state.players[territory.owner] && territory.owner !== -2 && !(inSetup && territory.owner === -1)) {
        errors.push(`${id} has invalid owner`);
      }
      if (!Number.isInteger(territory.armies)
          || territory.armies < ((inSetup && territory.owner === -1) || territory.owner === -2 ? 0 : 1)) {
        errors.push(`${id} must have at least 1 army`);
      }
    }
  }
  if (state.deck && state.discard) {
    const allCards = [
      ...state.deck,
      ...state.discard,
      ...state.players.flatMap((player) => player.cards),
    ];
    if (allCards.length !== 44) errors.push(`Cards must total 44, found ${allCards.length}`);
    if (new Set(allCards.map((card) => card.id)).size !== allCards.length) {
      errors.push("Duplicate cards in deck, discard, or hands");
    }
  }
  if (!state.players[state.currentPlayer]?.alive && state.phase !== "gameOver") {
    errors.push("Current player is not alive");
  }
  if (errors.length) throw new Error(errors.join("; "));
  return true;
}
