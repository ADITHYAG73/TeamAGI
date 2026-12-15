// The six interaction primitives. All are controlled (value + onChange), keyboard accessible,
// have ≥ 44 px targets, and every drag has a slider/± twin.
import { useMemo, useState, type ReactNode } from 'react';
import { DAY_11, DAYS } from './content';
import {
  applyTemperature,
  boundaryCorrect,
  boundaryProbability,
  buildTinyLm,
  clamp,
  generate,
  lemonadeSentences,
  lineFromPoints,
  lineMse,
  neuronCorrect,
  neuronZ,
  nextTokenDistribution,
  round,
  sampleToken,
  sigmoid,
  snap,
  type Weights,
} from './math';
import { CupsPlot, HANDLE_X, PlanePlot, boundaryHalfPlane, neuronHalfPlane } from './plots';
import type { Option } from './types';
import { ProbabilityBars, TokenStrip } from './visuals';

// ------------------------------------------------------------------ Slider (± twin)

export function Slider(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  format?: (v: number) => string;
  tone?: 'amber' | 'blue' | 'ink';
  disabled?: boolean;
}) {
  const { value, min, max, step } = props;
  const set = (v: number) => props.onChange(round(clamp(snap(v, step), min, max), 4));
  const fmt = props.format ?? ((v: number) => String(v));
  return (
    <div className={`slider tone-${props.tone ?? 'ink'}`}>
      <div className="slider-head">
        <span>{props.label}</span>
        <output>{fmt(value)}</output>
      </div>
      <div className="slider-row">
        <button type="button" className="icon-btn" aria-label={`Decrease ${props.label}`} onClick={() => set(value - step)} disabled={props.disabled || value <= min}>
          −
        </button>
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          aria-label={props.label}
          aria-valuetext={fmt(value)}
          disabled={props.disabled}
          onChange={(e) => set(Number(e.target.value))}
        />
        <button type="button" className="icon-btn" aria-label={`Increase ${props.label}`} onClick={() => set(value + step)} disabled={props.disabled || value >= max}>
          +
        </button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ PickOne

export function PickOne(props: {
  name: string;
  options: Option[];
  value: string | null;
  onChange: (id: string) => void;
  locked?: boolean;
  verdict?: 'correct' | 'incorrect' | null;
  layout?: 'stack' | 'row';
}) {
  return (
    <div role="radiogroup" aria-label="Choose one answer" className={`pick-one ${props.layout === 'row' ? 'row' : ''}`}>
      {props.options.map((o) => {
        const picked = props.value === o.id;
        const state = picked && props.verdict ? props.verdict : '';
        return (
          <label key={o.id} className={`choice ${picked ? 'picked' : ''} ${state}`}>
            <input
              type="radio"
              name={props.name}
              value={o.id}
              checked={picked}
              disabled={props.locked}
              onChange={() => props.onChange(o.id)}
            />
            <span className="choice-mark" aria-hidden="true" />
            <span className="choice-label">{o.label}</span>
          </label>
        );
      })}
    </div>
  );
}

// ------------------------------------------------------------------ TapToPredict

/** A visual with a highlighted unknown, plus big one-tap answers. */
export function TapToPredict(props: {
  visual: ReactNode;
  options: Option[];
  value: string | null;
  onChange: (id: string) => void;
  locked?: boolean;
  verdict?: 'correct' | 'incorrect' | null;
}) {
  return (
    <div className="tap-predict">
      {props.visual}
      <PickOne name="tap-predict" layout="row" options={props.options} value={props.value} onChange={props.onChange} locked={props.locked} verdict={props.verdict} />
    </div>
  );
}

// ------------------------------------------------------------------ PlotParam

type LineValue = { slope: number; intercept: number };

/** Lesson 1: drag the regression line (two handles) with slope/intercept slider twins. */
export function PlotParamLine(props: { value: LineValue; onChange: (v: LineValue) => void; locked?: boolean }) {
  const { value } = props;
  const [probe, setProbe] = useState(30);
  const mse = lineMse(value.slope, value.intercept, DAYS);
  const emit = (v: LineValue) => props.onChange({ slope: round(v.slope, 3), intercept: round(v.intercept, 2) });
  const onHandle = (id: string, y: number) => {
    if (props.locked) return;
    const yy = clamp(snap(y, 0.5), 0, 56);
    const [xl, xr] = HANDLE_X.cups;
    const yl = id === 'left' ? yy : value.slope * xl + value.intercept;
    const yr = id === 'right' ? yy : value.slope * xr + value.intercept;
    emit(lineFromPoints(xl, yl, xr, yr));
  };
  const meter = clamp(1 - Math.log10(mse / 12) / 2, 0, 1);
  return (
    <div className="explore">
      <CupsPlot
        line={value}
        residuals
        handles={!props.locked}
        onHandleMove={onHandle}
        probe={{ tempC: probe, showPrediction: true }}
        summary={`Line: cups = ${value.slope.toFixed(2)} × temperature ${value.intercept >= 0 ? '+' : '−'} ${Math.abs(value.intercept).toFixed(1)}. Error ${mse.toFixed(1)}.`}
      />
      <div className="metric-row" aria-live="polite">
        <span className="metric">
          Error <strong className={mse <= 20 ? 'ok' : 'err'}>{mse.toFixed(1)}</strong>
        </span>
        <span className="meter" aria-hidden="true">
          <span style={{ width: `${meter * 100}%` }} />
        </span>
        <span className="equation">
          cups = {value.slope.toFixed(2)}·temp {value.intercept >= 0 ? '+' : '−'} {Math.abs(value.intercept).toFixed(1)}
        </span>
      </div>
      <Slider label="Slope (cups per °C)" value={round(value.slope, 2)} min={-1} max={5} step={0.05} onChange={(slope) => emit({ ...value, slope })} disabled={props.locked} />
      <Slider label="Intercept (cups at 0 °C)" value={round(value.intercept, 1)} min={-80} max={40} step={0.5} onChange={(intercept) => emit({ ...value, intercept })} disabled={props.locked} />
      <Slider label="Predict at" value={probe} min={15} max={36} step={1} tone="amber" format={(v) => `${v} °C`} onChange={setProbe} />
    </div>
  );
}

/** Lesson 2: drag the decision boundary on (price, temp). */
export function PlotParamBoundary(props: { value: LineValue; onChange: (v: LineValue) => void; locked?: boolean }) {
  const { value } = props;
  const correct = boundaryCorrect(value.slope, value.intercept, DAYS);
  const p11 = boundaryProbability(DAY_11, value.slope, value.intercept);
  const emit = (v: LineValue) => props.onChange({ slope: round(v.slope, 3), intercept: round(v.intercept, 3) });
  const [xl, xr] = HANDLE_X.plane;
  const onHandle = (id: string, y: number) => {
    if (props.locked) return;
    const yy = clamp(snap(y, 0.25), 16, 35);
    const yl = id === 'left' ? yy : value.slope * xl + value.intercept;
    const yr = id === 'right' ? yy : value.slope * xr + value.intercept;
    emit(lineFromPoints(xl, yl, xr, yr));
  };
  const h3 = value.slope * 3 + value.intercept;
  const hp = boundaryHalfPlane(value.slope, value.intercept);
  return (
    <div className="explore">
      <PlanePlot
        region={[hp]}
        line={hp}
        showErrors
        handles={props.locked ? undefined : [
          { id: 'left', x: xl, y: value.slope * xl + value.intercept, label: `Boundary temperature at $${xl}` },
          { id: 'right', x: xr, y: value.slope * xr + value.intercept, label: `Boundary temperature at $${xr}` },
        ]}
        onHandleMove={onHandle}
        summary={`${correct} of 10 days on the correct side. Day 11 is ${Math.round(p11 * 100)}% likely to sell out.`}
      />
      <div className="metric-row" aria-live="polite">
        <span className="metric">
          <strong className={correct >= 9 ? 'ok' : ''}>{correct}/10</strong> right
        </span>
        <span className="metric">
          Day 11: <strong className="pos">{Math.round(p11 * 100)}%</strong> sold out
        </span>
      </div>
      <Slider
        label="Height at $3.00"
        value={round(h3, 2)}
        min={16}
        max={35}
        step={0.25}
        tone="amber"
        format={(v) => `${v} °C`}
        onChange={(v) => emit({ slope: value.slope, intercept: v - value.slope * 3 })}
        disabled={props.locked}
      />
      <Slider
        label="Tilt (°C per $1)"
        value={round(value.slope, 2)}
        min={-4}
        max={8}
        step={0.25}
        onChange={(slope) => emit({ slope, intercept: h3 - slope * 3 })}
        disabled={props.locked}
      />
    </div>
  );
}

/** Lesson 3: the same boundary computed by a neuron — three knobs and a sigmoid. */
export function PlotParamWeights(props: { value: Weights; onChange: (v: Weights) => void; locked?: boolean }) {
  const w = props.value;
  const [sel, setSel] = useState<number>(7);
  const correct = neuronCorrect(w, DAYS);
  const day = DAYS.find((d) => d.day === sel) ?? DAYS[6];
  const z = neuronZ(w, day);
  const p = sigmoid(z);
  const hp = neuronHalfPlane(w);
  const set = (patch: Partial<Weights>) => props.onChange({ ...w, ...patch });
  return (
    <div className="explore">
      <PlanePlot
        region={[hp]}
        line={hp}
        showErrors
        selected={sel}
        onPointTap={(id) => typeof id === 'number' && setSel(id)}
        summary={`${correct} of 10 days correct. Day ${day.day}: z = ${z.toFixed(1)}, probability ${Math.round(p * 100)}%.`}
        height={210}
      />
      <div className="metric-row" aria-live="polite">
        <span className="metric">
          <strong className={correct >= 9 ? 'ok' : ''}>{correct}/10</strong> right
        </span>
        <span className="equation small">
          z = {w.wTemp}·{day.tempC} {w.wPrice >= 0 ? '+' : '−'} {Math.abs(w.wPrice)}·{day.price.toFixed(2)} {w.bias >= 0 ? '+' : '−'} {Math.abs(w.bias)} = <strong>{z.toFixed(1)}</strong>
        </span>
      </div>
      <ProbabilityBars
        ariaLabel={`Neuron output for day ${day.day}`}
        items={[
          { token: `day ${day.day} sold out`, p },
          { token: 'not sold out', p: 1 - p },
        ]}
      />
      <p className="caption">Tap a dot to inspect it. σ(z) squashes z into a probability.</p>
      <Slider label="w_temp (weight on temperature)" tone="amber" value={w.wTemp} min={-2} max={2} step={0.1} onChange={(wTemp) => set({ wTemp })} disabled={props.locked} />
      <Slider label="w_price (weight on price)" value={w.wPrice} min={-6} max={6} step={0.5} onChange={(wPrice) => set({ wPrice })} disabled={props.locked} />
      <Slider label="bias" value={w.bias} min={-50} max={50} step={0.5} onChange={(bias) => set({ bias })} disabled={props.locked} />
    </div>
  );
}

// ------------------------------------------------------------------ ScrubSteps

export function ScrubSteps(props: { label: string; value: number; max: number; onChange: (v: number) => void; format?: (v: number) => string; ticks?: string[] }) {
  return (
    <div className="scrub">
      <Slider label={props.label} value={props.value} min={0} max={props.max} step={1} onChange={props.onChange} format={props.format} />
      {props.ticks && (
        <div className="scrub-ticks" aria-hidden="true">
          {props.ticks.map((t, i) => (
            <span key={i} className={i === props.value ? 'on' : ''}>
              {t}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ TokenReveal

export const TINY_LM = buildTinyLm(lemonadeSentences(DAYS));
export const GEN_SEEDS = [11, 22, 33];

export interface TokenValue {
  tokens: string[];
  temperatures: number[];
}

export function TokenReveal(props: { context: string[]; value: TokenValue; onChange: (v: TokenValue) => void; locked?: boolean }) {
  const { context, value } = props;
  const [temp, setTemp] = useState(1);
  const [runs, setRuns] = useState<{ t: number; lines: string[][] } | null>(null);
  const all = [...context, ...value.tokens];
  const done = value.tokens[value.tokens.length - 1] === '.';
  const dist = useMemo(() => applyTemperature(nextTokenDistribution(TINY_LM, all), temp), [all.join(' '), temp]);
  const withTemp = (temps: number[]) => (temps.includes(temp) ? temps : [...temps, temp]);
  const add = (tok: string) => {
    if (props.locked || done) return;
    props.onChange({ tokens: [...value.tokens, tok], temperatures: withTemp(value.temperatures) });
  };
  const runThree = () => {
    setRuns({ t: temp, lines: GEN_SEEDS.map((s) => generate(TINY_LM, context, temp, s)) });
    props.onChange({ ...value, temperatures: withTemp(value.temperatures) });
  };
  return (
    <div className="explore">
      <TokenStrip tokens={all} fixed={context.length} />
      {done ? (
        <p className="caption">Sentence finished. The model stopped because "." was the token it picked.</p>
      ) : (
        <ProbabilityBars ariaLabel="Next-token probabilities" items={dist} onPick={props.locked ? undefined : add} max={6} />
      )}
      <div className="btn-row">
        <button type="button" className="btn secondary" disabled={props.locked || done} onClick={() => add(sampleToken(dist, Math.random()))}>
          Sample
        </button>
        <button type="button" className="btn secondary" disabled={props.locked || value.tokens.length === 0} onClick={() => props.onChange({ ...value, tokens: value.tokens.slice(0, -1) })}>
          Undo
        </button>
        <button type="button" className="btn secondary" disabled={props.locked || value.tokens.length === 0} onClick={() => props.onChange({ ...value, tokens: [] })}>
          Clear
        </button>
      </div>
      <Slider label="Temperature" value={temp} min={0.1} max={2} step={0.1} tone="amber" onChange={setTemp} format={(v) => v.toFixed(1)} />
      <button type="button" className="btn secondary wide" onClick={runThree}>
        Run 3 generations at {temp.toFixed(1)}
      </button>
      {runs && (
        <ol className="gen-list" aria-live="polite" aria-label={`Three generations at temperature ${runs.t}`}>
          {runs.lines.map((l, i) => (
            <li key={i}>
              <span className="muted">{context.join(' ')}</span> {l.join(' ')}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ Explain

export function Explain(props: { value: string; onChange: (v: string) => void; placeholder: string; maxChars: number; locked?: boolean; label: string }) {
  return (
    <div className="explain">
      <label className="sr-only" htmlFor="explain-text">
        {props.label}
      </label>
      <textarea
        id="explain-text"
        value={props.value}
        placeholder={props.placeholder}
        maxLength={props.maxChars}
        rows={3}
        readOnly={props.locked}
        onChange={(e) => props.onChange(e.target.value)}
        enterKeyHint="done"
        autoCapitalize="sentences"
      />
      <div className="explain-count" aria-hidden="true">
        {props.value.length}/{props.maxChars}
      </div>
    </div>
  );
}
