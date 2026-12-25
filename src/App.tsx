import { useMemo, useRef, useState } from "react";
import * as risk from "./risk";
import { sampleCsv, SAMPLE_WEIGHTS } from "./sample";
import { DrawdownChart, FrontierChart, pct } from "./charts";
import { ThemeToggle } from "./ThemeToggle";

const FREQUENCY = [{ n: 252, label: "Daily" }, { n: 52, label: "Weekly" }, { n: 12, label: "Monthly" }] as const;
const PERIOD: Record<number, string> = { 252: "day", 52: "week", 12: "month" };
const SAMPLE = sampleCsv();
const listed = (n: number) => (n === 1 ? "once" : `${n} times`);

export function App() {
  const [history, setHistory] = useState(() => risk.parsePrices(SAMPLE));
  const [isSample, setIsSample] = useState(true);
  const [raw, setRaw] = useState(SAMPLE_WEIGHTS);
  const [perYear, setPerYear] = useState<number>(52);
  const [riskFree, setRiskFree] = useState(0.065);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [shocked, setShocked] = useState(3);
  const [move, setMove] = useState(-0.2);
  const file = useRef<HTMLInputElement>(null);

  const { assets, dates } = history;
  const total = raw.reduce((s, x) => s + x, 0);
  const w = useMemo(() => (total > 0 ? raw.map((x) => x / total) : raw.map(() => 1 / raw.length)), [raw, total]);
  const returns = useMemo(() => risk.toReturns(history.prices), [history]);
  const { mean, cov, shrinkage } = useMemo(() => risk.estimate(returns, perYear), [returns, perYear]);
  const curve = useMemo(() => risk.frontier(mean, cov), [mean, cov]);
  const parity = useMemo(() => risk.riskParity(cov), [cov]);
  const at = (x: number[]): risk.Point => ({ w: x, vol: risk.volatility(x, cov), ret: risk.expectedReturn(x, mean) });

  const you = at(w);
  const shares = risk.riskShares(w, cov);
  const series = useMemo(() => risk.portfolioReturns(returns, w), [returns, w]);
  const tail = risk.tailLoss(series, 0.95);
  const dd = useMemo(() => risk.drawdown(series), [series]);
  const sharpe = risk.bestSharpe(curve, riskFree);
  const options = [
    { id: "min", label: "Lowest volatility", why: "The calmest mix of these assets.", point: curve[0] },
    { id: "parity", label: "Equal risk", why: "Every asset brings the same share of risk.", point: at(parity) },
    { id: "sharpe", label: "Best return for risk", why: "Highest return above the risk-free rate per unit of volatility.", point: sharpe },
  ];
  const twin = curve.filter((p) => p.vol <= you.vol + 1e-9).at(-1);
  const top = shares.map((s, i) => ({ i, gap: s - w[i] })).sort((a, b) => b.gap - a.gap)[0];
  const effect = risk.shock(cov, shocked, move);
  const hit = effect.reduce((s, x, i) => s + x * w[i], 0);

  const loadCsv = (text: string) => {
    try {
      const h = risk.parsePrices(text);
      setHistory(h);
      setRaw(h.assets.map(() => 1 / h.assets.length));
      setShocked(0);
      setIsSample(false);
      setError("");
      const span = Date.parse(h.dates[h.dates.length - 1]) - Date.parse(h.dates[0]);
      if (Number.isFinite(span) && span > 0) {
        const gap = span / 864e5 / (h.dates.length - 1);
        setPerYear(gap < 4 ? 252 : gap < 16 ? 52 : 12);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "That file could not be read.");
    }
  };

  return (
    <>
      <header className="bar"><strong className="brand">Frontier</strong><ThemeToggle /></header>
      <main>
        <section className="lead">
          <h1>{assets[top.i]} {assets[top.i].endsWith("s") ? "are" : "is"} {pct(w[top.i], 0)} of your money and {pct(shares[top.i], 0)} of your risk.</h1>
          <p>Change the mix and watch the second bar. It rarely matches the first.</p>
        </section>

        <section className="mix" aria-label="Your mix">
          <div className="legend"><span><i className="k-money" />Share of money</span><span><i className="k-risk" />Share of risk</span></div>
          {assets.map((a, i) => (
            <div className="asset-row" key={a}>
              <label htmlFor={`w-${i}`}>{a}</label>
              <div className="bars" aria-hidden="true">
                <div><i className="k-money" style={{ width: `${w[i] * 100}%` }} /><b>{pct(w[i], 0)}</b></div>
                <div><i className="k-risk" style={{ width: `${Math.max(0, shares[i]) * 100}%` }} /><b>{pct(shares[i], 0)}</b></div>
              </div>
              <input id={`w-${i}`} type="range" min={0} max={1} step={0.01} value={Math.min(1, raw[i])} aria-valuetext={`${pct(w[i], 0)} of money, ${pct(shares[i], 0)} of risk`} onChange={(e) => setRaw(raw.map((x, j) => (j === i ? +e.target.value : x)))} />
            </div>
          ))}
          {total === 0 && <p className="note">Every slider is at zero, so the money is split evenly.</p>}
        </section>

        <section className="facts" aria-label="Portfolio in numbers">
          <div><span>Return a year, if history repeats</span><strong>{pct(you.ret)}</strong></div>
          <div><span>Volatility a year</span><strong>{pct(you.vol)}</strong></div>
          <div><span>A bad {PERIOD[perYear]} (1 in 20) loses at least</span><strong>{pct(tail.var)}</strong></div>
          <div><span>Average loss in those bad {PERIOD[perYear]}s</span><strong>{pct(tail.cvar)}</strong></div>
        </section>

        <div className="split">
          <section>
            <h2>{twin && twin.ret - you.ret > 0.002 ? `The same volatility could have returned ${((twin.ret - you.ret) * 100).toFixed(1)} points more` : "Your mix sits on the frontier"}</h2>
            <p className="note">The line is the best return this history offered at each level of volatility. Select a point on it to use those weights.</p>
            <FrontierChart curve={curve} onPick={setRaw} assets={assets.map((name, i) => ({ name, vol: Math.sqrt(cov[i][i]), ret: mean[i] }))} markers={[...options, { id: "you", label: "Your mix", point: you }]} />
          </section>
          <section>
            <h2>Try another mix</h2>
            <ul className="options">
              {options.map((o) => (
                <li key={o.id}>
                  <h3>{o.label}</h3><p>{o.why}</p>
                  <p className="figures">{pct(o.point.ret)} return, {pct(o.point.vol)} volatility</p>
                  <button type="button" onClick={() => setRaw(o.point.w)}>Use this mix</button>
                </li>
              ))}
            </ul>
            <label className="inline" htmlFor="rf">Risk-free rate <span><input id="rf" type="number" step={0.1} min={0} max={20} value={+(riskFree * 100).toFixed(2)} onChange={(e) => setRiskFree(Math.min(0.2, Math.max(0, +e.target.value / 100)))} />%</span></label>
          </section>
        </div>

        <div className="split even">
          <section>
            <h2>The deepest fall was {pct(-dd.worst)}</h2>
            <p className="note">How far this mix, rebalanced every {PERIOD[perYear]}, was below its last peak.</p>
            <DrawdownChart dd={dd} dates={dates} />
          </section>
          <section>
            <h2>If {assets[shocked]} fell {pct(-move, 0)}, expect to lose {pct(-hit)}</h2>
            <p className="note">The other assets move the way they usually have alongside it. In a real crisis, links tighten and losses can be larger.</p>
            <div className="shock">
              <label>Asset<select value={shocked} onChange={(e) => setShocked(+e.target.value)}>{assets.map((a, i) => <option key={a} value={i}>{a}</option>)}</select></label>
              <label>Fall of {pct(-move, 0)}<input type="range" min={0.05} max={0.6} step={0.01} value={-move} onChange={(e) => setMove(-e.target.value)} /></label>
            </div>
            <table><thead><tr><th scope="col">Asset</th><th scope="col">Expected move</th><th scope="col">Effect on you</th></tr></thead>
              <tbody>{assets.map((a, i) => <tr key={a}><th scope="row">{a}</th><td>{pct(effect[i])}</td><td>{pct(effect[i] * w[i], 2)}</td></tr>)}</tbody></table>
          </section>
        </div>

        <section className="data">
          <h2>{isSample ? "These are simulated prices" : "Using your prices"}</h2>
          <p className="note">{isSample ? "They come from a small random model with one rough patch built in, not from a market. Add your own history to see real numbers." : `${dates.length} rows, from ${dates[0]} to ${dates[dates.length - 1]}. The file stays in this browser tab.`} The covariance is shrunk {pct(shrinkage, 0)} towards a simple model, which keeps the optimiser from chasing noise.</p>
          <div className="loader">
            <label htmlFor="csv">Paste a CSV: dates in the first column, then one price column per asset</label>
            <textarea id="csv" rows={5} spellCheck={false} placeholder={"Date,Fund A,Fund B\n2026-01-02,104.20,51.10"} value={draft} aria-invalid={!!error} aria-describedby="csv-error" onChange={(e) => { setDraft(e.target.value); setError(""); }} />
            {error && <p id="csv-error" className="error" role="alert">{error}</p>}
            <div className="actions">
              <button type="button" className="primary" onClick={() => loadCsv(draft)}>Use these prices</button>
              <button type="button" onClick={() => file.current?.click()}>Choose a CSV file</button>
              <input ref={file} type="file" accept=".csv,text/csv" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) loadCsv(await f.text()); e.target.value = ""; }} />
              {!isSample && <button type="button" onClick={() => { setHistory(risk.parsePrices(SAMPLE)); setRaw(SAMPLE_WEIGHTS); setPerYear(52); setShocked(3); setIsSample(true); }}>Back to the example</button>}
              <label className="inline">Prices are<select value={perYear} onChange={(e) => setPerYear(+e.target.value)}>{FREQUENCY.map((f) => <option key={f.n} value={f.n}>{f.label}</option>)}</select></label>
            </div>
          </div>
        </section>
        <p className="note caveat">Returns here describe the past {dates.length - 1} {PERIOD[perYear]}s. Losses of this size have already happened {listed(series.filter((x) => x <= -tail.var).length)} in that time. Past returns do not predict future ones.</p>
      </main>
      <footer>Built by <a href="https://github.com/abhigyanchaturvedi02">Abhigyan Chaturvedi</a>. Not investment advice. <a href="https://github.com/abhigyanchaturvedi02/frontier">Source</a> · <a href="privacy/">Privacy</a></footer>
    </>
  );
}
