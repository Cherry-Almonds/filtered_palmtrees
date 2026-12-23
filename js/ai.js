// AI interface for later. The engine must stay UI-independent so an
// AI player can choose from the same legal actions as a human.
// v1 plan: heuristics only (border reinforcement, favorable attacks,
// continent completion, breaking enemy continent bonuses).

export function chooseReinforcement(_state, _playerId) {
  throw new Error("AI not implemented yet.");
}

export function chooseAttack(_state, _playerId) {
  throw new Error("AI not implemented yet.");
}

export function chooseFortify(_state, _playerId) {
  throw new Error("AI not implemented yet.");
}
