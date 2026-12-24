/**
 * Simulated weekly prices from a small factor model, so the tool opens with something to explore.
 * These are not real market prices, and the page says so wherever they are used.
 */
const ASSETS = [
  { name: "Large banks", drift: 0.13, market: 1.1, rates: -0.3, own: 0.11 },
  { name: "IT services", drift: 0.12, market: 0.85, rates: 0.1, own: 0.17 },
  { name: "Consumer staples", drift: 0.105, market: 0.6, rates: 0, own: 0.1 },
  { name: "Mid caps", drift: 0.165, market: 1.35, rates: -0.1, own: 0.15 },
  { name: "Gold", drift: 0.085, market: -0.12, rates: 0.4, own: 0.12 },
  { name: "Government bonds", drift: 0.068, market: -0.02, rates: 0.9, own: 0.015 },
];

export const SAMPLE_WEIGHTS = [0.3, 0.2, 0.1, 0.25, 0.05, 0.1];

export function sampleCsv(weeks = 260): string {
  let a = 689; // chosen so realised returns sit close to the drifts above
  const rand = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const z = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
  const prices = ASSETS.map(() => 100);
  const lines = [["Week", ...ASSETS.map((x) => x.name)].join(",")];
  const start = Date.UTC(2021, 0, 1);
  for (let w = 0; w <= weeks; w++) {
    if (w > 0) {
      // One rough patch, so drawdowns and tail losses have something to show.
      const stress = w > 118 && w < 132;
      const market = (z() * 0.14 * (stress ? 2.2 : 1)) / Math.sqrt(52) - (stress ? 0.016 : 0);
      const rates = (z() * 0.05) / Math.sqrt(52);
      ASSETS.forEach((x, i) => { prices[i] *= 1 + x.drift / 52 + x.market * market + x.rates * rates + (z() * x.own) / Math.sqrt(52); });
    }
    lines.push([new Date(start + w * 7 * 864e5).toISOString().slice(0, 10), ...prices.map((p) => p.toFixed(2))].join(","));
  }
  return lines.join("\n");
}
