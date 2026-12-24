# Frontier

**Your portfolio's money and its risk are split differently. Frontier shows both.**

Put 25% into mid caps and they may bring 40% of the ups and downs. Frontier works that out from price history, then shows what other mixes of the same assets would have done.

[**Open the tool**](https://abhigyanchaturvedi02.github.io/frontier/)

![Share of money against share of risk for each asset](docs/screenshot.png)

## What it does

- **Risk shares.** Splits portfolio volatility into the part each asset is responsible for, live as you move the weights.
- **Efficient frontier.** Long-only, fully invested. Select any point on the line to load its weights.
- **Three reference mixes.** Lowest volatility, equal risk (risk parity) and best return for risk (Sharpe).
- **Tail losses.** Historical 95% value at risk and expected shortfall, plus the deepest fall from a peak.
- **Shock test.** "What if mid caps fell 20%?" The other assets follow through their covariance.
- **Your own data.** Paste or choose a CSV of prices. Errors name the row and the asset. The file never leaves the browser.

The example prices are simulated by a small factor model and labelled as such on the page.

## How the maths works

| Piece | Method |
| --- | --- |
| Covariance | Sample covariance with Ledoit-Wolf shrinkage towards a scaled identity |
| Frontier | Accelerated projected gradient, projecting onto the simplex to keep weights ≥ 0 and summing to 1 |
| Risk parity | Cyclical coordinate descent on the log-barrier form |
| Shocks | Conditional expectation, `cov(j, i) / var(i) × move` |

The tests check these against known answers: the closed form for two uncorrelated assets, risk shares that sum to one, and an optimiser that 20,000 random portfolios can't beat.

**Limits worth knowing.** Mean returns from a few years of prices are noisy, so treat the frontier as a description of the past. The shock test assumes links hold steady, and in a crisis they usually tighten.

## Architecture

```
src/
  risk.ts       parsing, estimation, optimisers, tail risk (pure functions)
  risk.test.ts  11 tests
  sample.ts     simulated price history
  charts.tsx    frontier and drawdown charts in plain SVG
  App.tsx       state and layout
```

React, TypeScript (strict) and Vite, with no maths or chart libraries.

## Run it

```bash
npm install
npm run dev
npm run check    # lint, tests, type check and production build
```

## Licence

MIT. Not investment advice.
