import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Drawdown, Point } from "./risk";

export const pct = (n: number, d = 1) => `${n < 0 && Math.abs(n * 100) >= 0.5 / 10 ** d ? "−" : ""}${Math.abs(n * 100).toFixed(d)}%`;

function Plot({ height, label, children }: { height: number; label: string; children: (w: number, tip: (t: string | null) => void) => ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  const [tip, setTip] = useState<string | null>(null);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setW(Math.max(260, e.contentRect.width)));
    if (ref.current) ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return (
    <div className="plot" ref={ref}>
      <svg width={w} height={height} role="img" aria-label={label} onPointerLeave={() => setTip(null)}>{children(w, setTip)}</svg>
      <p className="readout" aria-live="polite">{tip ?? "\u00a0"}</p>
    </div>
  );
}

const niceStep = (span: number) => {
  const raw = span / 5;
  const p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].map((m) => m * p).find((s) => s >= raw)!;
};

export interface Marker { id: string; label: string; point: Point }

export function FrontierChart({ curve, assets, markers, onPick }: { curve: Point[]; assets: { name: string; vol: number; ret: number }[]; markers: Marker[]; onPick: (w: number[]) => void }) {
  const xs = [...curve.map((p) => p.vol), ...assets.map((a) => a.vol)];
  const ys = [...curve.map((p) => p.ret), ...assets.map((a) => a.ret), ...markers.map((m) => m.point.ret)];
  const x1 = Math.max(...xs) * 1.08;
  const pad = (Math.max(...ys) - Math.min(...ys)) * 0.12 || 0.01;
  const y0 = Math.min(...ys) - pad;
  const y1 = Math.max(...ys) + pad;
  const H = 400;
  return (
    <Plot height={H} label="Expected return against volatility, with the efficient frontier and your portfolio">
      {(w, tip) => {
        const x = (v: number) => 46 + (v / x1) * (w - 62);
        const y = (r: number) => H - 44 - ((r - y0) / (y1 - y0)) * (H - 62);
        const sx = niceStep(x1);
        const sy = niceStep(y1 - y0);
        const xt = Array.from({ length: Math.floor(x1 / sx) + 1 }, (_, i) => i * sx);
        const yt: number[] = [];
        for (let v = Math.ceil(y0 / sy) * sy; v <= y1; v += sy) yt.push(v);
        const small = w < 480;
        return (
          <>
            {yt.map((v) => <g key={v}><line className="rule" x1={46} x2={w - 16} y1={y(v)} y2={y(v)} /><text className="axis" x={40} y={y(v) + 4} textAnchor="end">{pct(v, 0)}</text></g>)}
            {xt.map((v) => <text className="axis" key={v} x={x(v)} y={H - 24} textAnchor="middle">{pct(v, 0)}</text>)}
            <text className="axis" x={w - 16} y={H - 5} textAnchor="end">Volatility a year</text>
            <text className="axis" x={4} y={10}>Return a year</text>
            <path className="curve" d={curve.map((p, i) => `${i ? "L" : "M"}${x(p.vol)},${y(p.ret)}`).join("")} />
            {assets.map((a) => (
              <g key={a.name} onPointerMove={() => tip(`${a.name}: ${pct(a.ret)} return, ${pct(a.vol)} volatility`)}>
                <circle cx={x(a.vol)} cy={y(a.ret)} r={14} fill="transparent" />
                <circle className="asset" cx={x(a.vol)} cy={y(a.ret)} r={4.5} />
                {!small && <text className="axis" x={x(a.vol) + (x(a.vol) > w - 130 ? -9 : 9)} y={y(a.ret) + 4} textAnchor={x(a.vol) > w - 130 ? "end" : "start"}>{a.name}</text>}
              </g>
            ))}
            {curve.map((p, i) => <circle key={i} className="hit" cx={x(p.vol)} cy={y(p.ret)} r={11} onPointerMove={() => tip(`On the frontier: ${pct(p.ret)} return, ${pct(p.vol)} volatility. Select to use these weights.`)} onClick={() => onPick(p.w)} />)}
            {markers.map((m) => (
              <g key={m.id} className={m.id === "you" ? "you" : "option"} onPointerMove={() => tip(`${m.label}: ${pct(m.point.ret)} return, ${pct(m.point.vol)} volatility`)}>
                <circle cx={x(m.point.vol)} cy={y(m.point.ret)} r={m.id === "you" ? 9 : 6} />
                {m.id === "you" && <text x={x(m.point.vol)} y={y(m.point.ret) - 16} textAnchor="middle">{m.label}</text>}
              </g>
            ))}
          </>
        );
      }}
    </Plot>
  );
}

export function DrawdownChart({ dd, dates }: { dd: Drawdown; dates: string[] }) {
  const H = 190;
  const lo = Math.min(-0.02, dd.worst * 1.12);
  return (
    <Plot height={H} label={`Fall from the previous peak over time. The deepest was ${pct(dd.worst)}.`}>
      {(w, tip) => {
        const x = (i: number) => (i / (dd.series.length - 1)) * w;
        const y = (v: number) => 6 + (v / lo) * (H - 34);
        const path = dd.series.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
        const right = x(dd.to) > w - 170;
        return (
          <g onPointerMove={(e) => {
            const box = e.currentTarget.ownerSVGElement!.getBoundingClientRect();
            const i = Math.max(0, Math.min(dd.series.length - 1, Math.round(((e.clientX - box.left) / w) * (dd.series.length - 1))));
            tip(`${dates[i]}: ${pct(dd.series[i])} from the peak`);
          }}>
            <rect width={w} height={H} fill="transparent" />
            <path className="fall" d={`${path}L${w},6L0,6Z`} /><path className="fall-line" d={path} />
            <line className="rule" x1={0} x2={w} y1={6} y2={6} />
            <circle className="low" cx={x(dd.to)} cy={y(dd.worst)} r={4.5} />
            <text className="value" x={x(dd.to) + (right ? -10 : 10)} y={y(dd.worst) + 5} textAnchor={right ? "end" : "start"}>{pct(dd.worst)} on {dates[dd.to]}</text>
            <text className="axis" x={0} y={H - 4}>{dates[0]}</text><text className="axis" x={w} y={H - 4} textAnchor="end">{dates[dates.length - 1]}</text>
          </g>
        );
      }}
    </Plot>
  );
}
