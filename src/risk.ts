/** Portfolio maths. Pure functions, no DOM. Returns are simple returns per period; "annual" figures are scaled by periodsPerYear. */

export type Vec = number[];
export type Mat = number[][];

export interface History { dates: string[]; assets: string[]; prices: Mat }
export interface Model { mean: Vec; cov: Mat; shrinkage: number }

const dot = (a: Vec, b: Vec) => a.reduce((s, x, i) => s + x * b[i], 0);
export const matVec = (m: Mat, v: Vec): Vec => m.map((row) => dot(row, v));

/** Reads a CSV with a date column followed by one price column per asset. Throws with a message a person can act on. */
export function parsePrices(csv: string): History {
  const lines = csv.replace(/^\uFEFF/, "").trim().split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) throw new Error("Add a header row and at least 30 rows of prices.");
  const sep = lines[0].includes("\t") ? "\t" : lines[0].includes(";") ? ";" : ",";
  const cells = lines.map((l) => l.split(sep).map((c) => c.trim().replace(/^"|"$/g, "")));
  const assets = cells[0].slice(1);
  if (assets.length < 2) throw new Error("The first row needs a date column and at least two assets.");
  if (assets.length > 15) throw new Error("Use 15 assets or fewer.");
  if (new Set(assets).size !== assets.length || assets.some((a) => !a)) throw new Error("Every asset needs its own name in the first row.");
  const dates: string[] = [];
  const prices: Mat = [];
  cells.slice(1).forEach((row, i) => {
    if (row.length !== assets.length + 1) throw new Error(`Row ${i + 2} has ${row.length} columns, but the header has ${assets.length + 1}.`);
    const nums = row.slice(1).map(Number);
    const bad = nums.findIndex((n, c) => row[c + 1] === "" || !Number.isFinite(n) || n <= 0);
    if (bad >= 0) throw new Error(`Row ${i + 2}: the price for ${assets[bad]} is not a positive number.`);
    dates.push(row[0]);
    prices.push(nums);
  });
  if (prices.length < 31) throw new Error(`Only ${prices.length} rows of prices. Add at least 31 so the risk numbers mean something.`);
  // Oldest first, whichever way the file was sorted.
  if (Date.parse(dates[0]) > Date.parse(dates[dates.length - 1])) { dates.reverse(); prices.reverse(); }
  return { dates, assets, prices };
}

export const toReturns = (prices: Mat): Mat => prices.slice(1).map((row, t) => row.map((p, i) => p / prices[t][i] - 1));

/**
 * Sample mean and covariance, with Ledoit-Wolf shrinkage of the covariance towards a scaled identity.
 * Shrinkage keeps an optimiser from betting on noise when history is short.
 */
export function estimate(returns: Mat, periodsPerYear: number): Model {
  const T = returns.length;
  const n = returns[0].length;
  const mean = Array.from({ length: n }, (_, i) => returns.reduce((s, r) => s + r[i], 0) / T);
  const x = returns.map((r) => r.map((v, i) => v - mean[i]));
  const S: Mat = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => x.reduce((s, r) => s + r[i] * r[j], 0) / T));
  const mu = S.reduce((s, row, i) => s + row[i], 0) / n;
  let d2 = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) d2 += (S[i][j] - (i === j ? mu : 0)) ** 2;
  let b2 = 0;
  for (const r of x) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) b2 += (r[i] * r[j] - S[i][j]) ** 2;
  b2 /= T * T;
  const shrinkage = d2 === 0 ? 0 : Math.min(1, b2 / d2);
  const unbias = T / (T - 1);
  return {
    mean: mean.map((m) => m * periodsPerYear),
    cov: S.map((row, i) => row.map((v, j) => ((1 - shrinkage) * v + (i === j ? shrinkage * mu : 0)) * unbias * periodsPerYear)),
    shrinkage,
  };
}

export const volatility = (w: Vec, cov: Mat) => Math.sqrt(Math.max(0, dot(w, matVec(cov, w))));
export const expectedReturn = (w: Vec, mean: Vec) => dot(w, mean);

/** Each asset's share of total portfolio volatility. Shares add up to 1. */
export function riskShares(w: Vec, cov: Mat): Vec {
  const m = matVec(cov, w);
  const variance = dot(w, m);
  return variance === 0 ? w.map(() => 0) : w.map((x, i) => (x * m[i]) / variance);
}

/** Closest point with weights that are all ≥ 0 and add up to 1. */
export function projectToSimplex(v: Vec): Vec {
  const u = [...v].sort((a, b) => b - a);
  let run = 0;
  let theta = 0;
  for (let i = 0; i < u.length; i++) {
    run += u[i];
    const t = (run - 1) / (i + 1);
    if (u[i] - t > 0) theta = t;
  }
  return v.map((x) => Math.max(0, x - theta));
}

/** Long-only mean-variance portfolio: maximises return − (aversion / 2) × variance with accelerated projected gradient. */
export function optimise(mean: Vec, cov: Mat, aversion: number, iterations = 1500): Vec {
  const n = mean.length;
  // Largest row sum bounds the top eigenvalue, so this step size always converges.
  const step = 1 / (aversion * Math.max(...cov.map((r) => r.reduce((s, x) => s + Math.abs(x), 0))));
  let w: Vec = Array(n).fill(1 / n);
  let y = w;
  let t = 1;
  for (let k = 0; k < iterations; k++) {
    const g = matVec(cov, y);
    const next = projectToSimplex(y.map((x, i) => x + step * (mean[i] - aversion * g[i])));
    const t2 = (1 + Math.sqrt(1 + 4 * t * t)) / 2;
    y = next.map((x, i) => x + ((t - 1) / t2) * (x - w[i]));
    const move = next.reduce((s, x, i) => s + Math.abs(x - w[i]), 0);
    w = next;
    t = t2;
    if (move < 1e-12) break;
  }
  return w;
}

export const minVariance = (cov: Mat): Vec => optimise(cov.map(() => 0), cov, 1, 5000);

export interface Point { w: Vec; vol: number; ret: number }

export function frontier(mean: Vec, cov: Mat, points = 36): Point[] {
  const at = (w: Vec): Point => ({ w, vol: volatility(w, cov), ret: expectedReturn(w, mean) });
  const out = [at(minVariance(cov))];
  for (let i = 0; i < points; i++) out.push(at(optimise(mean, cov, 200 * Math.pow(0.3 / 200, i / (points - 1)))));
  return out.sort((a, b) => a.vol - b.vol).filter((p, i, all) => i === 0 || p.ret > all[i - 1].ret - 1e-9);
}

export const bestSharpe = (curve: Point[], riskFree: number): Point => curve.reduce((b, p) => ((p.ret - riskFree) / p.vol > (b.ret - riskFree) / b.vol ? p : b));

/** Weights under which every asset brings the same share of risk (cyclical coordinate descent). */
export function riskParity(cov: Mat): Vec {
  const n = cov.length;
  const b = 1 / n;
  const x = cov.map((r, i) => 1 / Math.sqrt(r[i]));
  for (let k = 0; k < 500; k++) {
    let move = 0;
    for (let i = 0; i < n; i++) {
      const others = dot(cov[i], x) - cov[i][i] * x[i];
      const next = (-others + Math.sqrt(others * others + 4 * cov[i][i] * b)) / (2 * cov[i][i]);
      move += Math.abs(next - x[i]);
      x[i] = next;
    }
    if (move < 1e-12) break;
  }
  const total = x.reduce((s, v) => s + v, 0);
  return x.map((v) => v / total);
}

export const portfolioReturns = (returns: Mat, w: Vec): Vec => returns.map((r) => dot(r, w));

/** Historical value at risk and expected shortfall, both as positive losses. */
export function tailLoss(returns: Vec, confidence: number): { var: number; cvar: number } {
  const sorted = [...returns].sort((a, b) => a - b);
  const k = Math.max(1, Math.floor(sorted.length * (1 - confidence)));
  return { var: -sorted[k - 1], cvar: -sorted.slice(0, k).reduce((s, x) => s + x, 0) / k };
}

export interface Drawdown { series: Vec; worst: number; from: number; to: number }

export function drawdown(returns: Vec): Drawdown {
  let level = 1;
  let peak = 1;
  let peakAt = 0;
  const out: Drawdown = { series: [0], worst: 0, from: 0, to: 0 };
  returns.forEach((r, i) => {
    level *= 1 + r;
    if (level > peak) { peak = level; peakAt = i + 1; }
    const d = level / peak - 1;
    out.series.push(d);
    if (d < out.worst) { out.worst = d; out.from = peakAt; out.to = i + 1; }
  });
  return out;
}

/** What the other assets are expected to do if one of them moves by `move`, given how they have moved together. */
export const shock = (cov: Mat, asset: number, move: number): Vec => cov.map((r) => (r[asset] / cov[asset][asset]) * move);
