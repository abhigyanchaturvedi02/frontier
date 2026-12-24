import { describe, expect, it } from "vitest";
import * as r from "./risk";
import { sampleCsv } from "./sample";

const cov = [[0.04, 0.006, 0], [0.006, 0.09, 0.01], [0, 0.01, 0.0025]];
const mean = [0.1, 0.14, 0.06];
const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);

describe("parsePrices", () => {
  const rows = Array.from({ length: 31 }, (_, i) => `2026-01-${String(i + 1).padStart(2, "0")},${100 + i},${50 + i}`);
  it("reads a clean file and turns newest-first files round", () => {
    const up = r.parsePrices(["date,A,B", ...rows].join("\n"));
    const down = r.parsePrices(["date,A,B", ...[...rows].reverse()].join("\r\n"));
    expect(down).toEqual(up);
  });
  it("names the row and asset when a price is wrong", () => {
    expect(() => r.parsePrices(["date,A,B", ...rows, "2026-02-01,12,-"].join("\n"))).toThrow("Row 33: the price for B");
  });
});

describe("estimate", () => {
  it("gives a symmetric, positive covariance and shrinkage between 0 and 1", () => {
    const m = r.estimate(r.toReturns(r.parsePrices(sampleCsv()).prices), 52);
    expect(m.shrinkage).toBeGreaterThanOrEqual(0);
    expect(m.shrinkage).toBeLessThanOrEqual(1);
    m.cov.forEach((row, i) => row.forEach((v, j) => expect(v).toBeCloseTo(m.cov[j][i], 14)));
  });
});

describe("optimiser", () => {
  it("matches the closed form for two uncorrelated assets", () => {
    const w = r.minVariance([[0.04, 0], [0, 0.01]]);
    expect(w[0]).toBeCloseTo(0.2, 6);
    expect(w[1]).toBeCloseTo(0.8, 6);
  });
  it("never beats minimum variance and always stays long-only and fully invested", () => {
    const curve = r.frontier(mean, cov);
    const floor = r.volatility(r.minVariance(cov), cov);
    for (const p of curve) {
      expect(sum(p.w)).toBeCloseTo(1, 9);
      expect(Math.min(...p.w)).toBeGreaterThanOrEqual(0);
      expect(p.vol).toBeGreaterThanOrEqual(floor - 1e-9);
    }
    expect(curve.at(-1)!.ret).toBeCloseTo(0.14, 6);
  });
  it("is not beaten by 20,000 random portfolios", () => {
    const aversion = 4;
    const score = (w: number[]) => r.expectedReturn(w, mean) - (aversion / 2) * r.volatility(w, cov) ** 2;
    const best = score(r.optimise(mean, cov, aversion));
    let seed = 1;
    const rand = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
    for (let i = 0; i < 20000; i++) {
      const raw = mean.map(() => -Math.log(rand()));
      expect(score(raw.map((x) => x / sum(raw)))).toBeLessThanOrEqual(best + 1e-9);
    }
  });
});

describe("risk", () => {
  it("splits volatility into shares that add up to one", () => {
    expect(sum(r.riskShares([0.5, 0.3, 0.2], cov))).toBeCloseTo(1, 12);
  });
  it("gives every asset the same share under risk parity", () => {
    for (const s of r.riskShares(r.riskParity(cov), cov)) expect(s).toBeCloseTo(1 / 3, 8);
  });
  it("computes tail loss by hand", () => {
    const x = Array.from({ length: 100 }, (_, i) => (i - 50) / 1000);
    const t = r.tailLoss(x, 0.95);
    expect(t.var).toBeCloseTo(0.046, 12);
    expect(t.cvar).toBeCloseTo(0.048, 12);
  });
  it("finds the deepest fall and when it happened", () => {
    const d = r.drawdown([0.1, -0.5, 0.2, 1]);
    expect(d.worst).toBeCloseTo(-0.5, 12);
    expect([d.from, d.to]).toEqual([1, 2]);
  });
  it("passes a shock through covariance and leaves the shocked asset at the full move", () => {
    const s = r.shock(cov, 1, -0.2);
    expect(s[1]).toBeCloseTo(-0.2, 12);
    expect(s[2]).toBeCloseTo(-0.2 * (0.01 / 0.09), 12);
  });
});
