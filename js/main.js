import { CONTINENTS, TERRITORIES, TERRITORY_IDS, setMap, territoriesInContinent } from "./map-data.js";
import { createGame } from "./game-state.js";
import { attack, cardTradeValue, confirmCaptureMove, endAttackPhase, endTurn, fortify, hasFortifyPath, capitalExposure, chooseCapital, manualClaim, manualPlace, placeReinforcement, reinforcementBreakdown, startCapitalDraft, startTurn, tradeCards, validateState } from "./rules.js";
import { cardLabel } from "./cards.js";
import { clearSave, loadFromStorage, parseSave, saveToStorage, serializeSave } from "./save.js";
import { aiCapitalStep, aiSetupStep, aiTurnSteps } from "./ai.js";
import { CONTINENT_BORDERS, SHORT_LABELS, TERRITORY_ANCHORS, TERRITORY_PATHS } from "./map-shapes.js";
import { US_REGION_BORDERS, US_TERRITORY_ANCHORS, US_TERRITORY_PATHS } from "./us-map-shapes.js";
import { US_REGION_COLORS } from "./us-map-data.js";
import { EUROPE_REGION_BORDERS, EUROPE_TERRITORY_ANCHORS, EUROPE_TERRITORY_PATHS } from "./europe-map-shapes.js";
import { EUROPE_REGION_COLORS } from "./europe-map-data.js";
import { EUROPE_GREY_LAND } from "./europe-grey-land.js";
import { EUROPE84_ANCHORS, EUROPE84_PATHS } from "./europe84-shapes.js";
import { EUROPE84_REGION_COLORS } from "./europe84-map-data.js";
import { bindSettings, syncSettings } from "./settings.js";
bindSettings();
import { createRng } from "./rng.js";

const svg = document.querySelector("#map");
function anchorFor(id) {
  if (state?.mapId === "us") return US_TERRITORY_ANCHORS[id];
  if (state?.mapId === "europe") return EUROPE_TERRITORY_ANCHORS[id];
  if (state?.mapId === "europe84") return EUROPE84_ANCHORS[id];
  return TERRITORY_ANCHORS[id];
}
function pathFor(id) {
  if (state?.mapId === "us") return US_TERRITORY_PATHS[id];
  if (state?.mapId === "europe") return EUROPE_TERRITORY_PATHS[id];
  if (state?.mapId === "europe84") return EUROPE84_PATHS[id];
  return TERRITORY_PATHS[id];
}
const statusEl = document.querySelector("#status");
const selectedEl = document.querySelector("#selected");
const logEl = document.querySelector("#log");

let state;
let rng;
let selected = null;
let aiRunning = false;
let winDismissed = false;
let pendingConfirm = null;
let aiScheduled = false;
let battleHighlight = null;
let attackSession = null;
let aiGeneration = 0;
let aiPaused = false;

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
  if (typeof aiPaused !== "undefined" && aiPaused) return;
  try {
    saveToStorage(localStorage, state, rng);
  } catch (error) {
    console.warn("Autosave failed:", error);
  }
}

const DICE_FACES = ["", "⚀", "⚁", "⚂", "⚃", "⚄", "⚅"];
let battleTimer = null;
let audioContext = null;

function playTone(frequency, duration = 0.12) {
  if (document.querySelector("#sound-toggle")?.value === "off") return;
  try {
    audioContext ??= new (window.AudioContext || window.webkitAudioContext)();
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.08, audioContext.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + duration);
    oscillator.connect(gain).connect(audioContext.destination);
    oscillator.start();
    oscillator.stop(audioContext.currentTime + duration);
  } catch {
    // Sound is optional; never block the game on audio.
  }
}

function showBattle(fromId, toId, result) {
  battleHighlight = { fromId, toId };
  const overlay = document.querySelector("#battle-overlay");
  const portraits = { samurai: "⚔️ Samurai", french: "🎖️ French 1800s",
    german: "🪖 German WWI", american: "⭐ American" };
  document.querySelector("#battle-title").textContent =
    `` +
    `${TERRITORIES[fromId].name} → ${TERRITORIES[toId].name}`;
  document.querySelector("#battle-attacker-dice").textContent =
    result.attackerRolls.map((roll) => DICE_FACES[roll]).join(" ");
  document.querySelector("#battle-defender-dice").textContent =
    result.defenderRolls.map((roll) => DICE_FACES[roll]).join(" ");
  const losses = result.attackerLosses !== undefined
    ? ` Attacker lost ${result.attackerLosses}, defender lost ${result.defenderLosses}.`
    : "";
  document.querySelector("#battle-result").textContent = (result.captured
    ? `Captured ${TERRITORIES[toId].name}!`
    : "Territory held.") + losses;
  overlay.hidden = false;
  playTone(result.captured ? 660 : 330, result.captured ? 0.22 : 0.12);
  clearTimeout(battleTimer);
  battleTimer = setTimeout(() => {
    overlay.hidden = true;
    battleHighlight = null;
    render();
  }, 2400);
}

function render() {
  validateState(state);
  autosave();
  const player = state.players[state.currentPlayer];
  const breakdown = state.phase === "reinforce"
    ? reinforcementBreakdown(state, state.currentPlayer) : null;
  const breakdownText = breakdown
    ? ` (${breakdown.territoryArmies} territories` +
      breakdown.continents.map((c) => ` + ${c.bonus} ${c.name}`).join("") +
      (breakdown.capitalBonus ? " + 1 capital" : "") + ")"
    : "";
  const teamLabel = state.teamMode && state.teamMode !== "none"
    ? ` (Team ${player.team + 1})` : "";
  statusEl.textContent = state.phase === "capital-draft"
    ? `${player.name}${teamLabel}: choose your capital (reverse order draft)`
    : state.phase === "setup-claim"
    ? `${player.name}${teamLabel}: claim a territory`
    : state.phase === "setup-place"
      ? `${player.name}${teamLabel}: place setup armies (${state.setup.remainingArmies[state.currentPlayer]} left)`
      : state.phase === "gameOver"
    ? `${state.players[state.winner].name} wins`
    : `${player.name}${teamLabel}: ${state.phase}` +
      (state.reinforcements > 0 ? `, place ${state.reinforcements}${breakdownText}` : "");

  for (const item of document.querySelectorAll("#phase-indicator li")) {
    item.classList.toggle("active", item.dataset.phase === state.phase);
  }
  svg.innerHTML = "";
  const NS = "http://www.w3.org/2000/svg";
  const make = (tag, attrs = {}) => {
    const el = document.createElementNS(NS, tag);
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
    return el;
  };

  // Ocean: gradient, soft latitude lines, and a subtle vignette.
  const defs = make("defs");
  defs.innerHTML = `
    <radialGradient id="ocean" cx="50%" cy="42%" r="80%">
      <stop offset="0%" stop-color="#2e86c1"/>
      <stop offset="55%" stop-color="#21618c"/>
      <stop offset="100%" stop-color="#154360"/>
    </radialGradient>
    <filter id="land-shadow" x="-5%" y="-5%" width="110%" height="110%">
      <feDropShadow dx="0" dy="3" stdDeviation="3" flood-opacity="0.45"/>
    </filter>`;
  svg.append(defs);
  svg.append(make("rect", { x: 0, y: 0, width: 1200, height: 620, fill: "url(#ocean)" }));
  for (let y = 80; y < 620; y += 80) {
    svg.append(make("line", {
      x1: 0, y1: y, x2: 1200, y2: y, class: "ocean-line",
    }));
  }

  // Sea routes between neighboring territories, under the land.
  const drawnEdges = new Set();
  for (const id of TERRITORY_IDS) {
    for (const neighbor of TERRITORIES[id].neighbors) {
      const key = [id, neighbor].sort().join("|");
      if (drawnEdges.has(key)) continue;
      drawnEdges.add(key);
      if (key === "alaska|kamchatka") continue; // wrap markers instead
      svg.append(make("line", {
        x1: anchorFor(id).x, y1: anchorFor(id).y,
        x2: anchorFor(neighbor).x, y2: anchorFor(neighbor).y,
        class: "edge",
      }));
    }
  }

  const legalTargets = new Set();
  if (selected && state.territories[selected]?.owner === state.currentPlayer) {
    if (state.phase === "attack") {
      for (const neighbor of TERRITORIES[selected].neighbors) {
        if (state.territories[neighbor].owner !== state.currentPlayer) {
          legalTargets.add(neighbor);
        }
      }
    }
    if (state.phase === "fortify") {
      for (const id of TERRITORY_IDS) {
        if (id !== selected
            && state.territories[id].owner === state.currentPlayer
            && hasFortifyPath(state, selected, id)) {
          legalTargets.add(id);
        }
      }
    }
  }

  if (state.mapId === "europe" || state.mapId === "europe84") {
    svg.append(make("path", {
      d: EUROPE_GREY_LAND, fill: "#808b96", opacity: "0.8",
      class: "unplayable-land", "fill-rule": "evenodd",
    }));
  }

  // Territory shapes, filled by owner.
  for (const id of TERRITORY_IDS) {
    const territory = TERRITORIES[id];
    const owner = state.players[state.territories[id].owner] ?? { color: "#808b96", name: "Unclaimed" };
    const polygon = make("path", {
      d: pathFor(id),
      "fill-rule": "evenodd",
      fill: owner.color,
      class: "territory"
        + (selected === id ? " selected" : "")
        + (legalTargets.has(id) ? " legal-target" : "")
        + (battleHighlight?.fromId === id ? " battle-attacker" : "")
        + (battleHighlight?.toId === id ? " battle-defender" : "")
        + (territory.continent === "europe" ? " europe-main" : "")
        + (state.teamMode && state.teamMode !== "none"
          && state.territories[id].owner >= 0
          && state.players[state.territories[id].owner]?.team
            === state.players[state.currentPlayer]?.team
          && state.territories[id].owner !== state.currentPlayer
          ? " ally-territory" : ""),
      filter: "url(#land-shadow)",
    });
    polygon.addEventListener("click", () => onTerritoryClick(id));
    const title = make("title");
    title.textContent = `${territory.name}, ${CONTINENTS[territory.continent].name} ` +
      `(+${CONTINENTS[territory.continent].bonus})`;
    polygon.append(title);
    svg.append(polygon);
  }

  // Continent borders follow the exact territory lines (union
  // boundary of the continent's territories). Gold until one player
  // claims the whole continent, then that player's color.
  for (const [continentId, continent] of Object.entries(CONTINENTS)) {
    const border = state.mapId === "us" ? US_REGION_BORDERS[continentId]
      : state.mapId === "europe" ? EUROPE_REGION_BORDERS[continentId] : state.mapId === "europe84" ? null
      : CONTINENT_BORDERS[continentId];
    if (!border && state.mapId !== "europe84") continue;
    const owners = new Set(
      territoriesInContinent(continentId).map((id) => state.territories[id].owner)
    );
    const claimed = owners.size === 1 && [...owners][0] >= 0;
    const claimColor = state.mapId === "us" ? US_REGION_COLORS[continentId]
      : state.mapId === "europe84" ? EUROPE84_REGION_COLORS[continentId] : state.mapId === "europe" ? EUROPE_REGION_COLORS[continentId]
      : claimed ? state.players[[...owners][0]].color : "#f9e79f";
    if (state.mapId === "us") {
      svg.append(make("path", {
        d: border.path, class: "continent-border us-region-gap",
        style: "stroke:#0d1b2a",
      }));
    }
    if (border) svg.append(make("path", {
      d: border.path,
      class: `continent-border${claimed ? " claimed" : ""}${state.mapId === "us" ? " us-region" : ""}`,
      stroke: claimColor,
      style: `stroke:${claimColor}`,
    }));
    if (state.mapId === "us") continue;
    if (state.mapId === "europe" || state.mapId === "europe84") {
      const ids = territoriesInContinent(continentId);
      const cx = ids.reduce((s, id) => s + anchorFor(id).x, 0) / ids.length;
      const cy = ids.reduce((s, id) => s + anchorFor(id).y, 0) / ids.length;
      const label = make("text", { x: cx, y: cy - 24, class: "continent-label region-label", fill: claimColor });
      label.textContent = `${continent.name} +${continent.bonus}`;
      svg.append(label);
      continue;
    }
    const label = make("text", {
      x: border.labelX, y: border.labelY, class: "continent-label",
      fill: claimColor,
    });
    label.textContent = claimed
      ? `${continent.name} +${continent.bonus} · ${state.players[[...owners][0]].name}`
      : `${continent.name} +${continent.bonus}`;
    svg.append(label);
  }

  const SEA_ROUTES = [
    ["japan", "mongolia"], ["japan", "kamchatka"],
    ["great-britain", "iceland"], ["great-britain", "scandinavia"],
    ["great-britain", "northern-europe"], ["iceland", "greenland"],
    ["iceland", "scandinavia"], ["indonesia", "siam"],
    ["indonesia", "new-guinea"], ["madagascar", "east-africa"],
    ["madagascar", "south-africa"],
  ];
  for (const [a, b] of state.mapId === "world" ? SEA_ROUTES : []) {
    svg.append(make("line", {
      x1: anchorFor(a).x, y1: anchorFor(a).y,
      x2: anchorFor(b).x, y2: anchorFor(b).y,
      class: "sea-route",
    }));
  }

  if (battleHighlight) {
    const from = anchorFor(battleHighlight.fromId);
    const to = anchorFor(battleHighlight.toId);
    svg.append(make("line", {
      x1: from.x, y1: from.y, x2: to.x, y2: to.y, class: "battle-arrow",
    }));
  }

  // Alaska-Kamchatka wrap-around markers at the map edges.
  for (const [x, text] of state.mapId === "world" ? [[55, "← Kamchatka"], [1145, "Alaska →"]] : []) {
    const marker = make("text", { x, y: 155, class: "wrap-marker" });
    marker.textContent = text;
    svg.append(marker);
  }

  if (state.mapId === "us") {
    const nc = anchorFor("north-carolina");
    const me = anchorFor("maine");
    svg.append(make("path", {
      d: `M${nc.x},${nc.y} Q1180,300 ${me.x},${me.y}`,
      class: "sea-route",
    }));
  }

  // Territory names and army badges.
  for (const id of TERRITORY_IDS) {
    const territory = TERRITORIES[id];
    const anchor = anchorFor(id);
    const name = make("text", {
      x: anchor.x, y: anchor.y - 10, class: "territory-name",
    });
    name.textContent = state.mapId === "europe84" ? "" : SHORT_LABELS[id] ?? territory.name;
    svg.append(name);
    svg.append(make("circle", {
      cx: anchor.x, cy: anchor.y + 9, r: 11, class: "army-badge",
    }));
    const armies = make("text", {
      x: anchor.x, y: anchor.y + 13, class: "territory-label",
    });
    armies.textContent = state.territories[id].armies;
    svg.append(armies);
  }

  if (state.mapId === "us") {
    for (const id of TERRITORY_IDS) {
      const region = TERRITORIES[id].continent;
      if (region !== "rockies" && region !== "appalachian") continue;
      const anchor = anchorFor(id);
      const mountain = make("text", {
        x: anchor.x - 18, y: anchor.y + 26, class: "mountain-texture",
      });
      mountain.textContent = "▲▲";
      svg.append(mountain);
    }
  }

  for (const [playerId, territoryId] of Object.entries(state.capitals ?? {})) {
    const anchor = anchorFor(territoryId);
    const star = make("text", {
      x: anchor.x + 16, y: anchor.y - 14, class: "capital-star",
      fill: state.players[playerId].color,
    });
    star.textContent = "★";
    const title = make("title");
    title.textContent = `${state.players[playerId].name} capital`;
    star.append(title);
    svg.append(star);
  }
  const aiTurn = state.players[state.currentPlayer]?.isAI;
  syncReinforceSlider();
  document.querySelector("#turn-controls").hidden = aiTurn
    || (state.phase !== "attack" && state.phase !== "fortify");
  document.querySelector("#clear-selection").hidden = !selected;
  document.querySelector("#end-attack").hidden = state.phase !== "attack";
  document.querySelector("#end-turn").hidden = state.phase !== "fortify";
  document.querySelector("#end-attack").disabled = aiTurn || state.phase !== "attack";
  document.querySelector("#end-turn").disabled = aiTurn || state.phase !== "fortify";
  renderAttackSession();
  renderPlayers();
  renderCards();
  renderLog();
  // Safety net: whenever it becomes an AI player's decision (manual
  // draft, capital draft, or turn), schedule the AI to act. This
  // covers every path that changes the current player.
  if (!aiRunning && !aiScheduled && state.phase !== "gameOver"
      && state.players[state.currentPlayer]?.isAI) {
    aiScheduled = true;
    setTimeout(() => {
      aiScheduled = false;
      maybeRunAi();
    }, 60);
  }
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
      `${player.name}${state.teamMode && state.teamMode !== "none" ? ` · Team ${player.team + 1}` : ""} · ${player.isAI ? "AI" : "Human"} · ` +
      `${player.alive ? "Alive" : "Eliminated"} · ` +
      `${territories.length} territories · ${armies} armies · ` +
      `${player.cards.length} cards` +
      (continents.length ? ` · ${continents.join(", ")}` : "");
    row.append(dot, text);
    panel.append(row);
  }

  const banner = document.querySelector("#elimination-banner");
  const eliminationKey = state.lastElimination
    ? `${state.lastElimination.playerId}-${state.lastElimination.turn}` : null;
  if (state.lastElimination && eliminationKey !== window.__shownElimination) {
    window.__shownElimination = eliminationKey;
    const { playerId, byPlayerId, turn } = state.lastElimination;
    document.querySelector("#elimination-text").textContent =
      `${state.players[playerId].name} was eliminated by ` +
      `${state.players[byPlayerId].name} on turn ${turn}.`;
    banner.hidden = false;
    if (state.players[playerId].isAI) {
      setTimeout(() => { banner.hidden = true; }, 1000);
    }
  } else {
    banner.hidden = true;
  }

  const winPanel = document.querySelector("#win-panel");
  if (state.phase === "gameOver" && state.winner !== null && !winDismissed) {
    const winner = state.players[state.winner];
    const stats = state.stats?.[state.winner] ?? {};
    document.querySelector("#win-title").textContent = `${winner.name} wins`;
    document.querySelector("#win-stats").textContent =
      `Turn ${state.turn} · ${stats.captures ?? 0} captures · ` +
      `${stats.eliminations ?? 0} eliminations · ` +
      `${stats.setsTraded ?? 0} sets traded · ` +
      `${stats.cardsEarned ?? 0} cards earned.`;
    const history = state.history ?? [];
    const maxTurn = Math.max(1, ...history.map((h) => h.turn));
    const maxCount = 42;
    const lines = state.players.map((player) => {
      const coords = history.map((h) => [
        20 + (h.turn / maxTurn) * 460,
        170 - (h.counts[player.id] / maxCount) * 150,
      ]);
      const path = coords.map(([x, y], index) => {
        if (index === 0) return `M${x},${y}`;
        const [px, py] = coords[index - 1];
        const mx = (px + x) / 2;
        return `Q${px},${py} ${mx},${(py + y) / 2} T${x},${y}`;
      }).join(" ");
      return `<path d="${path}" fill="none" stroke="${player.color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>` +
        `<text x="24" y="${18 + player.id * 16}" fill="${player.color}" font-size="12">${player.name}</text>`;
    }).join("");
    document.querySelector("#territory-graph").innerHTML =
      `<svg viewBox="0 0 500 190" role="img" aria-label="Territories over time">` +
      `<line x1="20" y1="170" x2="480" y2="170" stroke="#fff"/>` +
      `<line x1="20" y1="20" x2="20" y2="170" stroke="#fff"/>${lines}` +
      `<text x="430" y="188" fill="#fff" font-size="11">Turn</text></svg>`;
    winPanel.hidden = false;
  } else {
    winPanel.hidden = true;
  }
}

function portraitSvg(owner) {
  const themes = [
    { name: "Samurai", hat: '<path d="M14 18 Q32 2 50 18 L44 22 Q32 12 20 22 Z" fill="#222"/><rect x="28" y="4" width="8" height="10" fill="#c0392b"/>', weapon: '<line x1="48" y1="38" x2="62" y2="20" stroke="#ddd" stroke-width="4"/>' },
    { name: "French 1800s", hat: '<rect x="16" y="8" width="32" height="14" rx="4" fill="#1a5276"/><rect x="14" y="20" width="36" height="5" fill="#f1c40f"/>', weapon: '<line x1="50" y1="58" x2="58" y2="24" stroke="#7e5109" stroke-width="4"/>' },
    { name: "German WWI", hat: '<path d="M14 22 Q32 4 50 22 L50 26 L14 26 Z" fill="#4d5656"/><circle cx="32" cy="8" r="4" fill="#f1c40f"/>', weapon: '<line x1="50" y1="58" x2="60" y2="28" stroke="#222" stroke-width="4"/>' },
    { name: "American", hat: '<rect x="16" y="10" width="32" height="12" rx="3" fill="#2e5a3c"/><rect x="12" y="20" width="40" height="5" fill="#2e5a3c"/>', weapon: '<text x="32" y="48" font-size="16" text-anchor="middle" fill="#fff">★</text>' },
    { name: "British", hat: '<rect x="18" y="4" width="28" height="20" rx="3" fill="#922b21"/><rect x="14" y="22" width="36" height="5" fill="#222"/>', weapon: '<line x1="50" y1="58" x2="58" y2="24" stroke="#7e5109" stroke-width="4"/>' },
    { name: "Roman", hat: '<path d="M14 24 Q32 2 50 24 L44 24 Q32 12 20 24 Z" fill="#b7950b"/><rect x="28" y="2" width="8" height="14" fill="#c0392b"/>', weapon: '<rect x="46" y="34" width="14" height="22" rx="4" fill="#922b21" stroke="#f1c40f"/>' },
  ];
  const order = themes.map((theme, index) => ({ theme, key: (state.seed * (index + 3)) % 97 }))
    .sort((a, b) => a.key - b.key).map((entry) => entry.theme);
  const chosen = Number(document.querySelector("#your-portrait")?.value ?? 3);
  const theme = owner.id === 0 && !owner.isAI
    ? themes[chosen]
    : order.filter((entry) => entry !== themes[chosen])[owner.id % 5] ?? order[owner.id % order.length];
  return `<svg viewBox="0 0 64 64" role="img" aria-label="${theme.name} portrait">` +
    `<ellipse cx="34" cy="60" rx="18" ry="4" fill="rgba(0,0,0,0.25)"/>` + `<circle cx="32" cy="32" r="30" fill="#ffffff"/>` +
    `<path d="M20 58 Q20 42 32 42 Q44 42 44 58" fill="#ffffff" stroke="#111" stroke-width="3"/>` + `<rect x="24" y="48" width="16" height="5" fill="${owner.color}"/>` +
    `<circle cx="32" cy="28" r="17" fill="#ffffff" stroke="#111" stroke-width="3"/>` +
    `<circle cx="26" cy="29" r="2" fill="#222"/><circle cx="38" cy="29" r="2" fill="#222"/>` +
    `<path d="M25 38 Q32 34 39 38" stroke="#922b21" stroke-width="3" fill="none"/>` +
    theme.hat + theme.weapon + `</svg>`;
}

function renderCards() {
  const player = state.players[state.currentPlayer];
  const info = document.querySelector("#card-info");
  info.textContent =
    `${player.name} to trade. Next set: ${cardTradeValue(state.cardTradeCount)} armies. ` +
    `Deck ${state.deck.length}, discard ${state.discard.length}.`;
  const wrap = document.querySelector("#cards");
  wrap.innerHTML = "";
  const orderedPlayers = [...state.players.slice(state.currentPlayer),
    ...state.players.slice(0, state.currentPlayer)];
  for (const owner of orderedPlayers) {
    const hand = document.createElement("section");
    hand.className = "card-hand" + (owner.id === state.currentPlayer ? " current" : "");
    hand.style.borderColor = owner.color;
    hand.style.background = `linear-gradient(180deg, ${owner.color}33, rgba(27,38,49,0.92))`;
    const heading = document.createElement("h3");
    const portrait = document.createElement("span");
    portrait.className = "player-portrait";
    portrait.style.background = owner.color;
    const portraitIcons = ["⚔️", "🎖️", "🪖", "⭐", "👑", "🛡️"];
    const portraitOrder = portraitIcons
      .map((icon, index) => ({ icon, key: (state.seed * (index + 3)) % 97 }))
      .sort((a, b) => a.key - b.key)
      .map((entry) => entry.icon);
    portrait.innerHTML = portraitSvg(owner);
    portrait.title = `${owner.name} portrait`;
    heading.append(portrait, `${owner.name} (${owner.cards.length})`);
    heading.style.color = owner.color;
    hand.append(heading);
    if (owner.cards.length === 0) {
      const empty = document.createElement("span");
      empty.className = "card-chip";
      empty.textContent = "No cards";
      hand.append(empty);
    }
    for (const card of owner.cards) {
      const label = cardLabel(card, card.territoryId ? TERRITORIES[card.territoryId].name : "");
      if (owner.id === state.currentPlayer && !owner.isAI) {
        const labelEl = document.createElement("label");
        const box = document.createElement("input");
        box.type = "checkbox";
        box.value = card.id;
        box.className = "card-choice";
        labelEl.append(box, ` ${label}`);
        hand.append(labelEl);
      } else {
        const chip = document.createElement("span");
        chip.className = "card-chip";
        chip.textContent = label;
        hand.append(chip);
      }
    }
    wrap.append(hand);
  }
}

function describe(id) {
  const territory = TERRITORIES[id];
  const owner = state.players[state.territories[id].owner] ?? { name: "Unclaimed" };
  const capitalOwner = Object.entries(state.capitals ?? {})
    .find(([, territoryId]) => territoryId === id);
  const exposure = state.phase === "capital-draft"
    && state.territories[id].owner === state.currentPlayer
    ? capitalExposure(state, state.currentPlayer, id) : null;
  selectedEl.textContent =
    `${territory.name} (${CONTINENTS[territory.continent].name}): ` +
    `${owner.name}, ${state.territories[id].armies} armies. ` +
    (capitalOwner ? `Capital of ${state.players[capitalOwner[0]].name}. ` : "") +
    (exposure ? `Capital rating: ${exposure.rating} ` +
      `(${exposure.enemyBorders} enemy borders). ` : "") +
    `Borders: ${territory.neighbors.map((n) => TERRITORIES[n].name).join(", ")}.`;
}

function openConfirm(config) {
  pendingConfirm = config;
  document.querySelector("#confirm-title").textContent = config.title;
  document.querySelector("#confirm-text").textContent = config.text;
  document.querySelector("#confirm-battle").hidden = config.kind !== "attack";
  if (config.kind === "attack") {
    const attacker = state.players[state.territories[config.from].owner];
    const defender = state.players[state.territories[config.to].owner];
    document.querySelector("#confirm-attacker-territory").textContent =
      `${TERRITORIES[config.from].name} — ${attacker.name}`;
    document.querySelector("#confirm-attacker-units").textContent =
      `${state.territories[config.from].armies} units in territory`;
    document.querySelector("#confirm-defender-territory").textContent =
      `${TERRITORIES[config.to].name} — ${defender.name}`;
    document.querySelector("#confirm-defender-units").textContent =
      `${state.territories[config.to].armies} units in territory`;
    // Defender dice selector only when a human defends (hotseat).
    // An AI defender always rolls the maximum, shown as text.
    document.querySelector("#confirm-defender-row").hidden = defender.isAI;
    const auto = document.querySelector("#confirm-defender-auto");
    auto.hidden = !defender.isAI;
    auto.textContent = defender.isAI
      ? `AI defender rolls ${Math.min(2, state.territories[config.to].armies)} dice (maximum).`
      : "";
  }
  document.querySelector("#confirm-count-row").hidden = !config.count;
  document.querySelector("#confirm-some").hidden = !config.count;
  document.querySelector("#confirm-all").hidden = !config.count;
  if (config.count) {
    const input = document.querySelector("#confirm-count");
    input.min = config.count.min;
    input.max = config.count.max;
    input.value = config.count.value;
  }
  document.querySelector("#confirm-popup").hidden = false;
}

function closeConfirm() {
  pendingConfirm = null;
  document.querySelector("#confirm-popup").hidden = true;
}

function onTerritoryClick(id) {
  // Never let a human click act for an AI player, including during
  // manual draft, capital draft, and AI turns.
  if (aiRunning || state.players[state.currentPlayer]?.isAI) {
    describe(id);
    return;
  }
  try {
    if (state.phase === "capital-draft") {
      chooseCapital(state, id);
      selected = id;
      log(`Capital chosen: ${TERRITORIES[id].name}.`);
    } else if (state.phase === "setup-claim") {
      manualClaim(state, id);
      selected = id;
      log(`${state.players[state.currentPlayer].name} to claim next.`);
    } else if (state.phase === "setup-place") {
      manualPlace(state, id);
      selected = id;
    } else if (state.phase === "reinforce") {
      placeReinforcement(state, id, reinforceAmount());
      selected = id;
      log(`${state.players[state.currentPlayer].name} reinforced ${TERRITORIES[id].name}.`);
    } else if (state.reinforcements > 0 && state.territories[id].owner === state.currentPlayer
               && state.phase !== "fortify") {
      placeReinforcement(state, id, reinforceAmount());
      selected = id;
    } else if (state.phase === "attack") {
      if (selected === id) {
        selected = null;
      } else if (!selected || state.territories[id].owner === state.currentPlayer) {
        selected = id;
      } else {
        attackSession = { from: selected, to: id };
        renderAttackSession();
        return;
      }
    } else if (state.phase === "fortify") {
      if (selected === id) {
        selected = null;
      } else if (!selected || state.territories[selected].owner !== state.currentPlayer
          || state.territories[selected].armies < 2) {
        selected = id;
      } else {
        const from = selected;
        const max = state.territories[from].armies - 1;
        if (max < 1) throw new Error("Leave at least 1 army behind.");
        openConfirm({
          kind: "fortify", from, to: id,
          title: `Fortify ${TERRITORIES[id].name}?`,
          text: `Move armies from ${TERRITORIES[from].name} ` +
            `(${state.territories[from].armies}) to ${TERRITORIES[id].name} ` +
            `(${state.territories[id].armies}). Leave at least 1 behind.`,
          count: { min: 1, max, value: max },
        });
        return;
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
  maybeRunAi();
}

function renderAttackSession() {
  const panel = document.querySelector("#attack-session");
  if (!attackSession || state.phase !== "attack") {
    panel.hidden = true;
    return;
  }
  const { from, to } = attackSession;
  if (state.territories[from].owner !== state.currentPlayer
      || state.territories[to].owner === state.currentPlayer) {
    panel.hidden = true;
    return;
  }
  panel.hidden = false;
  document.querySelector("#attack-session-text").textContent =
    `${TERRITORIES[from].name} (${state.territories[from].armies}) attacks ` +
    `${TERRITORIES[to].name} (${state.territories[to].armies}). ` +
    `Keep attacking or choose another target.`;
}

function maybeShowPrivacy() {
  const humans = state.players.filter((player) => !player.isAI && player.alive);
  const current = state.players[state.currentPlayer];
  if (document.querySelector("#privacy-toggle")?.value === "on"
      && humans.length > 1 && !current.isAI && state.phase !== "gameOver") {
    document.querySelector("#privacy-title").textContent =
      `Pass the device to ${current.name}`;
    document.querySelector("#privacy-overlay").hidden = false;
  }
}

function reinforceAmount() {
  const slider = document.querySelector("#reinforce-slider");
  return Math.max(1, Math.min(state.reinforcements, Number(slider?.value ?? 1)));
}
function syncReinforceSlider() {
  const slider = document.querySelector("#reinforce-slider");
  const label = document.querySelector("#reinforce-amount");
  const control = document.querySelector("#reinforce-control");
  if (!slider || !label || !control) return;
  slider.max = String(Math.max(1, state.reinforcements));
  if (Number(slider.value) > state.reinforcements) slider.value = slider.max;
  label.textContent = slider.value;
  control.hidden = state.reinforcements <= 0
    || state.players[state.currentPlayer]?.isAI;
}
document.querySelector("#reinforce-slider")?.addEventListener("input", syncReinforceSlider);
document.querySelector("#reinforce-one")?.addEventListener("click", () => {
  document.querySelector("#reinforce-slider").value = "1"; syncReinforceSlider();
});
document.querySelector("#reinforce-half")?.addEventListener("click", () => {
  document.querySelector("#reinforce-slider").value =
    String(Math.max(1, Math.ceil(state.reinforcements / 2))); syncReinforceSlider();
});
document.querySelector("#reinforce-all")?.addEventListener("click", () => {
  document.querySelector("#reinforce-slider").value =
    String(Math.max(1, state.reinforcements)); syncReinforceSlider();
});

function newGame() {
  syncSettings();
  aiGeneration += 1;
  aiRunning = false;
  aiPaused = false;
  attackSession = null;
  const count = Number(document.querySelector("#player-count").value);
  const aiCount = Math.min(
    Number(document.querySelector("#ai-count").value),
    count
  );
  const seedInput = document.querySelector("#seed").value.trim();
  const seed = seedInput === ""
    ? Math.floor(Math.random() * 1_000_000_000) + 1
    : Number(seedInput);
  const defaultNames = ["Red", "Blue", "Green", "Yellow", "Purple", "Orange"];
  const names = defaultNames.slice(0, count).map((fallback, index) => {
    const custom = document.querySelector(`#player-name-${index}`)?.value.trim();
    const name = custom || fallback;
    return index >= count - aiCount && !name.includes("(AI)") ? `${name} (AI)` : name;
  });
  const playerColors = defaultNames.slice(0, count).map((_, index) =>
    document.querySelector(`#player-color-${index}`)?.value || undefined);
  winDismissed = false;
  const aiDifficulty = document.querySelector("#ai-difficulty").value;
  const aiPersonality = aiDifficulty === "hard" ? "aggressive" : aiDifficulty === "easy" ? "defensive" : "balanced";
  const cardValues = document.querySelector("#card-values").value;
  const aiDifficulties = [0,1,2,3,4,5].map((index) =>
    document.querySelector(`#ai-difficulty-${index}`)?.value ?? aiDifficulty);
  const randomOrder = document.querySelector("#turn-order").value === "random";
  const setupMode = document.querySelector("#setup-mode").value;
  const gameMode = document.querySelector("#game-mode").value;
  const teamMode = document.querySelector("#team-mode").value;
  const mapId = document.querySelector("#map-id").value;
  const blizzards = document.querySelector("#blizzards").value === "on";
  state = createGame({ playerNames: names, seed, aiCount, aiDifficulty,
                       playerColors, aiPersonality, setupMode, gameMode, teamMode, mapId, blizzards, cardValues, randomOrder, aiDifficulties });
  rng = createRng(seed + 1000);
  selected = null;
  if (setupMode !== "manual") {
    if (gameMode === "capital") startCapitalDraft(state);
    else startTurn(state);
  }
  selectedEl.textContent = "Click a territory.";
  render();
  maybeShowPrivacy();
  maybeRunAi();
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function maybeRunAi() {
  if (aiRunning || aiPaused) return;
  const generation = aiGeneration;
  if (state.phase === "gameOver" || !state.players[state.currentPlayer]?.isAI) return;
  // Hold the lock for the whole AI sequence. Releasing it between
  // setup steps let human clicks claim territories for the AI.
  aiRunning = true;
  try {
    while (generation === aiGeneration && !aiPaused && state.phase !== "gameOver" && state.players[state.currentPlayer]?.isAI) {
      if (state.phase === "capital-draft") {
        const message = aiCapitalStep(state, rng);
        if (message) log(message);
        render();
        await delay(350);
        continue;
      }
      if (state.phase.startsWith("setup-")) {
        const message = aiSetupStep(state, rng);
        if (message) log(message);
        render();
        await delay(180);
        continue;
      }
      for (const action of aiTurnSteps(state, rng)) {
        if (generation !== aiGeneration || aiPaused) break;
        if (action.type === "attack") showBattle(action.fromId, action.toId, action);
        log(action.message);
        render();
        const speed = document.querySelector("#ai-speed")?.value ?? "normal";
        const factor = { slow: 1.8, normal: 1, fast: 0.35, instant: 0 }[speed] ?? 1;
        await delay((action.type === "attack" ? 1700 : action.type === "reinforce" ? 90 : 420) * factor);
      }
      render();
    }
  } catch (error) {
    selectedEl.textContent = `AI error: ${error.message}`;
  } finally {
    if (generation === aiGeneration) aiRunning = false;
    render();
  }
}

document.querySelector("#attack-again").addEventListener("click", () => {
  if (!attackSession) return;
  const { from, to } = attackSession;
  try {
    const dice = Math.min(
      Number(document.querySelector("#attack-session-dice").value),
      state.territories[from].armies - 1);
    if (dice < 1) throw new Error("Attacking territory needs at least 2 armies.");
    const result = attack(state, from, to, dice, rng);
    showBattle(from, to, result);
    log(`${TERRITORIES[from].name} attacked ${TERRITORIES[to].name}: ` +
        `${result.attackerRolls.join(",")} vs ${result.defenderRolls.join(",")}` +
        (result.captured ? ", captured." : "."));
    selected = result.captured ? to : from;
    if (state.pendingCapture) {
      const pending = state.pendingCapture;
      attackSession = null;
      openConfirm({
        kind: "capture", from: pending.fromId, to: pending.toId,
        title: `Captured ${TERRITORIES[pending.toId].name}`,
        text: `How many armies advance from ${TERRITORIES[pending.fromId].name}? ` +
          `Minimum ${pending.minMove}, maximum ${pending.maxMove}.`,
        count: { min: pending.minMove, max: pending.maxMove, value: pending.minMove },
      });
    } else if (state.territories[from].armies < 2) {
      attackSession = null;
    }
  } catch (error) {
    selectedEl.textContent = error.message;
    attackSession = null;
  }
  render();
  maybeRunAi();
});
document.querySelector("#attack-session-end").addEventListener("click", () => {
  attackSession = null;
  render();
});
document.querySelector("#confirm-cancel").addEventListener("click", () => {
  if (pendingConfirm?.kind === "capture" && state.pendingCapture) {
    confirmCaptureMove(state, state.pendingCapture.minMove);
    log(`Moved ${state.pendingCapture?.minMove ?? ""} armies into the captured territory.`);
  }
  closeConfirm();
  render();
});
document.querySelector("#confirm-some").addEventListener("click", () => {
  const input = document.querySelector("#confirm-count");
  input.value = Math.max(Number(input.min), Math.ceil(Number(input.max) / 2));
});
document.querySelector("#confirm-all").addEventListener("click", () => {
  const input = document.querySelector("#confirm-count");
  input.value = input.max;
});
document.querySelector("#confirm-ok").addEventListener("click", () => {
  if (!pendingConfirm) return;
  const config = pendingConfirm;
  try {
    if (config.kind === "attack") {
      const chosenDice = Number(document.querySelector("#confirm-attacker-dice").value);
      const dice = Math.min(chosenDice, state.territories[config.from].armies - 1);
      const defender = state.players[state.territories[config.to].owner];
      const defenderDice = defender.isAI ? null
        : Math.min(Number(document.querySelector("#confirm-defender-dice").value),
                   state.territories[config.to].armies);
      const result = attack(state, config.from, config.to, dice, rng, null, null,
                            { defenderDice });
      showBattle(config.from, config.to, result);
      log(`${TERRITORIES[config.from].name} attacked ${TERRITORIES[config.to].name}: ` +
          `${result.attackerRolls.join(",")} vs ${result.defenderRolls.join(",")}` +
          (result.captured ? ", captured." : "."));
      // Persistent attack session: keep the attacking front selected
      // until the player ends the attack phase or it can no longer attack.
      selected = result.captured ? config.to : config.from;
      if (state.territories[selected].armies < 2) selected = config.from;
      closeConfirm();
      if (state.pendingCapture) {
        const pending = state.pendingCapture;
        openConfirm({
          kind: "capture", from: pending.fromId, to: pending.toId,
          title: `Captured ${TERRITORIES[pending.toId].name}`,
          text: `How many armies advance from ${TERRITORIES[pending.fromId].name}? ` +
            `Minimum ${pending.minMove}, maximum ${pending.maxMove}.`,
          count: { min: pending.minMove, max: pending.maxMove, value: pending.minMove },
        });
      }
    } else if (config.kind === "fortify") {
      const count = Number(document.querySelector("#confirm-count").value);
      fortify(state, config.from, config.to, count);
      log(`${state.players[state.currentPlayer].name} fortified ${count} ` +
          `arm${count === 1 ? "y" : "ies"} from ${TERRITORIES[config.from].name} ` +
          `to ${TERRITORIES[config.to].name}.`);
      selected = config.to;
      closeConfirm();
    } else if (config.kind === "capture") {
      const count = Number(document.querySelector("#confirm-count").value);
      confirmCaptureMove(state, count);
      log(`Moved ${count} armies into ${TERRITORIES[config.to].name}.`);
      selected = config.to;
      closeConfirm();
    }
  } catch (error) {
    selectedEl.textContent = error.message;
    closeConfirm();
  }
  render();
});

document.querySelector("#privacy-ready").addEventListener("click", () => {
  document.querySelector("#privacy-overlay").hidden = true;
});
document.querySelector("#new-game").addEventListener("click", () => {
  syncSettings();
  const players = Number(document.querySelector("#player-count").value);
  const ai = Number(document.querySelector("#ai-count").value);
  const map = document.querySelector("#map-id").selectedOptions[0].textContent;
  const setup = document.querySelector("#setup-mode").selectedOptions[0].textContent;
  const mode = document.querySelector("#game-mode").selectedOptions[0].textContent;
  const team = document.querySelector("#team-mode").selectedOptions[0].textContent;
  document.querySelector("#new-game-summary").textContent =
    `Start new game? ${players} players, ${ai} AI` +
    `${ai === players ? " (all bots, starts immediately)" : ""}, ` +
    `${map}, ${setup}, ${mode}, team: ${team}. ` +
    "Current game will be replaced.";
  document.querySelector("#new-game-confirm").hidden = false;
});
document.querySelector("#confirm-new-game").addEventListener("click", () => {
  document.querySelector("#new-game-confirm").hidden = true;
  newGame();
});
document.querySelector("#cancel-new-game").addEventListener("click", () => {
  document.querySelector("#new-game-confirm").hidden = true;
});
document.querySelector("#stop-ai").addEventListener("click", () => {
  aiGeneration += 1;
  aiRunning = false;
  aiPaused = true;
  attackSession = null;
  try { localStorage.removeItem("risk-game-save-v1"); } catch {}
  selectedEl.textContent = "AI stopped and saved game cleared. Start a new game in Settings.";
  render();
});
document.querySelector("#resume-ai").addEventListener("click", () => {
  aiPaused = false;
  render();
  maybeRunAi();
});
document.querySelector("#play-again").addEventListener("click", newGame);
document.querySelector("#dismiss-win").addEventListener("click", () => {
  winDismissed = true;
  render();
});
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

document.querySelector("#clear-selection").addEventListener("click", () => {
  selected = null;
  render();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    selected = null;
    render();
  }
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
  maybeShowPrivacy();
  maybeRunAi();
});

function resumeOrNewGame() {
  try {
    const saved = loadFromStorage(localStorage);
    if (saved) {
      state = saved.state;
      setMap(state.mapId ?? "world");
      rng = createRng((state.seed ?? 1) + 1000, saved.rngState);
      selected = null;
      const allAi = state.players.every((player) => player.isAI);
      aiPaused = allAi;
      selectedEl.textContent = allAi
        ? "Resumed all-AI game, paused. Resume AI or start a new game in Settings."
        : "Resumed saved game. Click a territory.";
      log(`Resumed saved game (turn ${state.turn}, ${state.phase} phase).`);
      render();
      maybeRunAi();
      return;
    }
  } catch (error) {
    console.warn("Saved game could not be loaded:", error);
    clearSave(localStorage);
  }
  state = createGame({ seed: 1, aiCount: 2, randomOrder: true });
  rng = createRng(1001);
  render();
  document.querySelector("#settings-panel").hidden = false;
  document.querySelector("#new-game").click();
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
    setMap(state.mapId ?? "world");
    rng = createRng((state.seed ?? 1) + 1000, saved.rngState);
    selected = null;
    aiPaused = state.players.every((player) => player.isAI);
    selectedEl.textContent = aiPaused
      ? "Imported all-AI game, paused. Resume AI or start a new game in Settings."
      : "Imported saved game. Click a territory.";
    log(`Imported saved game (turn ${state.turn}, ${state.phase} phase).`);
  } catch (error) {
    selectedEl.textContent = `Import failed: ${error.message}`;
  }
  event.target.value = "";
  render();
  maybeRunAi();
});

// --- Layout: popups, collapsible panels, map zoom/pan ---
function togglePanel(selector, buttonSelector) {
  const panel = document.querySelector(selector);
  panel.hidden = !panel.hidden;
  if (buttonSelector) {
    document.querySelector(buttonSelector)
      .setAttribute("aria-expanded", String(!panel.hidden));
  }
}
document.querySelector("#toggle-players").addEventListener("click", () => {
  togglePanel("#players-popup");
});
document.querySelector("#close-players").addEventListener("click", () => {
  document.querySelector("#players-popup").hidden = true;
});
document.querySelector("#players-popup").addEventListener("click", (event) => {
  if (event.target.id === "players-popup") event.target.hidden = true;
});
document.querySelector("#toggle-settings").addEventListener("click", () => {
  togglePanel("#settings-panel", "#toggle-settings");
});
document.querySelector("#toggle-log").addEventListener("click", () => {
  togglePanel("#log-panel", "#toggle-log");
});

const MAP_W = 1200;
const MAP_H = 620;
let view = { x: 0, y: 0, w: MAP_W, h: MAP_H };
function applyView() {
  view.w = Math.min(MAP_W, Math.max(180, view.w));
  view.h = view.w * MAP_H / MAP_W;
  view.x = Math.min(MAP_W - view.w, Math.max(0, view.x));
  view.y = Math.min(MAP_H - view.h, Math.max(0, view.y));
  svg.setAttribute("viewBox", `${view.x} ${view.y} ${view.w} ${view.h}`);
}
function zoomBy(factor, centerX = view.x + view.w / 2, centerY = view.y + view.h / 2) {
  const newW = Math.min(MAP_W, Math.max(180, view.w * factor));
  const scale = newW / view.w;
  view.x = centerX - (centerX - view.x) * scale;
  view.y = centerY - (centerY - view.y) * scale;
  view.w = newW;
  applyView();
}
document.querySelector("#zoom-in").addEventListener("click", () => zoomBy(0.75));
document.querySelector("#zoom-out").addEventListener("click", () => zoomBy(1.33));
document.querySelector("#zoom-reset").addEventListener("click", () => {
  view = { x: 0, y: 0, w: MAP_W, h: MAP_H };
  applyView();
});
svg.addEventListener("wheel", (event) => {
  event.preventDefault();
  const rect = svg.getBoundingClientRect();
  const centerX = view.x + (event.clientX - rect.left) / rect.width * view.w;
  const centerY = view.y + (event.clientY - rect.top) / rect.height * view.h;
  zoomBy(event.deltaY < 0 ? 0.85 : 1.18, centerX, centerY);
}, { passive: false });

const pointers = new Map();
let panStart = null;
let pinchDistance = null;
let suppressClick = false;
svg.addEventListener("pointerdown", (event) => {
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  panStart = { x: event.clientX, y: event.clientY, viewX: view.x, viewY: view.y };
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    pinchDistance = Math.hypot(a.x - b.x, a.y - b.y);
  }
});
svg.addEventListener("pointermove", (event) => {
  if (!pointers.has(event.pointerId) || !panStart) return;
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  const rect = svg.getBoundingClientRect();
  if (pointers.size === 2 && pinchDistance) {
    const [a, b] = [...pointers.values()];
    const distance = Math.hypot(a.x - b.x, a.y - b.y);
    if (distance > 0) zoomBy(pinchDistance / distance);
    pinchDistance = distance;
    suppressClick = true;
    return;
  }
  const dx = event.clientX - panStart.x;
  const dy = event.clientY - panStart.y;
  if (Math.hypot(dx, dy) > 5) {
    suppressClick = true;
    view.x = panStart.viewX - dx / rect.width * view.w;
    view.y = panStart.viewY - dy / rect.height * view.h;
    applyView();
  }
});
function endPointer(event) {
  pointers.delete(event.pointerId);
  if (pointers.size === 0) {
    panStart = null;
    pinchDistance = null;
    setTimeout(() => { suppressClick = false; }, 0);
  }
}
svg.addEventListener("pointerup", endPointer);
svg.addEventListener("pointercancel", endPointer);
svg.addEventListener("click", (event) => {
  if (suppressClick) {
    event.stopPropagation();
    event.preventDefault();
  }
}, true);
applyView();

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
