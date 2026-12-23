// Seeded RNG (mulberry32). Same seed = same deal and dice,
// which makes bugs reproducible in tests and bug reports.

export function createRng(seed = 1) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle(items, rng) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function rollDie(rng) {
  return 1 + Math.floor(rng() * 6);
}

export function rollDice(count, rng) {
  return Array.from({ length: count }, () => rollDie(rng)).sort((a, b) => b - a);
}
