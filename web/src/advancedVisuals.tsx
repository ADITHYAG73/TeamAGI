// Interactive visuals for the advanced lessons: backprop chain, embedding plane, attention
// dial, convolution window, diffusion grid and the RAG retrieval map.
// Colour language: amber = query/input, teal = positive/vision/signal, rose = negative/noise/error,
// violet = attention, blue = positive, ink/grid/muted from the design tokens.
// All state is local; every drag also has buttons/keys so nothing is hover-only.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import {
  attentionScores,
  attentionWeights,
  backpropChain,
  backpropLoss,
  backpropStep,
  blendNoise,
  blendValues,
  cosine,
  diffusionNoise,
  dot,
  norm,
  rankChunks,
  scaleVector,
  snapDirection,
} from './advancedMath';
import { Slider } from './primitives';

const VW = 340;

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function localPoint(svg: SVGSVGElement | null, e: PointerEvent): { x: number; y: number } | null {
  const ctm = svg?.getScreenCTM();
  if (!svg || !ctm) return null;
  const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
  return { x: pt.x, y: pt.y };
}

function signed(v: number, digits = 3): string {
  const s = v.toFixed(digits);
  return v > 0 ? `+${s}` : s.replace('-', '−');
}

function num(v: number, digits = 3): string {
  return v.toFixed(digits).replace('-', '−');
}

// ================================================================== 1. Backpropagation chain

export function BackpropChain() {
  const [w, setW] = useState(0.5);
  const [eta, setEta] = useState(0.5);
  const [pulse, setPulse] = useState(0);
  const bp = backpropChain(w);
  const movingRight = bp.dLdw < 0;

  const applyStep = () => {
    setW(backpropStep(w, eta));
    setPulse((p) => p + 1);
  };
  const reset = () => {
    setW(0.5);
    setPulse((p) => p + 1);
  };

  // Loss curve L(w) for w ∈ [0, 1.5]
  const PX0 = 40;
  const PX1 = 330;
  const PY0 = 12;
  const PY1 = 122;
  const L_MAX = 0.27;
  const cx = (v: number) => PX0 + (v / 1.5) * (PX1 - PX0);
  const cy = (v: number) => PY1 - (clamp(v, 0, L_MAX) / L_MAX) * (PY1 - PY0);
  const curve = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 60; i++) {
      const ww = (i / 60) * 1.5;
      pts.push(`${i === 0 ? 'M' : 'L'}${cx(ww).toFixed(1)},${cy(backpropLoss(ww)).toFixed(1)}`);
    }
    return pts.join(' ');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const mx = cx(w);
  const my = cy(bp.loss);
  const wl = clamp(w - 0.3, 0, 1.5);
  const wr = clamp(w + 0.3, 0, 1.5);
  const tangent = `M${cx(wl).toFixed(1)},${cy(bp.loss + bp.dLdw * (wl - w)).toFixed(1)} L${cx(wr).toFixed(1)},${cy(bp.loss + bp.dLdw * (wr - w)).toFixed(1)}`;

  const nodes = [
    { cx: 36, name: 'x = 2', val: '2', fill: 'rgba(245,165,36,0.22)', stroke: '#F5A524' },
    { cx: 126, name: 'z = w·x', val: bp.z.toFixed(3), fill: 'rgba(23,35,58,0.95)', stroke: 'rgba(150,180,232,0.45)' },
    { cx: 216, name: 'a = σ(z)', val: bp.a.toFixed(3), fill: 'rgba(23,35,58,0.95)', stroke: 'rgba(150,180,232,0.45)' },
    { cx: 304, name: 'L = (a−y)²', val: bp.loss.toFixed(4), fill: 'rgba(167,139,250,0.2)', stroke: '#A78BFA' },
  ];
  const chipX = [81, 171, 260];
  const chips: [string, string][] = [
    ['dz/dw = x', `= ${num(bp.dzdw, 0)}`],
    ['da/dz = a(1−a)', `= ${num(bp.dadz)}`],
    ['dL/da = 2(a−y)', `= ${num(bp.dLda)}`],
  ];

  return (
    <div className="explore adv">
      <svg
        viewBox={`0 0 ${VW} 104`}
        className="plot-svg adv-svg"
        role="img"
        aria-label={`Forward pass with x = 2, w = ${w.toFixed(3)}, y = 1: z = ${bp.z.toFixed(3)}, a = ${bp.a.toFixed(3)}, loss = ${bp.loss.toFixed(4)}. Backward derivatives: dz/dw = 2, da/dz = ${bp.dadz.toFixed(3)}, dL/da = ${bp.dLda.toFixed(3)}.`}
      >
        <defs>
          <marker id="bp-arrow" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0,0 L8,4 L0,8 Z" fill="rgba(150,180,232,0.7)" />
          </marker>
        </defs>
        {/* edges (pulse travels L → w: right to left) */}
        <g key={pulse} className={pulse > 0 ? 'bp-pulse' : ''}>
          {[0, 1, 2].map((i) => (
            <line
              key={i}
              className={`bp-edge bp-e${3 - i}`}
              x1={nodes[i].cx + 22}
              x2={nodes[i + 1].cx - 22}
              y1={34}
              y2={34}
              stroke="rgba(150,180,232,0.5)"
              strokeWidth={2}
              markerEnd="url(#bp-arrow)"
            />
          ))}
        </g>
        {/* weight label sits in the gap of the top row, between "x = 2" and "z = w·x" */}
        <text x={79} y={8} textAnchor="middle" className="adv-tiny" fill="#F5A524" style={{ fontSize: 9 }}>
          × w = {w.toFixed(3)}
        </text>
        {nodes.map((n) => (
          <g key={n.name}>
            <text x={n.cx} y={8} textAnchor="middle" className="adv-tiny adv-muted">
              {n.name}
            </text>
            <circle cx={n.cx} cy={34} r={22} fill={n.fill} stroke={n.stroke} strokeWidth={1.6} />
            <text x={n.cx} y={38} textAnchor="middle" className="adv-node-val">
              {n.val}
            </text>
          </g>
        ))}
        {chips.map(([l1, l2], i) => (
          <text key={l1} x={chipX[i]} y={78} textAnchor="middle" className="adv-tiny">
            <tspan x={chipX[i]} dy="0" fill="#cbd5e1">
              {l1}
            </tspan>
            <tspan x={chipX[i]} dy="13" className="adv-chip-val">
              {l2}
            </tspan>
          </text>
        ))}
      </svg>

      <p className="equation adv-eq" aria-live="polite">
        dL/dw = 2(a−y) · a(1−a) · x = ({num(bp.dLda)}) · ({num(bp.dadz)}) · {num(bp.dzdw, 0)} ={' '}
        <strong className={movingRight ? 'adv-teal' : 'adv-rose'}>{num(bp.dLdw)}</strong>
      </p>

      <svg
        viewBox={`0 0 ${VW} 156`}
        className="plot-svg adv-svg"
        role="img"
        aria-label={`Loss curve L(w) with a marker at w = ${w.toFixed(3)}, loss = ${bp.loss.toFixed(4)}. Gradient dL/dw = ${bp.dLdw.toFixed(3)}, so one step moves w ${movingRight ? 'right, up' : 'left, down'}.`}
      >
        <defs>
          <clipPath id="bp-plot-clip">
            <rect x={PX0} y={PY0} width={PX1 - PX0} height={PY1 - PY0} />
          </clipPath>
          <marker id="bp-step-arrow" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0,0 L8,4 L0,8 Z" fill={movingRight ? '#2DD4BF' : '#FB7185'} />
          </marker>
        </defs>
        {/* axes + ticks */}
        <line x1={PX0} y1={PY1} x2={PX1} y2={PY1} stroke="rgba(150,180,232,0.35)" />
        <line x1={PX0} y1={PY0} x2={PX0} y2={PY1} stroke="rgba(150,180,232,0.35)" />
        {[0, 0.5, 1, 1.5].map((t) => (
          <g key={t}>
            <line x1={cx(t)} x2={cx(t)} y1={PY0} y2={PY1} className="grid" />
            <text x={cx(t)} y={PY1 + 14} textAnchor="middle" className="tick">
              {t}
            </text>
          </g>
        ))}
        {[0.1, 0.2].map((t) => (
          <text key={t} x={PX0 - 5} y={cy(t) + 3} textAnchor="end" className="tick">
            {t}
          </text>
        ))}
        <text x={PX1} y={153} textAnchor="end" className="axis-label">
          w →
        </text>
        <text x={4} y={PY0 + 2} transform={`rotate(-90 4 ${PY0 + 2})`} textAnchor="end" dy="0.8em" className="axis-label">
          loss L
        </text>
        {/* step-direction note sits in the empty top-right corner, clear of the curve and the tangent */}
        <text x={PX1 - 2} y={PY0 + 11} textAnchor="end" className="adv-tiny" fill={movingRight ? '#2DD4BF' : '#FB7185'}>
          {movingRight ? 'gradient < 0 → step right lowers L' : 'gradient > 0 → step left lowers L'}
        </text>
        <g clipPath="url(#bp-plot-clip)">
          <path d={curve} fill="none" stroke="rgba(150,180,232,0.55)" strokeWidth={2} />
          <path d={tangent} fill="none" stroke="#F5A524" strokeWidth={2} strokeDasharray="4 3" />
          <line
            x1={mx}
            y1={my}
            x2={mx + (movingRight ? 34 : -34)}
            y2={my}
            stroke={movingRight ? '#2DD4BF' : '#FB7185'}
            strokeWidth={3}
            markerEnd="url(#bp-step-arrow)"
          />
          <circle cx={mx} cy={my} r={5.5} fill="#F5A524" stroke="#070b14" strokeWidth={1.5} />
        </g>
      </svg>

      <div className="metric-row" aria-live="polite">
        <span className="metric">
          z <strong>{bp.z.toFixed(3)}</strong>
        </span>
        <span className="metric">
          a <strong>{bp.a.toFixed(3)}</strong>
        </span>
        <span className="metric">
          L <strong>{bp.loss.toFixed(4)}</strong>
        </span>
        <span className="metric">
          dL/dw <strong className={movingRight ? 'adv-teal' : 'adv-rose'}>{num(bp.dLdw)}</strong>
        </span>
      </div>

      <Slider label="w (weight)" value={w} min={0} max={1.5} step={0.5} onChange={setW} format={(v) => v.toFixed(2)} tone="amber" />
      <Slider label="η (learning rate)" value={eta} min={0.1} max={1} step={0.1} onChange={setEta} format={(v) => v.toFixed(1)} tone="blue" />
      <div className="btn-row">
        <button type="button" className="btn secondary" onClick={applyStep}>
          Apply step: w ← w − η·dL/dw
        </button>
        <button type="button" className="btn secondary adv-shrink" onClick={reset}>
          Reset
        </button>
      </div>
      <p className="caption">
        One step gives w = {num(w)} − {eta.toFixed(1)} × ({num(bp.dLdw)}) = <strong>{num(backpropStep(w, eta), 4)}</strong>. The dashed
        amber line is the tangent of L(w) at the current w.
      </p>
    </div>
  );
}

// ================================================================== 2. Embedding plane

type EmbKey = 'king' | 'queen' | 'banana';
const EMB_START: Record<EmbKey, [number, number]> = {
  king: [0.8, 0.6],
  queen: [0.7, 0.7],
  banana: [-0.9, 0.1],
};
const EMB_COLOR: Record<EmbKey, string> = {
  king: '#2DD4BF',
  queen: '#A78BFA',
  banana: '#FB7185',
};
const EMB_LABEL: Record<EmbKey, string> = { king: 'king', queen: 'queen', banana: 'banana' };

export function EmbedPlane() {
  const [vecs, setVecs] = useState<Record<EmbKey, [number, number]>>({ ...EMB_START });
  const [selected, setSelected] = useState<'queen' | 'banana'>('queen');
  const [double, setDouble] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<EmbKey | null>(null);

  const keys = Object.keys(vecs) as EmbKey[];
  const a = vecs.king;
  const baseSel = vecs[selected];
  const b = double ? scaleVector(baseSel, 2) : baseSel;
  const cos = cosine(a, b);
  const angle = (Math.acos(clamp(cos, -1, 1)) * 180) / Math.PI;

  // Shown vector per key (the compared vector doubles when ×2 length is on). Auto-fit the scale
  // so the doubled vector, its tip and its label always stay inside the plot: the dashed unit
  // circle shrinks as the vector grows, which is exactly the length-vs-direction point.
  const shown = (k: EmbKey): [number, number] => (k === selected && double ? scaleVector(vecs[k], 2) : vecs[k]);
  const maxLen = Math.max(1, ...keys.map((k) => norm(shown(k))));
  const S = Math.min(100, 132 / maxLen);
  const OX = 170;
  const OY = 150;
  const sx = (x: number) => OX + x * S;
  const sy = (y: number) => OY - y * S;

  const setVec = (key: EmbKey, v: [number, number]) => setVecs((prev) => ({ ...prev, [key]: v }));

  const fromLocal = (x: number, y: number): [number, number] => {
    const vx = (x - OX) / S;
    const vy = (OY - y) / S;
    return snapDirection([vx, vy], 0.3, 1.25);
  };

  const onDown = (e: PointerEvent<SVGSVGElement>) => {
    const loc = localPoint(svgRef.current, e);
    if (!loc) return;
    // Grab the nearest vector tip — large effective touch target.
    let best: EmbKey = 'king';
    let bd = Infinity;
    (Object.keys(vecs) as EmbKey[]).forEach((k) => {
      const v = shown(k);
      const d = Math.hypot(sx(v[0]) - loc.x, sy(v[1]) - loc.y);
      if (d < bd) {
        bd = d;
        best = k;
      }
    });
    dragRef.current = best;
    if (best !== 'king') setSelected(best);
    e.currentTarget.setPointerCapture(e.pointerId);
    setVec(best, fromLocal(loc.x, loc.y));
    e.preventDefault();
  };
  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    if (!dragRef.current) return;
    const loc = localPoint(svgRef.current, e);
    if (loc) setVec(dragRef.current, fromLocal(loc.x, loc.y));
  };
  const onUp = () => {
    dragRef.current = null;
  };

  const rotateSel = (deg: number) => {
    const v = baseSel;
    const r = (deg * Math.PI) / 180;
    const c = Math.cos(r);
    const s = Math.sin(r);
    const nx = v[0] * c - v[1] * s;
    const ny = v[0] * s + v[1] * c;
    setVec(selected, snapDirection([nx, ny], 0.3, 1.25));
  };

  // Arc between king and the compared vector
  const angA = Math.atan2(a[1], a[0]);
  const angB = Math.atan2(b[1], b[0]);
  let delta = angB - angA;
  while (delta > Math.PI) delta -= 2 * Math.PI;
  while (delta < -Math.PI) delta += 2 * Math.PI;
  const AR = 44;
  const arc = `M${(OX + AR * Math.cos(angA)).toFixed(1)},${(OY - AR * Math.sin(angA)).toFixed(1)} A${AR},${AR} 0 0 ${delta >= 0 ? 0 : 1} ${(OX + AR * Math.cos(angB)).toFixed(1)},${(OY - AR * Math.sin(angB)).toFixed(1)}`;
  // Angle badge on the bisector, knocked out of the arrows with a dark halo (paint-order: stroke).
  const midAng = angA + delta / 2;
  const ALR = 62;
  const angX = OX + ALR * Math.cos(midAng);
  const angY = OY - ALR * Math.sin(midAng) + 3.5;

  const compareLabel = double ? `2·${EMB_LABEL[selected]}` : EMB_LABEL[selected];

  // Label anchors: pushed radially outward from each tip, flipped near the edges, then any two
  // labels whose boxes still overlap are nudged apart vertically (matters when auto-fit shrinks
  // the plane, e.g. ×2 length, so the fixed 11px labels would otherwise touch).
  const vecViews = keys.map((k) => {
    const v = shown(k);
    const x2 = sx(v[0]);
    const y2 = sy(v[1]);
    const label = k === selected && double ? `2·${EMB_LABEL[k]}` : EMB_LABEL[k];
    const len = Math.hypot(v[0], v[1]) || 1;
    let lx = x2 + (v[0] / len) * 11;
    let ly = y2 - (v[1] / len) * 9 + 4;
    let anchor: 'start' | 'end' = v[0] >= 0 ? 'start' : 'end';
    const estW = label.length * 6.2;
    // Flipped labels step 16px past the tip so they clear the tip dot AND the arrowhead, which
    // sits on the far side of the tip from the vector's origin.
    if (anchor === 'start' && lx + estW > VW - 4) {
      anchor = 'end';
      lx = x2 - 16;
    } else if (anchor === 'end' && lx - estW < 4) {
      anchor = 'start';
      lx = x2 + 16;
    }
    return { k, v, isSel: k === selected, x2, y2, label, lx, ly, anchor, estW };
  });
  for (let i = 0; i < vecViews.length; i++) {
    for (let j = i + 1; j < vecViews.length; j++) {
      const A = vecViews[i];
      const B = vecViews[j];
      const a0 = A.anchor === 'start' ? A.lx : A.lx - A.estW;
      const b0 = B.anchor === 'start' ? B.lx : B.lx - B.estW;
      const xOverlap = Math.min(a0 + A.estW, b0 + B.estW) - Math.max(a0, b0);
      const dy = B.ly - A.ly;
      const need = 13 - Math.abs(dy);
      if (xOverlap > -2 && need > 0) {
        const shift = Math.min(need / 2, 8);
        if (dy >= 0) {
          A.ly = Math.max(12, A.ly - shift);
          B.ly = Math.min(292, B.ly + shift);
        } else {
          A.ly = Math.min(292, A.ly + shift);
          B.ly = Math.max(12, B.ly - shift);
        }
      }
    }
  }

  return (
    <div className="explore adv">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${VW} 300`}
        className="plot-svg adv-svg draggable"
        role="img"
        aria-label={`2D embedding plane. king = [${a[0].toFixed(2)}, ${a[1].toFixed(2)}], ${compareLabel} = [${b[0].toFixed(2)}, ${b[1].toFixed(2)}]. Angle ${angle.toFixed(1)}°, cosine similarity ${cos.toFixed(3)}.`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        <defs>
          {keys.map((k) => (
            // userSpaceOnUse keeps the arrowhead a fixed ~7px regardless of stroke width, so the
            // selected (thicker) vector's head no longer balloons over its own label.
            <marker key={k} id={`emb-arrow-${k}`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" markerUnits="userSpaceOnUse" orient="auto">
              <path d="M0,0 L10,5 L0,10 Z" fill={EMB_COLOR[k]} />
            </marker>
          ))}
        </defs>
        {/* grid — starts below the hint line so it never strikes through the text */}
        {[-1, 0, 1].map((t) => (
          <g key={t}>
            <line x1={sx(t)} x2={sx(t)} y1={30} y2={292} className="grid" />
            <line x1={12} x2={328} y1={sy(t)} y2={sy(t)} className="grid" />
          </g>
        ))}
        <line x1={12} x2={328} y1={OY} y2={OY} stroke="rgba(150,180,232,0.4)" />
        <line x1={OX} x2={OX} y1={30} y2={292} stroke="rgba(150,180,232,0.4)" />
        <circle cx={OX} cy={OY} r={S} fill="none" stroke="rgba(150,180,232,0.4)" strokeDasharray="5 4" />
        <text x={sx(1) + 4} y={OY + 14} className="tick">
          1
        </text>
        <text x={sx(-1) - 4} y={OY + 14} textAnchor="end" className="tick">
          −1
        </text>
        <text x={OX - 6} y={sy(1) - 2} textAnchor="end" className="tick">
          1
        </text>
        {/* vectors */}
        {vecViews.map(({ k, v, isSel, x2, y2, label, lx, ly, anchor }) => (
          <g key={k}>
            {k === selected && double && (
              <line x1={OX} y1={OY} x2={sx(vecs[k][0])} y2={sy(vecs[k][1])} stroke={EMB_COLOR[k]} strokeWidth={2} strokeDasharray="3 4" opacity={0.6} />
            )}
            <line x1={OX} y1={OY} x2={x2} y2={y2} stroke={EMB_COLOR[k]} strokeWidth={isSel ? 4.5 : 3} markerEnd={`url(#emb-arrow-${k})`} />
            <circle cx={x2} cy={y2} r={isSel ? 7 : 5.5} fill={EMB_COLOR[k]} stroke="#070b14" strokeWidth={2} />
            <text x={lx} y={ly} textAnchor={anchor} className="adv-vec-label" fill={EMB_COLOR[k]}>
              {label}
            </text>
          </g>
        ))}
        {/* angle arc + badge on top of the vectors so the angle is always legible */}
        <path d={arc} fill="none" stroke="#F5A524" strokeWidth={2.5} strokeLinecap="round" />
        <text
          x={angX}
          y={angY}
          textAnchor="middle"
          className="adv-vec-label"
          fill="#F5A524"
          style={{ paintOrder: 'stroke' }}
          stroke="#0b1220"
          strokeWidth={3.5}
          strokeLinejoin="round"
        >
          {angle.toFixed(1)}°
        </text>
        <text x={16} y={20} className="adv-tiny adv-muted">
          drag a tip · snaps to 15°
        </text>
      </svg>

      <div className="seg" role="radiogroup" aria-label="Vector to compare with king">
        <span className="seg-label">Compare king with</span>
        {(['queen', 'banana'] as const).map((k) => (
          <button key={k} type="button" role="radio" aria-checked={selected === k} className={'seg-btn' + (selected === k ? ' on' : '')} onClick={() => setSelected(k)}>
            {EMB_LABEL[k]}
          </button>
        ))}
        <button type="button" className={'seg-btn' + (double ? ' on' : '')} aria-pressed={double} onClick={() => setDouble((d) => !d)}>
          ×2 length
        </button>
      </div>
      <div className="btn-row">
        <button type="button" className="btn secondary" onClick={() => rotateSel(-15)} aria-label={`Rotate ${EMB_LABEL[selected]} 15 degrees clockwise`}>
          ↺ −15°
        </button>
        <button type="button" className="btn secondary" onClick={() => rotateSel(15)} aria-label={`Rotate ${EMB_LABEL[selected]} 15 degrees counter-clockwise`}>
          ↻ +15°
        </button>
      </div>

      <div className="metric-row" aria-live="polite">
        <span className="metric">
          cos(king, {compareLabel}){' '}
          <strong className={cos > 0.5 ? 'adv-teal' : cos < 0 ? 'adv-rose' : ''}>{num(cos)}</strong>
        </span>
        <span className="metric">
          angle <strong>{angle.toFixed(1)}°</strong>
        </span>
      </div>
      <div className="emb-meter" aria-hidden="true">
        <span className="emb-meter-neg">−1</span>
        <div className="emb-track">
          <span className="emb-zero" />
          <span className="emb-dot" style={{ left: `${((cos + 1) / 2) * 100}%`, background: cos >= 0 ? '#2DD4BF' : '#FB7185' }} />
        </div>
        <span className="emb-meter-pos">+1</span>
      </div>
      <p className="equation adv-eq" aria-live="polite">
        cos = dot / (‖a‖·‖b‖) = {num(dot(a, b))} / ({norm(a).toFixed(3)} × {norm(b).toFixed(3)}) = <strong>{num(cos)}</strong>
      </p>
      <p className="caption">
        king = [{a[0].toFixed(2)}, {a[1].toFixed(2)}] · {compareLabel} = [{b[0].toFixed(2)}, {b[1].toFixed(2)}].
        {double ? ' Doubling the length changes both the dot product and ‖b‖ — the ratio, and the angle, stay the same.' : ' Stretch a vector with ×2 length and watch its cosine stay put.'}
      </p>
    </div>
  );
}

// ================================================================== 3. Attention dial

const ATT_TOKENS = [
  { token: 'animal', k: [1, 0.2] as [number, number], color: '#2DD4BF' },
  { token: 'street', k: [0, 1] as [number, number], color: '#60A5FA' },
  { token: 'tired', k: [0.1, 0.9] as [number, number], color: '#A78BFA' },
];
const ATT_PRESETS: { label: string; q: [number, number] }[] = [
  { label: 'q = [1, 0] (animal)', q: [1, 0] },
  { label: 'q = [0, 1] (street)', q: [0, 1] },
  { label: 'q = [0.1, 0.9] (tired)', q: [0.1, 0.9] },
];

export function AttentionDial() {
  const [q, setQ] = useState<[number, number]>([1, 0]);
  const [temp, setTemp] = useState(1);
  const svgRef = useRef<SVGSVGElement>(null);
  const dragging = useRef(false);

  const keys = ATT_TOKENS.map((t) => t.k);
  const scores = attentionScores(q, keys);
  const weights = attentionWeights(q, keys, temp);
  const output = blendValues(weights, keys);
  const sum = weights.reduce((s, x) => s + x, 0);

  const S = 105;
  const OX = 112;
  const OY = 152;
  const sx = (x: number) => OX + x * S;
  const sy = (y: number) => OY - y * S;
  const X0 = -0.3;
  const X1 = 1.6;

  const setFromLocal = (x: number, y: number) => {
    const qx = clamp((x - OX) / S, X0, 1.5);
    const qy = clamp((OY - y) / S, -0.2, 1.5);
    setQ([Math.round(qx * 20) / 20, Math.round(qy * 20) / 20]);
  };
  const onDown = (e: PointerEvent<SVGSVGElement>) => {
    const loc = localPoint(svgRef.current, e);
    if (!loc) return;
    dragging.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    setFromLocal(loc.x, loc.y);
    e.preventDefault();
  };
  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    if (!dragging.current) return;
    const loc = localPoint(svgRef.current, e);
    if (loc) setFromLocal(loc.x, loc.y);
  };
  const onUp = () => {
    dragging.current = false;
  };
  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    const step = 0.1;
    let next: [number, number] | null = null;
    if (e.key === 'ArrowLeft') next = [q[0] - step, q[1]];
    else if (e.key === 'ArrowRight') next = [q[0] + step, q[1]];
    else if (e.key === 'ArrowUp') next = [q[0], q[1] + step];
    else if (e.key === 'ArrowDown') next = [q[0], q[1] - step];
    if (!next) return;
    e.preventDefault();
    setQ([Math.round(clamp(next[0], X0, 1.5) * 20) / 20, Math.round(clamp(next[1], -0.2, 1.5) * 20) / 20]);
  };

  return (
    <div className="explore adv">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${VW} 190`}
        className="plot-svg adv-svg draggable"
        role="img"
        tabIndex={0}
        aria-label={`Query pad. q = [${q[0].toFixed(2)}, ${q[1].toFixed(2)}]. Keys: animal [1, 0.2], street [0, 1], tired [0.1, 0.9]. Scores ${scores.map((s) => s.toFixed(2)).join(', ')}; weights ${weights.map((w) => w.toFixed(3)).join(', ')}. Arrow keys move the query.`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onKeyDown={onKey}
      >
        <defs>
          <marker id="att-q-arrow" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto">
            <path d="M0,0 L10,5 L0,10 Z" fill="#F5A524" />
          </marker>
        </defs>
        <line x1={16} x2={324} y1={OY} y2={OY} stroke="rgba(150,180,232,0.35)" />
        {/* vertical axis starts below the hint line so it never strikes through the text */}
        <line x1={OX} x2={OX} y1={30} y2={180} stroke="rgba(150,180,232,0.35)" />
        {/* key vectors */}
        {ATT_TOKENS.map((t) => (
          <g key={t.token}>
            <line x1={OX} y1={OY} x2={sx(t.k[0])} y2={sy(t.k[1])} stroke={t.color} strokeWidth={2.5} opacity={0.85} />
            <circle cx={sx(t.k[0])} cy={sy(t.k[1])} r={6} fill={t.color} stroke="#070b14" strokeWidth={1.5} />
            <text
              x={sx(t.k[0]) + (t.token === 'street' ? -10 : 10)}
              y={sy(t.k[1]) + (t.token === 'street' ? 4 : t.token === 'tired' ? 14 : 4)}
              textAnchor={t.token === 'street' ? 'end' : 'start'}
              className="adv-vec-label"
              fill={t.color}
            >
              {t.token}
            </text>
          </g>
        ))}
        {/* query vector */}
        <line x1={OX} y1={OY} x2={sx(q[0])} y2={sy(q[1])} stroke="#F5A524" strokeWidth={3.5} markerEnd="url(#att-q-arrow)" />
        <circle cx={sx(q[0])} cy={sy(q[1])} r={9.5} fill="#F5A524" stroke="#070b14" strokeWidth={2} />
        {/* the query letter lives inside its dot, so it can never collide with a key label */}
        <text x={sx(q[0])} y={sy(q[1]) + 3.4} textAnchor="middle" className="adv-dot-id" style={{ fontSize: 10.5 }}>
          q
        </text>
        <text x={16} y={20} className="adv-tiny adv-muted">
          drag q (or arrow keys) · keys are the three token vectors
        </text>
      </svg>

      <div className="chips">
        {ATT_PRESETS.map((p) => (
          <button key={p.label} type="button" className={'chip adv-chip-btn' + (q[0] === p.q[0] && q[1] === p.q[1] ? ' chip-live' : '')} onClick={() => setQ(p.q)}>
            {p.label}
          </button>
        ))}
      </div>

      <div className="att-rows" aria-live="polite">
        <div className="att-head">
          <span>key</span>
          <span>score = q·k</span>
          <span>weight = softmax</span>
        </div>
        {ATT_TOKENS.map((t, i) => (
          <div key={t.token} className="att-row">
            <span className="att-token" style={{ color: t.color }}>
              {t.token}
            </span>
            <span className="att-score">{num(scores[i])}</span>
            <span className="att-bar-wrap">
              <span className="att-bar" style={{ width: `${weights[i] * 100}%`, background: t.color }} />
            </span>
            <span className="att-weight">{weights[i].toFixed(4)}</span>
          </div>
        ))}
      </div>

      <div className="att-stack" role="img" aria-label={`Stacked attention weights summing to ${sum.toFixed(3)}: animal ${weights[0].toFixed(3)}, street ${weights[1].toFixed(3)}, tired ${weights[2].toFixed(3)}.`}>
        {ATT_TOKENS.map((t, i) => (
          <span key={t.token} style={{ width: `${weights[i] * 100}%`, background: t.color }} />
        ))}
      </div>
      <p className="equation adv-eq">Σ weights = {sum.toFixed(3)} · scores are raw dot products (any real number), weights are softmax(score / T)</p>

      <p className="equation adv-eq" aria-live="polite">
        output = Σ wᵢ·vᵢ = {weights[0].toFixed(3)}·[1, 0.2] + {weights[1].toFixed(3)}·[0, 1] + {weights[2].toFixed(3)}·[0.1, 0.9] = [{output[0].toFixed(3)},{' '}
        {output[1].toFixed(3)}]
      </p>

      <Slider label="temperature T" value={temp} min={0.1} max={3} step={0.1} onChange={setTemp} format={(v) => v.toFixed(1)} tone="amber" />
      <p className="caption">T = 1 is plain softmax. Lower T sharpens the weights toward the top score; higher T evens them out. Weights always stay positive and sum to 1.</p>
    </div>
  );
}

// ================================================================== 4. Convolution window

const CONV_IMAGE = [
  [1, 2, 3],
  [4, 5, 6],
  [7, 8, 9],
];
type KernelKey = 'diag' | 'vEdge' | 'blur';
const KERNELS: Record<KernelKey, { label: string; k: number[][] }> = {
  diag: { label: 'Diagonal [[1,0],[0,−1]]', k: [[1, 0], [0, -1]] },
  vEdge: { label: 'Vertical edge [[1,0],[−1,0]]', k: [[1, 0], [-1, 0]] },
  blur: { label: 'Blur [[.25,.25],[.25,.25]]', k: [[0.25, 0.25], [0.25, 0.25]] },
};

export function ConvWindow() {
  const [pos, setPos] = useState(0);
  const [kKey, setKKey] = useState<KernelKey>('diag');
  const kernel = KERNELS[kKey].k;

  const out = useMemo(() => {
    const rows: number[][] = [];
    for (let i = 0; i <= 1; i++) {
      const row: number[] = [];
      for (let j = 0; j <= 1; j++) {
        let t = 0;
        for (let di = 0; di < 2; di++) for (let dj = 0; dj < 2; dj++) t += CONV_IMAGE[i + di][j + dj] * kernel[di][dj];
        row.push(t);
      }
      rows.push(row);
    }
    return rows;
  }, [kernel]);

  const maxAbs = Math.max(1e-9, ...out.flat().map(Math.abs));
  const i = Math.floor(pos / 2);
  const j = pos % 2;
  const patch: [number, number][] = [
    [CONV_IMAGE[i][j], kernel[0][0]],
    [CONV_IMAGE[i][j + 1], kernel[0][1]],
    [CONV_IMAGE[i + 1][j], kernel[1][0]],
    [CONV_IMAGE[i + 1][j + 1], kernel[1][1]],
  ];
  const running = patch.reduce((s, [a, b]) => s + a * b, 0);
  const fmtK = (v: number) => (v === 0 ? '0' : v === 1 ? '1' : v === -1 ? '−1' : v === 0.25 ? '0.25' : String(v).replace('-', '−'));

  // Cell sizes are tuned so the per-cell product label (e.g. "= −5", "= 1.25") always fits
  // inside its 45px cell without touching the neighbour or clipping.
  const CS = 48;
  const IX = 18;
  const IY = 26;
  const KS = 38;
  const KX = 196;
  const KY = 26;
  const OS = 42;
  const OX = 196;
  const OY = 126;

  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    let ni = i;
    let nj = j;
    if (e.key === 'ArrowLeft') nj = Math.max(0, j - 1);
    else if (e.key === 'ArrowRight') nj = Math.min(1, j + 1);
    else if (e.key === 'ArrowUp') ni = Math.max(0, i - 1);
    else if (e.key === 'ArrowDown') ni = Math.min(1, i + 1);
    else return;
    e.preventDefault();
    setPos(ni * 2 + nj);
  };

  return (
    <div className="explore adv">
      <svg
        viewBox={`0 0 ${VW} 230`}
        className="plot-svg adv-svg"
        role="img"
        tabIndex={0}
        aria-label={`3 by 3 image with values 1 to 9. A 2 by 2 kernel slides over it; the window is at row ${i + 1}, column ${j + 1} covering ${patch.map((p) => p[0]).join(', ')}. Running sum ${running.toFixed(2)}. Output grid is 2 by 2.`}
        onKeyDown={onKey}
        style={{ touchAction: 'manipulation' }}
      >
        <text x={IX} y={14} className="adv-tiny adv-muted">
          image 3×3 · tap a cell
        </text>
        {CONV_IMAGE.map((row, r) =>
          row.map((v, c) => {
            const inWin = r >= i && r < i + 2 && c >= j && c < j + 2;
            const kd = kernel[r - i]?.[c - j] ?? 0;
            const prod = v * kd;
            const cx = IX + c * CS + (CS - 3) / 2;
            const cy = IY + r * CS;
            return (
              <g key={`${r}-${c}`} onClick={() => setPos(clamp(r, 0, 1) * 2 + clamp(c, 0, 1))} style={{ cursor: 'pointer' }}>
                <rect x={IX + c * CS} y={cy} width={CS - 3} height={CS - 3} rx={7} fill={inWin ? 'rgba(245,165,36,0.16)' : 'rgba(23,35,58,0.9)'} stroke={inWin ? '#F5A524' : 'rgba(150,180,232,0.22)'} strokeWidth={inWin ? 2 : 1} />
                <text x={cx} y={cy + (inWin ? 19 : 28)} textAnchor="middle" className="adv-grid-val">
                  {v}
                </text>
                {inWin && (
                  <text x={cx} y={cy + 35} textAnchor="middle" className="adv-tiny" style={{ fontSize: 9 }} fill={prod < 0 ? '#FB7185' : prod > 0 ? '#2DD4BF' : '#93a3bd'}>
                    = {fmtK(prod)}
                  </text>
                )}
              </g>
            );
          }),
        )}

        {/* kernel */}
        <text x={KX} y={14} className="adv-tiny adv-muted">
          kernel 2×2
        </text>
        {kernel.map((row, r) =>
          row.map((v, c) => (
            <g key={`k-${r}-${c}`}>
              <rect x={KX + c * KS} y={KY + r * KS} width={KS - 4} height={KS - 4} rx={6} fill={v > 0 ? 'rgba(45,212,191,0.18)' : v < 0 ? 'rgba(251,113,133,0.18)' : 'rgba(23,35,58,0.9)'} stroke={v > 0 ? '#2DD4BF' : v < 0 ? '#FB7185' : 'rgba(150,180,232,0.25)'} />
              <text x={KX + c * KS + (KS - 4) / 2} y={KY + r * KS + 22} textAnchor="middle" className="adv-grid-val">
                {fmtK(v)}
              </text>
            </g>
          )),
        )}

        {/* output feature map */}
        <text x={OX} y={OY - 8} className="adv-tiny adv-muted">
          output {(3 - 2 + 1)}×{(3 - 2 + 1)} feature map
        </text>
        {out.map((row, r) =>
          row.map((v, c) => {
            const isCur = r === i && c === j;
            const mag = Math.abs(v) / maxAbs;
            const fill = v < 0 ? `rgba(251,113,133,${0.16 + 0.7 * mag})` : `rgba(45,212,191,${0.16 + 0.7 * mag})`;
            return (
              <g key={`o-${r}-${c}`} onClick={() => setPos(r * 2 + c)} style={{ cursor: 'pointer' }}>
                <rect x={OX + c * OS} y={OY + r * OS} width={OS - 4} height={OS - 4} rx={7} fill={fill} stroke={isCur ? '#F5A524' : 'rgba(150,180,232,0.3)'} strokeWidth={isCur ? 2.5 : 1} />
                <text x={OX + c * OS + (OS - 4) / 2} y={OY + r * OS + 24} textAnchor="middle" className="adv-grid-val">
                  {Number.isInteger(v) ? fmtK(v) : v.toFixed(2)}
                </text>
              </g>
            );
          }),
        )}
        <text x={IX} y={222} className="adv-tiny adv-muted">
          deep-learning &quot;convolution&quot; = cross-correlation (no kernel flip)
        </text>
      </svg>

      <div className="seg" role="radiogroup" aria-label="Kernel preset">
        <span className="seg-label">Kernel</span>
        {(Object.keys(KERNELS) as KernelKey[]).map((k) => (
          <button key={k} type="button" role="radio" aria-checked={kKey === k} className={'seg-btn adv-seg' + (kKey === k ? ' on' : '')} onClick={() => setKKey(k)}>
            {k === 'diag' ? 'Diagonal' : k === 'vEdge' ? 'Vertical edge' : 'Blur'}
          </button>
        ))}
      </div>
      <div className="btn-row">
        <button type="button" className="btn secondary" onClick={() => setPos((pos + 3) % 4)}>
          ← Prev position
        </button>
        <button type="button" className="btn secondary" onClick={() => setPos((pos + 1) % 4)}>
          Next position →
        </button>
      </div>

      <p className="equation adv-eq" aria-live="polite">
        out[{i}][{j}] = {patch.map(([a, b]) => `${a}×${b < 0 ? `(${fmtK(b)})` : fmtK(b)}`).join(' + ')} = <strong>{Number.isInteger(running) ? fmtK(running) : running.toFixed(2)}</strong>
      </p>
      <p className="caption">
        out[i][j] = Σ image[i+di][j+dj] · kernel[di][dj]. Output shape = (H − kh + 1) × (W − kw + 1) = (3 − 2 + 1) × (3 − 2 + 1) = 2 × 2. The same 4 weights
        are reused at every position — that is weight sharing.
      </p>
    </div>
  );
}

// ================================================================== 5. Diffusion grid

const DIFF_GLYPH = [
  [0, 0, 0, 1, 1, 0, 0, 0],
  [0, 0, 1, 1, 1, 1, 0, 0],
  [0, 1, 1, 1, 1, 1, 1, 0],
  [1, 1, 1, 1, 1, 1, 1, 1],
  [0, 0, 0, 1, 1, 0, 0, 0],
  [0, 0, 0, 1, 1, 0, 0, 0],
  [0, 0, 0, 1, 1, 0, 0, 0],
  [0, 0, 1, 1, 1, 1, 0, 0],
];
const DIFF_X0 = DIFF_GLYPH.flat().map((b) => (b ? 1 : -1));
const DIFF_EPS = DIFF_X0.map((_, i) => diffusionNoise(i));
const DIFF_FRAMES = 10;

export function DiffusionGrid() {
  const [alpha, setAlpha] = useState(0.5);
  const [playing, setPlaying] = useState<null | 'denoise' | 'noise'>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const alphaRef = useRef(alpha);
  alphaRef.current = alpha;

  const stop = () => {
    if (timer.current) {
      clearInterval(timer.current);
      timer.current = null;
    }
    setPlaying(null);
  };
  useEffect(() => stop, []);

  const animate = (dir: 'denoise' | 'noise') => {
    if (playing) return;
    const target = dir === 'denoise' ? 1 : 0;
    // Reduced motion: jump straight to the end state instead of stepping the grid.
    if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setAlpha(target);
      return;
    }
    let start = alphaRef.current;
    if (dir === 'denoise' && start > 0.95) start = 0;
    if (dir === 'noise' && start < 0.05) start = 1;
    let frame = 0;
    setPlaying(dir);
    setAlpha(start);
    timer.current = setInterval(() => {
      frame += 1;
      const t = Math.min(1, frame / DIFF_FRAMES);
      const eased = t * t * (3 - 2 * t);
      setAlpha(Math.round((start + (target - start) * eased) * 100) / 100);
      if (frame >= DIFF_FRAMES) stop();
    }, 110);
  };

  const wSig = Math.sqrt(alpha);
  const wNoise = Math.sqrt(1 - alpha);
  const cells = DIFF_X0.map((x0, i) => {
    const v = blendNoise(x0, DIFF_EPS[i], alpha);
    const lum = Math.round(((v + 1) / 2) * 255);
    return { i, v, bg: `rgb(${lum}, ${lum}, ${Math.min(255, lum + 8)})` };
  });

  return (
    <div className="explore adv">
      <div className="diff-wrap">
        <div className="diff-grid" role="img" aria-label={`8 by 8 grid at alpha = ${alpha.toFixed(2)}: signal weight ${wSig.toFixed(2)}, noise weight ${wNoise.toFixed(2)}. ${alpha >= 0.95 ? 'Clean arrow image.' : alpha <= 0.05 ? 'Pure noise.' : 'Partially noised arrow image.'}`}>
          {cells.map((c) => (
            <span key={c.i} className="diff-cell" style={{ background: c.bg }} />
          ))}
        </div>
        <div className="diff-side">
          <div className="diff-bar-block">
            <span className="diff-bar-label">signal α = {alpha.toFixed(2)}</span>
            <div className="diff-bar"><span style={{ width: `${alpha * 100}%`, background: '#2DD4BF' }} /></div>
            <span className="diff-bar-label">noise 1−α = {(1 - alpha).toFixed(2)}</span>
            <div className="diff-bar"><span style={{ width: `${(1 - alpha) * 100}%`, background: '#FB7185' }} /></div>
          </div>
          <div className="diff-ends">
            <span className={alpha <= 0.05 ? 'adv-rose' : 'muted'}>α = 0 · pure noise</span>
            <span className={alpha >= 0.95 ? 'adv-teal' : 'muted'}>α = 1 · clean image</span>
          </div>
        </div>
      </div>

      <p className="equation adv-eq" aria-live="polite">
        x_t = √α·x₀ + √(1−α)·ε = {wSig.toFixed(2)}·x₀ + {wNoise.toFixed(2)}·ε
      </p>

      <Slider label="α (signal fraction)" value={alpha} min={0} max={1} step={0.05} onChange={(v) => { stop(); setAlpha(v); }} format={(v) => v.toFixed(2)} tone="amber" />
      <div className="btn-row">
        <button type="button" className="btn secondary adv-nowrap" onClick={() => animate('denoise')} disabled={playing !== null}>
          {playing === 'denoise' ? 'Denoising…' : 'Denoise 0→1'}
        </button>
        <button type="button" className="btn secondary adv-nowrap" onClick={() => animate('noise')} disabled={playing !== null}>
          {playing === 'noise' ? 'Noising…' : 'Add noise 1→0'}
        </button>
      </div>
      <p className="caption">
        Forward (left to right, α: 1 → 0) mixes in noise with weight √(1−α). Generation runs in reverse (α: 0 → 1): start from pure noise and subtract a
        little at every step until the arrow appears. x₀ and ε are fixed here; only α changes.
      </p>
    </div>
  );
}

// ================================================================== 6. RAG retrieval map

interface RagChunk {
  id: string;
  text: string;
  vec: [number, number];
  topic: 'password' | 'billing' | 'shipping';
  color: string;
  answer: string;
}
const RAG_CHUNKS: RagChunk[] = [
  { id: 'C1', text: 'Reset via Settings › Security', vec: [0.85, 0.6], topic: 'password', color: '#2DD4BF', answer: 'Open Settings › Security and choose Reset password' },
  { id: 'C2', text: 'Password must be 12 characters', vec: [0.8, 0.15], topic: 'password', color: '#2DD4BF', answer: 'Your new password must be at least 12 characters' },
  { id: 'C3', text: 'Refund policy', vec: [-0.45, -0.75], topic: 'billing', color: '#A78BFA', answer: 'Refunds follow the refund policy' },
  { id: 'C4', text: 'Shipping takes 3 days', vec: [-0.8, 0.2], topic: 'shipping', color: '#F5A524', answer: 'Shipping takes 3 days' },
  { id: 'C5', text: 'Change email address', vec: [0.55, -0.15], topic: 'password', color: '#2DD4BF', answer: 'You can change the email address on your account' },
];
const RAG_QUERIES: { label: string; vec: [number, number] }[] = [
  { label: 'How do I reset my password?', vec: [0.78, 0.42] },
  { label: 'I forgot my login', vec: [0.84, 0.42] },
  { label: 'I want a refund', vec: [-0.45, -0.75] },
  { label: 'When will my order arrive?', vec: [-0.8, 0.2] },
  { label: 'Change my email', vec: [0.55, -0.15] },
];
const TOPIC_COLOR: Record<RagChunk['topic'], string> = { password: '#2DD4BF', billing: '#A78BFA', shipping: '#F5A524' };
const TOPIC_LABEL: Record<RagChunk['topic'], string> = { password: 'password / account', billing: 'billing', shipping: 'shipping' };
// Per-chunk citation-badge offsets (dx, dy, anchor), hand-placed so [1]…[5] never sit on a
// dot, on the query, or on the cluster label in the crowded password cluster.
const RAG_CITE_OFFSET: Record<string, [number, number, 'start' | 'end']> = {
  C1: [11, -11, 'start'],
  C2: [14, 5, 'start'],
  C3: [-17, 5, 'end'],
  C4: [17, 5, 'start'],
  C5: [-17, 5, 'end'],
};

export function RagMap() {
  const [q, setQ] = useState<[number, number]>(RAG_QUERIES[0].vec);
  const [queryLabel, setQueryLabel] = useState<string>(RAG_QUERIES[0].label);
  const [k, setK] = useState(3);
  const svgRef = useRef<SVGSVGElement>(null);
  const dragging = useRef(false);

  const vecs = RAG_CHUNKS.map((c) => c.vec);
  const ranked = rankChunks(q, vecs);
  const top = ranked.slice(0, k);
  const citeOf = new Map<number, number>();
  top.forEach((r, idx) => citeOf.set(r.index, idx + 1));
  // When the query lands on top of a chunk (e.g. the "I want a refund" preset sits on C3),
  // ring that chunk in amber instead of covering its dot and label with the query marker.
  const qOnIdx = RAG_CHUNKS.findIndex((c) => Math.hypot(c.vec[0] - q[0], c.vec[1] - q[1]) < 0.02);
  const qOn = qOnIdx >= 0;

  // S = 102 spreads the password cluster (C1, C2, C5, q) far enough that the query dot and
  // C1's dot no longer touch, while the shipping/billing halos still sit inside the viewBox.
  const S = 102;
  const CX = 170;
  const CY = 116;
  const sx = (x: number) => CX + x * S;
  const sy = (y: number) => CY - y * S;

  const setFromLocal = (x: number, y: number) => {
    const qx = clamp((x - CX) / S, -1.05, 1.05);
    const qy = clamp((CY - y) / S, -1.05, 1.05);
    setQ([Math.round(qx * 50) / 50, Math.round(qy * 50) / 50]);
    setQueryLabel('');
  };
  const onDown = (e: PointerEvent<SVGSVGElement>) => {
    const loc = localPoint(svgRef.current, e);
    if (!loc) return;
    dragging.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    setFromLocal(loc.x, loc.y);
    e.preventDefault();
  };
  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    if (!dragging.current) return;
    const loc = localPoint(svgRef.current, e);
    if (loc) setFromLocal(loc.x, loc.y);
  };
  const onUp = () => {
    dragging.current = false;
  };
  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    const step = 0.1;
    let nx = q[0];
    let ny = q[1];
    if (e.key === 'ArrowLeft') nx -= step;
    else if (e.key === 'ArrowRight') nx += step;
    else if (e.key === 'ArrowUp') ny += step;
    else if (e.key === 'ArrowDown') ny -= step;
    else return;
    e.preventDefault();
    setQ([Math.round(clamp(nx, -1.05, 1.05) * 50) / 50, Math.round(clamp(ny, -1.05, 1.05) * 50) / 50]);
    setQueryLabel('');
  };

  const queryText = queryLabel || 'custom query';

  return (
    <div className="explore adv">
      <div className="rag-query-row">
        <span className="rag-q-tag">query</span>
        <span className="rag-q-text">{queryText}</span>
      </div>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${VW} 232`}
        className="plot-svg adv-svg draggable"
        role="img"
        tabIndex={0}
        aria-label={`2D projection of embedding space with 5 chunk dots. Query "${queryText}" at [${q[0].toFixed(2)}, ${q[1].toFixed(2)}]. Ranked by cosine: ${ranked.map((r, i) => `${RAG_CHUNKS[r.index].id} ${r.score.toFixed(3)}`).join(', ')}. Arrow keys move the query.`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onKeyDown={onKey}
      >
        {/* cluster halos */}
        <circle cx={sx(0.73)} cy={sy(0.2)} r={56} fill={TOPIC_COLOR.password} opacity={0.07} />
        <circle cx={sx(-0.45)} cy={sy(-0.75)} r={30} fill={TOPIC_COLOR.billing} opacity={0.09} />
        <circle cx={sx(-0.8)} cy={sy(0.2)} r={30} fill={TOPIC_COLOR.shipping} opacity={0.09} />
        <line x1={20} x2={320} y1={CY} y2={CY} stroke="rgba(150,180,232,0.28)" />
        {/* vertical axis starts below the hint line so it never strikes through the text */}
        <line x1={CX} x2={CX} y1={30} y2={220} stroke="rgba(150,180,232,0.28)" />
        <text x={sx(0.73)} y={sy(0.2) + 72} textAnchor="middle" className="adv-tiny" fill={TOPIC_COLOR.password}>
          password / account
        </text>
        <text x={sx(-0.45)} y={sy(-0.75) + 30} textAnchor="middle" className="adv-tiny" fill={TOPIC_COLOR.billing}>
          billing
        </text>
        <text x={sx(-0.8)} y={sy(0.2) - 22} textAnchor="middle" className="adv-tiny" fill={TOPIC_COLOR.shipping}>
          shipping
        </text>

        {/* lines from query to selected chunks */}
        {top.map((r) => {
          const c = RAG_CHUNKS[r.index];
          return <line key={`l-${c.id}`} x1={sx(q[0])} y1={sy(q[1])} x2={sx(c.vec[0])} y2={sy(c.vec[1])} stroke={c.color} strokeWidth={1.8} strokeDasharray="4 3" opacity={0.75} />;
        })}

        {/* chunk dots */}
        {RAG_CHUNKS.map((c, idx) => {
          const cite = citeOf.get(idx);
          const off = RAG_CITE_OFFSET[c.id] ?? [12, -10, 'start' as const];
          return (
            <g key={c.id}>
              <circle cx={sx(c.vec[0])} cy={sy(c.vec[1])} r={cite ? 9.5 : 8} fill={c.color} opacity={cite ? 1 : 0.62} stroke="#070b14" strokeWidth={1.6} />
              <text x={sx(c.vec[0])} y={sy(c.vec[1]) + 3.3} textAnchor="middle" className="adv-dot-id">
                {c.id}
              </text>
              {cite !== undefined && (
                <text x={sx(c.vec[0]) + off[0]} y={sy(c.vec[1]) + off[1]} textAnchor={off[2]} className="adv-cite" fill={c.color}>
                  [{cite}]
                </text>
              )}
            </g>
          );
        })}

        {/* query point — the "q" letter lives inside the dot so it never collides with a cite
            badge; when the query sits exactly on a chunk, ring the chunk instead of hiding it */}
        {qOn ? (
          <g>
            <circle cx={sx(q[0])} cy={sy(q[1])} r={14} fill="none" stroke="#F5A524" strokeWidth={2.5} />
            <text x={sx(q[0]) + 17} y={sy(q[1]) - 9} className="adv-vec-label" fill="#F5A524">
              q
            </text>
          </g>
        ) : (
          <g>
            <circle cx={sx(q[0])} cy={sy(q[1])} r={9.5} fill="#F5A524" stroke="#070b14" strokeWidth={2} />
            <text x={sx(q[0])} y={sy(q[1]) + 3.4} textAnchor="middle" className="adv-dot-id" style={{ fontSize: 10.5 }}>
              q
            </text>
          </g>
        )}
        <text x={16} y={20} className="adv-tiny adv-muted">
          drag the query · 2D projection of embedding space
        </text>
      </svg>

      <div className="chips" role="group" aria-label="Preset queries">
        {RAG_QUERIES.map((p) => (
          <button
            key={p.label}
            type="button"
            className={'chip adv-chip-btn' + (queryLabel === p.label ? ' chip-live' : '')}
            onClick={() => {
              setQ(p.vec);
              setQueryLabel(p.label);
            }}
          >
            {p.label}
          </button>
        ))}
      </div>

      <div className="rag-topk">
        <span className="rag-topk-label">top-k = {k}</span>
        <button type="button" className="icon-btn rag-step" aria-label="Decrease top-k" onClick={() => setK((v) => Math.max(1, v - 1))} disabled={k <= 1}>
          −
        </button>
        <button type="button" className="icon-btn rag-step" aria-label="Increase top-k" onClick={() => setK((v) => Math.min(4, v + 1))} disabled={k >= 4}>
          +
        </button>
      </div>

      <ol className="rag-rows" aria-live="polite">
        {ranked.map((r, rank) => {
          const c = RAG_CHUNKS[r.index];
          const cite = citeOf.get(r.index);
          const pct = Math.abs(r.score) * 50;
          return (
            <li key={c.id} className={'rag-row' + (cite ? ' on' : '')}>
              <span className="rag-rank">{rank + 1}</span>
              <span className="rag-cid" style={{ color: c.color }}>
                {c.id}
              </span>
              <span className="rag-text">{c.text}</span>
              <span className="rag-bar" aria-hidden="true">
                <span className="rag-bar-zero" />
                <span
                  className="rag-bar-fill"
                  style={{ width: `${pct}%`, background: c.color, left: r.score >= 0 ? '50%' : `${50 - pct}%` }}
                />
              </span>
              <span className={'rag-score' + (r.score < 0 ? ' adv-rose' : '')}>{signed(r.score)}</span>
              <span className="rag-cite-slot">{cite !== undefined ? `[${cite}]` : ''}</span>
            </li>
          );
        })}
      </ol>

      <div className="rag-ctx" aria-live="polite">
        <span className="rag-ctx-title">context sent to the model (top-{k})</span>
        {top.map((r, idx) => {
          const c = RAG_CHUNKS[r.index];
          return (
            <p key={c.id} className="rag-ctx-line">
              <strong>[{idx + 1}]</strong> {c.text}
            </p>
          );
        })}
      </div>
      <div className="rag-answer" aria-live="polite">
        <span className="rag-ctx-title">answer, grounded in the context</span>
        <p>
          {top.map((r, idx) => {
            const c = RAG_CHUNKS[r.index];
            return (
              <span key={c.id}>
                {c.answer} [{idx + 1}].{' '}
              </span>
            );
          })}
        </p>
      </div>
      <p className="equation adv-eq">
        score = cos(q, chunk) = dot(q, c) / (‖q‖·‖c‖) · k = {k}
      </p>
      <p className="caption">
        Each dot is a chunk placed by its embedding; the query is matched by direction, not shared words. Try “I forgot my login” — it shares no words
        with “Reset via Settings › Security”, yet that chunk ranks first. More k means more context, but also more irrelevant chunks (try k = 4).
      </p>
    </div>
  );
}
