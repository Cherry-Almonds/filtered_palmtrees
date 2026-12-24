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
