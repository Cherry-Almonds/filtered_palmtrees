// Settings logic: invalid combinations correct themselves.
export function syncSettings() {
  const playerCount = document.querySelector("#player-count");
  const aiCount = document.querySelector("#ai-count");
  const teamMode = document.querySelector("#team-mode");
  if (teamMode.value === "2v2") playerCount.value = "4";
  if (teamMode.value === "2v1") playerCount.value = "3";
  playerCount.disabled = teamMode.value !== "none";
  const players = Number(playerCount.value);
  for (const option of aiCount.options) {
    option.disabled = Number(option.value) > players;
  }
  if (Number(aiCount.value) > players) aiCount.value = String(players);
  const ai = Number(aiCount.value);
  const humans = players - ai;
  for (const id of ["#ai-difficulty", "#ai-speed"]) {
    const el = document.querySelector(id);
    if (el) el.disabled = ai === 0;
  }
  const privacy = document.querySelector("#privacy-toggle");
  if (privacy) {
    privacy.disabled = humans < 2;
    if (humans < 2) privacy.value = "off";
  }
}

export function bindSettings() {
  for (const id of ["#player-count", "#ai-count", "#team-mode"]) {
    document.querySelector(id)?.addEventListener("change", syncSettings);
  }
  syncSettings();
}

// Historical 1939 only for Europe maps.
document.querySelector("#map-id")?.addEventListener("change", (event) => {
  const europe = ["europe", "europe84"].includes(event.target.value);
  const setup = document.querySelector("#setup-mode");
  const historical = setup?.querySelector('option[value="historical"]');
  if (historical) historical.disabled = !europe;
  if (!europe && setup?.value === "historical") setup.value = "auto";
  const side = document.querySelector("#historical-side");
  if (side) side.disabled = !europe;
});

function preset(players, ai, difficulty, team) {
  document.querySelector("#player-count").value = String(players);
  document.querySelector("#ai-count").value = String(ai);
  document.querySelector("#ai-difficulty").value = difficulty;
  document.querySelector("#team-mode").value = team;
  syncSettings();
}
document.querySelector("#preset-solo")?.addEventListener("click", () => preset(4, 3, "hard", "none"));
document.querySelector("#preset-team")?.addEventListener("click", () => preset(4, 2, "hard", "2v2"));
document.querySelector("#preset-bots")?.addEventListener("click", () => preset(5, 5, "hard", "none"));
