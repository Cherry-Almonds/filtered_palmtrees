import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CONTINENTS, TERRITORY_IDS } from "../js/map-data.js";
import {
  CONTINENT_BORDERS,
  TERRITORY_ANCHORS,
  TERRITORY_PATHS,
} from "../js/map-shapes.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function pathPoints(path) {
  return [...path.matchAll(/([\d.]+),([\d.]+)/g)]
    .map((match) => [Number(match[1]), Number(match[2])]);
}

test("every territory has real-map path geometry inside the viewBox", () => {
  assert.deepEqual(Object.keys(TERRITORY_PATHS).sort(), [...TERRITORY_IDS].sort());
  assert.deepEqual(Object.keys(TERRITORY_ANCHORS).sort(), [...TERRITORY_IDS].sort());
  for (const id of TERRITORY_IDS) {
    const pts = pathPoints(TERRITORY_PATHS[id]);
    assert.ok(pts.length >= 10, `${id} path needs real coastline detail`);
    for (const [x, y] of pts) {
      assert.ok(x >= 0 && x <= 1200, `${id} x in viewBox`);
      assert.ok(y >= 0 && y <= 620, `${id} y in viewBox`);
    }
    const anchor = TERRITORY_ANCHORS[id];
    const xs = pts.map(([x]) => x);
    const ys = pts.map(([, y]) => y);
    assert.ok(anchor.x >= Math.min(...xs) - 30 && anchor.x <= Math.max(...xs) + 30,
              `${id} anchor near shape`);
    assert.ok(anchor.y >= Math.min(...ys) - 30 && anchor.y <= Math.max(...ys) + 30,
              `${id} anchor near shape`);
  }
});

test("continent borders follow territory lines and carry bonuses", () => {
  assert.deepEqual(Object.keys(CONTINENT_BORDERS).sort(),
                   Object.keys(CONTINENTS).sort());
  for (const [continentId, continent] of Object.entries(CONTINENTS)) {
    const border = CONTINENT_BORDERS[continentId];
    assert.ok(pathPoints(border.path).length >= 20,
              `${continentId} border follows territory lines`);
    assert.ok(continent.bonus > 0, `${continentId} bonus`);
    assert.ok(border.labelX >= 0 && border.labelX <= 1200);
    assert.ok(border.labelY >= 0 && border.labelY <= 620);
  }
  const main = readFileSync(join(root, "js/main.js"), "utf8");
  assert.match(main, /claimed \? state\.players\[\[\.\.\.owners\]\[0\]\]\.color : "#f9e79f"/,
               "border is gold until claimed, then owner color");
});

test("update button lives in the collapsible settings panel", () => {
  const html = readFileSync(join(root, "index.html"), "utf8");
  const settingsStart = html.indexOf('id="settings-panel"');
  const updateAt = html.indexOf('id="update-app"');
  assert.ok(settingsStart !== -1 && updateAt > settingsStart,
            "update button inside settings panel, not overlaying the map");
});

test("seed is optional: blank means random setup, entered seed reproduces", () => {
  const html = readFileSync(join(root, "index.html"), "utf8");
  assert.match(html, /Seed \(optional, for testing\)/);
  assert.match(html, /placeholder="Blank = random setup"/);
  const main = readFileSync(join(root, "js/main.js"), "utf8");
  assert.match(main, /seedInput === ""/);
  assert.match(main, /Math\.random\(\)/);
});
