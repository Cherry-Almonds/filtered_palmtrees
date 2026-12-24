import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

test("manifest is valid and installable", () => {
  const manifest = JSON.parse(readFileSync(join(root, "manifest.webmanifest"), "utf8"));
  assert.equal(manifest.name, "Risk Game");
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.start_url, ".");
  assert.equal(manifest.scope, ".");
  const sizes = manifest.icons.map((icon) => icon.sizes);
  assert.ok(sizes.includes("192x192"));
  assert.ok(sizes.includes("512x512"));
  for (const icon of manifest.icons) {
    assert.ok(existsSync(join(root, icon.src)), `icon exists: ${icon.src}`);
  }
});

test("service worker caches files that all exist", () => {
  const sw = readFileSync(join(root, "service-worker.js"), "utf8");
  assert.match(sw, /CACHE_VERSION/);
  const assets = [...sw.matchAll(/"\.\/([^"]*)"/g)].map((match) => match[1]);
  assert.ok(assets.length >= 10);
  for (const asset of assets) {
    if (asset === "") continue; // "./" is the app root
    assert.ok(existsSync(join(root, asset)), `cached asset exists: ${asset}`);
  }
  // The engine files must be available offline, not just the page shell.
  for (const required of ["index.html", "js/main.js", "js/rules.js", "js/map-data.js"]) {
    assert.ok(assets.includes(required), `offline cache includes ${required}`);
  }
});

test("index.html links the manifest and apple touch icon", () => {
  const html = readFileSync(join(root, "index.html"), "utf8");
  assert.match(html, /rel="manifest" href="manifest\.webmanifest"/);
  assert.match(html, /rel="apple-touch-icon"/);
  assert.match(html, /name="theme-color"/);
});

test("static assets are network-first so updates are not masked by stale cache", () => {
  const sw = readFileSync(join(root, "service-worker.js"), "utf8");
  assert.match(sw, /network first when online/);
  const html = readFileSync(join(root, "index.html"), "utf8");
  assert.match(html, /id="build-version"/);
});
