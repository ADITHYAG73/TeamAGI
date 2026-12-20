// SVG visuals shared across lessons. No chart libraries.
// Colour language: temperature = amber, sales/positive = blue, model = ink, error = red, success = green.
import { useId, useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { clipHalfPlane, lineInRect, type Distribution, type Pt } from './math';

const W = 340;
const M = { l: 38, r: 10, t: 10, b: 32 };

export interface HalfPlane {
  /** Region where a·x + b·y + c ≥ 0. */
  a: number;
  b: number;
  c: number;
}

export interface ScatterPoint {
  id: number | string;
  x: number;
  y: number;
  tone: 'pos' | 'neg' | 'temp' | 'unknown';
  ring?: 'error' | 'success' | 'focus';
  label?: string;
}

export interface Handle {
  id: string;
  x: number;
  y: number;
  label: string;
}

export interface Scale {
  sx: (x: number) => number;
  sy: (y: number) => number;
  W: number;
  H: number;
}

export interface ScatterPlotProps {
  ariaLabel: string;
  summary?: string;
  xDomain: [number, number];
  yDomain: [number, number];
  xLabel: string;
  yLabel: string;
  xTicks: number[];
  yTicks: number[];
  formatX?: (v: number) => string;
  formatY?: (v: number) => string;
  points: ScatterPoint[];
  /** The model: a line a·x + b·y + c = 0 drawn in ink. */
  line?: HalfPlane | null;
  /** Shaded "positive" region: intersection of half-planes. */
  shade?: HalfPlane[];
  residuals?: { x: number; y: number; yHat: number }[];
  probe?: { x: number; label: string; y?: number } | null;
  handles?: Handle[];
  handleStep?: number;
  onHandleMove?: (id: string, y: number) => void;
  onPointTap?: (id: number | string) => void;
  height?: number;
  children?: (s: Scale) => ReactNode;
}

export function ScatterPlot(p: ScatterPlotProps) {
  const H = p.height ?? 240;
  const svgRef = useRef<SVGSVGElement>(null);
  const clipId = 'c' + useId().replace(/[^a-zA-Z0-9]/g, '');
  const dragId = useRef<string | null>(null);
  const [x0, x1] = p.xDomain;
  const [y0, y1] = p.yDomain;
  const sx = (x: number) => M.l + ((x - x0) / (x1 - x0)) * (W - M.l - M.r);
  const sy = (y: number) => H - M.b - ((y - y0) / (y1 - y0)) * (H - M.t - M.b);
  const invY = (py: number) => y0 + ((H - M.b - py) / (H - M.t - M.b)) * (y1 - y0);
  const fx = p.formatX ?? String;
  const fy = p.formatY ?? String;

  const toLocal = (e: PointerEvent) => {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return null;
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    return { x: pt.x, y: pt.y };
  };

  const onDown = (e: PointerEvent<SVGSVGElement>) => {
    if (!p.handles?.length || !p.onHandleMove) return;
    const loc = toLocal(e);
    if (!loc) return;
    // Grab the nearest handle anywhere on the canvas — large effective touch target.
    let best = p.handles[0];
    let bd = Infinity;
    for (const h of p.handles) {
      const d = Math.hypot(sx(h.x) - loc.x, sy(h.y) - loc.y);
      if (d < bd) {
        bd = d;
        best = h;
      }
    }
    dragId.current = best.id;
    e.currentTarget.setPointerCapture(e.pointerId);
    p.onHandleMove(best.id, invY(loc.y));
    e.preventDefault();
  };
  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    if (!dragId.current || !p.onHandleMove) return;
    const loc = toLocal(e);
    if (loc) p.onHandleMove(dragId.current, invY(loc.y));
  };
  const onUp = () => {
    dragId.current = null;
  };
  const onKey = (h: Handle) => (e: KeyboardEvent) => {
    if (!p.onHandleMove) return;
    const step = p.handleStep ?? (y1 - y0) / 50;
    const big = e.shiftKey ? 5 : 1;
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') p.onHandleMove(h.id, h.y + step * big);
    else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') p.onHandleMove(h.id, h.y - step * big);
    else return;
    e.preventDefault();
  };

  const rect: Pt[] = [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];
  let shadePoly: Pt[] = [];
  if (p.shade?.length) {
    shadePoly = rect;
    for (const h of p.shade) shadePoly = clipHalfPlane(shadePoly, h.a, h.b, h.c);
  }
  const seg = p.line ? lineInRect(p.line.a, p.line.b, p.line.c, x0, x1, y0, y1) : null;
  const draggable = !!p.handles?.length;

  return (
    <figure className="plot">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={p.ariaLabel}
        className={draggable ? 'plot-svg draggable' : 'plot-svg'}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        <defs>
          <clipPath id={clipId}>
            <rect x={M.l} y={M.t} width={W - M.l - M.r} height={H - M.t - M.b} />
          </clipPath>
        </defs>
        {/* grid + axes */}
        {p.yTicks.map((t) => (
          <g key={'y' + t}>
            <line className="grid" x1={M.l} x2={W - M.r} y1={sy(t)} y2={sy(t)} />
            <text className="tick" x={M.l - 6} y={sy(t) + 4} textAnchor="end">
              {fy(t)}
            </text>
          </g>
        ))}
        {p.xTicks.map((t) => (
          <g key={'x' + t}>
            <line className="grid" y1={M.t} y2={H - M.b} x1={sx(t)} x2={sx(t)} />
            <text className="tick" x={sx(t)} y={H - M.b + 15} textAnchor="middle">
              {fx(t)}
            </text>
          </g>
        ))}
        <text className="axis-label" x={W - M.r} y={H - 3} textAnchor="end">
          {p.xLabel}
        </text>
        <text className="axis-label" x={4} y={M.t + 2} transform={`rotate(-90 4 ${M.t + 2})`} textAnchor="end" dy="0.8em">
          {p.yLabel}
        </text>
        <g clipPath={`url(#${clipId})`}>
          {shadePoly.length >= 3 && <polygon className="shade" points={shadePoly.map(([x, y]) => `${sx(x)},${sy(y)}`).join(' ')} />}
          {p.residuals?.map((r, i) => (
            <line key={'r' + i} className="residual" x1={sx(r.x)} x2={sx(r.x)} y1={sy(r.y)} y2={sy(r.yHat)} />
          ))}
          {seg && <line className="model-line" x1={sx(seg[0][0])} y1={sy(seg[0][1])} x2={sx(seg[1][0])} y2={sy(seg[1][1])} />}
          {p.probe && (
            <g>
              <line className="probe" x1={sx(p.probe.x)} x2={sx(p.probe.x)} y1={M.t} y2={H - M.b} />
              {p.probe.y !== undefined && <circle className="probe-dot" cx={sx(p.probe.x)} cy={sy(p.probe.y)} r={6} />}
              <text
                className="probe-label"
                x={sx(p.probe.x) > W * 0.6 ? sx(p.probe.x) - 5 : sx(p.probe.x) + 5}
                textAnchor={sx(p.probe.x) > W * 0.6 ? 'end' : 'start'}
                y={M.t + 12}
              >
                {p.probe.label}
              </text>
            </g>
          )}
          {p.children?.({ sx, sy, W, H })}
        </g>
        {p.points.map((pt) => (
          <g
            key={pt.id}
            className={`pt pt-${pt.tone}` + (p.onPointTap ? ' tappable' : '')}
            onClick={p.onPointTap ? () => p.onPointTap?.(pt.id) : undefined}
          >
            {pt.ring && <circle className={`ring ring-${pt.ring}`} cx={sx(pt.x)} cy={sy(pt.y)} r={10} />}
            <circle cx={sx(pt.x)} cy={sy(pt.y)} r={pt.tone === 'unknown' ? 11 : 6} />
            {pt.label && (
              <text className="pt-label" x={sx(pt.x)} y={sy(pt.y) - 11} textAnchor="middle">
                {pt.label}
              </text>
            )}
          </g>
        ))}
        {p.handles?.map((h) => (
          <g
            key={h.id}
            className="handle"
            tabIndex={0}
            role="slider"
            aria-label={h.label}
            aria-valuenow={Math.round(h.y * 10) / 10}
            aria-valuemin={y0}
            aria-valuemax={y1}
            onKeyDown={onKey(h)}
          >
            <circle className="handle-hit" cx={sx(h.x)} cy={sy(h.y)} r={22} />
            <circle className="handle-dot" cx={sx(h.x)} cy={sy(h.y)} r={9} />
          </g>
        ))}
      </svg>
      {p.summary && (
        <figcaption className="sr-only" aria-live="polite">
          {p.summary}
        </figcaption>
      )}
    </figure>
  );
}

// ------------------------------------------------------------------ ProbabilityBars

export function ProbabilityBars({
  items,
  onPick,
  ariaLabel,
  max = 8,
}: {
  items: Distribution;
  onPick?: (token: string) => void;
  ariaLabel: string;
  max?: number;
}) {
  const shown = items.slice(0, max);
  return (
    <ul className="bars" aria-label={ariaLabel}>
      {shown.map((d, i) => {
        const pct = Math.round(d.p * 1000) / 10;
        const inner = (
          <>
            <span className="bar-label">{d.token === '.' ? '·end·' : d.token}</span>
            <span className="bar-track">
              <span className={'bar-fill' + (i === 0 ? ' top' : '')} style={{ width: `${Math.max(d.p * 100, 0.8)}%` }} />
            </span>
            <span className="bar-pct">{pct < 0.1 ? '<0.1' : pct}%</span>
          </>
        );
        return (
          <li key={d.token}>
            {onPick ? (
              <button type="button" className="bar-row" onClick={() => onPick(d.token)} aria-label={`Add "${d.token}", ${pct}%`}>
                {inner}
              </button>
            ) : (
              <div className="bar-row">{inner}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

// ------------------------------------------------------------------ TokenStrip

export function TokenStrip({ tokens, fixed, ariaLabel }: { tokens: string[]; fixed: number; ariaLabel?: string }) {
  return (
    <p className="token-strip" aria-label={ariaLabel ?? 'Text so far'} aria-live="polite">
      {tokens.map((t, i) => (
        <span key={i} className={'tok' + (i >= fixed ? ' tok-new' : '') + (i === tokens.length - 1 && i >= fixed ? ' tok-last' : '')}>
          {t}
        </span>
      ))}
      <span className="tok-caret" aria-hidden="true" />
    </p>
  );
}

// ------------------------------------------------------------------ Loss curve

export function LossCurve({
  series,
  maxSteps,
  cursor,
  height = 110,
  ariaLabel,
}: {
  series: { values: number[]; tone: 'ink' | 'red' | 'blue' | 'green'; label: string }[];
  maxSteps: number;
  cursor?: number;
  height?: number;
  ariaLabel: string;
}) {
  const H = height;
  const m = { l: 38, r: 10, t: 8, b: 20 };
  const lo = 0; // log10(1)
  const hi = 5; // log10(1e5)
  const sx = (i: number) => m.l + (i / Math.max(maxSteps, 1)) * (W - m.l - m.r);
  const sy = (v: number) => {
    const lv = Number.isFinite(v) ? Math.log10(Math.max(v, 1)) : hi;
    const c = Math.min(hi, Math.max(lo, lv));
    return H - m.b - ((c - lo) / (hi - lo)) * (H - m.t - m.b);
  };
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={ariaLabel} className="plot-svg loss-curve">
      {[1, 10, 100, 1000, 10000].map((t) => (
        <g key={t}>
          <line className="grid" x1={m.l} x2={W - m.r} y1={sy(t)} y2={sy(t)} />
          <text className="tick" x={m.l - 5} y={sy(t) + 4} textAnchor="end">
            {t >= 1000 ? `${t / 1000}k` : t}
          </text>
        </g>
      ))}
      <text className="axis-label" x={W - m.r} y={H - 4} textAnchor="end">
        steps →
      </text>
      <text className="axis-label" x={W - m.r} y={m.t + 10} textAnchor="end">
        loss (log scale)
      </text>
      {series.map((s) => (
        <polyline
          key={s.label}
          className={`curve curve-${s.tone}`}
          points={s.values.map((v, i) => `${sx(i)},${sy(v)}`).join(' ')}
        />
      ))}
      {cursor !== undefined && <line className="probe" x1={sx(cursor)} x2={sx(cursor)} y1={m.t} y2={H - m.b} />}
    </svg>
  );
}

// ------------------------------------------------------------------ Loss surface

export function LossSurface({
  lossAt,
  wDomain,
  bDomain,
  paths,
  minimum,
  ariaLabel,
  height = 200,
}: {
  lossAt: (w: number, b: number) => number;
  wDomain: [number, number];
  bDomain: [number, number];
  paths: { points: { w: number; b: number }[]; tone: 'ink' | 'red' | 'blue' | 'green'; label: string }[];
  minimum?: { w: number; b: number };
  ariaLabel: string;
  height?: number;
}) {
  const H = height;
  const clipId = 's' + useId().replace(/[^a-zA-Z0-9]/g, '');
  const m = { l: 38, r: 10, t: 8, b: 26 };
  const cols = 34;
  const rows = 20;
  const sx = (w: number) => m.l + ((w - wDomain[0]) / (wDomain[1] - wDomain[0])) * (W - m.l - m.r);
  const sy = (b: number) => H - m.b - ((b - bDomain[0]) / (bDomain[1] - bDomain[0])) * (H - m.t - m.b);
  const cw = (W - m.l - m.r) / cols;
  const ch = (H - m.t - m.b) / rows;
  // Solid colours (no alpha stacking → no seams): mix the panel colour toward amber by log-loss.
  const grid: number[][] = [];
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < cols; i++) {
    grid.push([]);
    for (let j = 0; j < rows; j++) {
      const w = wDomain[0] + ((i + 0.5) / cols) * (wDomain[1] - wDomain[0]);
      const b = bDomain[0] + ((j + 0.5) / rows) * (bDomain[1] - bDomain[0]);
      const l = Math.log10(Math.max(lossAt(w, b), 1));
      grid[i].push(l);
      lo = Math.min(lo, l);
      hi = Math.max(hi, l);
    }
  }
  const from = [18, 24, 33];
  const to = [245, 165, 36];
  const mix = (t: number) => `rgb(${from.map((f, k) => Math.round(f + (to[k] - f) * t)).join(',')})`;
  const cells: ReactNode[] = [];
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const t = Math.min(1, Math.max(0, (grid[i][j] - lo) / Math.max(hi - lo, 1e-9)));
      cells.push(
        <rect key={i + '-' + j} x={m.l + i * cw} y={H - m.b - (j + 1) * ch} width={cw + 0.6} height={ch + 0.6} fill={mix(0.08 + 0.8 * t)} />,
      );
    }
  }
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={ariaLabel} className="plot-svg">
      <defs>
        <clipPath id={clipId}>
          <rect x={m.l} y={m.t} width={W - m.l - m.r} height={H - m.t - m.b} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        {cells}
        {minimum && <circle className="surface-min" cx={sx(minimum.w)} cy={sy(minimum.b)} r={5} />}
        {paths.map((pth) => (
          <g key={pth.label}>
            <polyline className={`curve curve-${pth.tone}`} points={pth.points.map((q) => `${sx(q.w)},${sy(q.b)}`).join(' ')} />
            {pth.points.slice(-1).map((q, i) => (
              <circle key={i} className={`path-head curve-${pth.tone}`} cx={sx(q.w)} cy={sy(q.b)} r={4} />
            ))}
          </g>
        ))}
      </g>
      <text className="axis-label" x={W - m.r} y={H - 6} textAnchor="end">
        weight (slope) →
      </text>
      <text className="axis-label" x={4} y={m.t + 2} transform={`rotate(-90 4 ${m.t + 2})`} textAnchor="end" dy="0.8em">
        bias
      </text>
      <text className="tick" x={m.l + 4} y={H - 8}>
        brighter = higher loss · green = bottom
      </text>
    </svg>
  );
}

// ------------------------------------------------------------------ Journey picture

// The four curriculum tracks (11 lessons total): one node per track with a glyph for its idea,
// a row of small dots for the lessons in that track, and the track name underneath.
const JOURNEY_TRACKS = [
  { label: 'Classical ML', lessons: 4 },
  { label: 'Deep Learning', lessons: 1 },
  { label: 'Language', lessons: 4 },
  { label: 'Vision', lessons: 2 },
] as const;

export function JourneyPicture() {
  const aria = JOURNEY_TRACKS.map((t) => `${t.label} (${t.lessons} ${t.lessons === 1 ? 'lesson' : 'lessons'})`).join(', ');
  return (
    <svg viewBox="0 0 340 124" role="img" aria-label={`Four learning tracks: ${aria}`} className="plot-svg journey-pic">
      {JOURNEY_TRACKS.map((track, i) => {
        const cx = 44 + i * 84;
        const cy = 44;
        const dotGap = 10;
        const firstDot = cx - ((track.lessons - 1) * dotGap) / 2;
        return (
          <g key={track.label}>
            {i < JOURNEY_TRACKS.length - 1 && <line className="journey-link" x1={cx + 24} x2={cx + 60} y1={cy} y2={cy} />}
            <circle className="journey-node" cx={cx} cy={cy} r={22} />
            {i === 0 && (
              <>
                <line className="model-line" x1={cx - 12} y1={cy + 10} x2={cx + 12} y2={cy - 10} />
                <circle className="pt-pos-fill" cx={cx - 10} cy={cy + 11} r={3.2} />
                <circle className="pt-pos-fill" cx={cx + 1} cy={cy - 4} r={3.2} />
                <circle className="pt-pos-fill" cx={cx + 11} cy={cy - 10} r={3.2} />
              </>
            )}
            {i === 1 && (
              <>
                <line className="journey-link" x1={cx - 11} y1={cy - 8} x2={cx + 2} y2={cy - 10} />
                <line className="journey-link" x1={cx - 11} y1={cy - 8} x2={cx + 2} y2={cy + 4} />
                <line className="journey-link" x1={cx - 11} y1={cy + 9} x2={cx + 2} y2={cy - 10} />
                <line className="journey-link" x1={cx - 11} y1={cy + 9} x2={cx + 2} y2={cy + 4} />
                <circle className="pt-pos-fill" cx={cx - 11} cy={cy - 8} r={3.4} />
                <circle className="pt-pos-fill" cx={cx - 11} cy={cy + 9} r={3.4} />
                <circle className="pt-pos-fill" cx={cx + 3} cy={cy - 10} r={3.4} />
                <circle className="pt-pos-fill" cx={cx + 3} cy={cy + 4} r={3.4} />
                <circle className="pt-pos-fill" cx={cx + 12} cy={cy - 3} r={3.4} />
                <line className="journey-link" x1={cx + 3} y1={cy - 10} x2={cx + 12} y2={cy - 3} />
                <line className="journey-link" x1={cx + 3} y1={cy + 4} x2={cx + 12} y2={cy - 3} />
              </>
            )}
            {i === 2 && (
              <>
                <rect className="bar-mini" x={cx - 12} y={cy - 10} width={6} height={20} />
                <rect className="bar-mini" x={cx - 3} y={cy - 2} width={6} height={12} />
                <rect className="bar-mini" x={cx + 6} y={cy + 3} width={6} height={7} />
              </>
            )}
            {i === 3 && (
              <>
                <rect className="journey-node" x={cx - 12} y={cy - 12} width={24} height={24} rx={3} />
                <rect className="bar-mini" x={cx - 8} y={cy - 8} width={7} height={7} />
                <rect className="bar-mini" x={cx + 1} y={cy - 8} width={7} height={7} />
                <rect className="bar-mini" x={cx - 8} y={cy + 1} width={16} height={7} />
              </>
            )}
            {Array.from({ length: track.lessons }, (_, k) => (
              <circle key={k} className="journey-lesson-dot" cx={firstDot + k * dotGap} cy={78} r={3.2} />
            ))}
            <text className="tick" x={cx} y={102} textAnchor="middle">
              {track.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
