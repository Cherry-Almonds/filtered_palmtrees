import { CONTINENTS, TERRITORIES, TERRITORY_IDS, territoriesInContinent } from "./map-data.js";
import { createGame } from "./game-state.js";
import { attack, cardTradeValue, endAttackPhase, endTurn, fortify, placeReinforcement, startTurn, tradeCards, validateState } from "./rules.js";
import { cardLabel } from "./cards.js";
import { clearSave, loadFromStorage, parseSave, saveToStorage, serializeSave } from "./save.js";
import { aiTurnSteps } from "./ai.js";
import { createRng } from "./rng.js";

const svg = document.querySelector("#map");
const statusEl = document.querySelector("#status");
const selectedEl = document.querySelector("#selected");
const logEl = document.querySelector("#log");

let state;
let rng;
let selected = null;
let aiRunning = false;

function log(message) {
  state.log.push(message);
  renderLog();
}

function renderLog() {
  logEl.innerHTML = "";
  for (const entry of state.log.slice(-12).reverse()) {
    const li = document.createElement("li");
    li.textContent = entry;
    logEl.append(li);
  }
}

function autosave() {
  try {
    saveToStorage(localStorage, state, rng);
  } catch (error) {
    console.warn("Autosave failed:", error);
  }
}

function render() {
  validateState(state);
  autosave();
  const player = state.players[state.currentPlayer];
  statusEl.textContent = state.phase === "gameOver"
    ? `${state.players[state.winner].name} wins`
    : `${player.name}: ${state.phase}` +
      (state.reinforcements > 0 ? `, place ${state.reinforcements}` : "");

  svg.innerHTML = "";
  const drawnEdges = new Set();
  for (const id of TERRITORY_IDS) {
    for (const neighbor of TERRITORIES[id].neighbors) {
      const key = [id, neighbor].sort().join("|");
      if (drawnEdges.has(key)) continue;
      drawnEdges.add(key);
      // Skip the long Alaska-Kamchatka line across the whole map.
      if (key === "alaska|kamchatka") continue;
      const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
      line.setAttribute("x1", TERRITORIES[id].x);
      line.setAttribute("y1", TERRITORIES[id].y);
      line.setAttribute("x2", TERRITORIES[neighbor].x);
      line.setAttribute("y2", TERRITORIES[neighbor].y);
      line.setAttribute("class", "edge");
      svg.append(line);
    }
  }

  for (const id of TERRITORY_IDS) {
    const territory = TERRITORIES[id];
    const owner = state.players[state.territories[id].owner];
    const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    circle.setAttribute("cx", territory.x);
    circle.setAttribute("cy", territory.y);
    circle.setAttribute("r", 24);
    circle.setAttribute("fill", owner.color);
    circle.setAttribute("class", `territory${selected === id ? " selected" : ""}`);
    circle.addEventListener("click", () => onTerritoryClick(id));
    const title = document.createElementNS("http://www.w3.org/2000/svg", "title");
    title.textContent = `${territory.name}, ${CONTINENTS[territory.continent].name}`;
    circle.append(title);
    svg.append(circle);

    const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
    label.setAttribute("x", territory.x);
    label.setAttribute("y", territory.y + 4);
    label.setAttribute("class", "territory-label");
    label.textContent = state.territories[id].armies;
    svg.append(label);
  }
  document.querySelector("#end-attack").disabled = state.phase !== "attack";
  document.querySelector("#end-turn").disabled = state.phase !== "fortify";
  renderPlayers();
  renderCards();
  renderLog();
}

function continentsHeld(playerId) {
  return Object.entries(CONTINENTS)
    .filter(([continentId]) =>
      territoriesInContinent(continentId)
        .every((id) => state.territories[id].owner === playerId))
    .map(([, continent]) => `${continent.name} (+${continent.bonus})`);
}

function renderPlayers() {
  const panel = document.querySelector("#player-panel");
  panel.innerHTML = "";
  for (const player of state.players) {
    const territories = TERRITORY_IDS.filter(
      (id) => state.territories[id].owner === player.id
    );
    const armies = territories.reduce(
      (sum, id) => sum + state.territories[id].armies, 0
    );
    const continents = continentsHeld(player.id);
    const row = document.createElement("div");
    row.className = "player-row"
      + (player.id === state.currentPlayer && state.phase !== "gameOver" ? " current" : "")
      + (player.alive ? "" : " eliminated");
    const dot = document.createElement("span");
    dot.className = "player-dot";
    dot.style.background = player.color;
    const text = document.createElement("span");
    text.textContent =
      `${player.name} · ${player.isAI ? "AI" : "Human"} · ` +
      `${player.alive ? "Alive" : "Eliminated"} · ` +
      `${territories.length} territories · ${armies} armies · ` +
      `${player.cards.length} cards` +
      (continents.length ? ` · ${continents.join(", ")}` : "");
    row.append(dot, text);
    panel.append(row);
  }

  const banner = document.querySelector("#elimination-banner");
  if (state.lastElimination) {
    const { playerId, byPlayerId, turn } = state.lastElimination;
    document.querySelector("#elimination-text").textContent =
      `${state.players[playerId].name} was eliminated by ` +
      `${state.players[byPlayerId].name} on turn ${turn}.`;
    banner.hidden = false;
  } else {
    banner.hidden = true;
  }

  const winPanel = document.querySelector("#win-panel");
  if (state.phase === "gameOver" && state.winner !== null) {
    const winner = state.players[state.winner];
    const stats = state.stats?.[state.winner] ?? {};
    document.querySelector("#win-title").textContent = `${winner.name} wins`;
    document.querySelector("#win-stats").textContent =
      `Turn ${state.turn} · ${stats.captures ?? 0} captures · ` +
      `${stats.eliminations ?? 0} eliminations · ` +
      `${stats.setsTraded ?? 0} sets traded · ` +
      `${stats.cardsEarned ?? 0} cards earned.`;
    winPanel.hidden = false;
  } else {
    winPanel.hidden = true;
  }
}

function renderCards() {
  const player = state.players[state.currentPlayer];
  const info = document.querySelector("#card-info");
  const counts = state.players
    .map((p) => `${p.name}: ${p.cards.length}`)
    .join(" · ");
  info.textContent =
    `${player.name}'s cards. Next set trades for ` +
    `${cardTradeValue(state.cardTradeCount)} armies. Deck ${state.deck.length}, ` +
    `discard ${state.discard.length}. Hands — ${counts}.`;
  const wrap = document.querySelector("#cards");
  wrap.innerHTML = "";
  if (player.cards.length === 0) {
    wrap.textContent = "No cards yet. Capture a territory to earn one.";
    return;
  }
  for (const card of player.cards) {
    const label = document.createElement("label");
    const box = document.createElement("input");
    box.type = "checkbox";
    box.value = card.id;
    box.className = "card-choice";
    label.append(box, ` ${cardLabel(card, card.territoryId ? TERRITORIES[card.territoryId].name : "")}`);
    wrap.append(label);
  }
}

function describe(id) {
  const territory = TERRITORIES[id];
  const owner = state.players[state.territories[id].owner];
  selectedEl.textContent =
    `${territory.name} (${CONTINENTS[territory.continent].name}): ` +
    `${owner.name}, ${state.territories[id].armies} armies. ` +
    `Borders: ${territory.neighbors.map((n) => TERRITORIES[n].name).join(", ")}.`;
}

function onTerritoryClick(id) {
  if (aiRunning) {
    describe(id);
    return;
  }
  try {
    if (state.phase === "reinforce") {
      placeReinforcement(state, id, 1);
      selected = id;
      log(`${state.players[state.currentPlayer].name} reinforced ${TERRITORIES[id].name}.`);
    } else if (state.reinforcements > 0 && state.territories[id].owner === state.currentPlayer
               && state.phase !== "fortify") {
      placeReinforcement(state, id, 1);
      selected = id;
    } else if (state.phase === "attack") {
      if (!selected || state.territories[id].owner === state.currentPlayer) {
        selected = id;
      } else {
        const from = selected;
        const chosenDice = Number(document.querySelector("#attack-dice").value);
        const dice = Math.min(chosenDice, state.territories[from].armies - 1);
        const result = attack(state, from, id, dice, rng);
        log(
          `${TERRITORIES[from].name} attacked ${TERRITORIES[id].name}: ` +
          `${result.attackerRolls.join(",")} vs ${result.defenderRolls.join(",")}` +
          (result.captured ? ", captured." : ".")
        );
        selected = result.captured ? id : from;
      }
    } else if (state.phase === "fortify") {
      if (!selected || state.territories[selected].owner !== state.currentPlayer || selected === id) {
        selected = id;
      } else {
        const from = selected;
        const count = Number(document.querySelector("#fortify-count").value);
        fortify(state, from, id, count);
        log(`${state.players[state.currentPlayer].name} fortified ${count} ` +
            `arm${count === 1 ? "y" : "ies"} from ${TERRITORIES[from].name} to ${TERRITORIES[id].name}.`);
        selected = id;
      }
    } else {
      selected = id;
    }
    describe(id);
  } catch (error) {
    selectedEl.textContent = error.message;
    selected = id;
    describe(id);
    selectedEl.textContent = `${error.message} ${selectedEl.textContent}`;
  }
  render();
}

function newGame() {
  if (aiRunning) return;
  const count = Number(document.querySelector("#player-count").value);
  const aiCount = Math.min(
    Number(document.querySelector("#ai-count").value),
    count - 1
  );
  const seed = Number(document.querySelector("#seed").value || 1);
  const names = ["Red", "Blue", "Green", "Yellow", "Purple", "Orange"]
    .slice(0, count)
    .map((name, index) => (index >= count - aiCount ? `${name} (AI)` : name));
  state = createGame({ playerNames: names, seed, aiCount });
  rng = createRng(seed + 1000);
  selected = null;
  startTurn(state);
  selectedEl.textContent = "Click a territory.";
  render();
  maybeRunAi();
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function maybeRunAi() {
  if (aiRunning) return;
  while (state.phase !== "gameOver" && state.players[state.currentPlayer].isAI) {
    aiRunning = true;
    try {
      for (const action of aiTurnSteps(state, rng)) {
        log(action.message);
        render();
        await delay(action.type === "attack" ? 550 : action.type === "reinforce" ? 90 : 300);
      }
    } catch (error) {
      selectedEl.textContent = `AI error: ${error.message}`;
      break;
    } finally {
      aiRunning = false;
    }
    render();
  }
}

document.querySelector("#new-game").addEventListener("click", newGame);
document.querySelector("#play-again").addEventListener("click", newGame);
document.querySelector("#dismiss-elimination").addEventListener("click", () => {
  state.lastElimination = null;
  render();
});
document.querySelector("#trade-cards").addEventListener("click", () => {
  const chosen = [...document.querySelectorAll(".card-choice:checked")].map((box) => box.value);
  try {
    const result = tradeCards(state, chosen);
    log(`${state.players[state.currentPlayer].name} traded a set for ${result.armies} armies` +
        (result.bonusTerritory
          ? `, plus 2 on ${TERRITORIES[result.bonusTerritory].name}.`
          : "."));
  } catch (error) {
    selectedEl.textContent = error.message;
  }
  render();
});

document.querySelector("#end-attack").addEventListener("click", () => {
  try {
    endAttackPhase(state);
    selected = null;
    log("Attack phase ended. Fortify once, or end your turn.");
  } catch (error) {
    selectedEl.textContent = error.message;
  }
  render();
});
document.querySelector("#end-turn").addEventListener("click", () => {
  try {
    const endingPlayer = state.players[state.currentPlayer].name;
    endTurn(state, rng);
    selected = null;
    if (state.lastCardDrawn) {
      const card = state.lastCardDrawn;
      log(`${endingPlayer} earned a card: ` +
          `${cardLabel(card, card.territoryId ? TERRITORIES[card.territoryId].name : "")}.`);
    }
    log(`${state.players[state.currentPlayer].name} to move.`);
  } catch (error) {
    selectedEl.textContent = error.message;
  }
  render();
  maybeRunAi();
});

function resumeOrNewGame() {
  try {
    const saved = loadFromStorage(localStorage);
    if (saved) {
      state = saved.state;
      rng = createRng((state.seed ?? 1) + 1000, saved.rngState);
      selected = null;
      selectedEl.textContent = "Resumed saved game. Click a territory.";
      log(`Resumed saved game (turn ${state.turn}, ${state.phase} phase).`);
      render();
      maybeRunAi();
      return;
    }
  } catch (error) {
    console.warn("Saved game could not be loaded:", error);
    clearSave(localStorage);
  }
  newGame();
}

document.querySelector("#export-save").addEventListener("click", () => {
  const blob = new Blob([serializeSave(state, rng)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `risk-save-turn-${state.turn}.json`;
  link.click();
  URL.revokeObjectURL(url);
});

document.querySelector("#import-save").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    const saved = parseSave(await file.text());
    state = saved.state;
    rng = createRng((state.seed ?? 1) + 1000, saved.rngState);
    selected = null;
    selectedEl.textContent = "Imported saved game. Click a territory.";
    log(`Imported saved game (turn ${state.turn}, ${state.phase} phase).`);
  } catch (error) {
    selectedEl.textContent = `Import failed: ${error.message}`;
  }
  event.target.value = "";
  render();
  maybeRunAi();
});

resumeOrNewGame();

// --- PWA: offline cache + update prompt ---
// Service workers require HTTPS (GitHub Pages) or localhost. They do
// not run from file://, which is expected: install from the hosted
// page once, then the game works offline from the home screen / app.
if ("serviceWorker" in navigator) {
  window.addEventListener("load", async () => {
    try {
      const registration = await navigator.serviceWorker.register("./service-worker.js");
      const updateButton = document.querySelector("#update-app");
      const showUpdate = (worker) => {
        updateButton.hidden = false;
        updateButton.addEventListener("click", () => {
          worker.postMessage({ type: "SKIP_WAITING" });
        }, { once: true });
      };
      if (registration.waiting) showUpdate(registration.waiting);
      registration.addEventListener("updatefound", () => {
        const worker = registration.installing;
        if (!worker) return;
        worker.addEventListener("statechange", () => {
          if (worker.state === "installed" && navigator.serviceWorker.controller) {
            showUpdate(worker);
          }
        });
      });
      let reloading = false;
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (reloading) return;
        reloading = true;
        window.location.reload();
      });
    } catch (error) {
      console.warn("Service worker registration failed:", error);
    }
  });
}

const offlineStatus = document.querySelector("#offline-status");
function renderOnlineStatus() {
  offlineStatus.textContent = navigator.onLine
    ? "Online. After this load, the game is cached for offline play."
    : "Offline. Playing from the cached app.";
}
window.addEventListener("online", renderOnlineStatus);
window.addEventListener("offline", renderOnlineStatus);
renderOnlineStatus();
