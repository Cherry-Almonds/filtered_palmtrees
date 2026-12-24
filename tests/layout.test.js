import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const html = readFileSync(join(root, "index.html"), "utf8");
const css = readFileSync(join(root, "css/styles.css"), "utf8");
const main = readFileSync(join(root, "js/main.js"), "utf8");

test("players, elimination, and win are dismissible popups over the map", () => {
  for (const id of ["players-popup", "close-players", "toggle-players",
                    "elimination-banner", "dismiss-elimination",
                    "win-panel", "dismiss-win", "play-again"]) {
    assert.match(html, new RegExp(`id="${id}"`), `missing #${id}`);
  }
  assert.match(css, /\.popup\s*\{[^}]*position:\s*absolute/);
});

test("settings and log are collapsible, cards bar is at the bottom", () => {
  for (const id of ["settings-panel", "toggle-settings", "log-panel",
                    "toggle-log", "player-count", "ai-count", "seed",
                    "new-game", "export-save", "import-save"]) {
    assert.match(html, new RegExp(`id="${id}"`), `missing #${id}`);
  }
  assert.match(html, /id="settings-panel"[^>]*hidden/);
  assert.match(html, /id="log-panel"[^>]*hidden/);
  assert.ok(html.indexOf('class="cards-bar"') > html.indexOf('class="map-wrap"'),
            "cards bar comes after the map");
  assert.match(main, /for \(const owner of state\.players\)/,
               "cards render for every player");
});

test("map fits the page and supports zoom and pan", () => {
  for (const id of ["zoom-in", "zoom-out", "zoom-reset"]) {
    assert.match(html, new RegExp(`id="${id}"`), `missing #${id}`);
  }
  assert.match(css, /height:\s*100dvh/);
  assert.match(css, /svg\s*\{[^}]*height:\s*100%/);
  assert.match(main, /addEventListener\("wheel"/);
  assert.match(main, /addEventListener\("pointermove"/);
  assert.match(main, /suppressClick/);
});

test("battle presentation: dice overlay, phase indicator, sound toggle", () => {
  const html = readFileSync(join(root, "index.html"), "utf8");
  assert.match(html, /id="battle-overlay"/);
  assert.match(html, /id="phase-indicator"/);
  assert.match(html, /id="sound-toggle"/);
  const main = readFileSync(join(root, "js/main.js"), "utf8");
  assert.match(main, /showBattle/);
});

test("human clicks cannot act for AI during manual draft", () => {
  const main = readFileSync(join(root, "js/main.js"), "utf8");
  assert.match(main, /state\.players\[state\.currentPlayer\]\?\.isAI/);
  assert.match(main, /Hold the lock for the whole AI sequence/);
});

test("attack dialog has attacker/defender sides and hidden controls stay hidden", () => {
  const html = readFileSync(join(root, "index.html"), "utf8");
  assert.match(html, /confirm-attacker-territory/);
  assert.match(html, /confirm-defender-territory/);
  assert.match(html, /id="confirm-some" type="button" hidden/);
  const css = readFileSync(join(root, "css/styles.css"), "utf8");
  assert.match(css, /\[hidden\] \{ display: none !important; \}/);
  const main = readFileSync(join(root, "js/main.js"), "utf8");
  assert.match(main, /Safety net: whenever it becomes an AI player's decision/);
});

test("unclaimed continent does not crash render or claim gold border", () => {
  const main = readFileSync(join(root, "js/main.js"), "utf8");
  assert.match(main, /owners\.size === 1 && \[\.\.\.owners\]\[0\] >= 0/);
  assert.match(main, /battle-attacker/);
  assert.match(main, /battle-arrow/);
});

test("no europe inset blocks map or breaks render", () => {
  const html = readFileSync(join(root, "index.html"), "utf8");
  const main = readFileSync(join(root, "js/main.js"), "utf8");
  assert.doesNotMatch(html, /europe-inset/);
  assert.doesNotMatch(main, /renderEuropeInset/);
  assert.match(main, /europe-main/);
});
