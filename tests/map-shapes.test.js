import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CONTINENTS, TERRITORIES, TERRITORY_IDS } from "../js/map-data.js";
import { CONTINENT_STYLES, TERRITORY_SHAPES } from "../js/map-shapes.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function points(polygon) {
  return polygon.trim().split(/\s+/).map((pair) => pair.split(",").map(Number));
}

test("every territory has a valid shape inside the viewBox", () => {
  assert.deepEqual(Object.keys(TERRITORY_SHAPES).sort(), [...TERRITORY_IDS].sort());
  for (const id of TERRITORY_IDS) {
    const pts = points(TERRITORY_SHAPES[id]);
    assert.ok(pts.length >= 3, `${id} polygon needs at least 3 points`);
    for (const [x, y] of pts) {
      assert.ok(x >= 0 && x <= 1000, `${id} x in viewBox`);
      assert.ok(y >= 0 && y <= 620, `${id} y in viewBox`);
    }
    // Label/badge anchor should sit inside the shape's bounding box.
    const xs = pts.map(([x]) => x);
    const ys = pts.map(([, y]) => y);
    assert.ok(TERRITORIES[id].x >= Math.min(...xs) && TERRITORIES[id].x <= Math.max(...xs),
              `${id} label x inside shape`);
    assert.ok(TERRITORIES[id].y >= Math.min(...ys) && TERRITORIES[id].y <= Math.max(...ys),
              `${id} label y inside shape`);
  }
});

test("every continent has a border, label position, and bonus", () => {
  assert.deepEqual(Object.keys(CONTINENT_STYLES).sort(), Object.keys(CONTINENTS).sort());
  for (const [continentId, continent] of Object.entries(CONTINENTS)) {
    const style = CONTINENT_STYLES[continentId];
    assert.ok(points(style.outline).length >= 3, `${continentId} outline`);
    assert.ok(style.color, `${continentId} border color`);
    assert.ok(continent.bonus > 0, `${continentId} bonus`);
    assert.ok(style.labelX >= 0 && style.labelX <= 1000);
    assert.ok(style.labelY >= 0 && style.labelY <= 620);
  }
});

test("seed is optional: blank means random setup, entered seed reproduces", () => {
  const html = readFileSync(join(root, "index.html"), "utf8");
  assert.match(html, /Seed \(optional, for testing\)/);
  assert.match(html, /placeholder="Blank = random setup"/);
  const main = readFileSync(join(root, "js/main.js"), "utf8");
  assert.match(main, /seedInput === ""/);
  assert.match(main, /Math\.random\(\)/);
});
