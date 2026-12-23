import test from "node:test";
import assert from "node:assert/strict";
import { CONTINENTS, TERRITORIES, TERRITORY_IDS, territoriesInContinent } from "../js/map-data.js";

test("map has 42 territories in 6 continents", () => {
  assert.equal(TERRITORY_IDS.length, 42);
  assert.equal(Object.keys(CONTINENTS).length, 6);
  const counts = Object.keys(CONTINENTS).map((id) => territoriesInContinent(id).length);
  assert.deepEqual(counts.sort((a, b) => a - b), [4, 4, 6, 7, 9, 12]);
});

test("adjacency is symmetric, known, and has no self-borders or duplicates", () => {
  for (const [id, territory] of Object.entries(TERRITORIES)) {
    assert.ok(CONTINENTS[territory.continent], `${id} continent exists`);
    assert.equal(new Set(territory.neighbors).size, territory.neighbors.length, `${id} duplicate neighbor`);
    for (const neighbor of territory.neighbors) {
      assert.notEqual(neighbor, id);
      assert.ok(TERRITORIES[neighbor], `${id} neighbor ${neighbor} exists`);
      assert.ok(TERRITORIES[neighbor].neighbors.includes(id), `${neighbor} borders back to ${id}`);
    }
  }
});

test("every territory is reachable from every other territory", () => {
  const seen = new Set(["alaska"]);
  const queue = ["alaska"];
  while (queue.length) {
    const current = queue.shift();
    for (const neighbor of TERRITORIES[current].neighbors) {
      if (!seen.has(neighbor)) {
        seen.add(neighbor);
        queue.push(neighbor);
      }
    }
  }
  assert.equal(seen.size, 42);
});
